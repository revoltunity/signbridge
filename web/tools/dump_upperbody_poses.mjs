// Dumps skinned vertices of the upper-body GLB for several poses (used by render_upperbody.py).
import fs from 'node:fs';
import * as THREE from 'three';
import { loadUpperBody, resetPose, skinned, rotateWorld, rotateLocal, boneDir, wquat } from '../tests/helpers/ubTools.mjs';
const ub = await loadUpperBody();
const B = n => ub.bones.get(n), V = (x, y, z) => new THREE.Vector3(x, y, z);
function aim(name, dir) {
  const bn = B(name), q = new THREE.Quaternion().setFromUnitVectors(boneDir(bn), dir.clone().normalize());
  const pq = bn.parent.getWorldQuaternion(new THREE.Quaternion());
  bn.quaternion.copy(pq.clone().invert().multiply(q).multiply(pq).multiply(bn.quaternion)); bn.updateWorldMatrix(false, true);
}
const curl = (s, f, a) => [1, 2, 3].forEach(i => rotateLocal(B(`${f}_${i}_${s}`), V(0, 0, -1), a[i - 1]));
const poses = {
  'T-pose': () => {},
  'Siap (lengan turun)': () => { for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1; aim(`upper_arm_${s}`, V(0.25 * sx, -0.95, 0.15)); aim(`forearm_${s}`, V(0.12 * sx, -0.55, 0.82)); aim(`hand_${s}`, V(0.1 * sx, -0.3, 0.95)); } },
  'Tangan terbuka di depan dada': () => { for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1; aim(`upper_arm_${s}`, V(0.35 * sx, -0.8, 0.45)); aim(`forearm_${s}`, V(0.1 * sx, 0.25, 0.97)); aim(`hand_${s}`, V(-0.05 * sx, 0.75, 0.65)); for (const f of ['index', 'middle', 'ring', 'pinky']) rotateWorld(B(`${f}_1_${s}`), V(0, 0, 1), 0); } },
  'Kiri: kepal, Kanan: menunjuk': () => {
    aim('upper_arm_L', V(0.3, -0.85, 0.4)); aim('forearm_L', V(0.05, 0.4, 0.92)); aim('hand_L', V(0, 0.4, 0.9));
    for (const f of ['index', 'middle', 'ring', 'pinky']) curl('L', f, [80, 95, 65]); curl('L', 'thumb', [25, 45, 50]);
    aim('upper_arm_R', V(-0.25, -0.5, 0.8)); aim('forearm_R', V(-0.05, 0.1, 1)); aim('hand_R', V(0, 0.1, 1));
    for (const f of ['middle', 'ring', 'pinky']) curl('R', f, [80, 95, 65]); curl('R', 'thumb', [25, 45, 50]);
  },
  'Salam: tangan kanan terangkat': () => { aim('upper_arm_R', V(-0.9, 0.35, 0.1)); aim('forearm_R', V(-0.2, 1, 0.1)); aim('hand_R', V(-0.1, 1, 0.1));
    for (const s of ['L']) { aim('upper_arm_L', V(0.2, -1, 0.1)); } },
  'Jari terbuka lebar (kiri) + 3 jari (kanan)': () => {
    for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1; aim(`upper_arm_${s}`, V(0.35 * sx, -0.8, 0.45)); aim(`forearm_${s}`, V(0.1 * sx, 0.25, 0.97)); aim(`hand_${s}`, V(-0.1 * sx, 0.95, 0.3)); }
    // spread fingers of L in the palm plane (rotate about the palm normal)
    const palmN = V(0, 0, 1).applyQuaternion(wquat(B('hand_L'))); // bone Z = forward reference
    [['index', 18], ['middle', 5], ['ring', -8], ['pinky', -22]].forEach(([f, a]) => rotateWorld(B(`${f}_1_L`), V(0, 0, 1).applyQuaternion(wquat(B('hand_L'))).multiplyScalar(0).add(V(0, 0, 1)), a));
    for (const f of ['index', 'middle', 'ring']) curl('R', f, [10, 10, 10]); curl('R', 'pinky', [85, 95, 60]); curl('R', 'thumb', [30, 40, 50]);
  },
  'Pergelangan diputar 90 derajat': () => { aim('upper_arm_L', V(0.2, -0.6, 0.8)); aim('forearm_L', V(0.05, 0.1, 1)); aim('hand_L', V(0, 0.1, 1)); rotateLocal(B('hand_L'), V(0, 1, 0), 90);
    aim('upper_arm_R', V(-0.2, -0.6, 0.8)); aim('forearm_R', V(-0.05, 0.1, 1)); aim('hand_R', V(0, 0.1, 1)); rotateLocal(B('hand_R'), V(0, 1, 0), -90); },
};
const wp = n => B(n).getWorldPosition(new THREE.Vector3()).toArray().map(x => +x.toFixed(4));
const out = [];
for (const [name, fn] of Object.entries(poses)) { resetPose(ub); fn(); out.push({ name, v: Array.from(skinned(ub), x => +x.toFixed(4)), hands: { L: wp('hand_L'), R: wp('hand_R') } }); }
fs.writeFileSync('/tmp/ub.json', JSON.stringify({ idx: Array.from(ub.mesh.geometry.index.array), poses: out }));
console.log('dumped', out.length);
