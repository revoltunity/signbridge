import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { createDetectorInit, shouldForceCpu } from './mediapipeAssets.js';

// Tidak ada yang perlu diinstal di perangkat pengguna: kode MediaPipe ada di bundle JS, WASM dan model tangan
// disajikan dari situs ini (public/mediapipe/wasm, public/models). CDN hanya cadangan terakhir.
// Lihat mediapipeAssets.js untuk pemeriksaan berkas, batas waktu GPU, dan pesan galat yang jelas.
const BASE = import.meta.env?.BASE_URL ?? '/';
const forceCpu = typeof location !== 'undefined' && shouldForceCpu({
  search: location.search,
  userAgent: navigator.userAgent || '',
  platform: navigator.platform || '',
  maxTouchPoints: navigator.maxTouchPoints || 0,
  coarsePointer: !!window.matchMedia?.('(pointer: coarse)').matches,
});   // HP default CPU; ?cpu / ?gpu di URL untuk memaksa

let hand = null, initPromise = null, lastTs = -1, epoch = 0, lastInit = null;
let latestHandFrame = null;

/** Frame 3D terbaru untuk avatar; dibaca langsung dari render loop Three.js. */
export function getLatestHandFrame() { return latestHandFrame; }

/** Status terakhir pemuatan (untuk ditampilkan di UI): { status, delegate?, source?, message? } atau null. */
export function getHandExtractorInfo() { return lastInit; }

export async function initializeHandExtractor() {
  if (hand) return { status: 'ready', delegate: lastInit?.delegate ?? 'ready', source: lastInit?.source };
  if (initPromise) return initPromise;
  const myEpoch = epoch;
  initPromise = (async () => {
    try {
      const result = await createDetectorInit({ FilesetResolver, HandLandmarker, base: BASE, forceCpu, numHands: 2 })();
      if (result.status !== 'ready') { if (myEpoch === epoch) initPromise = null; lastInit = result; return result; }
      if (myEpoch !== epoch) { result.landmarker.close(); return { status: 'cancelled' }; }
      hand = result.landmarker;
      lastInit = { status: 'ready', delegate: result.delegate, source: result.source };
      return lastInit;
    } catch (error) {
      if (myEpoch === epoch) initPromise = null;
      lastInit = { status: 'error', message: error?.message || 'kesalahan tidak diketahui' };
      return lastInit;
    }
  })();
  return initPromise;
}

/** Satu frame. timestampMs harus naik monoton. */
export function extractHands(video, timestampMs) {
  if (!hand) return { status: 'not_ready' };
  if (!video || video.readyState < 2 || !video.videoWidth) return { status: 'waiting' };
  const ts = Math.max(timestampMs, lastTs + 1); lastTs = ts;
  try {
    const detection = hand.detectForVideo(video, ts);
    const hands = detection.landmarks || [];
    const worldHands = (detection.worldLandmarks || []).map((points, index) => ({
      landmarks: points,
      handedness: detection.handednesses?.[index]?.[0]?.categoryName ?? null,
      score: detection.handednesses?.[index]?.[0]?.score ?? null,
    }));
    latestHandFrame = {
      timestampMs: ts,
      receivedAt: (typeof performance !== 'undefined' ? performance.now() : Date.now()),
      worldHands,
      hasHand: hands.length > 0,
    };
    return {
      status: 'ok', hands, worldHands, handCount: hands.length,
      hasHand: hands.length > 0, width: video.videoWidth, height: video.videoHeight,
    };
  } catch (error) { return { status: 'error', message: error?.message || 'kesalahan frame' }; }
}

/** Kamera dimatikan: model TETAP dimuat (agar menyalakan kamera lagi instan); hanya bersihkan frame terakhir. */
export function resetHandExtractor() { latestHandFrame = null; }

/** Hanya saat aplikasi ditutup. */
export function closeHandExtractor() { epoch += 1; hand?.close(); hand = null; initPromise = null; lastTs = -1; latestHandFrame = null; lastInit = null; }
