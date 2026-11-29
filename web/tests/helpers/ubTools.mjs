import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const UB_GLB = process.env.UB_GLB ? path.resolve(process.env.UB_GLB) : path.resolve(here, '../../public/models/signbridge_upperbody.glb');
export const UB_MAP = path.resolve(here, '../../public/models/upperbody_boneMap.json');

export async function loadUpperBody(file = UB_GLB) {
  const b = fs.readFileSync(file);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  gltf.scene.updateMatrixWorld(true);
  const bones = new Map(); let mesh = null;
  gltf.scene.traverse(o => { if (o.isBone) bones.set(o.name, o); if (o.isSkinnedMesh) mesh = o; });
  const rest = new Map([...bones].map(([n, bn]) => [n, { q: bn.quaternion.clone(), p: bn.position.clone() }]));
  return { gltf, scene: gltf.scene, bones, mesh, rest, map: JSON.parse(fs.readFileSync(UB_MAP, 'utf8')) };
}

export function resetPose(ub) {
  for (const [n, bn] of ub.bones) { bn.quaternion.copy(ub.rest.get(n).q); bn.position.copy(ub.rest.get(n).p); }
  ub.scene.updateMatrixWorld(true);
}

/** Skinned vertex positions (world) with the current pose. */
export function skinned(ub) {
  ub.scene.updateMatrixWorld(true); ub.mesh.skeleton.update();
  const pos = ub.mesh.geometry.attributes.position, out = new Float32Array(pos.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); ub.mesh.applyBoneTransform(i, v); v.applyMatrix4(ub.mesh.matrixWorld); out.set([v.x, v.y, v.z], i * 3); }
  return out;
}

export const wpos = (bn) => bn.getWorldPosition(new THREE.Vector3());
export const wquat = (bn) => bn.getWorldQuaternion(new THREE.Quaternion());

/** Local +Y of a bone is head->tail (verified by the tests); its world direction: */
export const boneDir = bn => new THREE.Vector3(0, 1, 0).applyQuaternion(wquat(bn));

/** Rotate `bone` about a WORLD axis (through its own joint) by `deg`. Children follow. */
export function rotateWorld(bone, axis, deg) {
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  const dq = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), THREE.MathUtils.degToRad(deg));
  bone.quaternion.copy(parentQ.clone().invert().multiply(dq).multiply(parentQ).multiply(bone.quaternion));
  bone.updateWorldMatrix(false, true);
}
/** Rotate `bone` about its OWN local axis. */
export function rotateLocal(bone, axis, deg) {
  bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), THREE.MathUtils.degToRad(deg)));
  bone.updateWorldMatrix(false, true);
}
