import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const rd = p => fs.readFileSync(new URL(p, import.meta.url));
const txt = p => rd(p).toString('utf8');

test('GLB tangan ringan untuk HP: <= 3 MB, semua tekstur <= 1024 px (bukan 6 x PNG 2048 px = ±130 MB memori GPU)', () => {
  const b = rd('../public/models/hand_anatomical_baked.glb');
  assert.ok(b.length <= 3 * 1024 * 1024, `GLB ${b.length} byte terlalu besar`);
  const jl = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const binStart = 20 + jl + 8;
  for (const im of j.images) {
    const bv = j.bufferViews[im.bufferView]; const d = b.subarray(binStart + (bv.byteOffset || 0), binStart + (bv.byteOffset || 0) + bv.byteLength);
    assert.equal(im.mimeType, 'image/jpeg');
    assert.equal(d[0], 0xff); assert.equal(d[1], 0xd8);                       // magic JPEG
    let i = 2, w = 0, h = 0;                                                  // cari SOF untuk ukuran
    while (i < d.length) { if (d[i] !== 0xff) { i++; continue; } const m = d[i + 1]; const len = d.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { h = d.readUInt16BE(i + 5); w = d.readUInt16BE(i + 7); break; } i += 2 + len; }
    assert.ok(w > 0 && w <= 1024 && h <= 1024, `${im.name}: ${w}x${h}`);
  }
  assert.equal(j.buffers[0].byteLength, b.length - (binStart));              // bin chunk konsisten
});

test('tidak ada path absolut /models/ di kode avatar (rusak bila situs di sub-folder); semua lewat BASE_URL', () => {
  for (const f of ['../src/components/SignStage.jsx', '../src/components/SignAvatar.jsx', '../src/pages/RigCalibrationPreview.jsx']) {
    const s = txt(f);
    assert.ok(!/['"]\/models\//.test(s), `${f} masih memakai '/models/...' absolut`);
    assert.ok(/BASE_URL/.test(s), `${f} tidak memakai BASE_URL`);
  }
});

test('galat model 3D ditangkap ModelBoundary (halaman tidak kosong) dan layar sentuh tidak terkunci scroll', () => {
  assert.ok(/ModelBoundary/.test(txt('../src/App.jsx')));
  assert.ok(/componentDidCatch|getDerivedStateFromError/.test(txt('../src/components/ModelBoundary.jsx')));
  const stage = txt('../src/components/SignStage.jsx');
  assert.ok(/pointer: coarse/.test(stage) && /webglcontextlost/.test(stage));
  assert.ok(/mapError/.test(stage), 'galat boneMap harus terlihat, bukan ditelan');
});

test('service worker tidak menyimpan/menyajikan HTML untuk berkas biner (cache beracun membuat model tak pernah termuat di HP)', async () => {
  const code = txt('../public/sw.js');
  const stores = new Map(); const listeners = {};
  const mkCache = name => { if (!stores.has(name)) stores.set(name, new Map()); const m = stores.get(name);
    return { match: async r => m.get(r.url), put: async (r, res) => { m.set(r.url, res); }, delete: async r => m.delete(r.url) }; };
  let body = '<!doctype html>', type = 'text/html; charset=utf-8';
  const mk = (b, t) => ({ status: 200, type: 'basic', headers: { get: () => t }, body: b, clone() { return { ...this }; } });
  const env = { URL, Promise, console,
    self: { location: { origin: 'https://x.id' }, registration: { scope: 'https://x.id/' }, clients: { claim: async () => {} }, skipWaiting() {}, addEventListener: (t, fn) => { listeners[t] = fn; } },
    caches: { open: async n => mkCache(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n) },
    fetch: async () => mk(body, type) };
  vm.createContext(env); vm.runInContext(code, env);
  const fire = async url => { let p; listeners.fetch({ request: { url, method: 'GET', mode: 'cors', headers: { has: () => false } }, respondWith: x => { p = x; } }); return p; };
  await fire('https://x.id/models/hand_anatomical_baked.glb');            // HTML palsu (SPA fallback)
  assert.equal(stores.get([...stores.keys()][0]).size, 0, 'HTML tidak boleh masuk cache');
  body = 'GLB'; type = 'model/gltf-binary';
  const ok = await fire('https://x.id/models/hand_anatomical_baked.glb');
  assert.equal(ok.body, 'GLB');
  assert.equal(stores.get([...stores.keys()][0]).size, 1, 'berkas asli harus tersimpan');
});

test('CSS responsif: dvh dipakai agar bilah alamat HP tidak memotong layout; tidak ada overflow horizontal global', () => {
  const css = txt('../src/styles.css');
  assert.ok(/min-height:\s*100dvh/.test(css));
  assert.ok(/overflow-x:\s*(hidden|clip)/.test(css));
  assert.ok(/safe-area-inset/.test(css));
  assert.ok(/viewport-fit=cover/.test(txt('../index.html')));
});
