import fs from 'node:fs';
import * as THREE from 'three';
import { makeRig, rng, rad, applyAnatomicalPose, applyLocals, resetToRest, landmarksFromRig, toMediaPipe, fingerSpec } from '../tests/helpers/poseTools.mjs';
import { solveHandPose, prepareLivePoints, updatePalmPivot } from '../src/lib/handAvatarRig.js';
import { createPalmBasis, computePalmAlignmentDelta, computeTargetBoneQuaternion, worldToParentLocalQuaternion } from '../src/lib/liveRetarget.js';
import { deriveTerminalDirectionFromNails } from '../src/lib/rigCalibration.js';

const { rig, scene } = await makeRig();
const meshes = ['Hand', 'Nails'].map(n => scene.getObjectByName(n));
const holder = new THREE.Group(); const rigParent = rig.root.parent; holder.add(rigParent); scene.add(holder);

function snapshot(name) {
  scene.updateMatrixWorld(true);
  const out = { name, meshes: [] };
  for (const m of meshes) {
    m.skeleton.update();
    const pos = m.geometry.attributes.position, v = new THREE.Vector3(), a = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); m.applyBoneTransform(i, v); m.localToWorld(v); a.set([v.x, v.y, v.z], i * 3); }
    out.meshes.push(Array.from(a, x => +x.toFixed(3)));
  }
  return out;
}
const indices = meshes.map(m => Array.from(m.geometry.index.array));
const results = [];

// ---- NEW solver, driven through the real raw-MediaPipe path
function runNew(name, rawLandmarks, label = 'Right', mirrorView = false) {
  const prep = prepareLivePoints(rawLandmarks, { labelSaysRight: label !== 'Left', mirrorView });
  const out = solveHandPose(rig, prep.points, new THREE.Quaternion());
  applyLocals(rig, out.local); updatePalmPivot(rig, holder);
  return snapshot(name);
}
// ---- OLD solver (verbatim logic from the previous SignAvatar.jsx, alpha = 1)
function runOld(name, rawLandmarks) {
  resetToRest(rig); holder.position.set(0,0,0); scene.updateMatrixWorld(true);
  const root = rig.root, bones = rig.bones;
  const restPalm = createPalmBasis(root.getWorldPosition(new THREE.Vector3()), bones.get('index_prox').getWorldPosition(new THREE.Vector3()), bones.get('midd_prox').getWorldPosition(new THREE.Vector3()), bones.get('pinky_prox').getWorldPosition(new THREE.Vector3()));
  const rootRestWorld = root.getWorldQuaternion(new THREE.Quaternion());
  const rootParentWorld = root.parent.getWorldQuaternion(new THREE.Quaternion());
  const nailMeshes = meshes;
  const segs = rig.segments.map(s => {
    const child = s.bone.children.find(o => o.isBone);
    let d = child && child.position.lengthSq() > 1e-8 ? child.position.clone().normalize() : new THREE.Vector3(...deriveTerminalDirectionFromNails(s.bone, nailMeshes).directionInJointLocal);
    return { ...s, restQ: s.bone.quaternion.clone(), restDirParent: d.applyQuaternion(s.bone.quaternion).normalize() };
  });
  const pts = rawLandmarks.map(p => new THREE.Vector3(p.x, p.y, p.z)); // raw MediaPipe, no axis conversion
  const live = createPalmBasis(pts[0], pts[5], pts[9], pts[17]);
  const delta = computePalmAlignmentDelta(live.quaternion, restPalm.quaternion);
  root.quaternion.copy(worldToParentLocalQuaternion(delta.clone().multiply(rootRestWorld), rootParentWorld));
  root.updateWorldMatrix(true, false);
  for (const s of segs) {
    const dir = pts[s.to].clone().sub(pts[s.from]);
    const pq = s.bone.parent.getWorldQuaternion(new THREE.Quaternion());
    dir.normalize().applyQuaternion(delta); // <-- the double rotation
    s.bone.quaternion.copy(computeTargetBoneQuaternion(s.restQ, s.restDirParent, dir, pq));
    s.bone.updateWorldMatrix(false, false);
  }
  return snapshot(name);
}

const r = rng(2);
function raw(spec, rotQ) {
  applyAnatomicalPose(rig, spec);
  const P = landmarksFromRig(rig);
  return toMediaPipe(P.map(p => p.clone().applyQuaternion(rotQ)));
}
const Q = (ax, ay, az, deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(ax, ay, az).normalize(), rad(deg));
const I = new THREE.Quaternion();
const point = { ...fingerSpec({ mcp: 88, pip: 105, dip: 70, only: ['middle', 'ring', 'pinky'] }), thumb_meta: { flex: 35 }, thumb_prox: { flex: 50 } };
const thumbOut = { thumb_meta: { abd: -25, flex: 5 } }, thumbAcross = { thumb_meta: { flex: 40, abd: 25 }, thumb_prox: { flex: 45 }, thumb_dist: { flex: 40 }, ...fingerSpec({ mcp: 20, pip: 15 }) };
const cases = [
  ['Telapak terbuka (menghadap kamera)', fingerSpec({}), I],
  ['Mengepal', { ...fingerSpec({ mcp: 85, pip: 100, dip: 65 }), thumb_meta: { flex: 30, abd: 15 }, thumb_prox: { flex: 40 } }, I],
  ['Menunjuk (telunjuk)', point, I],
  ['Ibu jari ke samping', thumbOut, I],
  ['Ibu jari melintang telapak', thumbAcross, I],
  ['Jari setengah menutup', fingerSpec({ mcp: 40, pip: 55, dip: 25 }), I],
  ['Punggung tangan menghadap kamera', fingerSpec({ mcp: 40, pip: 55, dip: 25 }), Q(0, 1, 0, 180)],
  ['Dilihat dari samping (90°)', fingerSpec({ mcp: 60, pip: 80, dip: 40 }), Q(0, 1, 0, 90)],
  ['Dimiringkan 55° + menunjuk', point, Q(0, 0, 1, -55)],
  ['Telapak menghadap atas', fingerSpec({ mcp: 30, pip: 40, dip: 20 }), Q(1, 0, 0, 80)],
  ['Gabungan rotasi acak', fingerSpec({ mcp: 55, pip: 70, dip: 35 }), Q(0.4, 0.8, 0.3, 140)],
  ['Rotasi acak + ibu jari', thumbAcross, Q(-0.7, 0.2, 0.6, 110)],
];
for (const [name, spec, q] of cases) { const lm = raw(spec, q); results.push({ new: runNew(name, lm), old: runOld(name, lm) }); }
// real MediaPipe captures
const caps = JSON.parse(fs.readFileSync('tests/fixtures/reference-poses.json', 'utf8')).captures;
caps.forEach((c, i) => { const h = c.hands[0]; results.push({ new: runNew(`Capture nyata #${i + 1}`, h.worldLandmarks, h.handedness), old: runOld(`Capture nyata #${i + 1}`, h.worldLandmarks) }); });
fs.writeFileSync('/tmp/poses.json', JSON.stringify({ indices, results }));
console.log('dumped', results.length);
