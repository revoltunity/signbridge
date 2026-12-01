// Kamera hanya boleh melaporkan 9 kata terverifikasi; isyarat lain ditolak jujur (tidak dipaksa jadi salah satu dari 9).
import fs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { decide } from '../src/lib/recognition/decision.js';
import { featurize } from '../src/lib/recognition/handMlp.js';
import { createStaticEngine } from '../src/lib/recognition/staticEngine.js';
import { VERIFIED_SIGNS } from '../src/lib/signText.js';

const VERIFIED = Object.keys(VERIFIED_SIGNS);
const classes = JSON.parse(fs.readFileSync(new URL('../public/models/hand_mlp.json', import.meta.url), 'utf8')).classes;
const probsFor = (label, p = 0.95) => { const a = new Float32Array(classes.length).fill((1 - p) / (classes.length - 1)); a[classes.indexOf(label)] = p; return a; };

test('ada tepat 9 kata terverifikasi dan semuanya ada di kelas model', () => {
  assert.equal(VERIFIED.length, 9);
  for (const w of VERIFIED) assert.ok(classes.map(c => c.toLowerCase()).includes(w), `${w} tidak ada di model`);
});

test('kata lama di luar 9 (mis. Pulang, Nama, Jalan) tidak pernah dikonfirmasi, walau yakin 95%', () => {
  for (const old of classes.filter(c => !VERIFIED.includes(c.toLowerCase()))) {
    const d = decide(probsFor(old), classes, { allowedLabels: VERIFIED, minConfidence: 0.5, minMargin: 0.2 });
    assert.equal(d.status, 'unverified', `${old} lolos`);
    assert.ok(d.candidates.every(c => VERIFIED.includes(c.label.toLowerCase())), 'kandidat tidak boleh memuat kata lama');
  }
});

test('kata terverifikasi tetap terkonfirmasi bila yakin; tidak yakin = uncertain; tanpa allowedLabels perilaku lama', () => {
  assert.equal(decide(probsFor('Makan'), classes, { allowedLabels: VERIFIED }).status, 'confirmed');
  assert.equal(decide(probsFor('Makan', 0.3), classes, { allowedLabels: VERIFIED }).status, 'uncertain');
  assert.equal(decide(probsFor('Pulang'), classes, {}).status, 'confirmed');
});

test('mesin: isyarat di luar kosakata dilaporkan sebagai "unverified" sekali, bukan sebagai kata', () => {
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/handmlp.json', import.meta.url), 'utf8'));
  const toLm = hands => hands.map(h => h.map(([x, y, z]) => ({ x, y, z })));
  const sample = fx.cases[1], label = fx.model.classes[sample.label];
  const run = allowed => {
    const events = []; const eng = createStaticEngine({ model: fx.model, onEvent: e => events.push(e), decision: { minConfidence: 0.6, minMargin: 0.3, allowedLabels: allowed } });
    let t = 0;
    for (let i = 0; i < 30; i++) eng.push({ t: (t += 1 / 30), hands: toLm(sample.hands), width: 1280, height: 720 });
    for (let i = 0; i < 30; i++) eng.push({ t: (t += 1 / 30), hands: [], width: 1280, height: 720 });
    return events.filter(e => e.type === 'result');
  };
  const inVocab = run([label]); assert.equal(inVocab.length, 1); assert.equal(inVocab[0].status, 'confirmed');
  const outVocab = run(['__bukan_kata_ini__']);
  assert.equal(outVocab.length, 1); assert.equal(outVocab[0].status, 'unverified'); assert.ok(!outVocab.some(e => e.status === 'confirmed'));
  assert.equal(outVocab[0].candidates.length, 0, 'tidak ada kandidat di luar kosakata yang ditampilkan');
});

test('App memakai kosakata terverifikasi dan menampilkan jawaban jujur', () => {
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(/allowedLabels: REGISTERED_WORDS/.test(app));
  assert.ok(/Isyarat belum terverifikasi/.test(app) && /tidak menebak/i.test(app));
  assert.ok(!/classes\.length\} kata/.test(app), 'jumlah kelas model (25) tidak boleh tampil');
});