import test from 'node:test';
import assert from 'node:assert/strict';
import { createDetectorInit, preflightAssets, fetchModelBytes, withTimeout, REQUIRED_WASM } from '../src/lib/recognition/mediapipeAssets.js';
import fs from 'node:fs';

const big = new Uint8Array(2_000_000);
const res = (status, { type = 'application/octet-stream', body = big } = {}) => ({
  ok: status >= 200 && status < 300, status, headers: { get: k => (k.toLowerCase() === 'content-type' ? type : null) },
  arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
});
const goodFetch = async () => res(200);
const fakeVision = { forVisionTasks: async p => ({ wasmLoaderPath: `${p}/vision_wasm_internal.js` }) };
const lm = () => ({ closed: false, close() { this.closed = true; } });

test('bundled assets match what MediaPipe 1.2.3 requests (no install on the device)', () => {
  const dir = new URL('../public/mediapipe/wasm/', import.meta.url);
  for (const f of REQUIRED_WASM) assert.ok(fs.statSync(new URL(f, dir)).size > 100_000, `${f} hilang dari public/mediapipe/wasm`);
  assert.ok(fs.statSync(new URL('../public/models/hand_landmarker.task', import.meta.url)).size > 1_000_000, 'hand_landmarker.task hilang');
  const bundle = fs.readFileSync(new URL('../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url), 'utf8');
  assert.ok(bundle.includes('wasm${r?"_module":""}_internal'), 'format nama WASM MediaPipe berubah: periksa REQUIRED_WASM');
  // the file is served locally: no hard dependency on a CDN
  const src = fs.readFileSync(new URL('../src/lib/recognition/handExtractor.js', import.meta.url), 'utf8');
  assert.ok(!/https?:\/\//.test(src.replace(/\/\/.*$/gm, '')), 'handExtractor.js tidak boleh memuat URL eksternal langsung');
});

test('happy path: local files, GPU delegate, model passed as bytes', async () => {
  let seen;
  const HandLandmarker = { createFromOptions: async (_, o) => { seen = o; return lm(); } };
  const out = await createDetectorInit({ FilesetResolver: fakeVision, HandLandmarker, fetchFn: goodFetch, base: '/' })();
  assert.equal(out.status, 'ready'); assert.equal(out.delegate, 'GPU'); assert.equal(out.source, 'lokal');
  assert.ok(seen.baseOptions.modelAssetBuffer instanceof Uint8Array && !seen.baseOptions.modelAssetPath);
});

test('GPU that hangs (some phones) times out and falls back to CPU instead of freezing the page', async () => {
  const made = [];
  const HandLandmarker = { createFromOptions: (_, o) => {
    if (o.baseOptions.delegate === 'GPU') return new Promise(resolve => setTimeout(() => { const h = lm(); made.push(h); resolve(h); }, 300)); // late
    return Promise.resolve(lm());
  } };
  const out = await createDetectorInit({ FilesetResolver: fakeVision, HandLandmarker, fetchFn: goodFetch, gpuTimeoutMs: 50 })();
  assert.equal(out.status, 'ready'); assert.equal(out.delegate, 'CPU');
  await new Promise(r => setTimeout(r, 400));
  assert.ok(made.every(h => h.closed), 'instance GPU yang terlambat harus ditutup (tidak bocor)');
});

test('forceCpu skips GPU entirely', async () => {
  const delegates = [];
  const HandLandmarker = { createFromOptions: async (_, o) => { delegates.push(o.baseOptions.delegate); return lm(); } };
  const out = await createDetectorInit({ FilesetResolver: fakeVision, HandLandmarker, fetchFn: goodFetch, forceCpu: true })();
  assert.deepEqual(delegates, ['CPU']); assert.equal(out.delegate, 'CPU');
});

test('missing local model (404) is reported clearly and the CDN fallback is used', async () => {
  const urls = [];
  const fetchFn = async (url, opts) => { urls.push(`${opts?.method ?? 'GET'} ${url}`); return url.startsWith('/') ? res(404) : res(200); };
  const HandLandmarker = { createFromOptions: async () => lm() };
  const out = await createDetectorInit({ FilesetResolver: fakeVision, HandLandmarker, fetchFn })();
  assert.equal(out.status, 'ready'); assert.equal(out.source, 'cadangan CDN');
});

test('everything missing -> error message names every file and reason (shown to the user, not "gagal")', async () => {
  const fetchFn = async () => res(404);
  const out = await createDetectorInit({ FilesetResolver: fakeVision, HandLandmarker: { createFromOptions: async () => lm() }, fetchFn })();
  assert.equal(out.status, 'error');
  assert.match(out.message, /hand_landmarker\.task \(HTTP 404\)/);
  assert.match(out.message, /vision_wasm_internal\.wasm \(HTTP 404\)/);
});

test('HTML returned instead of the file (SPA fallback / captive portal) is detected', async () => {
  const html = async () => res(200, { type: 'text/html; charset=utf-8', body: new TextEncoder().encode('<!doctype html>') });
  const pre = await preflightAssets({ base: '/', fetchFn: html });
  assert.equal(pre.ok, false); assert.match(pre.problems[0].reason, /HTML/);
  await assert.rejects(fetchModelBytes('/models/hand_landmarker.task', { fetchFn: html }), /HTML/);
  await assert.rejects(fetchModelBytes('/models/x', { fetchFn: async () => res(200, { body: new Uint8Array(100) }) }), /terlalu kecil/);
});

test('hosts without HEAD support (405) do not block loading', async () => {
  const fetchFn = async (url, o) => (o?.method === 'HEAD' ? res(405) : res(200));
  const out = await createDetectorInit({ FilesetResolver: fakeVision, HandLandmarker: { createFromOptions: async () => lm() }, fetchFn })();
  assert.equal(out.status, 'ready'); assert.equal(out.source, 'lokal');
});

test('works under a sub-path base (e.g. /signbridge/) without hard-coded absolute paths', async () => {
  const urls = [];
  const fetchFn = async url => { urls.push(url); return res(200); };
  await createDetectorInit({ FilesetResolver: { forVisionTasks: async p => { urls.push(p); return {}; } }, HandLandmarker: { createFromOptions: async () => lm() }, fetchFn, base: '/signbridge/' })();
  assert.ok(urls.every(u => u.startsWith('/signbridge/')), urls.join('\n'));
});

test('withTimeout rejects with a readable label', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20, 'uji'), /uji melebihi/);
});

test('warm-up is shared (one load for many callers) and retries after a failure', async () => {
  const { warmUpRecognizer, resetWarmUp } = await import('../src/lib/recognition/warmup.js');
  resetWarmUp();
  let inits = 0, loads = 0, failFirst = true;
  const init = async () => { inits++; return failFirst ? { status: 'error', message: 'jaringan putus' } : { status: 'ready', delegate: 'CPU' }; };
  const load = async () => { loads++; return { classes: Array.from({ length: 25 }, (_, i) => `k${i}`) }; };
  const [a, b] = await Promise.all([warmUpRecognizer('/', { init, load }), warmUpRecognizer('/', { init, load })]);
  assert.equal(inits, 1); assert.equal(loads, 1); assert.equal(a, b);
  assert.equal(a.detector.status, 'error'); assert.equal(a.model.status, 'ready');
  failFirst = false;
  const c = await warmUpRecognizer('/', { init, load });          // retry after failure
  assert.equal(c.detector.status, 'ready'); assert.equal(inits, 2);
  const d = await warmUpRecognizer('/', { init, load });          // cached after success
  assert.equal(inits, 2); assert.equal(c, d);
  resetWarmUp();
});

test('debug switches ?cpu and ?nosw really match (regression: double-escaped \\\\b never matched)', () => {
  const grab = (file, name) => { const m = new RegExp(`/(\\[\\?&\\]${name}[^/]*)/`).exec(fs.readFileSync(new URL(file, import.meta.url), 'utf8')); assert.ok(m, `${name} regex tidak ditemukan`); return new RegExp(m[1]); };
  const cpu = grab('../src/lib/recognition/mediapipeAssets.js', 'cpu'), nosw = grab('../src/main.jsx', 'nosw');
  assert.ok(cpu.test('?cpu') && cpu.test('?a=1&cpu') && !cpu.test('?cpuX'));
  assert.ok(nosw.test('?nosw') && nosw.test('?x=1&nosw') && !nosw.test('?noswitch'));
});
