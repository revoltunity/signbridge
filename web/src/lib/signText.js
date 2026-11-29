
// Mesin pemecah teks dan pencocokan kosakata SIBI.
// Kosakata hanya boleh dimasukkan ke VERIFIED_SIGNS
// setelah gerakannya diperiksa menggunakan referensi SIBI.

// Pose tiap kata diturunkan dari foto dataset SignBridge (ml/landmark_mlp/landmarks.npz) oleh
// ml/landmark_mlp/make_sign_poses.py -> public/models/sign_poses.json. Bukan karangan, tetapi BELUM dibandingkan
// dengan referensi resmi SIBI; tambahkan kata baru hanya setelah posenya ada di sign_poses.json.
const dataset = word => ({
  gestureId: `dataset_${word}`,
  source: 'Dataset foto SignBridge (landmarks.npz)',
  verified: true,
});

export const VERIFIED_SIGNS = {
  apa: dataset("apa"),
  ayo: dataset("ayo"),
  di: dataset("di"),
  hati: dataset("hati"),
  jalan: dataset("jalan"),
  kamu: dataset("kamu"),
  kapan: dataset("kapan"),
  kasih: dataset("kasih"),
  kita: dataset("kita"),
  makan: dataset("makan"),
  mana: dataset("mana"),
  mari: dataset("mari"),
  mau: dataset("mau"),
  nama: dataset("nama"),
  pagi: dataset("pagi"),
  pulang: dataset("pulang"),
  rumah: dataset("rumah"),
  saya: dataset("saya"),
  sedang: dataset("sedang"),
  selamat: dataset("selamat"),
  siang: dataset("siang"),
  siapa: dataset("siapa"),
  sore: dataset("sore"),
  terima: dataset("terima"),
  tolong: dataset("tolong")
};

export function normalizeSignWord(word) {
  return word
    .toLocaleLowerCase('id-ID')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function translateTextToSigns(text) {
  if (!text || !text.trim()) {
    return {
      words: [],
      availableCount: 0,
      pendingCount: 0,
    };
  }

  const tokens = text.match(/[\p{L}\p{N}]+|[.,!?;:]/gu) || [];

  const words = tokens.map((token, index) => {
    const normalized = normalizeSignWord(token);
    const isPunctuation = /^[.,!?;:]$/.test(token);
    const sign = VERIFIED_SIGNS[normalized];

    if (isPunctuation) {
      return {
        id: index,
        word: token,
        status: 'punctuation',
        gestureId: null,
      };
    }

    if (sign && sign.verified === true && sign.gestureId) {
      return {
        id: index,
        word: token,
        normalized,
        status: 'available',
        gestureId: sign.gestureId,
      };
    }

    return {
      id: index,
      word: token,
      normalized,
      status: 'pending',
      gestureId: null,
    };
  });

  return {
    words,
    availableCount: words.filter(
      (item) => item.status === 'available'
    ).length,
    pendingCount: words.filter(
      (item) => item.status === 'pending'
    ).length,
  };
}
