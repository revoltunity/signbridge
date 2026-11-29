/**
 * Retarget landmark MediaPipe ke entri joint dalam boneMap.
 *
 * Tidak ada asumsi default tentang sumbu, handedness, orientasi mesh,
 * atau hierarki GLB. Pemanggil harus menyediakan:
 * - coordinateMatrix: matriks 3x3 yang memetakan koordinat landmark ke
 *   koordinat yang dipakai restDirection.
 * - joints[joint].restDirection: arah tulang pada pose referensi GLB,
 *   dalam koordinat yang sama setelah transformasi.
 *
 * Output quaternion adalah delta rotasi yang menyelaraskan restDirection
 * dengan arah landmark. Integrasi ke tulang GLB tetap perlu memastikan
 * ruang lokal/world dan orientasi rest bone sesuai aset sebenarnya.
 */
import { assertValidBoneMap, assertValidLandmarks, isVector3 } from './schema.js';

const EPSILON = 1e-10;

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}
function length(v) { return Math.sqrt(dot(v, v)); }
function normalize(v, label) {
  const magnitude = length(v);
  if (!Number.isFinite(magnitude) || magnitude < EPSILON) {
    throw new RangeError(`${label} tidak boleh berupa vektor nol`);
  }
  return v.map(component => component / magnitude);
}

function transformVector(vector, matrix) {
  if (!Array.isArray(matrix) || matrix.length !== 3 ||
      matrix.some(row => !Array.isArray(row) || row.length !== 3 || row.some(v => !Number.isFinite(v)))) {
    throw new TypeError('coordinateMatrix harus berupa matriks finite 3x3 eksplisit');
  }
  return [
    matrix[0][0] * vector[0] + matrix[0][1] * vector[1] + matrix[0][2] * vector[2],
    matrix[1][0] * vector[0] + matrix[1][1] * vector[1] + matrix[1][2] * vector[2],
    matrix[2][0] * vector[0] + matrix[2][1] * vector[1] + matrix[2][2] * vector[2]
  ];
}

/** Quaternion [x,y,z,w] yang memutar unit vector a menuju unit vector b. */
export function rotationBetweenVectors(fromDirection, toDirection) {
  if (!isVector3(fromDirection) || !isVector3(toDirection)) {
    throw new TypeError('arah rotasi harus berupa vector3 [x,y,z]');
  }
  const a = normalize(fromDirection, 'fromDirection');
  const b = normalize(toDirection, 'toDirection');
  const d = Math.max(-1, Math.min(1, dot(a, b)));

  if (d > 1 - EPSILON) return [0, 0, 0, 1];

  if (d < -1 + EPSILON) {
    // Pilih basis yang tidak sejajar; ini solusi matematis antiparalel,
    // bukan klaim tentang sumbu anatomi atau sumbu GLB.
    const basis = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const axis = normalize(cross(a, basis), 'sumbu rotasi antiparalel');
    return [axis[0], axis[1], axis[2], 0];
  }

  const axis = cross(a, b);
  const q = [axis[0], axis[1], axis[2], 1 + d];
  const qLength = Math.sqrt(dot(q, q.slice(0, 3)) + q[3] * q[3]);
  return q.map(value => value / qLength);
}

/**
 * Menghasilkan pose retarget abstrak untuk 21 entri boneMap.
 * config = {
 *   coordinateMatrix: [[...],[...],[...]],
 *   joints: { [jointName]: { restDirection: [x,y,z] } }
 * }
 *
 * Bone dengan to:null (akar/pergelangan) hanya menghasilkan posisi landmark.
 * Tidak ada posisi/rotasi GLB yang ditulis langsung.
 */
export function retargetLandmarks(landmarks, boneMap, config = {}) {
  assertValidLandmarks(landmarks);
  assertValidBoneMap(boneMap);

  if (!config || typeof config !== 'object') throw new TypeError('config harus berupa objek');
  if (!config.coordinateMatrix) {
    throw new Error('Konfigurasi belum lengkap: coordinateMatrix belum diverifikasi');
  }
  if (!config.joints || typeof config.joints !== 'object') {
    throw new Error('Konfigurasi belum lengkap: joints/restDirection belum disediakan');
  }

  const transformPoint = point => transformVector([point.x, point.y, point.z], config.coordinateMatrix);
  const joints = boneMap.bones.map(bone => {
    const start = transformPoint(landmarks[bone.from]);
    if (bone.to === null) {
      return { joint: bone.joint, from: bone.from, to: null, position: start, quaternion: null, status: 'position-only' };
    }

    const end = transformPoint(landmarks[bone.to]);
    const direction = end.map((value, i) => value - start[i]);
    const jointConfig = config.joints[bone.joint];
    if (!jointConfig || !isVector3(jointConfig.restDirection)) {
      return {
        joint: bone.joint, from: bone.from, to: bone.to,
        direction, quaternion: null, status: 'missing-rest-direction'
      };
    }
    const targetDirection = normalize(direction, `${bone.joint} landmark direction`);
    const restDirection = normalize(jointConfig.restDirection, `${bone.joint} restDirection`);
    return {
      joint: bone.joint, from: bone.from, to: bone.to,
      direction, quaternion: rotationBetweenVectors(restDirection, targetDirection),
      status: 'ready'
    };
  });

  return {
    coordinateSpace: 'caller-configured',
    joints,
    complete: joints.every(j => j.status === 'ready' || j.status === 'position-only')
  };
}
