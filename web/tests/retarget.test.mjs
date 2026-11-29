import fs from 'node:fs';
import assert from 'node:assert/strict';
import {
  validateLandmarks, assertValidLandmarks, validateBoneMap, assertValidBoneMap
} from '../src/lib/schema.js';
import { retargetLandmarks, rotationBetweenVectors } from '../src/lib/retarget.js';

const boneMap = JSON.parse(fs.readFileSync(
  new URL('../public/models/boneMap.json', import.meta.url), 'utf8'
));

const landmarks = Array.from({ length: 21 }, (_, i) => ({
  x: i, y: i % 3, z: i / 10
}));

// Validasi landmark MediaPipe
assert.deepEqual(validateLandmarks(landmarks), []);
assert.equal(assertValidLandmarks(landmarks), landmarks);
assert.match(validateLandmarks(landmarks.slice(0, 20)).join(' '), /21/);
assert.match(validateLandmarks(landmarks.map((p, i) => i === 4 ? { ...p, z: NaN } : p)).join(' '), /landmark 4.z/);
assert.throws(() => assertValidLandmarks(null), /array/);

// Validasi struktur boneMap aktual dan kasus rusak
assert.deepEqual(validateBoneMap(boneMap), []);
assert.equal(assertValidBoneMap(boneMap), boneMap);
const invalidMap = structuredClone(boneMap);
invalidMap.bones[0].from = 22;
assert.match(validateBoneMap(invalidMap).join(' '), /from harus indeks/);
const duplicateMap = structuredClone(boneMap);
duplicateMap.bones[1].joint = duplicateMap.bones[2].joint;
assert.match(validateBoneMap(duplicateMap).join(' '), /joint ganda/);

// Belum boleh menebak koordinat GLB/rest direction.
assert.throws(
  () => retargetLandmarks(landmarks, boneMap, {}),
  /coordinateMatrix belum diverifikasi/
);

// Mock eksplisit: identitas hanya untuk pengujian matematis, bukan konfigurasi aset GLB.
const mockConfig = {
  coordinateMatrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  joints: Object.fromEntries(
    boneMap.bones.filter(b => b.to !== null).map(b => [b.joint, { restDirection: [1, 0, 0] }])
  )
};
const pose = retargetLandmarks(landmarks, boneMap, mockConfig);
assert.equal(pose.joints.length, 21);
assert.equal(pose.joints[0].status, 'position-only');
assert.equal(pose.joints[0].quaternion, null);
assert.ok(pose.joints.slice(1).every(j => j.status === 'ready'));
assert.equal(pose.complete, true);

// Joint tanpa konfigurasi tetap eksplisit belum siap, tidak diberi rotasi tebakan.
const partialConfig = {
  ...mockConfig,
  joints: { ...mockConfig.joints, index_prox: undefined }
};
const partialPose = retargetLandmarks(landmarks, boneMap, partialConfig);
assert.equal(partialPose.complete, false);
assert.equal(partialPose.joints.find(j => j.joint === 'index_prox').status, 'missing-rest-direction');
assert.equal(partialPose.joints.find(j => j.joint === 'index_prox').quaternion, null);

// Perhitungan rotasi mock: X menuju Y menghasilkan quaternion 90 derajat pada Z.
const q = rotationBetweenVectors([1, 0, 0], [0, 1, 0]);
assert.ok(Math.abs(q[0]) < 1e-10);
assert.ok(Math.abs(q[1]) < 1e-10);
assert.ok(Math.abs(q[2] - Math.SQRT1_2) < 1e-10);
assert.ok(Math.abs(q[3] - Math.SQRT1_2) < 1e-10);
const identity = rotationBetweenVectors([0, 1, 0], [0, 2, 0]);
assert.deepEqual(identity, [0, 0, 0, 1]);
assert.throws(() => rotationBetweenVectors([0, 0, 0], [1, 0, 0]), /vektor nol/);

console.log('retarget.test: OK (validasi landmark/boneMap, 21 joint, konfigurasi eksplisit, quaternion mock)');
