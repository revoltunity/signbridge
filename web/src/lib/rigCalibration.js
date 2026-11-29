import * as THREE from 'three';

const AXES = [
  { name: 'X', color: 0xff4040, direction: new THREE.Vector3(1, 0, 0) },
  { name: 'Y', color: 0x35c96f, direction: new THREE.Vector3(0, 1, 0) },
  { name: 'Z', color: 0x438cff, direction: new THREE.Vector3(0, 0, 1) },
];

const EPSILON = 1e-9;

function vectorArray(v) { return [v.x, v.y, v.z]; }
function quaternionArray(q) { return [q.x, q.y, q.z, q.w]; }

export function normalizeDirection(vector) {
  if (!vector || !Number.isFinite(vector.x) || !Number.isFinite(vector.y) || !Number.isFinite(vector.z)) return null;
  if (vector.lengthSq() < EPSILON) return null;
  return vector.clone().normalize();
}

/**
 * Weighted centroid direction for points already expressed in a joint's local
 * bind/rest frame. This helper does not assume any anatomical axis.
 */
export function weightedCentroidDirection(samples) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const sum = new THREE.Vector3();
  let totalWeight = 0;
  for (const sample of samples) {
    const point = sample?.point;
    const weight = sample?.weight;
    if (!Array.isArray(point) || point.length !== 3 ||
        !point.every(Number.isFinite) || !Number.isFinite(weight) || weight <= 0) continue;
    sum.add(new THREE.Vector3(...point).multiplyScalar(weight));
    totalWeight += weight;
  }
  if (totalWeight <= 0) return null;
  const direction = normalizeDirection(sum);
  return direction ? vectorArray(direction) : null;
}

/**
 * Get the rest-frame direction from a terminal joint to its nail geometry.
 * `applyBoneTransform` evaluates the current skinning; the point is then
 * converted from mesh-local -> world -> joint-local coordinates.
 */
export function deriveTerminalDirectionFromNails(bone, skinnedMeshes, minWeight = 0.5) {
  if (!bone?.isBone || !Array.isArray(skinnedMeshes)) return null;
  const candidates = skinnedMeshes.filter(mesh =>
    mesh?.isSkinnedMesh && /nail/i.test(mesh.name) &&
    mesh.geometry?.attributes?.position &&
    mesh.geometry?.attributes?.skinIndex &&
    mesh.geometry?.attributes?.skinWeight &&
    mesh.skeleton?.bones?.includes(bone)
  );
  if (!candidates.length) return null;

  const samples = [];
  for (const mesh of candidates) {
    const skinIndex = mesh.geometry.attributes.skinIndex;
    const skinWeight = mesh.geometry.attributes.skinWeight;
    const position = mesh.geometry.attributes.position;
    const boneIndex = mesh.skeleton.bones.indexOf(bone);
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      let influence = 0;
      for (let k = 0; k < 4; k++) {
        if (skinIndex.getComponent(i, k) === boneIndex) {
          influence += skinWeight.getComponent(i, k);
        }
      }
      if (influence < minWeight) continue;

      point.fromBufferAttribute(position, i);
      mesh.applyBoneTransform(i, point);
      mesh.localToWorld(point);
      bone.worldToLocal(point);
      samples.push({ point: vectorArray(point), weight: influence });
    }
  }

  const direction = weightedCentroidDirection(samples);
  if (!direction) return null;
  return {
    directionInJointLocal: direction,
    sampleCount: samples.length,
    source: 'Nails skin-weighted vertices transformed into terminal-joint local space',
  };
}

export function buildBoneParentMap(bones) {
  const set = new Set(bones);
  const result = {};
  for (const bone of bones) {
    result[bone.name] = {
      parent: bone.parent?.isBone && set.has(bone.parent) ? bone.parent.name : null,
      children: bone.children.filter(child => child.isBone && set.has(child)).map(child => child.name),
    };
  }
  return result;
}

/** Inspect actual Three.js Bone transforms after GLB load. No transforms are modified. */
export function inspectRig(scene, boneMap) {
  if (!scene?.isObject3D) throw new TypeError('scene GLB harus berupa THREE.Object3D');
  if (!boneMap || !Array.isArray(boneMap.bones)) throw new TypeError('boneMap.bones harus berupa array');
  scene.updateMatrixWorld(true);
  const bones = new Map();
  const skinnedMeshes = [];
  scene.traverse(object => {
    if (object.isBone) bones.set(object.name, object);
    if (object.isSkinnedMesh) skinnedMeshes.push(object);
  });
  // Ensure applyBoneTransform uses current world-space bone matrices.
  for (const mesh of skinnedMeshes) mesh.skeleton?.update();

  const expected = boneMap.bones.map(entry => entry.joint);
  const missing = expected.filter(name => !bones.has(name));
  const parentMap = buildBoneParentMap([...bones.values()]);

  const joints = expected.filter(name => bones.has(name)).map(name => {
    const bone = bones.get(name);
    const worldPosition = bone.getWorldPosition(new THREE.Vector3());
    const worldQuaternion = bone.getWorldQuaternion(new THREE.Quaternion());
    const localAxes = AXES.map(axis => ({
      name: axis.name,
      color: axis.color,
      directionInParentSpace: vectorArray(axis.direction.clone().applyQuaternion(bone.quaternion).normalize()),
      directionInWorldSpace: vectorArray(axis.direction.clone().applyQuaternion(worldQuaternion).normalize()),
    }));
    const childDirections = bone.children.filter(child => child.isBone).map(child => ({
      child: child.name,
      offsetInLocalParentSpace: vectorArray(child.position.clone()),
      length: child.position.length(),
      directionInLocalParentSpace: child.position.length() > EPSILON
        ? vectorArray(child.position.clone().normalize()) : null,
    }));
    return {
      name,
      parent: parentMap[name].parent,
      children: parentMap[name].children,
      localPosition: vectorArray(bone.position),
      localQuaternion: quaternionArray(bone.quaternion),
      localScale: vectorArray(bone.scale),
      worldPosition: vectorArray(worldPosition),
      worldQuaternion: quaternionArray(worldQuaternion),
      localAxes,
      childDirections,
      restPoseSource: 'GLB node TRS',
    };
  });

  const mappedSegments = boneMap.bones.map(entry => {
    const bone = bones.get(entry.joint);
    const child = bone?.children.find(object => object.isBone);
    let directionInParentSpace = null;
    let restDirectionInJointLocal = null;
    let directionSource = 'unavailable';
    let restDirectionSource = 'unavailable';
    let terminalGeometrySampleCount = 0;

    if (entry.to === null) {
      directionSource = 'root joint: no single finger-segment direction';
      restDirectionSource = 'root joint: branches into multiple finger chains';
    } else if (bone && child) {
      directionInParentSpace = child.position.length() > EPSILON
        ? vectorArray(child.position.clone().normalize()) : null;
      const childWorld = child.getWorldPosition(new THREE.Vector3());
      const childInBoneLocal = bone.worldToLocal(childWorld.clone());
      const localDirection = normalizeDirection(childInBoneLocal);
      restDirectionInJointLocal = localDirection ? vectorArray(localDirection) : null;
      directionSource = `actual child offset: ${child.name}`;
      restDirectionSource = 'child joint world position transformed into current joint local space';
    } else if (bone) {
      const terminal = deriveTerminalDirectionFromNails(bone, skinnedMeshes);
      if (terminal) {
        restDirectionInJointLocal = terminal.directionInJointLocal;
        terminalGeometrySampleCount = terminal.sampleCount;
        directionSource = terminal.source;
        restDirectionSource = terminal.source;
      } else {
        directionSource = 'no child bone endpoint; no usable weighted nail vertices';
        restDirectionSource = 'terminal direction unavailable: nail skin geometry not found';
      }
    }

    return {
      joint: entry.joint,
      finger: entry.finger,
      segment: entry.segment,
      from: entry.from,
      to: entry.to,
      directionInParentSpace,
      restDirectionInJointLocal,
      directionSource,
      restDirectionSource,
      terminalGeometrySampleCount,
    };
  });

  return {
    model: boneMap.model ?? null,
    expectedJointCount: expected.length,
    detectedJointCount: expected.filter(name => bones.has(name)).length,
    allExpectedJointsDetected: missing.length === 0 && expected.length === 21,
    missingJoints: missing,
    skinnedMeshes: skinnedMeshes.map(mesh => mesh.name),
    parentMap,
    joints,
    mappedSegments,
    mediapipeToGlb: {
      status: 'uncalibrated',
      coordinateMatrix: null,
      scale: null,
      translation: null,
      reason: 'GLB rest pose alone does not provide a paired MediaPipe landmark sample in the same physical pose. A paired reference pose and coordinate-frame definition are required.',
    },
  };
}

/** Create visible local-axis arrows attached to each actual bone. */
export function createJointAxisHelpers(bones, length = 2.2) {
  const helpers = [];
  for (const bone of bones) {
    const group = new THREE.Group();
    group.name = `LocalAxes:${bone.name}`;
    for (const axis of AXES) {
      const arrow = new THREE.ArrowHelper(axis.direction, new THREE.Vector3(0, 0, 0), length, axis.color, length * 0.18, length * 0.1);
      arrow.name = `${bone.name}:local-${axis.name}`;
      group.add(arrow);
    }
    bone.add(group);
    helpers.push(group);
  }
  return helpers;
}

export function getCalibrationStatus(report) {
  return {
    jointsComplete: report?.allExpectedJointsDetected === true,
    coordinateMappingReady: report?.mediapipeToGlb?.status === 'calibrated',
    status: report?.mediapipeToGlb?.status ?? 'not-inspected',
  };
}
