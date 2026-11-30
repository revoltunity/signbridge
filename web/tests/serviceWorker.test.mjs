import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

function makeEnv({ network }) {
  const stores = new Map();
  const listeners = {};
  const calls = [];
  const mkCache = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return { match: async r => m.get(typeof r === 'string' ? r : r.url)?.clone?.() ?? m.get(typeof r === 'string' ? r : r.url), put: async (r, res) => { m.set(typeof r === 'string' ? r : r.url, res); }, _m: m };
  };
  const res = (body, status = 200, type = 'basic') => ({ status, type, body, clone() { return { ...this }; } });
  const env = {
    URL, Promise, console,
    self: { location: { origin: 'https://signbridge.web.id' }, registration: { scope: 'https://signbridge.web.id/' }, clients: { claim: async () => {} }, skipWaiting() {}, addEventListener: (t, fn) => { listeners[t] = fn; } },
    caches: { open: async n => mkCache(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n) },
    fetch: async req => { calls.push(req.url); return network(req, res); },
  };
  env.self.caches = env.caches; env.self.fetch = env.fetch;
  vm.createContext(env); vm.runInContext(code, env);
  const fire = async (url, { method = 'GET', mode = 'cors', headers = {} } = {}) => {
    const request = { url, method, mode, headers: { has: k => k in headers } };
    let promise = null;
    listeners.fetch({ request, respondWith: p => { promise = p; } });
    return promise ? await promise : undefined;
  };
  return { fire, calls, stores, listeners, res, env };
}
const ok = body => async (req, res) => res(body);

test('wasm / model are cache-first: the second request never touches the network (instant on repeat visit)', async () => {
  const t = makeEnv({ network: ok('bytes') });
  await t.fire('https://signbridge.web.id/mediapipe/wasm/vision_wasm_internal.wasm');
  await t.fire('https://signbridge.web.id/mediapipe/wasm/vision_wasm_internal.wasm');
  await t.fire('https://signbridge.web.id/models/hand_landmarker.task');
  await t.fire('https://signbridge.web.id/models/hand_landmarker.task');
  assert.equal(t.calls.length, 2);
});

test('small json is stale-while-revalidate: cached copy served, refreshed in the background', async () => {
  let version = 1;
  const t = makeEnv({ network: async (_, res) => res(`v${version}`) });
  const a = await t.fire('https://signbridge.web.id/models/hand_mlp.json'); assert.equal(a.body, 'v1');
  version = 2;
  const b = await t.fire('https://signbridge.web.id/models/hand_mlp.json'); assert.equal(b.body, 'v1');   // stale
  await new Promise(r => setTimeout(r, 10));
  const c = await t.fire('https://signbridge.web.id/models/hand_mlp.json'); assert.equal(c.body, 'v2');   // refreshed
});

test('navigation is network-first with an offline fallback, so a new deploy is never hidden behind a stale index.html', async () => {
  let online = true;
  const t = makeEnv({ network: async (_, res) => { if (!online) throw new Error('offline'); return res('<html>baru</html>'); } });
  const a = await t.fire('https://signbridge.web.id/', { mode: 'navigate' }); assert.match(a.body, /baru/);
  online = false;
  const b = await t.fire('https://signbridge.web.id/', { mode: 'navigate' }); assert.match(b.body, /baru/);
});

test('ignores non-GET, cross-origin, range requests and unknown paths; never caches errors or opaque responses', async () => {
  const t = makeEnv({ network: async (_, res) => res('x', 404) });
  assert.equal(await t.fire('https://signbridge.web.id/models/hand_landmarker.task', { method: 'POST' }), undefined);
  assert.equal(await t.fire('https://cdn.example.com/a.wasm'), undefined);
  assert.equal(await t.fire('https://signbridge.web.id/models/hand_landmarker.task', { headers: { range: 'bytes=0-9' } }), undefined);
  assert.equal(await t.fire('https://signbridge.web.id/api/other'), undefined);
  await t.fire('https://signbridge.web.id/models/hand_landmarker.task');          // 404
  await t.fire('https://signbridge.web.id/models/hand_landmarker.task');
  assert.equal(t.calls.length, 2, '404 tidak boleh di-cache');
});

test('activate removes old SignBridge caches only', async () => {
  const t = makeEnv({ network: ok('x') });
  t.stores.set('signbridge-v0', new Map()); t.stores.set('other-app', new Map());
  let p; t.listeners.activate({ waitUntil: x => { p = x; } }); await p;
  assert.ok(!t.stores.has('signbridge-v0')); assert.ok(t.stores.has('other-app'));
});
