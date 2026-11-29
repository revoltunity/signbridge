import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadUpperBody, resetPose, wpos, wquat, rotateLocal, rotateWorld, boneDir } from './helpers/ubTools.mjs';
import { buildUpperBodyRig, solveUpperBody, applyUpperBody, toAvatarSpace, mirrorInput, POSE } from '../src/lib/upperBodyRetarget.js';

const ub = await loadUpperBody();
const rig = buildUpperBodyRig(ub.scene, ub.map);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const deg = r => r * 180 / Math.PI;
const rng = seed => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const q = (a, b) => deg(2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))));

/** Landmarks that MediaPipe would report, taken from the current pose of the rig (avatar space). */
function landmarksFromRig() {
  ub.scene.updateMatrixWorld(true);
  const w = n => wpos(ub.bones.get(n));
  const pose = Array.from({ length: 33 }, () => V(0, 0, 0));
  const hipQ = wquat(ub.bones.get('hips')), headQ = wquat(ub.bones.get('head')), headP = w('head');
  pose[POSE.L_HIP] = w('hips').add(V(0.1, 0, 0).applyQuaternion(hipQ)); pose[POSE.R_HIP] = w('hips').add(V(-0.1, 0, 0).applyQuaternion(hipQ));
  pose[POSE.L_SHOULDER] = w('upper_arm_L'); pose[POSE.R_SHOULDER] = w('upper_arm_R');
  pose[POSE.L_ELBOW] = w('forearm_L'); pose[POSE.R_ELBOW] = w('forearm_R');
  pose[POSE.L_WRIST] = w('hand_L'); pose[POSE.R_WRIST] = w('hand_R');
  pose[POSE.L_EAR] = headP.clone().add(V(0.08, 0.11, 0).applyQuaternion(headQ)); pose[POSE.R_EAR] = headP.clone().add(V(-0.08, 0.11, 0).applyQuaternion(headQ));
  pose[POSE.NOSE] = headP.clone().add(V(0, 0.08, 0.11).applyQuaternion(headQ));   // nose ~3 cm below the ear line
  const hands = {};
  for (const s of ['L', 'R']) {
    const P = new Array(21);
    P[0] = w(`hand_${s}`);
    for (const seg of ub.map.chains[`hand_${s}`].segments) {
      if (seg.bone === `hand_${s}`) continue;
      P[seg.from] = w(seg.bone);
      // tip landmark = head of the *_end marker bone
      const end = seg.bone.replace(/_3_/, '_end_');
      if ([4, 8, 12, 16, 20].includes(seg.to)) P[seg.to] = w(end);
    }
    hands[s] = P;
  }
  return { pose, hands };
}

function randomPose(r) {
  resetPose(ub);
  const B = n => ub.bones.get(n);
  rotateLocal(B('spine'), V(0, 1, 0), (r() - 0.5) * 40);
  rotateLocal(B('chest'), V(0, 1, 0), (r() - 0.5) * 30);
  rotateLocal(B('head'), V(0, 1, 0), (r() - 0.5) * 60); rotateLocal(B('head'), V(1, 0, 0), (r() - 0.5) * 30);
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    rotateWorld(B(`upper_arm_${s}`), V(0, 0, 1), sx * (-70 + r() * 150));          // down .. up
    rotateWorld(B(`upper_arm_${s}`), V(0, 1, 0), -sx * r() * 70);                  // forward swing
    rotateWorld(B(`forearm_${s}`), V(0, 1, 0), -sx * r() * 120);                    // elbow
    rotateLocal(B(`hand_${s}`), V(0, 0, 1), (r() - 0.5) * 60); rotateLocal(B(`hand_${s}`), V(0, 1, 0), (r() - 0.5) * 100);
    const c = r();
    for (const f of ['index', 'middle', 'ring', 'pinky']) [80, 95, 65].forEach((a, i) => rotateLocal(B(`${f}_${i + 1}_${s}`), V(0, 0, -1), a * Math.min(1, c * (0.7 + r() * 0.6))));
    rotateLocal(B(`thumb_1_${s}`), V(0, 0, -1), r() * 30); rotateLocal(B(`thumb_2_${s}`), V(0, 0, -1), r() * 45); rotateLocal(B(`thumb_3_${s}`), V(0, 0, -1), r() * 55);
  }
  ub.scene.updateMatrixWorld(true);
}

test('rest pose in, rest pose out (no spurious transform) for the whole upper body', () => {
  resetPose(ub);
  const lm = landmarksFromRig();
  const out = solveUpperBody(rig, { pose: lm.pose, hands: lm.hands });
  for (const n of rig.order) assert.ok(q(out.local.get(n), ub.rest.get(n).q) < 0.2, `${n}: ${q(out.local.get(n), ub.rest.get(n).q).toFixed(3)}°`);
});

test('round trip: 200 random full-body signing poses -> landmarks -> solve -> same bone directions & fingertips', () => {
  const r = rng(11);
  const dirErr = [], tipErr = [], twist = {};
  for (let it = 0; it < 200; it++) {
    randomPose(r);
    const lm = landmarksFromRig();
    const gtDir = new Map(rig.order.map(n => [n, boneDir(ub.bones.get(n))]));
    const gtQ = new Map(rig.order.map(n => [n, wquat(ub.bones.get(n))]));
    const gtTips = ['L', 'R'].flatMap(s => ['thumb', 'index', 'middle', 'ring', 'pinky'].map(f => wpos(ub.bones.get(`${f}_end_${s}`))));
    const out = solveUpperBody(rig, { pose: lm.pose, hands: lm.hands });
    applyUpperBody(rig, out);
    ub.scene.updateMatrixWorld(true);
    for (const n of ['upper_arm_L', 'upper_arm_R', 'forearm_L', 'forearm_R']) dirErr.push(deg(boneDir(ub.bones.get(n)).angleTo(gtDir.get(n))));
    for (const s of ['L', 'R']) for (const f of ['index', 'middle', 'ring', 'pinky']) for (let i = 1; i <= 3; i++) dirErr.push(deg(boneDir(ub.bones.get(`${f}_${i}_${s}`)).angleTo(gtDir.get(`${f}_${i}_${s}`))));
    const tips = ['L', 'R'].flatMap(s => ['thumb', 'index', 'middle', 'ring', 'pinky'].map(f => wpos(ub.bones.get(`${f}_end_${s}`))));
    tips.forEach((t, i) => tipErr.push(t.distanceTo(gtTips[i])));
    for (const n of ['hand_L', 'hand_R', 'index_2_L', 'index_2_R', 'thumb_2_L', 'thumb_2_R', 'chest', 'head']) (twist[n] ??= []).push(q(wquat(ub.bones.get(n)), gtQ.get(n)));
  }
  const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
  console.log(`# arah tulang lengan+jari: median ${pct(dirErr, .5).toFixed(3)}° p95 ${pct(dirErr, .95).toFixed(2)}° | ujung jari: p95 ${(pct(tipErr, .95) * 1000).toFixed(1)} mm`);
  for (const [n, v] of Object.entries(twist)) console.log(`# rotasi ${n.padEnd(11)} median ${pct(v, .5).toFixed(2)}° p95 ${pct(v, .95).toFixed(2)}°`);
  assert.ok(pct(dirErr, 0.5) < 0.1);
  assert.ok(pct(dirErr, 0.95) < 3, `p95 arah ${pct(dirErr, .95)}`);
  assert.ok(pct(tipErr, 0.95) < 0.02, `p95 ujung jari ${pct(tipErr, .95)} m`);
  for (const n of ['hand_L', 'hand_R', 'chest', 'head']) assert.ok(pct(twist[n], 0.95) < 12, `${n} rotasi p95 ${pct(twist[n], .95)}`);
});

test('left and right sides are handled symmetrically (mirror landmarks -> mirror pose)', () => {
  const r = rng(5);
  for (let it = 0; it < 20; it++) {
    randomPose(r);
    const lm = landmarksFromRig();
    const out = solveUpperBody(rig, { pose: lm.pose, hands: lm.hands });
    const outM = solveUpperBody(rig, mirrorInput({ pose: lm.pose, hands: lm.hands }));
    // mirror rule for local rotations between _L and _R bones (R frames mirror L with Z flipped): (x,y,z,w) -> (-x,-y,z,w)
    const mir = qq => new THREE.Quaternion(-qq.x, -qq.y, qq.z, qq.w);
    for (const n of ['upper_arm', 'forearm', 'hand', 'index_2', 'index_3', 'thumb_2', 'pinky_1']) {
      const a = mir(out.local.get(`${n}_L`)), b = outM.local.get(`${n}_R`);
      assert.ok(q(a, b) < 0.5, `${n}: kiri vs cermin-kanan berbeda ${q(a, b).toFixed(2)}°`);
    }
  }
});

test('missing data degrades gracefully: no pose -> rest; no hands -> fingers stay at rest; partial hands', () => {
  resetPose(ub);
  const lm = landmarksFromRig();
  const noPose = solveUpperBody(rig, { pose: null, hands: lm.hands });
  assert.ok(q(noPose.local.get('upper_arm_L'), ub.rest.get('upper_arm_L').q) < 0.05);
  const noHands = solveUpperBody(rig, { pose: lm.pose, hands: {} });
  assert.ok(q(noHands.local.get('index_2_L'), ub.rest.get('index_2_L').q) < 0.05);
  const onlyL = solveUpperBody(rig, { pose: lm.pose, hands: { L: lm.hands.L } });
  for (const [n, v] of onlyL.local) assert.ok([...v.toArray()].every(Number.isFinite), n);
  assert.equal(toAvatarSpace([]), null);
});

test('MediaPipe axis conversion: person facing the camera appears facing the viewer (+Z), left side at +X', () => {
  const p = toAvatarSpace([{ x: 0.1, y: -0.2, z: -0.3 }])[0];
  assert.deepEqual([p.x, p.y, p.z], [0.1, 0.2, 0.3]);
});

test('full pipeline keeps the skinned mesh finite and bounded for all random poses', () => {
  const r = rng(23);
  resetPose(ub);
  const g = ub.mesh.geometry.attributes.position;
  for (let it = 0; it < 30; it++) {
    randomPose(r);
    const lm = landmarksFromRig();
    applyUpperBody(rig, solveUpperBody(rig, { pose: lm.pose, hands: lm.hands }));
    ub.scene.updateMatrixWorld(true); ub.mesh.skeleton.update();
    const v = new THREE.Vector3(), box = new THREE.Box3();
    for (let i = 0; i < g.count; i++) { v.fromBufferAttribute(g, i); ub.mesh.applyBoneTransform(i, v); assert.ok(Number.isFinite(v.x + v.y + v.z)); box.expandByPoint(v); }
    assert.ok(box.getSize(new THREE.Vector3()).length() < 3.6);
  }
});
