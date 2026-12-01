import * as THREE from 'three';
import { createPalmBasis } from './liveRetarget.js';
import { solveHandPose, mirrorPoints } from './handAvatarRig.js';

/**
 * Sign playback for text -> sign. Poses come from public/models/sign_poses.json, which is derived from real
 * dataset photos (ml/landmark_mlp/make_sign_poses.py); nothing is invented here.
 *
 * Viewer POV: the audience stands in front of the signer. side 'right' = signer's RIGHT hand (viewer-left),
 * side 'left' = signer's LEFT hand (viewer-right). Points are in Three.js space (x right, y up, z to viewer),
 * wrist-relative, 1 unit = wrist -> middle-finger MCP.
 */
export const SIDES = ['right', 'left'];
const IDLE_WRIST = { right: new THREE.Vector3(-0.95, -0.55, 0), left: new THREE.Vector3(0.95, -0.55, 0) };
const PALM_IDX = [0, 5, 9, 13, 17];

export function poseFromPoints(points, wrist) {
  const palm = createPalmBasis(points[0], points[5], points[9], points[17]);
  const q = palm ? palm.quaternion.clone() : new THREE.Quaternion();
  const inv = q.clone().invert();
  return { palmQ: q, local: points.map(p => p.clone().sub(points[0]).applyQuaternion(inv)), wrist: wrist.clone() };
}

export function parsePoses(json) {
  const words = new Map();
  for (const [word, entry] of Object.entries(json.words ?? {})) {
    const hands = {};
    for (const h of entry.hands) {
      if (!SIDES.includes(h.side) || hands[h.side]) continue;
      hands[h.side] = poseFromPoints(h.points.map(p => new THREE.Vector3(...p)), new THREE.Vector3(...h.wrist));
    }
    words.set(word, { hands, meta: entry.meta });
  }
  return words;
}

/** Neutral relaxed hand (rig rest pose) for a side. `restPoints` are wrist-relative points in the model's chirality. */
export function restHandPose(side, restPoints) {
  const pts = side === 'right' ? restPoints.map(p => new THREE.Vector3(-p.x, p.y, p.z)) : restPoints.map(p => p.clone());
  return poseFromPoints(pts, IDLE_WRIST[side]);
}

const smooth = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Interpolate two hand poses: palm orientation by slerp, finger shape in palm space linearly (no collapse on big turns). */
export function blendHand(a, b, f) {
  const q = a.palmQ.clone().slerp(b.palmQ, f);
  const local = a.local.map((p, i) => p.clone().lerp(b.local[i], f));
  return {
    points: local.map(p => p.applyQuaternion(q)),
    wrist: a.wrist.clone().lerp(b.wrist, f),
  };
}

/** Center of the palm in model-normalised units (wrist offset + mean of wrist/MCP landmarks). */
export function palmCenter(points, wrist) {
  const c = new THREE.Vector3();
  for (const i of PALM_IDX) c.add(points[i]);
  return c.multiplyScalar(1 / PALM_IDX.length).add(wrist);
}

export function createSignPlayer({ poses = new Map(), wordMs = 2000, transitionMs = 650, now = () => performance.now() } = {}) {
  let sequence = [];
  let startedAt = null;
  let lastIndex = -2;
  const listeners = new Set();
  const emit = state => listeners.forEach(fn => fn(state));

  const poseFor = (index, side) => (index >= 0 && index < sequence.length ? poses.get(sequence[index])?.hands[side] ?? null : null);

  return {
    poses,
    get playing() { return startedAt !== null && lastIndex !== -1; },
    has: word => poses.has(word),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /**
     * Urutan memuat SEMUA kata. Kata tanpa pose terverifikasi tetap memakai satu slot waktu dan dilaporkan
     * `available: false` (tidak ada tangan; UI menampilkan "belum tersedia"); pose tidak pernah dikarang.
     */
    play(words) {
      sequence = words.slice();
      startedAt = sequence.length ? now() : null;
      lastIndex = -2;
      if (!sequence.length) emit({ index: -1, word: null, available: false, playing: false });
    },
    stop() { sequence = []; startedAt = null; lastIndex = -2; emit({ index: -1, word: null, available: false, playing: false }); },
    /**
     * State at time `t` (ms). hands[side] = { a, b, f, visible } where null a/b means the neutral rest pose.
     * `visible`: tangan hanya ditampilkan bila kata sekarang punya pose untuk sisi itu (atau sedang bertransisi keluar).
     * Default (belum ada kata) = tidak ada tangan sama sekali.
     */
    sample(t = now()) {
      if (startedAt === null) return { index: -1, word: null, available: false, playing: false, hands: { right: { a: null, b: null, f: 1, visible: false }, left: { a: null, b: null, f: 1, visible: false } } };
      const elapsed = Math.max(0, t - startedAt);
      const n = sequence.length;
      const index = Math.min(n, Math.floor(elapsed / wordMs));
      const f = smooth((elapsed - index * wordMs) / transitionMs);
      const hands = {};
      for (const side of SIDES) {
        const a = poseFor(index - 1, side), b = poseFor(index, side);
        hands[side] = { a, b, f: index >= n && elapsed - n * wordMs > transitionMs * 2 ? 1 : f, visible: b !== null || (a !== null && f < 0.999) };
      }
      const visible = index < n ? index : -1;
      if (visible !== lastIndex) {
        lastIndex = visible;
        emit({ index: visible, word: visible >= 0 ? sequence[visible] : null, available: visible >= 0 && poses.has(sequence[visible]), playing: visible >= 0, total: n });
      }
      return { index: visible, word: visible >= 0 ? sequence[visible] : null, available: visible >= 0 && poses.has(sequence[visible]), playing: visible >= 0, hands };
    },
  };
}

const pointsOf = pose => pose.local.map(p => p.clone().applyQuaternion(pose.palmQ));

/**
 * Solve a hand pose on a rig. The signer's RIGHT hand is the left-chirality GLB under a horizontal mirror, so it is
 * solved with x-mirrored points. Returns local bone quaternions plus the palm centre (true space, model units).
 */
export function solveSide(rig, side, pose, parentQ) {
  const pts = pointsOf(pose);
  const solved = solveHandPose(rig, side === 'right' ? mirrorPoints(pts) : pts, parentQ);
  return solved ? { local: solved.local, center: palmCenter(pts, pose.wrist) } : null;
}

/**
 * Transition between two poses in JOINT space (each endpoint is solved on its own, then bone rotations are slerped).
 * Blending landmark positions instead can pass through impossible finger shapes (hyperextension / sideways bends).
 */
export function solveHandBlend(rig, side, a, b, f, parentQ) {
  const sa = solveSide(rig, side, a, parentQ);
  const sb = a === b ? sa : solveSide(rig, side, b, parentQ);
  if (!sa || !sb) return sa ?? sb;
  if (f <= 0 || sa === sb) return sa;
  if (f >= 1) return sb;
  const local = new Map();
  for (const [name, qa] of sa.local) local.set(name, qa.clone().slerp(sb.local.get(name), f));
  return { local, center: sa.center.clone().lerp(sb.center, f) };
}
