import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeRig } from './helpers/poseTools.mjs';
import { mirrorPoints, estimateShapeFromCurl } from '../src/lib/handAvatarRig.js';
import { parsePoses } from '../src/lib/signPlayback.js';

const read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const json = read('../public/models/sign_poses.json');
const poses = parsePoses(json);
const { rig } = await makeRig();
const ptsOf = pose => pose.local.map(p => p.clone().applyQuaternion(pose.palmQ));

test('siapa: satu tangan kanan, bukan kiri; chirality titik konsisten dengan sisi', () => {
  const { hands, meta } = poses.get('siapa');
  assert.equal(meta.handsInSigns, 1);
  assert.ok(hands.right && !hands.left, 'siapa harus tangan kanan saja');
  assert.ok(estimateShapeFromCurl(mirrorPoints(ptsOf(hands.right))) > -0.55);
});

test('kata terverifikasi lain tidak berubah: sha1 data tangan sama dengan sebelum perbaikan', () => {
  // Kosakata avatar kini 9 kata terverifikasi SIBI (lihat VERIFIED_SIGNS dan signPlayback.test.mjs).
  // Fixture lama memuat 23 kata era 25 kata; yang diperiksa hanya yang masih ada di kosakata (siapa baru, tidak ada di fixture).
  const fx = read('./fixtures/sign_poses_unchanged.sha1.json').words;
  const expected = ['kamu', 'kasih', 'makan', 'mari', 'rumah', 'saya', 'sedang', 'terima'];
  for (const w of expected) {
    assert.ok(json.words[w], `${w} hilang dari sign_poses.json`);
    assert.ok(fx[w], `${w} tidak ada di fixture`);
    const now = crypto.createHash('sha1').update(JSON.stringify(json.words[w].hands)).digest('hex');
    assert.equal(now, fx[w], `${w} berubah tanpa disengaja`);
  }
});

test('jalan tidak ada di kosakata terverifikasi (belum diperagakan)', () => {
  assert.equal(poses.get('jalan'), undefined);
  assert.equal(json.words.jalan, undefined);
});
