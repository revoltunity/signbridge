import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// WASM dan model .task disajikan lokal (public/mediapipe/wasm dan public/models) agar tidak perlu unduhan dari luar.
// Google hanya dipakai sebagai cadangan bila berkas lokal gagal dimuat.
const BASE = import.meta.env?.BASE_URL ?? '/';
const WASM_ROOT = `${BASE}mediapipe/wasm`;
const GOOGLE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
// Di HP/tablet CPU lebih stabil (GPU di sebagian peramban seluler error saat berjalan); di desktop GPU dulu.
const IS_TOUCH_SMALL = typeof window !== 'undefined' && (navigator.maxTouchPoints || 0) > 0 && !!window.matchMedia?.('(max-width: 900px)').matches;
const DELEGATE_ORDER = IS_TOUCH_SMALL ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
const MODEL_URLS = [`${BASE}models/hand_landmarker.task`, GOOGLE_MODEL_URL];

let hand = null, initPromise = null, lastTs = -1, epoch = 0;
let latestHandFrame = null;

/** Frame 3D terbaru untuk avatar; dibaca langsung dari render loop Three.js. */
export function getLatestHandFrame() { return latestHandFrame; }

export async function initializeHandExtractor() {
  if (hand) return { status: 'ready', delegate: 'ready' };
  if (initPromise) return initPromise;
  const myEpoch = epoch;
  initPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
      let h = null, used = null, lastError = null;
      outer: for (const modelAssetPath of MODEL_URLS) {
        for (const delegate of DELEGATE_ORDER) {
          try {
            h = await HandLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', numHands: 2,
              minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3
            });
            used = delegate; break outer;
          } catch (error) { h?.close(); h = null; lastError = error; }
        }
      }
      if (!h) throw lastError || new Error('Model tangan gagal dimuat');
      if (myEpoch !== epoch) { h.close(); return { status: 'cancelled' }; }
      hand = h;
      return { status: 'ready', delegate: used };
    } catch (error) {
      if (myEpoch === epoch) initPromise = null;
      return { status: 'error', message: error?.message || 'kesalahan tidak diketahui' };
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

export function closeHandExtractor() { epoch += 1; hand?.close(); hand = null; initPromise = null; lastTs = -1; latestHandFrame = null; }