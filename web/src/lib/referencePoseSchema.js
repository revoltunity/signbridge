/** Reference-pose capture JSON schema helpers. */
export const REFERENCE_POSE_SCHEMA_VERSION = 2;
export const LEGACY_REFERENCE_POSE_SCHEMA_VERSION = 1;

const finite = value => typeof value === 'number' && Number.isFinite(value);

function validatePoints(points, label, optional = false) {
  if (points == null && optional) return true;
  if (!Array.isArray(points) || points.length !== 21) return `${label} must contain exactly 21 landmarks`;
  for (let i = 0; i < 21; i += 1) {
    const point = points[i];
    if (!point || point.index !== i || !finite(point.x) || !finite(point.y) || !finite(point.z)) {
      return `${label}[${i}] must contain matching index and finite x/y/z values`;
    }
  }
  return true;
}

export function validateReferencePoseCapture(record) {
  if (!record || typeof record !== 'object') return { valid: false, error: 'Capture must be an object' };
  const version = record.schema_version;
  if (version !== 1 && version !== REFERENCE_POSE_SCHEMA_VERSION) return { valid: false, error: `Unsupported capture schema_version: ${version}` };
  if (!record.frame || !finite(record.frame.width) || !finite(record.frame.height) || record.frame.width <= 0 || record.frame.height <= 0) {
    return { valid: false, error: 'frame.width and frame.height must be positive finite numbers' };
  }
  if (!Array.isArray(record.hands) || record.hand_count !== record.hands.length) return { valid: false, error: 'hand_count must match hands.length' };
  if (version === 2 && typeof record.isMirrored !== 'boolean') return { valid: false, error: 'v2 capture requires boolean isMirrored' };
  for (let i = 0; i < record.hands.length; i += 1) {
    const hand = record.hands[i];
    if (!hand || typeof hand !== 'object') return { valid: false, error: `hands[${i}] must be an object` };
    const imageResult = validatePoints(hand.landmarks, `hands[${i}].landmarks`);
    if (imageResult !== true) return { valid: false, error: imageResult };
    if (version === 2) {
      const worldResult = validatePoints(hand.worldLandmarks, `hands[${i}].worldLandmarks`);
      if (worldResult !== true) return { valid: false, error: worldResult };
    }
    if (hand.handedness_score != null && !finite(hand.handedness_score)) return { valid: false, error: `hands[${i}].handedness_score must be finite or null` };
  }
  return { valid: true, version };
}

/** Upgrade v1 in memory; absent historical measurements remain explicitly unknown. */
export function normalizeReferencePoseCapture(record) {
  const result = validateReferencePoseCapture(record);
  if (!result.valid) throw new TypeError(result.error);
  const clone = JSON.parse(JSON.stringify(record));
  if (record.schema_version === 2) return clone;
  return {
    ...clone,
    schema_version: 2,
    isMirrored: null,
    legacy_schema_version: 1,
    hands: clone.hands.map(hand => ({ ...hand, worldLandmarks: null })),
  };
}
