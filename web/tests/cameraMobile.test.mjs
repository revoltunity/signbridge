import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shouldForceCpu } from '../src/lib/recognition/mediapipeAssets.js';

const txt = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const ANDROID = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

test('HP default CPU (GPU delegate di HP sering diam-diam tidak mengeluarkan landmark); laptop tetap GPU', () => {
  assert.equal(shouldForceCpu({ userAgent: ANDROID }), true);
  assert.equal(shouldForceCpu({ userAgent: IPHONE }), true);
  assert.equal(shouldForceCpu({ userAgent: DESKTOP, platform: 'MacIntel', maxTouchPoints: 5 }), true, 'iPad modern mengaku Mac');
  assert.equal(shouldForceCpu({ userAgent: DESKTOP, coarsePointer: true }), true);
  assert.equal(shouldForceCpu({ userAgent: DESKTOP, platform: 'Win32' }), false);
  assert.equal(shouldForceCpu({ userAgent: DESKTOP, platform: 'MacIntel', maxTouchPoints: 0 }), false);
});

test('?cpu dan ?gpu memaksa; ?gpu mengalahkan deteksi HP', () => {
  assert.equal(shouldForceCpu({ userAgent: DESKTOP, search: '?cpu' }), true);
  assert.equal(shouldForceCpu({ userAgent: ANDROID, search: '?gpu' }), false);
  assert.equal(shouldForceCpu({ userAgent: ANDROID, search: '?x=1&cpu' }), true);
});

test('handExtractor memakai shouldForceCpu; galat deteksi tidak lagi ditelan; avatar 3D dilepas di tab kamera', () => {
  assert.ok(/shouldForceCpu\(/.test(txt('../src/lib/recognition/handExtractor.js')));
  const app = txt('../src/App.jsx');
  assert.ok(/result\.status === 'error'/.test(app) && /Deteksi tangan gagal/.test(app));
  assert.ok(/mode !== 'text'\s*\n\s*\? null/.test(app), 'Hand3D harus tidak dirender saat tab kamera aktif');
  assert.ok(/\?debug|\[\?&\]debug/.test(app));
});

test('satu keluarga model aktif per tab: tab Teman Dengar membuang detektor tangan, tab kamera melepas avatar 3D', () => {
  const app = txt('../src/App.jsx');
  const m = /if \(mode === 'camera'\) \{([\s\S]*?)\n    \}\n([\s\S]*?)\[mode, runWarmUp\]/.exec(app);
  assert.ok(m, 'efek pergantian tab tidak ditemukan');
  assert.ok(/runWarmUp\(\)/.test(m[1]), 'tab kamera memuat detektor');
  assert.ok(/stopCamera\(\)/.test(m[2]) && /closeHandExtractor\(\)/.test(m[2]) && /resetWarmUp\(\)/.test(m[2]), 'tab teks mematikan kamera dan membuang detektor');
  assert.ok(!/window\.setTimeout\(\(\) => setStageEnabled/.test(app), 'tidak ada lagi pemuatan detektor saat halaman dibuka');
  assert.ok(/useGLTF\.clear\(MODEL_URL\)/.test(txt('../src/components/SignStage.jsx')), 'cache GLB dikosongkan saat avatar dilepas');
});

import { canMeterWhileListening, describeSpeechError } from '../src/lib/speech.js';

test('suara di HP: pengukur mic (getUserMedia) tidak dijalankan bersama SpeechRecognition; laptop tetap boleh', () => {
  assert.equal(canMeterWhileListening({ userAgent: ANDROID }), false);
  assert.equal(canMeterWhileListening({ userAgent: IPHONE }), false);
  assert.equal(canMeterWhileListening({ userAgent: DESKTOP, platform: 'MacIntel', maxTouchPoints: 5 }), false);
  assert.equal(canMeterWhileListening({ userAgent: DESKTOP, coarsePointer: true }), false);
  assert.equal(canMeterWhileListening({ userAgent: DESKTOP, platform: 'Win32' }), true);
  const app = txt('../src/App.jsx');
  assert.ok(/meterOk\) startMeter\(\); else/.test(app), 'startMeter hanya bila meterOk');
  assert.ok(/recognition\.start\(\)/.test(app) && /try \{ recognition\.start/.test(app), 'start() dibungkus try/catch');
});

test('pesan galat suara spesifik, bukan satu pesan umum "periksa izin"', () => {
  for (const code of ['not-allowed', 'no-speech', 'audio-capture', 'network', 'language-not-supported']) assert.ok(describeSpeechError(code).length > 10, code);
  assert.equal(describeSpeechError('aborted'), '');
  assert.notEqual(describeSpeechError('network'), describeSpeechError('audio-capture'));
});