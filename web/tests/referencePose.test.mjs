import assert from 'node:assert/strict';
import {
  REFERENCE_POSE_SCHEMA_VERSION,
  normalizeReferencePoseCapture,
  validateReferencePoseCapture,
} from '../src/lib/referencePoseSchema.js';

const makePoints = scale => Array.from({ length: 21 }, (_, index) => ({
  index, x: index / 21, y: index / 42, z: (index * scale) / 100,
}));

const v2 = {
  schema_version: REFERENCE_POSE_SCHEMA_VERSION,
  captured_at: '2026-11-28T00:00:00.000Z',
  source: 'MediaPipe HandLandmarker',
  isMirrored: false,
  frame: { width: 640, height: 480 },
  hand_count: 1,
  hands: [{
    handedness: 'Right', handedness_score: 0.98,
    landmarks: makePoints(-1),
    worldLandmarks: makePoints(2),
  }],
};

assert.deepEqual(validateReferencePoseCapture(v2), { valid: true, version: 2 });
assert.equal(v2.hands[0].worldLandmarks.length, 21);
assert.equal(v2.isMirrored, false);
assert.equal(v2.hands[0].worldLandmarks[20].z, 0.4);

const badWorld = structuredClone(v2);
badWorld.hands[0].worldLandmarks.pop();
assert.equal(validateReferencePoseCapture(badWorld).valid, false, 'rejects incomplete worldLandmarks');
const missingMirror = structuredClone(v2);
delete missingMirror.isMirrored;
assert.equal(validateReferencePoseCapture(missingMirror).valid, false, 'requires explicit v2 isMirrored');
const badFrame = structuredClone(v2);
badFrame.frame.width = 0;
assert.equal(validateReferencePoseCapture(badFrame).valid, false, 'rejects invalid frame dimensions');
const badIndex = structuredClone(v2);
badIndex.hands[0].landmarks[4].index = 3;
assert.equal(validateReferencePoseCapture(badIndex).valid, false, 'rejects invalid landmark index');

// Legacy v1 remains valid and upgrades without inventing missing information.
const legacy = {
  schema_version: 1,
  captured_at: '2026-11-28T00:00:00.000Z',
  source: 'MediaPipe HandLandmarker',
  frame: { width: 640, height: 480 },
  hand_count: 1,
  hands: [{ handedness: 'Right', handedness_score: 0.98, landmarks: makePoints(-1) }],
};
assert.equal(validateReferencePoseCapture(legacy).valid, true);
const upgraded = normalizeReferencePoseCapture(legacy);
assert.equal(upgraded.schema_version, 2);
assert.equal(upgraded.isMirrored, null, 'legacy mirror state remains unknown');
assert.equal(upgraded.hands[0].worldLandmarks, null, 'legacy world landmarks remain unavailable');
assert.equal(upgraded.hands[0].landmarks.length, 21);
console.log('referencePose.test: OK');
