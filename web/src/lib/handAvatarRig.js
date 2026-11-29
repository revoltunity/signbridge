import * as THREE from 'three';
import { createPalmBasis } from './liveRetarget.js';
import { deriveTerminalDirectionFromNails } from './rigCalibration.js';

/**
 * MediaPipe worldLandmarks -> anatomical GLB skeleton.
 *
 * Coordinate contract (every function below uses it):
 *  - "avatar space" is the Three.js world: +x right, +y up, +z toward the viewer.
 *  - MediaPipe world coords are x right, y DOWN, z AWAY from the camera, so the
 *    conversion is the proper rotation (x, y, z) -> (x, -y, -z)  (180 deg about X).
 *  - The solver rotates the avatar root so that its palm frame equals the live palm
 *    frame. After that the avatar world frame IS the live frame, so landmark segment
 *    directions are used directly as world-space targets (no second alignment rotation).
 */

const EPS = 1e-8;
export const LM = { WRIST: 0, INDEX_MCP: 5, MIDDLE_MCP: 9, PINKY_MCP: 17 };

const FINGER_LANDMARKS = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

// Anatomical safety limits (degrees). Phalanges: max angle between a bone and its
// parent bone. Metacarpals: max deviation from their rest direction inside the palm.
const BEND_LIMIT_DEG = {
  index: [null, 100, 120, 95], middle: [null, 100, 120, 95],
  ring: [null, 100, 120, 95], pinky: [null, 100, 120, 95],
  thumb: [null, 75, 85, 95],
};
const META_CONE_DEG = 28;

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** MediaPipe landmark list [{x,y,z}] -> Vector3[21] in avatar space (or null if invalid). */
export function landmarksToAvatarSpace(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return null;
  const out = new Array(21);
  for (let i = 0; i < 21; i++) {
    const p = landmarks[i];
    if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
    out[i] = new THREE.Vector3(p.x, -p.y, -p.z);
  }
  return out;
}

/** Selfie-style display: x -> -x (a reflection, so hand shape chirality flips). */
export function mirrorPoints(points) {
  return points.map(p => new THREE.Vector3(-p.x, p.y, p.z));
}

/** Reflect across the palm's own sagittal plane (plane through the wrist, normal = index-pinky axis).
 * Finger directions and palm normal are preserved; only the thumb side swaps. Turns a left-hand
 * shape into a right-hand shape (or vice versa). */
export function reflectAcrossPalm(points) {
  const wrist = points[LM.WRIST];
  const lateral = points[LM.INDEX_MCP].clone().sub(points[LM.PINKY_MCP]);
  if (lateral.lengthSq() < EPS) return points.map(p => p.clone());
  lateral.normalize();
  return points.map(p => {
    const rel = p.clone().sub(wrist);
    return rel.addScaledVector(lateral, -2 * rel.dot(lateral)).add(wrist);
  });
}

/**
 * Evidence about the hand's chirality from finger flexion alone (independent of the label).
 * Palm basis z = x cross y (x: pinky->index, y: wrist->middle). For a RIGHT-hand shape the
 * fingers flex toward -z; for a LEFT-hand shape toward +z. Only strongly bent joints count.
 * Returns a score in [-1, 1]: >0 right-hand shape, <0 left-hand shape, ~0 unknown.
 * Expects points in ANY consistent right-handed frame (it uses only relative geometry).
 */
export function estimateShapeFromCurl(points) {
  const palm = createPalmBasis(points[0], points[5], points[9], points[17]);
  if (!palm) return 0;
  let sum = 0, weight = 0;
  for (const name of ['index', 'middle', 'ring', 'pinky']) {
    const [mcp, pip, dip, tip] = FINGER_LANDMARKS[name];
    const m = points[mcp].clone().sub(points[0]).normalize();
    const a = points[pip].clone().sub(points[mcp]).normalize();
    const b = points[dip].clone().sub(points[pip]).normalize();
    const c = points[tip].clone().sub(points[dip]).normalize();
    for (const [u, v] of [[m, a], [a, b], [b, c]]) {
      const angle = Math.acos(Math.min(1, Math.max(-1, u.dot(v))));
      if (angle < THREE.MathUtils.degToRad(40)) continue;
      const side = v.clone().sub(u).dot(palm.z);
      if (Math.abs(side) < 1e-6) continue;
      sum += -Math.sign(side) * angle;
      weight += angle;
    }
  }
  return weight > 0 ? sum / weight * Math.min(1, weight / THREE.MathUtils.degToRad(160)) : 0;
}

/**
 * Keeps the resolved hand shape stable. MediaPipe's handedness label flickers (especially on
 * fists), so a label change needs several consecutive frames unless finger curl gives clear
 * evidence. Right-hand shape = true.
 */
export class HandShapeTracker {
  constructor({ flipFrames = 8, curlThreshold = 0.55 } = {}) {
    this.flipFrames = flipFrames;
    this.curlThreshold = curlThreshold;
    this.reset();
  }
  reset() { this.isRight = null; this.pending = 0; }
  update(labelSaysRight, curlScore = 0) {
    if (this.isRight === null) {
      this.isRight = Math.abs(curlScore) >= this.curlThreshold ? curlScore > 0 : labelSaysRight;
      return this.isRight;
    }
    if (Math.abs(curlScore) >= this.curlThreshold) {
      this.isRight = curlScore > 0; this.pending = 0; return this.isRight;
    }
    if (labelSaysRight === this.isRight) { this.pending = 0; return this.isRight; }
    this.pending += 1;
    if (this.pending >= this.flipFrames) { this.isRight = labelSaysRight; this.pending = 0; }
    return this.isRight;
  }
}

/**
 * Raw MediaPipe landmarks + label -> avatar-space points whose shape matches the avatar's hand.
 * `labelSaysRight` is the shape chirality in the frame that was fed to MediaPipe (this app feeds
 * the un-mirrored camera frame, and the reference captures show label "Right" = right-hand shape).
 */
export function prepareLivePoints(landmarks, {
  labelSaysRight, avatarIsRight = true, mirrorView = true, tracker = null,
}) {
  let points = landmarksToAvatarSpace(landmarks);
  if (!points) return null;
  if (mirrorView) points = mirrorPoints(points);
  // shape in the (possibly mirrored) avatar space
  const curl = estimateShapeFromCurl(points);
  let shapeIsRight = mirrorView ? !labelSaysRight : labelSaysRight;
  if (tracker) shapeIsRight = tracker.update(shapeIsRight, curl);
  else if (Math.abs(curl) >= 0.55) shapeIsRight = curl > 0;
  if (shapeIsRight !== avatarIsRight) points = reflectAcrossPalm(points);
  return { points, shapeIsRight, curl };
}

/** Build everything the solver needs from the loaded GLB (rest pose must be the current pose). */
export function buildRigData(scene, boneMap) {
  scene.updateMatrixWorld(true);
  const bones = new Map();
  const skinnedMeshes = [];
  scene.traverse(object => {
    if (object.isBone) bones.set(object.name, object);
    if (object.isSkinnedMesh) {
      skinnedMeshes.push(object);
      object.skeleton?.update();
      object.skeleton?.bones?.forEach(bone => bones.set(bone.name, bone));
    }
  });

  const expected = boneMap.bones.map(entry => entry.joint);
  const missing = expected.filter(name => !bones.has(name));
  const root = bones.get('radius_ulna');
  const indexMeta = bones.get('index_meta');
  const indexBase = bones.get('index_prox');
  const middleBase = bones.get('midd_prox');
  const pinkyBase = bones.get('pinky_prox');
  if (missing.length || !root || !indexMeta || !indexBase || !middleBase || !pinkyBase) {
    throw new Error(`Rig GLB tidak lengkap. Joint hilang: ${missing.join(', ') || 'basis telapak'}`);
  }

  // Landmark 0 (wrist) corresponds to where the metacarpals start (*_meta joints), not the forearm pivot.
  const restWrist = indexMeta.getWorldPosition(new THREE.Vector3());
  const restPalm = createPalmBasis(
    restWrist,
    indexBase.getWorldPosition(new THREE.Vector3()),
    middleBase.getWorldPosition(new THREE.Vector3()),
    pinkyBase.getWorldPosition(new THREE.Vector3()),
  );
  if (!restPalm) throw new Error('Basis telapak GLB tidak dapat dibentuk dari joint aktual.');

  // Rig convention check: for every non-terminal bone the child joint sits exactly on the bone's
  // local +Y axis. If that holds, the terminal bones (no child joint) use +Y too. The old Nails
  // centroid direction is tilted 5-12 deg toward the dorsal side, which makes fingertips droop.
  const nonTerminal = boneMap.bones.filter(e => e.to !== null).map(e => bones.get(e.joint))
    .map(bone => bone.children.find(o => o.isBone)).filter(Boolean);
  const yConvention = nonTerminal.length > 0 && nonTerminal.every(child => {
    const d = child.position.clone().normalize();
    return d.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-3;
  });

  const segments = [];
  const byName = new Map();
  for (const entry of boneMap.bones.filter(e => e.to !== null)) {
    const bone = bones.get(entry.joint);
    const child = bone.children.find(object => object.isBone);
    let dLocal = null;
    let directionSource = '';
    let nailDirLocal = null;
    if (child && child.position.lengthSq() > EPS) {
      dLocal = child.position.clone().normalize();
      directionSource = `child joint ${child.name}`;
    } else {
      const terminal = deriveTerminalDirectionFromNails(bone, skinnedMeshes);
      if (terminal?.directionInJointLocal) nailDirLocal = new THREE.Vector3(...terminal.directionInJointLocal).normalize();
      if (yConvention) {
        dLocal = new THREE.Vector3(0, 1, 0);
        directionSource = 'local +Y (rig convention verified on all non-terminal bones)';
      } else if (nailDirLocal) {
        dLocal = nailDirLocal.clone();
        directionSource = 'weighted Nails geometry';
      }
    }
    if (!dLocal) throw new Error(`Arah rest joint ${entry.joint} tidak tersedia pada GLB.`);

    const restWorldQ = bone.getWorldQuaternion(new THREE.Quaternion());
    const seg = {
      ...entry,
      bone,
      parentName: bone.parent?.isBone ? bone.parent.name : null,
      dLocal,
      directionSource,
      restLocalQ: bone.quaternion.clone(),
      parentRestWorldQ: bone.parent.getWorldQuaternion(new THREE.Quaternion()),
      restWorldQ,
      restDirWorld: dLocal.clone().applyQuaternion(restWorldQ).normalize(),
      role: entry.finger === 'thumb' ? (entry.segment === 0 ? 'trapez' : 'thumb') : (entry.segment === 0 ? 'meta' : 'phalanx'),
      nailDirWorld: nailDirLocal ? nailDirLocal.clone().applyQuaternion(restWorldQ).normalize() : null,
    };
    segments.push(seg);
    byName.set(seg.joint, seg);
  }

  // Chirality of the avatar: nails sit on the dorsal side. Palm basis z = x cross y is DORSAL for a
  // right-hand shape and PALMAR for a left-hand shape.
  let avatarIsRight = true;
  let chiralitySource = 'assumed right hand (no Nails mesh found)';
  const nailSegs = segments.filter(s => s.nailDirWorld && s.finger !== 'thumb');
  if (nailSegs.length) {
    const dorsal = new THREE.Vector3();
    for (const s of nailSegs) {
      const axis = s.restDirWorld;
      dorsal.add(s.nailDirWorld.clone().addScaledVector(axis, -s.nailDirWorld.dot(axis)));
    }
    avatarIsRight = dorsal.dot(restPalm.z) > 0;
    chiralitySource = 'Nails (dorsal side) vs palm basis';
  }

  // Rest landmarks from the GLB joints (tip = distal joint + distal axis), then the SAME hint rule as
  // the live solve so that feeding the rest pose back in reproduces the rest rotations exactly.
  const worldPos = name => bones.get(name).getWorldPosition(new THREE.Vector3());
  const restPoints = new Array(21);
  restPoints[0] = restWrist;
  const chainJoints = {
    thumb: ['thumb_meta', 'thumb_prox', 'thumb_dist'], index: ['index_prox', 'index_midd', 'index_dist'],
    middle: ['midd_prox', 'midd_midd', 'midd_dist'], ring: ['ring_prox', 'ring_midd', 'ring_dist'],
    pinky: ['pinky_prox', 'pinky_midd', 'pinky_dist'],
  };
  for (const [finger, names] of Object.entries(chainJoints)) {
    const k = FINGER_LANDMARKS[finger][0];
    names.forEach((n, i) => { restPoints[k + i] = worldPos(n); });
    const dist = byName.get(names[2]);
    const len = restPoints[k + 2].distanceTo(restPoints[k + 1]) * 0.8;
    restPoints[k + 3] = restPoints[k + 2].clone().addScaledVector(dist.restDirWorld, len);
  }
  const restHinges = {};
  for (const name of Object.keys(FINGER_LANDMARKS)) restHinges[name] = measuredHinge(restPoints, FINGER_LANDMARKS[name], restPalm.x, 1);
  for (const seg of segments) {
    const hint = hintFor(seg, restPalm.x, restHinges);
    const frame0 = makeFrame(seg.restDirWorld, hint, restPalm.z);
    seg.restFrameInv = frame0 ? new THREE.Quaternion().setFromRotationMatrix(frame0).invert() : null;
  }

  // Palm centre (mean of wrist + 4 MCP joints), attached to the root bone, so the hand can rotate
  // about its palm instead of about the wrist pivot and stay inside the view.
  const restPalmCenter = new THREE.Vector3()
    .add(restWrist).add(restPoints[5]).add(restPoints[9]).add(restPoints[13]).add(restPoints[17]).multiplyScalar(1 / 5);
  const palmCenterLocal = root.worldToLocal(restPalmCenter.clone());

  const byFinger = {};
  for (const seg of segments) (byFinger[seg.finger] ??= [])[seg.segment] = seg;

  return {
    bones, root, byName, byFinger, segments, restPoints, rootParentWorldQ: root.parent ? root.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion(), restPalm, restWrist, restPalmCenter, palmCenterLocal,
    rootRestWorld: root.getWorldQuaternion(new THREE.Quaternion()),
    rootRestLocal: root.quaternion.clone(),
    avatarIsRight, chiralitySource, yConvention,
    expectedCount: expected.length,
    detectedCount: expected.length - missing.length,
    meshNames: skinnedMeshes.map(mesh => mesh.name),
  };
}

/** Right-handed frame with x = f, y = hint orthogonalized against f. Falls back to a secondary hint. */
function makeFrame(f, hint, fallbackHint) {
  for (const h of [hint, fallbackHint]) {
    if (!h) continue;
    const y = h.clone().addScaledVector(f, -h.dot(f));
    if (y.lengthSq() < 1e-4) continue; // hint almost parallel to the bone
    y.normalize();
    const z = new THREE.Vector3().crossVectors(f, y);
    return new THREE.Matrix4().makeBasis(f, y, z);
  }
  return null;
}

/** Measured hinge axis (normal of the plane the finger bends in) and how trustworthy it is (0..1). */
function measuredHinge(points, idx, lateralLive, chiralSign = 1) {
  const [i0, i1, i2, i3] = idx;
  const a = points[i1].clone().sub(points[i0]);
  const b = points[i2].clone().sub(points[i1]);
  const c = points[i3].clone().sub(points[i2]);
  if (a.lengthSq() < EPS || b.lengthSq() < EPS || c.lengthSq() < EPS) return null;
  const n = new THREE.Vector3().crossVectors(a, b).add(new THREE.Vector3().crossVectors(b, c));
  const scale = a.length() * b.length() + b.length() * c.length();
  const strength = n.length() / scale; // ~ sin(bend angle)
  if (strength < 1e-4) return null;
  n.normalize(); if (chiralSign > 0) n.negate(); // palmar flexion of a GLB-chirality hand then gives +lateral: sign comes from the bend itself
  // Hyperextension (axis opposite to lateral) is not a real finger pose: ignore it instead of flipping the frame.
  if (n.dot(lateralLive) < -0.3) return null;
  return { axis: n, weight: smoothstep(0.17, 0.5, strength) };
}

/** Twist hint of a segment: palm lateral axis, pulled toward the measured finger hinge when it is bent. */
function hintFor(seg, palmX, hinges) {
  const hint = palmX.clone();
  if (seg.role === 'phalanx') {
    const hinge = hinges[seg.finger];
    if (hinge) hint.multiplyScalar(1 - hinge.weight).addScaledVector(hinge.axis, hinge.weight).normalize();
  }
  return hint;
}

/**
 * Solve the full local quaternion of every driven bone from live avatar-space landmarks.
 * Returns { local: Map<name, Quaternion>, world: Map<name, Quaternion>, palm } or null when the
 * palm frame is degenerate (caller keeps the previous pose).
 */
export function solveHandPose(rig, points, rootParentWorldQ = new THREE.Quaternion()) {
  if (!points || points.length < 21) return null;
  const livePalm = createPalmBasis(points[LM.WRIST], points[LM.INDEX_MCP], points[LM.MIDDLE_MCP], points[LM.PINKY_MCP]);
  if (!livePalm) return null;

  // World rotation that maps the GLB rest palm frame onto the live palm frame.
  const delta = livePalm.quaternion.clone().multiply(rig.restPalm.quaternion.clone().invert()).normalize();

  const local = new Map();
  const world = new Map();
  const dirs = new Map(); // live world direction of each solved segment

  const rootWorld = delta.clone().multiply(rig.rootRestWorld).normalize();
  world.set(rig.root.name, rootWorld);
  local.set(rig.root.name, rootParentWorldQ.clone().invert().multiply(rootWorld).normalize());

  const hinges = {};
  for (const name of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
    hinges[name] = measuredHinge(points, FINGER_LANDMARKS[name], livePalm.x, rig.chiralSign ?? 1);
  }

  for (const seg of rig.segments) {
    const parentWorld = world.get(seg.parentName) ?? rootWorld;

    if (seg.role === 'trapez') {
      // The thumb CMC landmark is rigid with the palm; its measurement is noise, the metacarpal moves.
      const w = parentWorld.clone().multiply(seg.restLocalQ).normalize();
      world.set(seg.joint, w);
      local.set(seg.joint, seg.restLocalQ.clone());
      dirs.set(seg.joint, seg.dLocal.clone().applyQuaternion(w).normalize());
      continue;
    }

    let f1 = points[seg.to].clone().sub(points[seg.from]);
    if (f1.lengthSq() < EPS) f1 = seg.restDirWorld.clone().applyQuaternion(delta);
    f1.normalize();

    // DIP is a hinge parallel to PIP: the distal phalanx must lie in the plane of the proximal+middle phalanges.
    // Landmark noise would otherwise push it sideways and twist the fingertip.
    if (seg.role === 'phalanx' && seg.segment === 3) {
      const chain = rig.byFinger[seg.finger];
      const dp = dirs.get(chain[1].joint), dm = dirs.get(chain[2].joint);
      if (dp && dm) {
        const h = new THREE.Vector3().crossVectors(dp, dm);
        const sinBend = h.length();
        if (sinBend > 1e-4) {
          h.divideScalar(sinBend);
          const w = smoothstep(0.12, 0.35, sinBend);
          const flat = f1.clone().addScaledVector(h, -f1.dot(h));
          if (flat.lengthSq() > 1e-6) f1 = f1.clone().lerp(flat.normalize(), w).normalize();
        }
      }
    }

    // Anatomical limits.
    const limits = BEND_LIMIT_DEG[seg.finger];
    if (seg.role === 'meta') {
      const ref = seg.restDirWorld.clone().applyQuaternion(delta);
      f1 = clampCone(ref, f1, META_CONE_DEG);
    } else if (limits?.[seg.segment] && dirs.has(seg.parentName)) {
      f1 = clampCone(dirs.get(seg.parentName), f1, limits[seg.segment]);
    }

    // Twist hint in the live frame (same rule as the rest frame).
    const hint = hintFor(seg, livePalm.x, hinges);
    const frame1 = makeFrame(f1, hint, livePalm.z);

    let w;
    if (seg.role === 'thumb') {
      // The thumb has no single hinge axis (CMC is a saddle joint, the others are oblique), so its twist
      // is inherited from the parent: keep the rest relation to the parent, then apply the minimal swing
      // that points the bone at the target. Exact for any single-axis bend perpendicular to the bone.
      const rel = parentWorld.clone().multiply(seg.parentRestWorldQ.clone().invert());
      const carried = seg.restDirWorld.clone().applyQuaternion(rel);
      w = new THREE.Quaternion().setFromUnitVectors(carried, f1).multiply(rel).multiply(seg.restWorldQ).normalize();
    } else if (frame1 && seg.restFrameInv) {
      const q1 = new THREE.Quaternion().setFromRotationMatrix(frame1);
      w = q1.multiply(seg.restFrameInv).multiply(seg.restWorldQ).normalize();
    } else {
      w = new THREE.Quaternion().setFromUnitVectors(seg.restDirWorld, f1).multiply(seg.restWorldQ).normalize();
    }
    world.set(seg.joint, w);
    local.set(seg.joint, parentWorld.clone().invert().multiply(w).normalize());
    dirs.set(seg.joint, seg.dLocal.clone().applyQuaternion(w).normalize());
  }
  return { local, world, palm: livePalm, delta };
}

/** Move `v` so that it stays within `maxDeg` of `ref` (both unit vectors). */
export function clampCone(ref, v, maxDeg) {
  const max = THREE.MathUtils.degToRad(maxDeg);
  const angle = Math.acos(Math.min(1, Math.max(-1, ref.dot(v))));
  if (angle <= max || angle < 1e-6) return v;
  const axis = new THREE.Vector3().crossVectors(ref, v);
  if (axis.lengthSq() < 1e-12) return v;
  axis.normalize();
  return ref.clone().applyAxisAngle(axis, max).normalize();
}

/** Rest pose as local quaternions (used when no hand is visible). */
export function restPose(rig) {
  const local = new Map([[rig.root.name, rig.rootRestLocal.clone()]]);
  for (const seg of rig.segments) local.set(seg.joint, seg.restLocalQ.clone());
  return local;
}

/**
 * Translation that keeps the palm centre at its rest position after the root has been rotated.
 * `holder` is the Object3D that contains the GLB scene (its position is overwritten).
 */
export function updatePalmPivot(rig, holder, target = rig.restPalmCenter) {
  holder.position.set(0, 0, 0);
  holder.updateWorldMatrix(true, false);
  rig.root.updateWorldMatrix(true, false);
  const now = rig.palmCenterLocal.clone().applyMatrix4(rig.root.matrixWorld);
  holder.position.copy(target).sub(now);
  return holder.position;
}

/**
 * Rig description of ONE hand of a full-body avatar (bones named like upperbody_boneMap.json), so that the same,
 * validated solveHandPose() drives it. `chiralSign` = +1 for a hand with the chirality of the original hand GLB
 * (physically a LEFT hand: palm down, thumb forward in T-pose), -1 for its mirror (right hand).
 *
 * Differences from buildRigData(): the palm bone (hand_*) is the root, thumb_1 is the metacarpal driven by
 * landmarks 1->2 (swing), finger bones are *_1/_2/_3 = proximal/middle/distal (segment 1..3).
 */
export function buildHandRigFromBones({ scene, boneMap, side }) {
  scene.updateMatrixWorld(true);
  const byBone = new Map(boneMap.bones.map(b => [b.name, b]));
  const bones = new Map();
  scene.traverse(o => { if (o.isBone) bones.set(o.name, o); });
  const chain = boneMap.chains[`hand_${side}`];
  const root = bones.get(`hand_${side}`);
  if (!root || !chain) throw new Error(`Rig upper body tidak punya hand_${side}`);
  const chiralSign = side === 'L' ? 1 : -1;

  const restPoints = new Array(21);
  const headOf = n => new THREE.Vector3(...byBone.get(n).head);
  const tailOf = n => new THREE.Vector3(...byBone.get(n).tail);
  restPoints[0] = headOf(`hand_${side}`);
  for (const seg of chain.segments) {
    if (seg.bone === `hand_${side}`) continue;
    restPoints[seg.from] = headOf(seg.bone);
    restPoints[seg.to] = tailOf(seg.bone);
  }
  const restPalm = createPalmBasis(restPoints[0], restPoints[5], restPoints[9], restPoints[17]);
  if (!restPalm) throw new Error('Basis telapak rest tidak dapat dibentuk');

  const segments = [];
  const byName = new Map();
  for (const entry of chain.segments) {
    if (entry.bone === `hand_${side}`) continue;
    const bone = bones.get(entry.bone);
    const m = /^(thumb|index|middle|ring|pinky)_(\d)_/.exec(entry.bone);
    if (!bone || !m) throw new Error(`Bone ${entry.bone} tidak valid`);
    const restWorldQ = bone.getWorldQuaternion(new THREE.Quaternion());
    const seg = {
      joint: entry.bone, bone, from: entry.from, to: entry.to, finger: m[1], segment: Number(m[2]),
      parentName: bone.parent.name,
      dLocal: new THREE.Vector3(0, 1, 0),
      restLocalQ: bone.quaternion.clone(), restWorldQ,
      parentRestWorldQ: bone.parent.getWorldQuaternion(new THREE.Quaternion()),
      restDirWorld: new THREE.Vector3(0, 1, 0).applyQuaternion(restWorldQ).normalize(),
      role: m[1] === 'thumb' ? 'thumb' : 'phalanx',
    };
    segments.push(seg); byName.set(seg.joint, seg);
  }
  const byFinger = {};
  for (const seg of segments) (byFinger[seg.finger] ??= [])[seg.segment] = seg;
  const restHinges = {};
  for (const name of Object.keys(FINGER_LANDMARKS)) restHinges[name] = measuredHinge(restPoints, FINGER_LANDMARKS[name], restPalm.x, chiralSign);
  for (const seg of segments) {
    const frame0 = makeFrame(seg.restDirWorld, hintFor(seg, restPalm.x, restHinges), restPalm.z);
    seg.restFrameInv = frame0 ? new THREE.Quaternion().setFromRotationMatrix(frame0).invert() : null;
  }
  return {
    bones, root, byName, byFinger, segments, restPoints, restPalm, restWrist: restPoints[0], chiralSign,
    rootRestWorld: root.getWorldQuaternion(new THREE.Quaternion()), rootRestLocal: root.quaternion.clone(),
    rootParentWorldQ: root.parent.getWorldQuaternion(new THREE.Quaternion()),
    avatarIsRight: chiralSign > 0, side,
  };
}
