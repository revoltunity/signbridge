import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadUpperBody, resetPose, skinned, wpos, wquat, boneDir, rotateWorld, rotateLocal } from './helpers/ubTools.mjs';

const ub = await loadUpperBody();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const deg = r => r * 180 / Math.PI;
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const SIDES = ['L', 'R'];

test('hierarchy: required body parts, consistent names, root -> hips -> spine -> chest -> ...', () => {
  const required = ['root', 'hips', 'spine', 'chest', 'neck', 'head'];
  for (const s of SIDES) {
    required.push(`clavicle_${s}`, `upper_arm_${s}`, `forearm_${s}`, `hand_${s}`);
    for (let i = 1; i <= 3; i++) required.push(`thumb_${i}_${s}`, ...FINGERS.map(f => `${f}_${i}_${s}`));
  }
  for (const n of required) assert.ok(ub.bones.has(n), `bone ${n} hilang`);
  const parent = n => ub.bones.get(n).parent?.name;
  assert.equal(parent('hips'), 'root'); assert.equal(parent('spine'), 'hips'); assert.equal(parent('chest'), 'spine');
  assert.equal(parent('neck'), 'chest'); assert.equal(parent('head'), 'neck');
  for (const s of SIDES) {
    assert.equal(parent(`clavicle_${s}`), 'chest'); assert.equal(parent(`upper_arm_${s}`), `clavicle_${s}`);
    assert.equal(parent(`forearm_${s}`), `upper_arm_${s}`); assert.equal(parent(`hand_${s}`), `forearm_${s}`);
    assert.equal(parent(`thumb_1_${s}`), `hand_${s}`);
    for (const f of FINGERS) { assert.equal(parent(`${f}_1_${s}`), `hand_${s}`); assert.equal(parent(`${f}_2_${s}`), `${f}_1_${s}`); assert.equal(parent(`${f}_3_${s}`), `${f}_2_${s}`); }
  }
  // 5 independent fingers per hand: 3 deform bones each
  for (const s of SIDES) for (const f of ['thumb', ...FINGERS]) for (let i = 1; i <= 3; i++) assert.ok(ub.bones.has(`${f}_${i}_${s}`));
  assert.equal(ub.map.bones.length, ub.bones.size);
  for (const b of ub.map.bones) if (b.parent) assert.equal(ub.bones.get(b.name).parent.name, b.parent, `parent ${b.name}`);
  assert.equal(ub.bones.get('root').parent.name, 'Armature');
});

test('bone convention: local +Y points from bone head to its child (head -> tail)', () => {
  for (const b of ub.map.bones) {
    const child = [...ub.bones.values()].find(c => c.parent?.name === b.name && (ub.map.bones.find(x => x.name === c.name).head.every((v, i) => Math.abs(v - b.tail[i]) < 1e-4)));
    if (!child) continue;
    const dir = boneDir(ub.bones.get(b.name));
    const exp = wpos(child).sub(wpos(ub.bones.get(b.name))).normalize();
    assert.ok(dir.angleTo(exp) < 1e-3, `${b.name}: +Y bukan arah ke child (${deg(dir.angleTo(exp)).toFixed(3)}°)`);
  }
});

test('T-pose: arms horizontal along +/-X, palms down, thumbs forward, character faces +Z, L = +X', () => {
  resetPose(ub);
  for (const s of SIDES) {
    const sx = s === 'L' ? 1 : -1;
    for (const n of ['upper_arm', 'forearm', 'hand']) {
      const d = boneDir(ub.bones.get(`${n}_${s}`));
      assert.ok(Math.abs(d.x * sx - 1) < 1e-4 && Math.abs(d.y) < 1e-4 && Math.abs(d.z) < 1e-4, `${n}_${s} tidak horizontal: ${d.toArray()}`);
    }
    for (const f of FINGERS) for (let i = 1; i <= 3; i++) assert.ok(boneDir(ub.bones.get(`${f}_${i}_${s}`)).x * sx > 0.99);
    const t = boneDir(ub.bones.get(`thumb_2_${s}`));
    assert.ok(t.z > 0.6 && t.x * sx > 0.4, `jempol ${s} harus ke depan-luar`);
    // index finger is in front of the pinky (thumb side = front)
    assert.ok(wpos(ub.bones.get(`index_1_${s}`)).z > wpos(ub.bones.get(`pinky_1_${s}`)).z);
  }
  assert.ok(wpos(ub.bones.get('upper_arm_L')).x > 0 && wpos(ub.bones.get('upper_arm_R')).x < 0);
  const head = wpos(ub.bones.get('head')), hips = wpos(ub.bones.get('hips'));
  assert.ok(head.y > hips.y + 0.5);
});

test('left/right symmetry in rest: every _L bone mirrors its _R twin across x = 0', () => {
  resetPose(ub);
  for (const [n, bn] of ub.bones) {
    if (!n.endsWith('_L')) continue;
    const l = wpos(bn), r = wpos(ub.bones.get(n.replace('_L', '_R')));
    assert.ok(Math.abs(l.x + r.x) < 1e-5 && Math.abs(l.y - r.y) < 1e-5 && Math.abs(l.z - r.z) < 1e-5, `${n} tidak simetris`);
  }
});

test('skin: <=4 influences, weights sum to 1, valid joints, every deform bone moves some vertices, helpers move none', () => {
  const g = ub.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = ub.mesh.skeleton.bones;
  const used = new Float64Array(bones.length);
  for (let i = 0; i < si.count; i++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); sum += w; if (w > 0) { assert.ok(si.getComponent(i, k) < bones.length); used[si.getComponent(i, k)] += w; } }
    assert.ok(Math.abs(sum - 1) < 1e-4, `vertex ${i}: jumlah bobot ${sum}`);
  }
  bones.forEach((b, i) => {
    const meta = ub.map.bones.find(x => x.name === b.name);
    if (meta.deform) assert.ok(used[i] > 0.05, `bone deform ${b.name} tidak memengaruhi mesh`);
    else assert.ok(used[i] === 0, `bone non-deform ${b.name} berbobot`);
  });
  assert.ok(ub.mesh.geometry.attributes.normal && g.index);
});

test('rest skinning reproduces the bind pose exactly (no pre-deformation)', () => {
  resetPose(ub);
  const p = skinned(ub), pos = ub.mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) assert.ok(Math.abs(p[i * 3] - pos.getX(i)) + Math.abs(p[i * 3 + 1] - pos.getY(i)) + Math.abs(p[i * 3 + 2] - pos.getZ(i)) < 1e-4);
});

function maxEdgeStretch(rest, posed) {
  const idx = ub.mesh.geometry.index.array; let worst = 0;
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3];
    const d0 = Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
    const d1 = Math.hypot(posed[a * 3] - posed[b * 3], posed[a * 3 + 1] - posed[b * 3 + 1], posed[a * 3 + 2] - posed[b * 3 + 2]);
    if (d0 > 1e-5) worst = Math.max(worst, d1 / d0);
  }
  return worst;
}
const restPos = (resetPose(ub), skinned(ub));
const hasNaN = a => a.some(v => !Number.isFinite(v));

test('shoulder / elbow / wrist move the right parts, symmetrically, without NaN or extreme stretching', () => {
  for (const s of SIDES) {
    const sx = s === 'L' ? 1 : -1;
    resetPose(ub);
    const wristRest = wpos(ub.bones.get(`hand_${s}`));
    rotateWorld(ub.bones.get(`upper_arm_${s}`), V(0, 0, sx), 90);            // arm straight up
    let w = wpos(ub.bones.get(`hand_${s}`)), elbow = wpos(ub.bones.get(`forearm_${s}`));
    assert.ok(w.y > wristRest.y + 0.5 && Math.abs(w.x - elbow.x) < 1e-3, `lengan ${s} harus lurus ke atas`);
    assert.ok(!hasNaN(skinned(ub)));
    rotateWorld(ub.bones.get(`forearm_${s}`), V(0, 1, 0), -90 * sx);          // elbow: forearm toward front
    const fa = boneDir(ub.bones.get(`forearm_${s}`));
    assert.ok(Math.abs(fa.length() - 1) < 1e-6);
    const posed = skinned(ub);
    assert.ok(!hasNaN(posed));
    assert.ok(maxEdgeStretch(restPos, posed) < 3.2, `peregangan mesh ${maxEdgeStretch(restPos, posed).toFixed(2)}`);
    // wrist flexion moves the hand but not the forearm vertices at mid-forearm
    resetPose(ub);
    const midFore = new THREE.Vector3(0.60 * sx, 1.445, 0), before = skinned(ub);
    rotateLocal(ub.bones.get(`hand_${s}`), V(0, 0, 1), 45);
    const after = skinned(ub);
    let nearMoved = 0, handMoved = 0;
    for (let i = 0; i < before.length; i += 3) {
      const p = V(before[i], before[i + 1], before[i + 2]);
      const d = Math.hypot(after[i] - before[i], after[i + 1] - before[i + 1], after[i + 2] - before[i + 2]);
      if (Math.abs(p.x) > 0.5 && Math.abs(p.x) < 0.62 && d > 0.004) nearMoved++;
      if (Math.abs(p.x) > 0.84 && d > 0.03) handMoved++;
    }
    assert.equal(nearMoved, 0, 'tengah lengan bawah tidak boleh ikut bergerak saat pergelangan menekuk');
    assert.ok(handMoved > 50, 'telapak harus bergerak');
  }
});

test('wrist pronation/supination (twist about the forearm axis) is distributed, no collapsed (candy-wrapper) wrist', () => {
  for (const s of SIDES) {
    resetPose(ub);
    rotateLocal(ub.bones.get(`hand_${s}`), V(0, 1, 0), 90);
    const p = skinned(ub);
    // minimum cross-section width of the vertices in the wrist band must not collapse
    const sx = s === 'L' ? 1 : -1; let minZ = 1e9, maxZ = -1e9, minY = 1e9, maxY = -1e9;
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] * sx - 0.70) < 0.012) { minZ = Math.min(minZ, p[i + 2]); maxZ = Math.max(maxZ, p[i + 2]); minY = Math.min(minY, p[i + 1]); maxY = Math.max(maxY, p[i + 1]); }
    const area = (maxZ - minZ) * (maxY - minY);
    assert.ok(area > 0.0008, `pergelangan ${s} menciut saat berputar (luas ${area.toFixed(5)})`);
    assert.ok(maxEdgeStretch(restPos, p) < 3.5);
  }
});

test('fingers move independently: curling one finger leaves every other finger vertex untouched', () => {
  const before = (resetPose(ub), skinned(ub));
  const pos = ub.mesh.geometry.attributes.position;
  for (const s of SIDES) {
    const sx = s === 'L' ? 1 : -1;
    for (const target of ['thumb', ...FINGERS]) {
      resetPose(ub);
      const curl = target === 'thumb' ? [30, 40, 50] : [80, 95, 65];
      for (let i = 1; i <= 3; i++) rotateLocal(ub.bones.get(`${target}_${i}_${s}`), V(0, 0, -1), curl[i - 1] * (s === 'L' ? 1 : 1));
      const after = skinned(ub);
      assert.ok(!hasNaN(after));
      // finger region = vertices belonging mostly to its bones
      const si = ub.mesh.geometry.attributes.skinIndex, sw = ub.mesh.geometry.attributes.skinWeight, names = ub.mesh.skeleton.bones.map(b => b.name);
      let movedOwn = 0, movedOther = 0;
      for (let v = 0; v < pos.count; v++) {
        const d = Math.hypot(after[v * 3] - before[v * 3], after[v * 3 + 1] - before[v * 3 + 1], after[v * 3 + 2] - before[v * 3 + 2]);
        if (d < 1e-4) continue;
        let own = 0; for (let k = 0; k < 4; k++) if (names[si.getComponent(v, k)].startsWith(`${target}_`) && names[si.getComponent(v, k)].endsWith(`_${s}`)) own += sw.getComponent(v, k);
        if (own > 0) movedOwn++; else movedOther++;
      }
      assert.ok(movedOwn > 20, `${target}_${s}: jari tidak bergerak`);
      assert.equal(movedOther, 0, `${target}_${s}: ${movedOther} vertex lain ikut bergerak`);
    }
  }
});

test('fist: all five fingers of both hands curl toward the palm, fingertips end near the palm, no NaN', () => {
  for (const s of SIDES) {
    resetPose(ub);
    const palmY = wpos(ub.bones.get(`hand_${s}`)).y;
    for (const f of FINGERS) [80, 95, 65].forEach((a, i) => rotateLocal(ub.bones.get(`${f}_${i + 1}_${s}`), V(0, 0, -1), a));
    [25, 45, 50].forEach((a, i) => rotateLocal(ub.bones.get(`thumb_${i + 1}_${s}`), V(0, 0, -1), a));
    ub.scene.updateMatrixWorld(true);
    for (const f of FINGERS) {
      const tip = wpos(ub.bones.get(`${f}_end_${s}`)), mcp = wpos(ub.bones.get(`${f}_1_${s}`));
      console.log(`# ${f}_${s} tip dy=${(tip.y - palmY).toFixed(3)} dist=${tip.distanceTo(mcp).toFixed(3)}`);
      assert.ok(tip.y < palmY, `${f}_${s}: ujung jari harus berada di sisi telapak`);
      assert.ok(tip.distanceTo(mcp) < 0.075, `${f}_${s}: jari belum menggenggam (${tip.distanceTo(mcp).toFixed(3)})`);
    }
    const p = skinned(ub); assert.ok(!hasNaN(p));
    assert.ok(maxEdgeStretch(restPos, p) < 3.0, `kepalan meregangkan mesh ${maxEdgeStretch(restPos, p).toFixed(2)}`);
  }
});

test('same local rotation on _L and _R gives mirror-image motion (animation retargets symmetrically)', () => {
  resetPose(ub);
  for (const s of SIDES) {
    rotateLocal(ub.bones.get(`upper_arm_${s}`), V(0, 0, 1), 35);
    rotateLocal(ub.bones.get(`forearm_${s}`), V(0, 0, 1), 60);
    for (let i = 1; i <= 3; i++) rotateLocal(ub.bones.get(`middle_${i}_${s}`), V(0, 0, -1), 50);
  }
  for (const n of ['forearm', 'hand', 'middle_end']) {
    const l = wpos(ub.bones.get(`${n}_L`)), r = wpos(ub.bones.get(`${n}_R`));
    assert.ok(Math.abs(l.x + r.x) < 1e-4 && Math.abs(l.y - r.y) < 1e-4 && Math.abs(l.z - r.z) < 1e-4, `${n} tidak cermin`);
  }
});

test('torso, neck and head rotate (spine twist, nod, turn) with finite, bounded deformation', () => {
  resetPose(ub);
  rotateLocal(ub.bones.get('spine'), V(0, 1, 0), 25); rotateLocal(ub.bones.get('chest'), V(0, 1, 0), 15);
  rotateLocal(ub.bones.get('neck'), V(0, 1, 0), 20); rotateLocal(ub.bones.get('head'), V(1, 0, 0), 20);
  const p = skinned(ub); assert.ok(!hasNaN(p));
  assert.ok(maxEdgeStretch(restPos, p) < 2.2);
  const nose = [...ub.mesh.geometry.attributes.position.array];
  assert.ok(wpos(ub.bones.get('head_end')).distanceTo(V(0, 1.76, 0)) > 0.005);
});

test('light for web: vertices < 5k, triangles < 10k, bones < 80, GLB < 400 KB', async () => {
  const fs = await import('node:fs');
  assert.ok(ub.mesh.geometry.attributes.position.count < 5000);
  assert.ok(ub.mesh.geometry.index.count / 3 < 10000);
  assert.ok(ub.mesh.skeleton.bones.length < 80);
  assert.ok(fs.statSync(new URL('../public/models/signbridge_upperbody.glb', import.meta.url)).size < 400 * 1024);
});
