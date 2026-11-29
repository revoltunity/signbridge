// Uji: boneMap.json memetakan 21 joint asli GLB ke landmark MediaPipe secara lengkap dan berurutan.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXPECTED_JOINTS = [
  'radius_ulna',
  'pinky_meta', 'pinky_prox', 'pinky_midd', 'pinky_dist',
  'ring_meta', 'ring_prox', 'ring_midd', 'ring_dist',
  'midd_meta', 'midd_prox', 'midd_midd', 'midd_dist',
  'index_meta', 'index_prox', 'index_midd', 'index_dist',
  'thumb_trapez', 'thumb_meta', 'thumb_prox', 'thumb_dist'
];

// Rantai yang diwajibkan per jari: nama tulang berurutan dari pangkal ke ujung dan landmark akhir ujung jari.
const CHAINS = {
  thumb:  { joints: ['thumb_trapez', 'thumb_meta', 'thumb_prox', 'thumb_dist'], tip: 4 },
  index:  { joints: ['index_meta', 'index_prox', 'index_midd', 'index_dist'],   tip: 8 },
  middle: { joints: ['midd_meta', 'midd_prox', 'midd_midd', 'midd_dist'],       tip: 12 },
  ring:   { joints: ['ring_meta', 'ring_prox', 'ring_midd', 'ring_dist'],       tip: 16 },
  pinky:  { joints: ['pinky_meta', 'pinky_prox', 'pinky_midd', 'pinky_dist'],   tip: 20 }
};
const isLandmark = v => Number.isInteger(v) && v >= 0 && v <= 20;

/** Mengembalikan daftar pesan galat; kosong berarti valid. */
export function validateBoneMap(map) {
  const errors = [];
  if (!map || !Array.isArray(map.bones)) return ['bones harus berupa array'];
  const bones = map.bones;

  // 1. 21 joint unik dan sama persis dengan daftar GLB
  if (bones.length !== 21) errors.push(`jumlah entri harus 21, ditemukan ${bones.length}`);
  const names = bones.map(b => b.joint);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) errors.push(`nama joint ganda: ${[...new Set(dup)].join(', ')}`);
  const missing = EXPECTED_JOINTS.filter(n => !names.includes(n));
  const extra = names.filter(n => !EXPECTED_JOINTS.includes(n));
  if (missing.length) errors.push(`joint hilang: ${missing.join(', ')}`);
  if (extra.length) errors.push(`joint tidak dikenal: ${extra.join(', ')}`);

  // Nilai landmark sah. Titik sambungan boleh berulang, jadi tidak ada uji keunikan landmark.
  for (const b of bones) {
    if (!isLandmark(b.from)) errors.push(`${b.joint}: from bukan landmark 0-20`);
    if (b.to !== null && !isLandmark(b.to)) errors.push(`${b.joint}: to bukan landmark 0-20 atau null`);
    if (b.to !== null && b.to === b.from) errors.push(`${b.joint}: from dan to sama`);
  }

  // 2. Semua landmark 0-20 tercakup
  const covered = new Set();
  for (const b of bones) { covered.add(b.from); if (b.to !== null) covered.add(b.to); }
  for (let i = 0; i <= 20; i++) if (!covered.has(i)) errors.push(`landmark ${i} tidak tercakup`);

  // Akar: radius_ulna memakai landmark 0 saja
  const root = bones.find(b => b.joint === 'radius_ulna');
  if (root && !(root.from === 0 && root.to === null)) errors.push('radius_ulna harus from=0, to=null');

  // 3. Rantai tiap jari berurutan dan lengkap
  for (const [finger, { joints, tip }] of Object.entries(CHAINS)) {
    const chain = joints.map(j => bones.find(b => b.joint === j));
    if (chain.some(b => !b)) { errors.push(`rantai ${finger} tidak lengkap`); continue; }
    chain.forEach((b, i) => {
      if (b.finger !== finger) errors.push(`${b.joint}: finger harus ${finger}`);
      if (b.segment !== i) errors.push(`${b.joint}: segment harus ${i}`);
    });
    if (chain[0].from !== 0) errors.push(`rantai ${finger}: tulang pertama harus mulai dari landmark 0`);
    for (let i = 1; i < chain.length; i++) {
      if (chain[i].from !== chain[i - 1].to) errors.push(`rantai ${finger}: ${chain[i].joint} harus mulai dari to milik ${chain[i - 1].joint}`);
    }
    if (chain[chain.length - 1].to !== tip) errors.push(`rantai ${finger}: ujung harus landmark ${tip}`);
    // Dari segmen kedua, landmark naik satu per langkah di dalam jari
    for (let i = 1; i < chain.length; i++) {
      if (chain[i].to !== chain[i].from + 1) errors.push(`rantai ${finger}: ${chain[i].joint} harus ke landmark berikutnya`);
    }
  }
  return errors;
}

const map = JSON.parse(fs.readFileSync(new URL('../public/models/boneMap.json', import.meta.url), 'utf8'));

// Berkas nyata harus valid
const real = validateBoneMap(map);
assert.deepEqual(real, [], `boneMap.json tidak valid:\n- ${real.join('\n- ')}`);
assert.equal(map.landmarkCount, 21);

// Nilai pemetaan persis sesuai spesifikasi
const SPEC = {
  radius_ulna: [0, null],
  thumb_trapez: [0, 1], thumb_meta: [1, 2], thumb_prox: [2, 3], thumb_dist: [3, 4],
  index_meta: [0, 5], index_prox: [5, 6], index_midd: [6, 7], index_dist: [7, 8],
  midd_meta: [0, 9], midd_prox: [9, 10], midd_midd: [10, 11], midd_dist: [11, 12],
  ring_meta: [0, 13], ring_prox: [13, 14], ring_midd: [14, 15], ring_dist: [15, 16],
  pinky_meta: [0, 17], pinky_prox: [17, 18], pinky_midd: [18, 19], pinky_dist: [19, 20]
};
for (const b of map.bones) assert.deepEqual([b.from, b.to], SPEC[b.joint], `pemetaan ${b.joint} berbeda dari spesifikasi`);
assert.equal(Object.keys(SPEC).length, 21);

// Validator harus benar-benar menolak data rusak (uji negatif)
const clone = () => JSON.parse(JSON.stringify(map));
const bad = (fn, pattern) => {
  const m = clone(); fn(m);
  const errs = validateBoneMap(m);
  assert.ok(errs.some(e => pattern.test(e)), `validator tidak menolak: ${pattern} (galat: ${errs.join(' | ') || 'tidak ada'})`);
};
bad(m => m.bones.pop(), /jumlah entri|hilang/);
bad(m => { m.bones[1].joint = m.bones[2].joint; }, /ganda/);
bad(m => { m.bones[1].joint = 'pinky_meta_x'; }, /tidak dikenal|hilang/);
bad(m => { m.bones.find(b => b.joint === 'index_prox').from = 6; }, /index_prox|rantai index/);
bad(m => { m.bones.find(b => b.joint === 'ring_dist').to = 20; }, /ring_dist|rantai ring/);
bad(m => { m.bones.find(b => b.joint === 'thumb_dist').to = 3; }, /thumb_dist|landmark 4|rantai thumb/);
bad(m => { m.bones.find(b => b.joint === 'pinky_dist').to = 21; }, /pinky_dist/);
bad(m => { m.bones.find(b => b.joint === 'midd_midd').segment = 3; }, /midd_midd/);
bad(m => { m.bones.find(b => b.joint === 'radius_ulna').to = 5; }, /radius_ulna/);
bad(m => { // landmark 12 hilang dari cakupan
  m.bones.find(b => b.joint === 'midd_dist').to = 11; m.bones.find(b => b.joint === 'midd_dist').from = 10;
}, /landmark 12|midd_dist|rantai middle/);

// Landmark berulang sebagai sambungan diperbolehkan: landmark 0 muncul di banyak tulang dan tetap valid
const zeroUse = map.bones.filter(b => b.from === 0 || b.to === 0).length;
assert.ok(zeroUse > 1);

console.log(`bonemap.test: OK (21 joint, landmark 0-20 tercakup, landmark 0 dipakai ${zeroUse} tulang, ${Object.keys(CHAINS).length} rantai jari)`);
