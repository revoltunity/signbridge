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
