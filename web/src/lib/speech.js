/**
 * Di HP, mikrofon bersifat eksklusif: membuka getUserMedia (pengukur gelombang) BERSAMAAN dengan SpeechRecognition
 * membuat recognizer kehilangan audio ('audio-capture' / 'no-speech' / berhenti seketika). Di laptop keduanya bisa berbagi.
 * Maka di HP pengukur level mic tidak dijalankan; gelombang memakai animasi sintetis.
 */
export function canMeterWhileListening({ userAgent = '', platform = '', maxTouchPoints = 0, coarsePointer = false } = {}) {
  const iPadOS = platform === 'MacIntel' && maxTouchPoints > 1;
  return !(/Android|iPhone|iPad|iPod|Mobile|Silk/i.test(userAgent) || iPadOS || coarsePointer);
}

export function describeSpeechError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed': return 'Izin mikrofon ditolak. Izinkan akses mikrofon di pengaturan browser, lalu coba lagi.';
    case 'no-speech': return 'Suara tidak terdengar. Dekatkan HP ke mulut lalu bicara lagi.';
    case 'audio-capture': return 'Mikrofon tidak bisa dipakai. Tutup aplikasi lain yang memakai mikrofon, lalu coba lagi.';
    case 'network': return 'Pengenalan suara butuh internet. Periksa sinyal, lalu coba lagi.';
    case 'language-not-supported': return 'Bahasa Indonesia belum didukung pengenal suara di perangkat ini.';
    case 'aborted': return '';
    default: return 'Pengenalan suara gagal. Coba lagi.';
  }
}

export function createSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return null;

  const recognition = new SpeechRecognition();
  recognition.lang = 'id-ID';
  recognition.continuous = false;
  recognition.interimResults = true;
  return recognition;
}

export function speakIndonesian(text) {
  if (!('speechSynthesis' in window) || !text.trim()) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'id-ID';
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
  return true;
}