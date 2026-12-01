// Foto isyarat untuk 9 kata terverifikasi (web/public/signs/<kata>.jpg).
// Pemetaan kata -> foto dipastikan lewat urutan unggah (alfabetis) dan kecocokan dengan bentuk pose di sign_poses.json.
// Menambah kata baru ke VERIFIED_SIGNS WAJIB disertai foto di sini (dijaga tes vocabularyUi.test.mjs).
import { VERIFIED_SIGNS } from './signText.js';

const BASE = import.meta.env?.BASE_URL ?? '/';

export const SIGN_PHOTO_FILES = Object.freeze({
  kamu: 'signs/kamu.jpg',
  kasih: 'signs/kasih.jpg',
  makan: 'signs/makan.jpg',
  mari: 'signs/mari.jpg',
  rumah: 'signs/rumah.jpg',
  saya: 'signs/saya.jpg',
  sedang: 'signs/sedang.jpg',
  siapa: 'signs/siapa.jpg',
  terima: 'signs/terima.jpg',
});

export const VERIFIED_WORD_LIST = Object.keys(VERIFIED_SIGNS);
export const signPhotoUrl = word => `${BASE}${SIGN_PHOTO_FILES[word]}`;
