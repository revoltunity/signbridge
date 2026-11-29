import * as THREE from 'three';

const EPSILON = 1e-8;

function asVector3(value, label) {
  if (value?.isVector3) return value.clone();
  if (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)) {
    return new THREE.Vector3(...value);
  }
  if (value && [value.x, value.y, value.z].every(Number.isFinite)) {
    return new THREE.Vector3(value.x, value.y, value.z);
  }
  throw new TypeError(`${label} harus berupa Vector3 atau tiga angka finite`);
}

/**
 * Build a right-handed palm frame from wrist, index MCP, middle MCP, pinky MCP.
 * x follows pinky -> index; y follows wrist -> middle; z = x cross y.
 */
export function createPalmBasis(wrist, indexMcp, middleMcp, pinkyMcp) {
  const w = asVector3(wrist, 'wrist');
  const i = asVector3(indexMcp, 'indexMcp');
  const m = asVector3(middleMcp, 'middleMcp');
  const p = asVector3(pinkyMcp, 'pinkyMcp');

  const x = i.sub(p);
  if (x.lengthSq() < EPSILON) return null;
  x.normalize();

  const y = m.sub(w);
  y.addScaledVector(x, -y.dot(x));
  if (y.lengthSq() < EPSILON) return null;
  y.normalize();

  const z = new THREE.Vector3().crossVectors(x, y);
  if (z.lengthSq() < EPSILON) return null;
  z.normalize();
  y.crossVectors(z, x).normalize();

  const matrix = new THREE.Matrix4().makeBasis(x, y, z);
  return {
    quaternion: new THREE.Quaternion().setFromRotationMatrix(matrix).normalize(),
    x, y, z,
  };
}

/** World-space rotation that maps the GLB rest palm frame onto the live MP palm frame. */
export function computePalmAlignmentDelta(mediaPipeBasis, glbRestBasis) {
  if (!mediaPipeBasis?.isQuaternion || !glbRestBasis?.isQuaternion) {
    throw new TypeError('Kedua basis telapak harus berupa THREE.Quaternion');
  }
  return mediaPipeBasis.clone().multiply(glbRestBasis.clone().invert()).normalize();
}

/** Desired local quaternion for a bone whose parent may already be animated. */
export function computeTargetBoneQuaternion(
  restQuaternion,
  restDirectionInParent,
  targetDirectionInWorld,
  parentWorldQuaternion,
) {
  const restQ = asQuaternion(restQuaternion, 'restQuaternion');
  const restDir = asVector3(restDirectionInParent, 'restDirectionInParent').normalize();
  const targetWorld = asVector3(targetDirectionInWorld, 'targetDirectionInWorld');
  if (targetWorld.lengthSq() < EPSILON) return restQ;

  const parentQ = asQuaternion(parentWorldQuaternion, 'parentWorldQuaternion');
  const targetParent = targetWorld.normalize().applyQuaternion(parentQ.invert()).normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(restDir, targetParent);
  return delta.multiply(restQ).normalize();
}

function asQuaternion(value, label) {
  if (value?.isQuaternion) return value.clone();
  if (Array.isArray(value) && value.length === 4 && value.every(Number.isFinite)) {
    return new THREE.Quaternion(...value).normalize();
  }
  throw new TypeError(`${label} harus berupa Quaternion atau empat angka finite`);
}

/** Convert a desired world quaternion into the local frame of its parent. */
export function worldToParentLocalQuaternion(worldQuaternion, parentWorldQuaternion) {
  return asQuaternion(parentWorldQuaternion, 'parentWorldQuaternion')
    .invert()
    .multiply(asQuaternion(worldQuaternion, 'worldQuaternion'))
    .normalize();
}
