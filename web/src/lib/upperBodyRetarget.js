import * as THREE from 'three';
import { buildHandRigFromBones, solveHandPose } from './handAvatarRig.js';
import { clampCone } from './handAvatarRig.js';

/**
 * Retargeting MediaPipe Pose + Hands -> signbridge_upperbody.glb.
 *
 * Bukan pemetaan satu-per-satu: tiap bone mendapat ROTASI dari arah/ kerangka landmark.
 *  - Lengan : arah shoulder->elbow, elbow->wrist (swing minimal dari rest, twist diwarisi dari parent).
 *  - Torso/kepala : kerangka (lateral, atas, depan) dari bahu, pinggul, telinga, hidung.
 *  - Telapak : basis telapak dari Hands (wrist, index MCP, middle MCP, pinky MCP) -> rotasi hand_*; twist pronasi
 *              ditampung pergelangan (kulit forearm sudah menyebar twist).
 *  - Jari : solveHandPose() yang sama dengan avatar tangan lama (frame penuh, hinge, batas anatomis).
 *
 * Ruang avatar = Three.js (x kanan, y atas, z ke penonton). Karakter menghadap +Z; sisi _L = +X.
 * MediaPipe world landmarks (x kanan, y BAWAH, z menjauhi kamera) -> (x, -y, -z): orang di depan kamera tampil
 * menghadap penonton, tangan kiri orang (landmark "left") berada di +X.
 * Hands: label "Right" pada frame TANPA mirror = tangan kiri fisik (terverifikasi pada data referensi); lebih aman
 * menentukan sisi dari kedekatan ke pose wrist 15/16 (assignHandsToSides).
 */
export const POSE = { NOSE: 0, L_EAR: 7, R_EAR: 8, L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16, L_HIP: 23, R_HIP: 24 };

/** The nose sits ~3 cm below the ear line / 11 cm forward: a neutral head already looks pitched down by this much. */
export const HEAD_PITCH_BIAS_DEG = THREE.MathUtils.radToDeg(Math.atan2(0.03, 0.11));

export function toAvatarSpace(landmarks) {
  if (!Array.isArray(landmarks) || !landmarks.length) return null;
  const out = landmarks.map(p => (p && [p.x, p.y, p.z].every(Number.isFinite) ? new THREE.Vector3(p.x, -p.y, -p.z) : null));
  return out.some(p => !p) ? null : out;
}

const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);

/** Frame (x = lateral, y = up, z = forward) as quaternion; lateral may be given loosely, up is orthogonalised. */
function frameQuat(lateral, up) {
  const x = lateral.clone().normalize();
  const y = up.clone().addScaledVector(x, -up.dot(x));
  if (y.lengthSq() < 1e-10) return null;
  y.normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

export function buildUpperBodyRig(scene, boneMap) {
  scene.updateMatrixWorld(true);
  const bones = new Map();
  scene.traverse(o => { if (o.isBone) bones.set(o.name, o); });
  for (const b of boneMap.bones) if (!bones.has(b.name)) throw new Error(`Bone ${b.name} tidak ada di GLB`);
  const order = boneMap.bones.map(b => b.name);
  const restWorld = new Map(), restLocal = new Map(), restDir = new Map();
  for (const n of order) {
    const bn = bones.get(n);
    restWorld.set(n, bn.getWorldQuaternion(new THREE.Quaternion()));
    restLocal.set(n, bn.quaternion.clone());
    restDir.set(n, new THREE.Vector3(0, 1, 0).applyQuaternion(restWorld.get(n)));
  }
  const parentOf = Object.fromEntries(boneMap.bones.map(b => [b.name, b.parent]));
  // shoulder line at rest (mid-shoulders -> shoulder), used to turn landmark shoulder motion into clavicle rotation
  const headOf = n => new THREE.Vector3(...boneMap.bones.find(b => b.name === n).head);
  const midSh = headOf('upper_arm_L').add(headOf('upper_arm_R')).multiplyScalar(0.5);
  const restShoulderVec = { L: headOf('upper_arm_L').sub(midSh), R: headOf('upper_arm_R').sub(midSh) };
  return {
    bones, order, restWorld, restLocal, restDir, parentOf, boneMap, restShoulderVec,
    hands: { L: buildHandRigFromBones({ scene, boneMap, side: 'L' }), R: buildHandRigFromBones({ scene, boneMap, side: 'R' }) },
    parentOfRoot: bones.get('root').parent.getWorldQuaternion(new THREE.Quaternion()),
  };
}

/** Swing-from-rest: keep the rest relation to the (already solved) parent, then aim the bone at `target`. */
function aimBone(rig, name, target, worldMap, maxConeDeg = null) {
  const parent = rig.parentOf[name];
  const rel = worldMap.get(parent).clone().multiply(rig.restWorld.get(parent).clone().invert());
  const carried = rig.restDir.get(name).clone().applyQuaternion(rel);
  let t = target.clone().normalize();
  if (maxConeDeg != null) t = clampCone(carried, t, maxConeDeg);
  return new THREE.Quaternion().setFromUnitVectors(carried, t).multiply(rel).multiply(rig.restWorld.get(name)).normalize();
}

/**
 * input: { pose: Vector3[33] | null, hands: { L: Vector3[21] | null, R: Vector3[21] | null } }   (avatar space)
 * returns { local: Map<name, Quaternion>, world: Map<name, Quaternion> } for ALL bones (undriven bones stay at rest
 * relative to their parent).
 */
export function solveUpperBody(rig, { pose = null, hands = {}, headPitchBiasDeg = HEAD_PITCH_BIAS_DEG } = {}) {
  const world = new Map(), local = new Map();
  const setFromWorld = (name, w) => {
    const parent = rig.parentOf[name];
    const pw = parent ? world.get(parent) : rig.parentOfRoot;
    world.set(name, w); local.set(name, pw.clone().invert().multiply(w).normalize());
  };
  const setRest = name => {
    const parent = rig.parentOf[name];
    const pw = parent ? world.get(parent) : rig.parentOfRoot;
    world.set(name, pw.clone().multiply(rig.restLocal.get(name)).normalize()); local.set(name, rig.restLocal.get(name).clone());
  };
  const P = pose && pose.length >= 25 ? pose : null;
  const frames = {};
  if (P) {
    const mShoulder = mid(P[POSE.L_SHOULDER], P[POSE.R_SHOULDER]), mHip = mid(P[POSE.L_HIP], P[POSE.R_HIP]);
    const up = mShoulder.clone().sub(mHip);
    frames.hips = frameQuat(P[POSE.L_HIP].clone().sub(P[POSE.R_HIP]), up);
    frames.chest = frameQuat(P[POSE.L_SHOULDER].clone().sub(P[POSE.R_SHOULDER]), up);
    const mEar = mid(P[POSE.L_EAR], P[POSE.R_EAR]), fwd = P[POSE.NOSE].clone().sub(mEar);
    const lat = P[POSE.L_EAR].clone().sub(P[POSE.R_EAR]);
    if (lat.lengthSq() > 1e-10 && fwd.lengthSq() > 1e-10) {
      const lat0 = lat.clone().normalize();
      const f = fwd.clone().normalize().applyAxisAngle(lat0, -THREE.MathUtils.degToRad(headPitchBiasDeg)), x = lat0.clone().addScaledVector(f, -lat0.dot(f)).normalize();
      frames.head = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(f, x), f));
    }
  }
  const slerpFrame = (a, b, t) => (a && b ? a.clone().slerp(b, t) : a ?? b);

  const handLocal = {};
  for (const name of rig.order) {
    if (name in handLocal) continue;
    const side = name.endsWith('_L') ? 'L' : name.endsWith('_R') ? 'R' : null;
    const rest = rig.restWorld.get(name);
    // ---- torso / head
    if (P && name === 'hips' && frames.hips) { setFromWorld(name, frames.hips.clone().multiply(rest)); continue; }
    if (P && name === 'spine' && frames.hips && frames.chest) { setFromWorld(name, slerpFrame(frames.hips, frames.chest, 0.5).multiply(rest)); continue; }
    if (P && name === 'chest' && frames.chest) { setFromWorld(name, frames.chest.clone().multiply(rest)); continue; }
    if (P && name === 'neck' && frames.chest && frames.head) { setFromWorld(name, slerpFrame(frames.chest, frames.head, 0.5).multiply(rest)); continue; }
    if (P && name === 'head' && frames.head) { setFromWorld(name, frames.head.clone().multiply(rest)); continue; }
    // ---- arms
    if (P && side) {
      const k = side === 'L' ? { s: POSE.L_SHOULDER, e: POSE.L_ELBOW, w: POSE.L_WRIST } : { s: POSE.R_SHOULDER, e: POSE.R_ELBOW, w: POSE.R_WRIST };
      if (name === `clavicle_${side}`) {
        // shoulder motion = swing of the shoulder line relative to the chest, clamped to a plausible shrug range
        const chestW = world.get('chest'), chestInv = chestW.clone().invert();
        const live = P[k.s].clone().sub(mid(P[POSE.L_SHOULDER], P[POSE.R_SHOULDER])).applyQuaternion(chestInv);
        const restV = rig.restShoulderVec[side].clone().applyQuaternion(rig.restWorld.get('chest').clone().invert());
        let swing = new THREE.Quaternion().setFromUnitVectors(restV.normalize(), live.normalize());
        const ang = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
        if (ang > THREE.MathUtils.degToRad(30)) swing = new THREE.Quaternion().identity().slerp(swing, THREE.MathUtils.degToRad(30) / ang);
        setFromWorld(name, chestW.clone().multiply(swing).multiply(rig.restLocal.get(name)).normalize()); continue;
      }
      if (name === `upper_arm_${side}`) { setFromWorld(name, aimBone(rig, name, P[k.e].clone().sub(P[k.s]), world)); continue; }
      if (name === `forearm_${side}`) { setFromWorld(name, aimBone(rig, name, P[k.w].clone().sub(P[k.e]), world)); continue; }
    }
    // ---- hand + fingers: solved together with the validated hand solver
    if (side && name === `hand_${side}`) {
      const pts = hands[side];
      const handRig = rig.hands[side];
      const forearmWorld = world.get(`forearm_${side}`);
      const solved = pts ? solveHandPose(handRig, pts, forearmWorld) : null;
      if (solved) {
        for (const [bn, q] of solved.local) { local.set(bn, q); handLocal[bn] = true; }
        for (const [bn, q] of solved.world) world.set(bn, q);
        continue;
      }
      setRest(name);
      continue;
    }
    if (!(name in handLocal)) setRest(name);
  }
  // bones that the hand solver did not touch but depend on it (e.g. *_end markers) follow their parent at rest
  for (const name of rig.order) if (!local.has(name)) setRest(name);
  return { local, world };
}

export function applyUpperBody(rig, solved) {
  for (const [name, q] of solved.local) rig.bones.get(name).quaternion.copy(q);
}

/** Pair detected hands with body sides by distance to the pose wrists (robust to the handedness-label confusion). */
export function assignHandsToSides(handsWorldAvatarSpace, poseImageXY) {
  // handsImageXY: [{ xy:[x,y] normalized image coords of the hand wrist }], poseImageXY: [x,y] wrists for 15/16
  const out = { L: null, R: null };
  if (!poseImageXY) return out;
  const cand = handsWorldAvatarSpace.map((h, i) => ({ i, d: [0, 1].map(k => Math.hypot(h.xy[0] - poseImageXY[k][0], h.xy[1] - poseImageXY[k][1])) }));
  cand.sort((a, b) => Math.min(...a.d) - Math.min(...b.d));
  for (const c of cand) { const side = c.d[0] <= c.d[1] ? 'L' : 'R'; if (!out[side]) out[side] = handsWorldAvatarSpace[c.i].points; }
  return out;
}

const POSE_SWAP = { 1: 4, 2: 5, 3: 6, 7: 8, 9: 10, 11: 12, 13: 14, 15: 16, 17: 18, 19: 20, 21: 22, 23: 24, 25: 26, 27: 28, 29: 30, 31: 32 };
Object.entries({ ...POSE_SWAP }).forEach(([a, b]) => { POSE_SWAP[b] = Number(a); });

/** Mirror-image input (selfie view): x -> -x and left/right swapped. The avatar then acts like a mirror, not like a person. */
export function mirrorInput({ pose = null, hands = {} }) {
  const flip = P => P.map(p => new THREE.Vector3(-p.x, p.y, p.z));
  return {
    pose: pose ? flip(pose.map((_, i) => pose[POSE_SWAP[i] ?? i])) : null,
    hands: { L: hands.R ? flip(hands.R) : null, R: hands.L ? flip(hands.L) : null },
  };
}
