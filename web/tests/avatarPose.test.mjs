import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  makeRig, rng, rad, deg, angleBetween, quatAngle, applyAnatomicalPose, applyLocals, resetToRest,
  landmarksFromRig, randomSpec, randomQuaternion, toMediaPipe, fingerSpec,
} from './helpers/poseTools.mjs';
import {
  solveHandPose, restPose, prepareLivePoints, landmarksToAvatarSpace, HandShapeTracker,
  estimateShapeFromCurl, reflectAcrossPalm, updatePalmPivot,
} from '../src/lib/handAvatarRig.js';
import { HandPoseFilter } from '../src/lib/handPoseFilter.js';

const { rig, scene } = await makeRig();
const here = path.dirname(fileURLToPath(import.meta.url));
const captures = JSON.parse(fs.readFileSync(path.resolve(here, 'fixtures/reference-poses.json'), 'utf8')).captures;

const fingerBones = rig.segments.filter(s => s.finger !== 'thumb' && s.role === 'phalanx').map(s => s.joint);
const thumbBones = ['thumb_meta', 'thumb_prox', 'thumb_dist'];
const percentile = (arr, p) => [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * p))];

function worldDirs(rig) {
  rig.root.updateWorldMatrix(true, true);
  return new Map(rig.segments.map(s => [s.joint, s.dLocal.clone().applyQuaternion(s.bone.getWorldQuaternion(new THREE.Quaternion())).normalize()]));
}

test('rig audit: GLB is a right hand, +Y bone convention holds, 21 joints, 20 segments', () => {
  assert.equal(rig.detectedCount, 21);
  assert.equal(rig.segments.length, 20);
  assert.equal(rig.avatarIsRight, true);
  assert.equal(rig.yConvention, true);
  assert.deepEqual(rig.meshNames.sort(), ['Hand', 'Nails']);
  const middle = rig.restPalm;
  assert.ok(Math.abs(middle.x.dot(middle.y)) < 1e-6);
});

test('feeding the rest pose back reproduces the rest rotations (no spurious transform)', () => {
  resetToRest(rig);
  const out = solveHandPose(rig, landmarksFromRig(rig));
  for (const s of rig.segments) {
    assert.ok(quatAngle(out.world.get(s.joint), s.restWorldQ) < 0.05, `${s.joint} berubah pada rest pose`);
    assert.ok(quatAngle(out.local.get(s.joint), s.restLocalQ) < 0.05, `${s.joint} local berubah pada rest pose`);
  }
});

test('MediaPipe -> avatar axes: fingers up in the camera image point up (+y) in Three.js', () => {
  const lm = Array.from({ length: 21 }, (_, i) => ({ x: 0, y: i === 0 ? 0.08 : -0.05, z: 0 }));
  const p = landmarksToAvatarSpace(lm);
  assert.ok(p[9].y - p[0].y > 0.1, 'jari harus mengarah ke atas');
  const away = landmarksToAvatarSpace([{ x: 0, y: 0, z: 0.1 }, ...Array(20).fill({ x: 0, y: 0, z: 0 })]);
  assert.ok(away[0].z < 0, 'MediaPipe z menjauhi kamera => Three.js z negatif');
});

test('round trip: random anatomical poses + random global rotation (300 poses)', () => {
  const r = rng(7);
  const local = {}, dirErr = [];
  for (let it = 0; it < 300; it++) {
    applyAnatomicalPose(rig, randomSpec(r));
    const P = landmarksFromRig(rig);
    const gtLocal = new Map(rig.segments.map(s => [s.joint, s.bone.quaternion.clone()]));
    const G = randomQuaternion(r);
    const out = solveHandPose(rig, P.map(p => p.clone().applyQuaternion(G)));
    assert.ok(out);
    for (const s of rig.segments) (local[s.joint] ??= []).push(quatAngle(out.local.get(s.joint), gtLocal.get(s.joint)));
    // forward kinematics: every bone must point where the target landmark segment points
    applyLocals(rig, out.local);
    const dirs = worldDirs(rig);
    for (const s of rig.segments) {
      if (s.role === 'trapez') continue;
      const target = P[s.to].clone().sub(P[s.from]).applyQuaternion(G).normalize();
      dirErr.push(angleBetween(dirs.get(s.joint), target));
    }
  }
  console.log(`# arah ruas vs target: median=${percentile(dirErr, 0.5).toFixed(4)} p95=${percentile(dirErr, 0.95).toFixed(3)} p99=${percentile(dirErr, 0.99).toFixed(3)} deg`);
  assert.ok(percentile(dirErr, 0.5) < 0.2, `median error arah ${percentile(dirErr, 0.5)}`);
  // DIP planarisasi (engsel anatomis) menggeser arah distal sedikit bila ground-truth sintetis tidak planar
  assert.ok(percentile(dirErr, 0.95) < 2.5, `p95 error arah ${percentile(dirErr, 0.95)}`);
  for (const j of fingerBones) assert.ok(percentile(local[j], 0.95) < 9, `${j} twist p95=${percentile(local[j], 0.95).toFixed(1)}`);
  for (const j of thumbBones) assert.ok(percentile(local[j], 0.95) < 12, `${j} twist p95=${percentile(local[j], 0.95).toFixed(1)}`);
});

test('orientation invariance: same finger pose under 200 random hand orientations gives identical joint rotations', () => {
  const r = rng(21);
  applyAnatomicalPose(rig, randomSpec(r));
  const P = landmarksFromRig(rig);
  const base = solveHandPose(rig, P);
  for (let i = 0; i < 200; i++) {
    const G = randomQuaternion(r);
    const out = solveHandPose(rig, P.map(p => p.clone().applyQuaternion(G)));
    for (const s of rig.segments) assert.ok(quatAngle(out.local.get(s.joint), base.local.get(s.joint)) < 0.01, `${s.joint} bergantung orientasi`);
  }
});

test('left-hand input is mirrored onto the right-hand avatar without breaking finger curl', () => {
  const r = rng(5);
  for (const mirrorView of [false, true]) {
    for (let it = 0; it < 40; it++) {
      applyAnatomicalPose(rig, randomSpec(r));
      const P = landmarksFromRig(rig);
      const G = randomQuaternion(r);
      const rawRight = toMediaPipe(P.map(p => p.clone().applyQuaternion(G)));
      const rawLeft = rawRight.map(p => ({ x: -p.x, y: p.y, z: p.z }));
      const a = prepareLivePoints(rawRight, { labelSaysRight: true, mirrorView });
      const b = prepareLivePoints(rawLeft, { labelSaysRight: false, mirrorView });
      const qa = solveHandPose(rig, a.points), qb = solveHandPose(rig, b.points);
      assert.ok(qa && qb);
      for (const s of rig.segments) {
        const e = quatAngle(qa.local.get(s.joint), qb.local.get(s.joint));
        assert.ok(e < 0.5, `${s.joint}: tangan kiri berbeda ${e.toFixed(2)} derajat dari tangan kanan setara`);
      }
    }
  }
});

test('fingers always curl toward the palmar side of the avatar (never backwards)', () => {
  const palmar = [];
  for (const mirrorView of [false, true]) for (const right of [true, false]) {
    applyAnatomicalPose(rig, fingerSpec({ mcp: 80, pip: 95, dip: 60 }));
    const P = landmarksFromRig(rig);
    const G = randomQuaternion(rng(3));
    let raw = toMediaPipe(P.map(p => p.clone().applyQuaternion(G)));
    if (!right) raw = raw.map(p => ({ x: -p.x, y: p.y, z: p.z }));
    // un-mirror the preview mirror so the "real hand" is what the label describes
    const prep = prepareLivePoints(raw, { labelSaysRight: right, mirrorView });
    const out = solveHandPose(rig, prep.points);
    applyLocals(rig, out.local);
    const palmNormal = rig.restPalm.z.clone().negate().applyQuaternion(out.delta);
    for (const name of ['index', 'midd', 'ring', 'pinky']) {
      const tip = rig.bones.get(`${name}_dist`).getWorldPosition(new THREE.Vector3());
      const mcp = rig.bones.get(`${name}_prox`).getWorldPosition(new THREE.Vector3());
      palmar.push(tip.sub(mcp).dot(palmNormal));
    }
  }
  assert.ok(palmar.every(v => v > 0.5), `ujung jari harus berada di sisi telapak: ${palmar.map(v => v.toFixed(2))}`);
});

test('degenerate palm frame returns null instead of garbage', () => {
  const P = Array.from({ length: 21 }, () => new THREE.Vector3());
  assert.equal(solveHandPose(rig, P), null);
});

test('real MediaPipe captures: finite, anatomically bounded, bones follow landmarks', () => {
  assert.equal(captures.length, 4);
  for (const [i, cap] of captures.entries()) {
    const hand = cap.hands[0];
    const prep = prepareLivePoints(hand.worldLandmarks, { labelSaysRight: hand.handedness === 'Right', mirrorView: false });
    const out = solveHandPose(rig, prep.points);
    assert.ok(out, `capture ${i} palm degenerate`);
    applyLocals(rig, out.local);
    const dirs = worldDirs(rig);
    let worst = 0;
    for (const s of rig.segments) {
      assert.ok(out.local.get(s.joint).toArray().every(Number.isFinite));
      if (s.role === 'trapez') continue;
      const target = prep.points[s.to].clone().sub(prep.points[s.from]).normalize();
      const e = angleBetween(dirs.get(s.joint), target);
      worst = Math.max(worst, e);
    }
    // only the anatomical clamps may move a bone away from its raw landmark direction
    assert.ok(worst < 35, `capture ${i}: arah terburuk ${worst.toFixed(1)} derajat`);
    // bone lengths are untouched (no scaling / stretching)
    for (const s of rig.segments) assert.ok(s.bone.scale.distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-5);
  }
});

test('a wrong handedness label cannot invert a clearly curled hand', () => {
  const fist = captures[1].hands[0]; // label Right, MCP flexion 66-101 deg
  const tracker = new HandShapeTracker();
  const wrong = prepareLivePoints(fist.worldLandmarks, { labelSaysRight: false, mirrorView: false, tracker });
  assert.equal(wrong.shapeIsRight, true);
  assert.ok(estimateShapeFromCurl(landmarksToAvatarSpace(fist.worldLandmarks)) > 0.55);
});

test('handedness label flicker needs several frames before it flips an open hand', () => {
  const tracker = new HandShapeTracker({ flipFrames: 8 });
  assert.equal(tracker.update(true, 0), true);
  for (let i = 0; i < 7; i++) assert.equal(tracker.update(false, 0), true);
  assert.equal(tracker.update(false, 0), false);
});

test('open hand -> fist -> point sweep under a rotating hand is continuous (no flips/twists)', () => {
  const r = rng(99);
  const keyframes = [fingerSpec({}), fingerSpec({ mcp: 85, pip: 100, dip: 65 }), fingerSpec({ mcp: 85, pip: 100, dip: 65, only: ['middle', 'ring', 'pinky'] }), fingerSpec({})];
  let prev = null, maxStep = 0;
  const axis = new THREE.Vector3(0.3, 1, 0.2).normalize();
  const steps = 240;
  for (let k = 0; k < steps; k++) {
    const t = k / (steps - 1) * (keyframes.length - 1);
    const i = Math.min(Math.floor(t), keyframes.length - 2), f = t - i;
    const spec = {};
    for (const key of new Set([...Object.keys(keyframes[i]), ...Object.keys(keyframes[i + 1])])) {
      const a = keyframes[i][key] ?? { flex: 0, abd: 0 }, b = keyframes[i + 1][key] ?? { flex: 0, abd: 0 };
      spec[key] = { flex: (a.flex || 0) * (1 - f) + (b.flex || 0) * f, abd: (a.abd || 0) * (1 - f) + (b.abd || 0) * f };
    }
    applyAnatomicalPose(rig, spec);
    const P = landmarksFromRig(rig);
    const G = new THREE.Quaternion().setFromAxisAngle(axis, rad(k * 360 / steps));
    const out = solveHandPose(rig, P.map(p => p.clone().applyQuaternion(G)));
    if (prev) for (const s of rig.segments) maxStep = Math.max(maxStep, quatAngle(out.local.get(s.joint), prev.get(s.joint)));
    prev = out.local;
  }
  assert.ok(maxStep < 12, `lompatan rotasi tulang antar frame ${maxStep.toFixed(1)} derajat`);
});

test('skinned mesh stays intact in fist, open hand and rotated poses (no NaN / explosion)', () => {
  const hand = scene.getObjectByName('Hand');
  const bounds = (spec, G) => {
    applyAnatomicalPose(rig, spec);
    const P = landmarksFromRig(rig);
    const out = solveHandPose(rig, G ? P.map(p => p.clone().applyQuaternion(G)) : P);
    applyLocals(rig, out.local);
    scene.updateMatrixWorld(true);
    hand.skeleton.update();
    const v = new THREE.Vector3(), box = new THREE.Box3();
    const pos = hand.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); hand.applyBoneTransform(i, v);
      assert.ok(Number.isFinite(v.x + v.y + v.z), 'vertex NaN');
      box.expandByPoint(v);
    }
    return box.getSize(new THREE.Vector3()).length();
  };
  const rest = bounds({});
  const r = rng(4);
  for (const spec of [fingerSpec({ mcp: 85, pip: 100, dip: 65 }), fingerSpec({ mcp: 50, pip: 40, only: ['index'] }), randomSpec(r), randomSpec(r)]) {
    const diag = bounds(spec, randomQuaternion(r));
    assert.ok(diag < rest * 1.25 && diag > rest * 0.45, `ukuran mesh tidak wajar: ${diag.toFixed(1)} vs rest ${rest.toFixed(1)}`);
  }
});

test('HandPoseFilter removes jitter but converges to the true pose', () => {
  const r = rng(1);
  const truth = Array.from({ length: 21 }, (_, i) => new THREE.Vector3(i * 0.004, (i % 5) * 0.01, 0));
  const f = new HandPoseFilter();
  let err = 0, rawErr = 0, n = 0;
  for (let k = 0; k < 120; k++) {
    const noisy = truth.map(p => p.clone().add(new THREE.Vector3((r() - .5) * 0.006, (r() - .5) * 0.006, (r() - .5) * 0.006)));
    f.push(noisy, k / 30);
    const d = f.step(1 / 60); f.step(1 / 60);
    if (k > 40) { err += d[8].distanceTo(truth[8]); rawErr += noisy[8].distanceTo(truth[8]); n++; }
  }
  assert.ok(err / n < rawErr / n * 0.6, `filter tidak mengurangi noise: ${(err / n).toFixed(5)} vs ${(rawErr / n).toFixed(5)}`);
});

test('palm pivot keeps the palm centre fixed while the hand rotates (stays in frame)', () => {
  const holder = new THREE.Group();
  const parent = rig.root.parent;
  holder.add(parent); // holder wraps the Rig object like SignAvatar's pivot group
  const r = rng(17);
  for (let i = 0; i < 25; i++) {
    applyAnatomicalPose(rig, randomSpec(r));
    const P = landmarksFromRig(rig);
    const out = solveHandPose(rig, P.map(p => p.clone().applyQuaternion(randomQuaternion(r))), new THREE.Quaternion());
    applyLocals(rig, out.local);
    updatePalmPivot(rig, holder);
    holder.updateMatrixWorld(true);
    const c = rig.palmCenterLocal.clone().applyMatrix4(rig.root.matrixWorld);
    assert.ok(c.distanceTo(rig.restPalmCenter) < 1e-4, `pusat telapak bergeser ${c.distanceTo(rig.restPalmCenter)}`);
  }
  holder.remove(parent); scene.add(parent);
});

test('two hands: each hand drives its own avatar; left avatar receives a mirrored right-shape pose', async () => {
  const { getHandSlots, resetHandSlots } = await import('../src/lib/handSlots.js');
  const r = rng(31);
  applyAnatomicalPose(rig, randomSpec(r));
  const P = landmarksFromRig(rig);
  const G1 = randomQuaternion(r), G2 = randomQuaternion(r);
  const rawA = toMediaPipe(P.map(p => p.clone().applyQuaternion(G1)));                 // right-shape hand
  const rawB = toMediaPipe(P.map(p => p.clone().applyQuaternion(G2))).map(p => ({ x: -p.x, y: p.y, z: p.z })); // its left-shape twin
  const mk = (list, ts) => ({ timestampMs: ts, worldHands: list });
  for (const mirrorView of [false, true]) {
    resetHandSlots();
    const rightLabel = mirrorView ? 'Left' : 'Right'; // in mirrored view the shape flips
    const f = mk([{ landmarks: rawA, handedness: mirrorView ? 'Left' : 'Right', score: 0.9 },
                  { landmarks: rawB, handedness: mirrorView ? 'Right' : 'Left', score: 0.8 }], 1000 + (mirrorView ? 1 : 0));
    const slots = getHandSlots(f, mirrorView);
    assert.equal(slots.count, 2);
    assert.ok(slots.right && slots.left);
    const a = solveHandPose(rig, slots.right), b = solveHandPose(rig, slots.left);
    for (const s of rig.segments) assert.ok(quatAngle(a.local.get(s.joint), b.local.get(s.joint)) < 0.5, `${s.joint} berbeda antar avatar`);
  }
  // same label on both hands (detector mistake) -> fall back to screen position, both avatars still get a hand
  resetHandSlots();
  const f2 = mk([{ landmarks: rawA, handedness: 'Right', score: 0.9 }, { landmarks: rawB, handedness: 'Right', score: 0.8 }], 5000);
  const s2 = getHandSlots(f2, false);
  assert.ok(s2.right && s2.left);
  // single hand goes to exactly one avatar
  resetHandSlots();
  const s1 = getHandSlots(mk([{ landmarks: rawA, handedness: 'Right', score: 0.9 }], 6000), false);
  assert.ok(Boolean(s1.right) !== Boolean(s1.left));
  assert.equal(getHandSlots(null).count, 0);
});
