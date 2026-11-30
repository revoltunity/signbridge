/**
 * Pemuatan MediaPipe yang tahan banting di HP.
 *
 * Tidak ada yang perlu diinstal di perangkat pengguna: kode MediaPipe ikut dalam bundle JS, sedangkan WASM
 * (public/mediapipe/wasm) dan model tangan (public/models/hand_landmarker.task) disajikan dari situs yang sama.
 * Modul ini hanya memastikan berkas itu benar-benar ada, memuat model sebagai byte (agar galat jelas dan tidak
 * bergantung pada pengambilan kedua di dalam MediaPipe), memberi batas waktu pada delegate GPU (di sebagian HP
 * ia menggantung tanpa error), dan baru memakai CDN sebagai cadangan terakhir.
 */

// MediaPipe tasks-vision 1.2.3: forVisionTasks(path) hanya meminta pasangan ini.
export const REQUIRED_WASM = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
export const LOCAL_MODEL = 'models/hand_landmarker.task';
export const CDN_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
export const CDN_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
export const MIN_MODEL_BYTES = 1_000_000;   // model asli ±7,8 MB; HTML 404 / halaman captive portal jauh lebih kecil

/**
 * GPU delegate MediaPipe di HP sering "berhasil dibuat" tetapi tidak pernah mengeluarkan landmark (tanpa error), apalagi bila
 * WebGL juga dipakai avatar 3D. Hasilnya: kamera tampil, garis tangan tidak. CPU (WASM) lambat sedikit tetapi andal.
 * Maka HP/tablet default CPU; desktop default GPU. Paksa lewat ?cpu atau ?gpu di URL.
 */
export function shouldForceCpu({ search = '', userAgent = '', coarsePointer = false, maxTouchPoints = 0, platform = '' } = {}) {
  if (/[?&]cpu\b/.test(search)) return true;
  if (/[?&]gpu\b/.test(search)) return false;
  const iPadOS = platform === 'MacIntel' && maxTouchPoints > 1;            // iPad modern mengaku Mac
  return /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(userAgent) || iPadOS || coarsePointer;
}

const join = (base, path) => `${base.endsWith('/') ? base : `${base}/`}${path}`;

export function withTimeout(promise, ms, label = 'operasi') {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} melebihi ${Math.round(ms / 1000)} detik`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Cek berkas lokal wajib ada dan bukan halaman HTML (SPA fallback). HEAD murah; host tanpa HEAD dianggap OK. */
export async function preflightAssets({ base = '/', fetchFn = globalThis.fetch } = {}) {
  const urls = [...REQUIRED_WASM.map(f => join(base, `mediapipe/wasm/${f}`)), join(base, LOCAL_MODEL)];
  const problems = [];
  await Promise.all(urls.map(async url => {
    try {
      const res = await fetchFn(url, { method: 'HEAD', cache: 'no-cache' });
      if (res.status === 405 || res.status === 501) return;
      if (!res.ok) { problems.push({ url, reason: `HTTP ${res.status}` }); return; }
      const type = res.headers?.get?.('content-type') ?? '';
      if (/text\/html/i.test(type)) problems.push({ url, reason: 'server mengembalikan HTML, bukan berkas (cek base path / SPA fallback)' });
    } catch (error) { problems.push({ url, reason: error?.message || 'tidak dapat dijangkau' }); }
  }));
  return { ok: problems.length === 0, problems };
}

/** Unduh model sebagai byte dan validasi ukuran/tipe. */
export async function fetchModelBytes(url, { fetchFn = globalThis.fetch, minBytes = MIN_MODEL_BYTES, timeoutMs = 60000 } = {}) {
  const res = await withTimeout(fetchFn(url, { cache: 'force-cache' }), timeoutMs, 'unduh model tangan');
  if (!res.ok) throw new Error(`model tangan ${url}: HTTP ${res.status}`);
  const type = res.headers?.get?.('content-type') ?? '';
  if (/text\/html/i.test(type)) throw new Error(`model tangan ${url}: server mengembalikan HTML`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < minBytes) throw new Error(`model tangan ${url}: ukuran ${bytes.byteLength} byte terlalu kecil (rusak/terpotong)`);
  return bytes;
}

/**
 * Buat fungsi init(): -> { status:'ready', delegate:'GPU'|'CPU', landmarker, source } | { status:'error', message }.
 * Urutan: WASM+model lokal (GPU lalu CPU), lalu cadangan CDN. `forceCpu` (mis. ?cpu di URL) melewati GPU.
 */
export function createDetectorInit({
  FilesetResolver, HandLandmarker, base = '/', fetchFn = globalThis.fetch,
  gpuTimeoutMs = 15000, cpuTimeoutMs = 45000, forceCpu = false, numHands = 2, log = () => {},
}) {
  const options = bytes => ({
    baseOptions: { modelAssetBuffer: bytes, delegate: 'CPU' }, runningMode: 'VIDEO', numHands,
    minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3,
  });

  async function tryCreate(vision, bytes, delegate) {
    const opts = options(bytes.slice());           // salinan: MediaPipe boleh memakai buffer-nya
    opts.baseOptions.delegate = delegate;
    const pending = HandLandmarker.createFromOptions(vision, opts);
    try {
      return await withTimeout(pending, delegate === 'GPU' ? gpuTimeoutMs : cpuTimeoutMs, `inisialisasi ${delegate}`);
    } catch (error) {
      pending.then(h => h?.close?.()).catch(() => {});   // jangan biarkan instance yang terlambat membocorkan memori
      throw error;
    }
  }

  return async function init() {
    const errors = [];
    const attempts = [
      { name: 'lokal', wasm: join(base, 'mediapipe/wasm').replace(/\/$/, ''), model: join(base, LOCAL_MODEL) },
      { name: 'cadangan CDN', wasm: CDN_WASM, model: CDN_MODEL },
    ];
    const pre = await preflightAssets({ base, fetchFn });
    if (!pre.ok) { log('preflight', pre.problems); errors.push(`berkas lokal bermasalah: ${pre.problems.map(p => `${p.url.split('/').pop()} (${p.reason})`).join('; ')}`); }

    for (const attempt of attempts) {
      if (attempt.name === 'lokal' && !pre.ok) continue;          // jangan buang waktu jika jelas hilang
      try {
        const bytes = await fetchModelBytes(attempt.model, { fetchFn });
        const vision = await FilesetResolver.forVisionTasks(attempt.wasm);
        for (const delegate of forceCpu ? ['CPU'] : ['GPU', 'CPU']) {
          try {
            const landmarker = await tryCreate(vision, bytes, delegate);
            return { status: 'ready', delegate, landmarker, source: attempt.name };
          } catch (error) { errors.push(`${attempt.name}/${delegate}: ${error?.message || error}`); log('delegate gagal', attempt.name, delegate, error); }
        }
      } catch (error) { errors.push(`${attempt.name}: ${error?.message || error}`); log('percobaan gagal', attempt.name, error); }
    }
    return { status: 'error', message: errors.join(' | ') || 'model tangan gagal dimuat' };
  };
}
