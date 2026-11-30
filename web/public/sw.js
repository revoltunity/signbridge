/* SignBridge service worker: kunjungan kedua dan seterusnya memuat model dari cache perangkat (instan, tahan sinyal buruk).
 * Tidak ada yang perlu diinstal pengguna. Naikkan VERSION bila berkas non-hash (.glb/.task/.wasm) diganti tanpa ganti nama.
 * Matikan sementara: buka situs dengan ?nosw (mendaftarkan ulang tidak terjadi dan cache dihapus). */
const VERSION = 'v2';
const CACHE = `signbridge-${VERSION}`;

const CACHE_FIRST = /\.(wasm|task|glb|woff2?)$|\/assets\//;   // besar / bernama hash: tidak berubah tanpa ganti nama
const REVALIDATE = /\/(models|mediapipe)\/.+\.(json|js)$/;     // kecil: sajikan cache, perbarui di belakang layar

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('signbridge-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

const cacheable = res => res && res.status === 200 && (res.type === 'basic' || res.type === 'default');
// Berkas biner (.glb/.task/.wasm) TIDAK boleh berupa HTML: host dengan SPA fallback / captive portal menjawab 200 + HTML,
// dan bila itu tersimpan, HP tidak akan pernah memuat model lagi (cache-first). Tolak HTML untuk semua selain navigasi.
const isHtml = res => /text\/html/i.test(res.headers?.get?.('content-type') || '');
const cacheableAsset = res => cacheable(res) && !isHtml(res);

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit && !isHtml(hit)) return hit;
  if (hit) await cache.delete(request);                     // buang entri lama yang ternyata HTML
  const res = await fetch(request);
  if (cacheableAsset(res)) cache.put(request, res.clone()).catch(() => {});
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  const network = fetch(request).then(res => { if (cacheableAsset(res)) cache.put(request, res.clone()).catch(() => {}); return res; });
  if (hit && !isHtml(hit)) { network.catch(() => {}); return hit; }
  return network;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (cacheable(res)) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch (error) {
    const hit = (await cache.match(request)) || (await cache.match(new URL('./', self.registration.scope).href));
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;                      // jangan campur respons parsial
  if (request.mode === 'navigate') { event.respondWith(networkFirst(request)); return; }
  if (CACHE_FIRST.test(url.pathname)) { event.respondWith(cacheFirst(request)); return; }
  if (REVALIDATE.test(url.pathname)) { event.respondWith(staleWhileRevalidate(request)); }
});
