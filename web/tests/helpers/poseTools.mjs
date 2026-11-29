import * as THREE from 'three';
import { loadRig } from './loadRig.mjs';
import { buildRigData } from '../../src/lib/handAvatarRig.js';

export const deg = r => r * 180 / Math.PI;
export const rad = d => d * Math.PI / 180;
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export const angleBetween = (a, b) => deg(Math.acos(Math.min(1, Math.max(-1, a.dot(b)))));
export const quatAngle = (a, b) => deg(2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))));

export async function makeRig() {
  const { scene, boneMap, gltf } = await loadRig();
  const rig = buildRigData(scene, boneMap);
  return { scene, boneMap, gltf, rig };
}

export function resetToRest(rig) {
  rig.root.quaternion.copy(rig.rootRestLocal);
  for (const s of rig.segments) s.bone.quaternion.copy(s.restLocalQ);
  rig.root.updateWorldMatrix(true, true);
}

export function applyLocals(rig, local) {
  rig.root.quaternion.copy(local.get(rig.root.name));
  for (const s of rig.segments) s.bone.quaternion.copy(local.get(s.joint));
  rig.root.parent?.updateMatrixWorld(true);
  rig.root.updateWorldMatrix(true, true);
}

/** Landmark positions (21) from the CURRENT bone pose; tips extend the distal bone by 80% of its parent length. */
export function landmarksFromRig(rig) {
  const wp = n => rig.bones.get(n).getWorldPosition(new THREE.Vector3());
  const P = new Array(21);
  P[0] = wp('index_meta');
  const chains = {
    1: ['thumb_meta', 'thumb_prox', 'thumb_dist'], 5: ['index_prox', 'index_midd', 'index_dist'],
    9: ['midd_prox', 'midd_midd', 'midd_dist'], 13: ['ring_prox', 'ring_midd', 'ring_dist'],
    17: ['pinky_prox', 'pinky_midd', 'pinky_dist'],
  };
  for (const [k0, names] of Object.entries(chains)) {
    const k = Number(k0);
    names.forEach((n, i) => { P[k + i] = wp(n); });
    const seg = rig.byName.get(names[2]);
    const len = P[k + 2].distanceTo(P[k + 1]) * 0.8;
    const dir = seg.dLocal.clone().applyQuaternion(seg.bone.getWorldQuaternion(new THREE.Quaternion()));
    P[k + 3] = P[k + 2].clone().addScaledVector(dir, len);
  }
  return P;
}

/** Pose the rig with anatomical DOFs only (flexion about palm-lateral axis, abduction about palm normal). */
export function applyAnatomicalPose(rig, spec) {
  resetToRest(rig);
  const lat = rig.restPalm.x, nor = rig.restPalm.z;
  const palmar = nor.clone().negate(); // z is dorsal for the right-hand avatar
  for (const s of rig.segments) {
    const d = spec[s.joint];
    if (!d) continue;
    // true hinge axes are perpendicular to the bone: project the palm axes onto the plane normal to the bone
    const orth = v => v.clone().addScaledVector(s.restDirWorld, -v.dot(s.restDirWorld)).normalize();
    const aL = orth(lat).applyQuaternion(s.restWorldQ.clone().invert());
    const aN = orth(nor).applyQuaternion(s.restWorldQ.clone().invert());
    // sign so that positive flexion moves the bone toward the palmar side
    const probe = new THREE.Quaternion().setFromAxisAngle(aL, 0.1);
    const moved = s.dLocal.clone().applyQuaternion(probe).applyQuaternion(s.restWorldQ);
    const sign = moved.dot(palmar) - s.restDirWorld.dot(palmar) > 0 ? 1 : -1;
    const q = s.restLocalQ.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(aL, sign * rad(d.flex || 0)))
      .multiply(new THREE.Quaternion().setFromAxisAngle(aN, rad(d.abd || 0)));
    s.bone.quaternion.copy(q);
  }
  rig.root.updateWorldMatrix(true, true);
}

const FINGERS = [['index', 'index'], ['midd', 'middle'], ['ring', 'ring'], ['pinky', 'pinky']];
export function fingerSpec({ mcp = 0, pip = 0, dip = 0, abd = 0, only = null } = {}) {
  const spec = {};
  for (const [p, name] of FINGERS) {
    if (only && !only.includes(name)) continue;
    spec[`${p}_prox`] = { flex: mcp, abd };
    spec[`${p}_midd`] = { flex: pip };
    spec[`${p}_dist`] = { flex: dip };
  }
  return spec;
}

export function randomSpec(r) {
  const spec = {};
  for (const [p] of FINGERS) {
    const curl = r();
    spec[`${p}_prox`] = { flex: -8 + curl * 90 + (r() - 0.5) * 20, abd: (r() - 0.5) * 30 };
    spec[`${p}_midd`] = { flex: Math.max(0, curl * 105 + (r() - 0.5) * 30) };
    spec[`${p}_dist`] = { flex: Math.max(0, curl * 70 + (r() - 0.5) * 30) };
  }
  spec.thumb_meta = { flex: r() * 45, abd: (r() - 0.3) * 50 };
  spec.thumb_prox = { flex: r() * 55, abd: (r() - 0.5) * 12 };
  spec.thumb_dist = { flex: r() * 65 };
  return spec;
}

export function randomQuaternion(r) {
  const u1 = r(), u2 = r(), u3 = r();
  return new THREE.Quaternion(
    Math.sqrt(1 - u1) * Math.sin(2 * Math.PI * u2), Math.sqrt(1 - u1) * Math.cos(2 * Math.PI * u2),
    Math.sqrt(u1) * Math.sin(2 * Math.PI * u3), Math.sqrt(u1) * Math.cos(2 * Math.PI * u3),
  ).normalize();
}

export const toMediaPipe = P => P.map(p => ({ x: p.x, y: -p.y, z: -p.z })); // inverse of landmarksToAvatarSpace
