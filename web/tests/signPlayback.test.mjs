import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeRig, applyLocals, quatAngle } from './helpers/poseTools.mjs';
import { solveHandPose, mirrorPoints, estimateShapeFromCurl } from '../src/lib/handAvatarRig.js';
import { parsePoses, createSignPlayer, blendHand, restHandPose, palmCenter, solveHandBlend } from '../src/lib/signPlayback.js';
import { translateTextToSigns, VERIFIED_SIGNS } from '../src/lib/signText.js';

const json = JSON.parse(fs.readFileSync(new URL('../public/models/sign_poses.json', import.meta.url), 'utf8'));
const model = JSON.parse(fs.readFileSync(new URL('../public/models/hand_mlp.json', import.meta.url), 'utf8'));
const poses = parsePoses(json);
const { rig } = await makeRig();
const restPts = rig.restPoints.map(p => p.clone().sub(rig.restPoints[0]).divideScalar(rig.restPoints[9].distanceTo(rig.restPoints[0])));

test('all 9 verified vocabulary words have a real data-derived pose and are available in the translator', () => {
  assert.equal(poses.size, 9);
  assert.deepEqual([...poses.keys()].sort(), ['kamu', 'kasih', 'makan', 'mari', 'rumah', 'saya', 'sedang', 'siapa', 'terima']);
  assert.deepEqual(Object.keys(VERIFIED_SIGNS).sort(), ['kamu', 'kasih', 'makan', 'mari', 'rumah', 'saya', 'sedang', 'siapa', 'terima']);
  for (const w of ['kamu', 'kasih', 'makan', 'mari', 'rumah', 'saya', 'sedang', 'siapa', 'terima']) {
    assert.ok(poses.has(w), `pose ${w} hilang`);
    assert.ok(VERIFIED_SIGNS[w]?.verified, `${w} belum terdaftar di VERIFIED_SIGNS`);
    const meta = poses.get(w).meta;
    // kata dengan dua tangan yang dipaksa (data dua-tangan nyata sangat sedikit) boleh <10 sampel, tetapi WAJIB ditandai
    assert.ok(meta.samplesUsed >= 10 && meta.averagedOver >= 5 && meta.verifiedSibi, `${w}: sampel terlalu sedikit / belum terverifikasi`);
  }
  const r = translateTextToSigns('Saya mau makan, di rumah. Terima kasih');
  assert.equal(r.availableCount, 5); // saya makan rumah terima kasih
  assert.equal(r.pendingCount, 2);   // mau, di (belum terverifikasi -> tidak dimainkan)
  assert.equal(translateTextToSigns('tolong jalan nama selamat').availableCount, 0);
});

test('every word solves on the real rig for both hands: finite, no collapsed/exploded mesh', () => {
  const hand = rig.root.parent.parent.getObjectByName('Hand');
  hand.parent.updateMatrixWorld(true);
  const restBox = new THREE.Box3().setFromObject(hand).getSize(new THREE.Vector3()).length();
  for (const [word, { hands }] of poses) {
    for (const [side, pose] of Object.entries(hands)) {
      const pts = pose.local.map(p => p.clone().applyQuaternion(pose.palmQ));
      const solved = solveHandPose(rig, side === 'right' ? mirrorPoints(pts) : pts, rig.rootParentWorldQ);
      assert.ok(solved, `${word}/${side} palm degenerat`);
      applyLocals(rig, solved.local);
      hand.updateMatrixWorld(true); hand.skeleton.update();
      const box = new THREE.Box3(), v = new THREE.Vector3(), pos = hand.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); hand.applyBoneTransform(i, v); assert.ok(Number.isFinite(v.x + v.y + v.z)); box.expandByPoint(v); }
      const diag = box.getSize(new THREE.Vector3()).length();
      assert.ok(diag < restBox * 1.3 && diag > restBox * 0.3, `${word}/${side}: ukuran mesh ${diag.toFixed(1)} vs ${restBox.toFixed(1)}`);
    }
  }
});

test('hand side is consistent with strong finger-curl evidence (no backwards-curling fingers)', () => {
  // the GLB chirality is the one whose palm basis z is dorsal; mirrored points of a RIGHT hand must look like the GLB
  for (const [word, { hands }] of poses) {
    for (const [side, pose] of Object.entries(hands)) {
      const pts = pose.local.map(p => p.clone().applyQuaternion(pose.palmQ));
      const e = estimateShapeFromCurl(side === 'right' ? mirrorPoints(pts) : pts);
      assert.ok(e > -0.55, `${word}/${side}: jari menekuk ke arah punggung tangan (bukti ${e.toFixed(2)})`);
    }
  }
});

test('two-hand words have a left AND a right hand; one-hand words exactly one', () => {
  for (const [word, { hands, meta }] of poses) {
    const n = Object.keys(hands).length;
    assert.equal(n, meta.handsInSigns, word);
    if (n === 2) assert.ok(hands.left && hands.right, word);
  }
});

test('player timeline: starts from rest, blends smoothly, holds word, relaxes at the end, reports words', () => {
  let clock = 0;
  const player = createSignPlayer({ poses, wordMs: 2000, transitionMs: 600, now: () => clock });
  const seen = [];
  player.subscribe(s => seen.push(s.word));
  assert.equal(player.sample(0).word, null);
  player.play(['saya', 'xyz-bukan-kata', 'rumah', 'makan']);
  const s0 = player.sample(0);
  assert.equal(s0.word, 'saya'); assert.equal(s0.hands.right.a, null); assert.ok(s0.hands.right.f < 0.01);
  assert.ok(player.sample(1500).hands.left.f >= 0.999);          // di tengah kata: pose penuh
  assert.equal(player.sample(2100).word, 'xyz-bukan-kata');       // kata tak dikenal tetap punya slot ("belum tersedia"), tanpa pose
  assert.equal(player.sample(4100).word, 'rumah');
  assert.equal(player.sample(6100).word, 'makan');
  const end = player.sample(8000 + 2500);
  assert.equal(end.word, null);
  assert.deepEqual(seen, ['saya', 'xyz-bukan-kata', 'rumah', 'makan', null]);
  // kontinuitas: pose tidak melompat di batas kata
  const rest = (s) => restHandPose(s, restPts);
  let prev = null, maxJump = 0;
  for (let t = 0; t <= 6500; t += 16) {
    const st = player.sample(t);
    for (const side of ['right', 'left']) {
      const h = st.hands[side];
      const b = blendHand(h.a ?? rest(side), h.b ?? rest(side), h.f);
      if (prev?.[side]) maxJump = Math.max(maxJump, ...b.points.map((p, i) => p.distanceTo(prev[side][i])));
      (prev ??= {})[side] = b.points;
    }
  }
  assert.ok(maxJump < 0.35, `lompatan titik ${maxJump.toFixed(3)} satuan per frame`);
});

test('blendHand with f=0/1 returns the endpoints exactly', () => {
  const a = poses.get('kamu').hands.right, b = poses.get('mari').hands.right;
  const p0 = blendHand(a, b, 0), p1 = blendHand(a, b, 1);
  const exp0 = a.local.map(p => p.clone().applyQuaternion(a.palmQ)), exp1 = b.local.map(p => p.clone().applyQuaternion(b.palmQ));
  p0.points.forEach((p, i) => assert.ok(p.distanceTo(exp0[i]) < 1e-9));
  p1.points.forEach((p, i) => assert.ok(p.distanceTo(exp1[i]) < 1e-9));
});

test('whole-chain playback through the solver keeps joint rotations continuous (no bone flips between words)', () => {
  let clock = 0;
  const player = createSignPlayer({ poses, wordMs: 2000, transitionMs: 650, now: () => clock });
  player.play(['kamu', 'rumah', 'sedang', 'mari', 'terima', 'siapa']);
  let prev = null, maxStep = 0;
  for (let t = 0; t <= 14500; t += 16) {
    const st = player.sample(t);
    const h = st.hands.left;
    const solved = solveHandBlend(rig, 'left', h.a ?? restHandPose('left', restPts), h.b ?? restHandPose('left', restPts), h.f, rig.rootParentWorldQ);
    if (prev) for (const s of rig.segments) maxStep = Math.max(maxStep, quatAngle(solved.local.get(s.joint), prev.get(s.joint)));
    prev = solved.local;
  }
  console.log(`# maks rotasi tulang antar frame (16 ms) selama 6 kata: ${maxStep.toFixed(2)} derajat`);
  assert.ok(maxStep < 14, `lompatan ${maxStep.toFixed(1)} derajat`);
});

test('avatar fix: 9 kata terverifikasi, sisi benar, kata belum terverifikasi dikeluarkan', () => {
  for (const w of ['kasih', 'makan', 'siapa']) {
    const { hands } = poses.get(w);
    assert.ok(hands.right && !hands.left, `${w}: satu tangan, tangan kanan`);
  }
  for (const w of ['rumah', 'sedang']) assert.ok(poses.get(w).hands.left && poses.get(w).hands.right, w);
  for (const w of ['jalan', 'nama', 'selamat', 'tolong', 'apa', 'ayo', 'di', 'hati', 'kapan', 'kita', 'mana', 'mau', 'pagi', 'pulang', 'siang', 'sore'])
    assert.ok(!poses.has(w), `${w} belum terverifikasi, tidak boleh ada`);
});
