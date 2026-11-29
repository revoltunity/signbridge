/**
 * Validasi data MediaPipe Hands dan boneMap SignBridge.
 * Tidak mengasumsikan sistem koordinat, orientasi mesh, atau hierarki GLB.
 */

export const MEDIAPIPE_LANDMARK_COUNT = 21;

const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);
const isVec3 = value =>
  Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);

/**
 * Memvalidasi satu tangan: array 21 landmark {x,y,z}.
 * Return [] jika valid, atau daftar pesan kesalahan.
 */
export function validateLandmarks(landmarks) {
  const errors = [];
  if (!Array.isArray(landmarks)) return ['landmarks harus berupa array'];
  if (landmarks.length !== MEDIAPIPE_LANDMARK_COUNT) {
    errors.push(`jumlah landmark harus 21, ditemukan ${landmarks.length}`);
  }
  landmarks.forEach((point, index) => {
    if (!point || typeof point !== 'object' || Array.isArray(point)) {
      errors.push(`landmark ${index} harus berupa objek {x,y,z}`);
      return;
    }
    for (const axis of ['x', 'y', 'z']) {
      if (!isFiniteNumber(point[axis])) {
        errors.push(`landmark ${index}.${axis} harus berupa angka finite`);
      }
    }
  });
  return errors;
}

export function assertValidLandmarks(landmarks) {
  const errors = validateLandmarks(landmarks);
  if (errors.length) throw new TypeError(`Landmark tidak valid:\n- ${errors.join('\n- ')}`);
  return landmarks;
}

/**
 * Validasi struktur boneMap. Validasi ini memeriksa referensi dan konsistensi
 * data, bukan menebak orientasi atau parent-child skeleton GLB.
 */
export function validateBoneMap(map) {
  const errors = [];
  if (!map || typeof map !== 'object' || Array.isArray(map)) return ['boneMap harus berupa objek'];
  if (map.version !== 1) errors.push('version boneMap harus 1');
  if (map.landmarkCount !== MEDIAPIPE_LANDMARK_COUNT) errors.push('landmarkCount harus 21');
  if (typeof map.model !== 'string' || !map.model.trim()) errors.push('model harus berupa nama aset');
  if (!Array.isArray(map.bones)) return [...errors, 'bones harus berupa array'];
  if (map.bones.length !== MEDIAPIPE_LANDMARK_COUNT) {
    errors.push(`jumlah entri bones harus 21, ditemukan ${map.bones.length}`);
  }

  const names = new Set();
  const covered = new Set();
  for (const [index, bone] of map.bones.entries()) {
    if (!bone || typeof bone !== 'object' || Array.isArray(bone)) {
      errors.push(`bones[${index}] harus berupa objek`);
      continue;
    }
    if (typeof bone.joint !== 'string' || !bone.joint.trim()) {
      errors.push(`bones[${index}].joint harus berupa string`);
    } else if (names.has(bone.joint)) {
      errors.push(`joint ganda: ${bone.joint}`);
    } else names.add(bone.joint);

    if (typeof bone.finger !== 'string' || !bone.finger.trim()) {
      errors.push(`${bone.joint || `bones[${index}]`}: finger harus berupa string`);
    }
    if (!Number.isInteger(bone.segment) || bone.segment < 0) {
      errors.push(`${bone.joint || `bones[${index}]`}: segment harus integer >= 0`);
    }
    if (!Number.isInteger(bone.from) || bone.from < 0 || bone.from > 20) {
      errors.push(`${bone.joint || `bones[${index}]`}: from harus indeks 0-20`);
    } else covered.add(bone.from);

    if (bone.to !== null) {
      if (!Number.isInteger(bone.to) || bone.to < 0 || bone.to > 20) {
        errors.push(`${bone.joint || `bones[${index}]`}: to harus indeks 0-20 atau null`);
      } else {
        covered.add(bone.to);
        if (bone.to === bone.from) errors.push(`${bone.joint}: from dan to tidak boleh sama`);
      }
    }
  }
  for (let i = 0; i < MEDIAPIPE_LANDMARK_COUNT; i++) {
    if (!covered.has(i)) errors.push(`landmark ${i} tidak tercakup boneMap`);
  }
  const roots = map.bones.filter(b => b && b.joint === 'radius_ulna');
  if (roots.length && !(roots[0].from === 0 && roots[0].to === null)) {
    errors.push('radius_ulna harus from=0 dan to=null');
  }
  return errors;
}

export function assertValidBoneMap(map) {
  const errors = validateBoneMap(map);
  if (errors.length) throw new TypeError(`boneMap tidak valid:\n- ${errors.join('\n- ')}`);
  return map;
}

export function isVector3(value) {
  return isVec3(value);
}
