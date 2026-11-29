// Render check for the 25 data-derived signs: solves both hands with the real GLB and dumps skinned vertices.
import fs from 'node:fs';
import * as THREE from 'three';
import { makeRig, applyLocals } from '../tests/helpers/poseTools.mjs';
import { solveHandPose, updatePalmPivot, mirrorPoints } from '../src/lib/handAvatarRig.js';

const data = JSON.parse(fs.readFileSync('public/models/sign_poses.json', 'utf8'));
const A = await makeRig(), B = await makeRig();   // A: left hand (GLB chirality), B: right hand (mirrored copy)
const meshesOf = r => ['Hand', 'Nails'].map(n => r.scene.getObjectByName(n));
const indices = meshesOf(A).map(m => Array.from(m.geometry.index.array));
const LM = Math.hypot(...A.rig.restPalm.y.toArray()) * A.rig.restPalmCenter.distanceTo(A.rig.restWrist) * 2; // ~ palm length scale
const wristToMid = A.rig.bones.get('midd_prox').getWorldPosition(new THREE.Vector3()).distanceTo(A.rig.restWrist);

function placeAndSnapshot(R, mirror, target) {
  const { rig, scene } = R;
  const holder = new THREE.Group(); const par = rig.root.parent; scene.add(holder); holder.add(par);
  holder.scale.x = mirror ? -1 : 1;
  updatePalmPivot(rig, holder, target);
  scene.updateMatrixWorld(true);
  const out = [];
  for (const m of meshesOf(R)) {
    m.skeleton.update();
    const pos = m.geometry.attributes.position, v = new THREE.Vector3(), a = [];
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); m.applyBoneTransform(i, v); m.localToWorld(v); a.push(+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)); }
    out.push(a);
  }
  holder.remove(par); scene.add(par); scene.remove(holder);
  return out;
}
const results = [];
for (const [word, entry] of Object.entries(data.words)) {
  const snap = { name: word, meshes: [[], []], parts: [] };
  const verts = [[], []];
  for (const h of entry.hands) {
    const pts = h.points.map(p => new THREE.Vector3(...p));
    const mirror = h.side === 'right';
    const R = mirror ? B : A;
    const solved = solveHandPose(R.rig, mirror ? mirrorPoints(pts) : pts, new THREE.Quaternion());
    applyLocals(R.rig, solved.local);
    const center = [0, 5, 9, 13, 17].reduce((s, i) => s.add(pts[i]), new THREE.Vector3()).multiplyScalar(0.2);
    const target = new THREE.Vector3(h.wrist[0] + center.x, h.wrist[1] + center.y, 0).multiplyScalar(wristToMid);
    const out = placeAndSnapshot(R, mirror, target);
    out.forEach((a, k) => verts[k].push(...a));
  }
  results.push({ new: { name: word, meshes: verts }, hands: entry.hands.map(h => h.side) });
}
// two meshes x hands: indices must be offset per hand => rebuild index lists per word
const out = results.map(r => {
  const nh = r.hands.length; const idxs = indices.map((ix, k) => { const per = r.new.meshes[k].length / 3 / nh; const o = []; for (let j = 0; j < nh; j++) for (const t of ix) o.push(t + j * per); return o; });
  return { new: r.new, idx: idxs, hands: r.hands };
});
fs.writeFileSync('/tmp/words.json', JSON.stringify(out));
console.log('dumped', out.length);
