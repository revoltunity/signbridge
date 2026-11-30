import { initializeHandExtractor } from './handExtractor.js';
import { loadMlpModel } from './handMlp.js';

/**
 * Memuat detektor tangan dan model kata SEKALI saat halaman dibuka (bukan saat kamera dinyalakan), sehingga
 * pengenalan langsung siap. Hasil dibagikan ke semua pemanggil; bila gagal, pemanggilan berikutnya mencoba lagi.
 */
let shared = null;

export function warmUpRecognizer(base = import.meta.env?.BASE_URL ?? '/', { load = loadMlpModel, init = initializeHandExtractor } = {}) {
  if (shared) return shared;
  const promise = Promise.allSettled([init(), load(base)]).then(([det, mdl]) => {
    const detector = det.status === 'fulfilled' ? det.value : { status: 'error', message: det.reason?.message || 'gagal' };
    const model = mdl.status === 'fulfilled'
      ? { status: 'ready', value: mdl.value }
      : { status: 'error', message: mdl.reason?.message || 'gagal' };
    if (detector.status !== 'ready' && detector.status !== 'cancelled' || model.status !== 'ready') shared = null;  // izinkan coba lagi
    return { detector, model };
  });
  shared = promise;
  return promise;
}

export function resetWarmUp() { shared = null; }
