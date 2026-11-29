import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeRig } from './helpers/poseTools.mjs';
import { solveHandPose, mirrorPoints, estimateShapeFromCurl } from '../src/lib/handAvatarRig.js';
import { parsePoses } from '../src/lib/signPlayback.js';

const read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const json = read('../public/models/sign_poses.json');
const poses = parsePoses(json);
const { rig } = await makeRig();
const ptsOf = pose => pose.local.map(p => p.clone().applyQuaternion(pose.palmQ));

test('jalan: dua tangan aktif (kanan & kiri), terpisah, keduanya ter-solve di rig asli', () => {
  const { hands, meta } = poses.get('jalan');
  assert.equal(meta.handsInSigns, 2);
  assert.ok(hands.right && hands.left, 'jalan harus punya tangan kanan dan kiri');
  assert.ok(hands.right.wrist.distanceTo(hands.left.wrist) > 0.5, 'dua tangan saling menumpuk');
  for (const side of ['right', 'left']) {
    const pts = ptsOf(hands[side]);
    assert.ok(solveHandPose(rig, side === 'right' ? mirrorPoints(pts) : pts, rig.rootParentWorldQ), `jalan/${side} tidak ter-solve`);
    assert.ok(estimateShapeFromCurl(side === 'right' ? mirrorPoints(pts) : pts) > -0.55, `jalan/${side}: jari menekuk ke punggung tangan`);
  }
  assert.equal(json.words.jalan.meta.forcedTwoHands, true);
});

test('siapa: satu tangan kanan, bukan kiri; chirality titik konsisten dengan sisi', () => {
  const { hands, meta } = poses.get('siapa');
  assert.equal(meta.handsInSigns, 1);
  assert.ok(hands.right && !hands.left, 'siapa harus tangan kanan saja');
  assert.ok(estimateShapeFromCurl(mirrorPoints(ptsOf(hands.right))) > -0.55);
});

test('kata lain tidak berubah: sha1 data tangan 23 kata sama dengan sebelum perbaikan', () => {
  const fx = read('./fixtures/sign_poses_unchanged.sha1.json').words;
  assert.equal(Object.keys(fx).length, 23);
  for (const [w, sha] of Object.entries(fx)) {
    const now = crypto.createHash('sha1').update(JSON.stringify(json.words[w].hands)).digest('hex');
    assert.equal(now, sha, `${w} berubah tanpa disengaja`);
  }
});
