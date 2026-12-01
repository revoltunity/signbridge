// Model isyarat: default kosong; muncul hanya untuk kata terverifikasi dengan jumlah tangan sesuai kata;
// kata di luar 8 kata -> "belum tersedia" (tanpa tangan). Teman Tuli: isyarat di luar 8 kata -> "belum tersedia" (teks + suara).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePoses, createSignPlayer } from '../src/lib/signPlayback.js';
import { VERIFIED_SIGNS } from '../src/lib/signText.js';

const json = JSON.parse(fs.readFileSync(new URL('../public/models/sign_poses.json', import.meta.url), 'utf8'));
const poses = parsePoses(json);
const txt = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const mk = () => { let clock = 0; const p = createSignPlayer({ poses, wordMs: 2000, transitionMs: 650, now: () => clock }); return { p, at: t => { clock = 0; return t; } }; };
const visibleSides = st => ['right', 'left'].filter(s => st.hands[s].visible);

test('default kosong: sebelum ada kata, tidak ada tangan yang tampil', () => {
  const { p } = mk();
  const st = p.sample(0);
  assert.deepEqual(visibleSides(st), []); assert.equal(st.word, null);
});

test('jumlah tangan yang tampil = jumlah tangan kata (rumah, sedang = 2; lainnya = 1)', () => {
  for (const word of Object.keys(VERIFIED_SIGNS)) {
    const { p } = mk(); p.play([word]);
    const st = p.sample(1500);                                      // di tengah kata
    const expected = poses.get(word).meta.handsInSigns;
    assert.equal(st.available, true, word);
    assert.equal(visibleSides(st).length, expected, `${word}: tangan tampil ${visibleSides(st)} vs ${expected}`);
    assert.equal(expected, ['rumah', 'sedang'].includes(word) ? 2 : 1, `${word} jumlah tangan di data`);
  }
});

test('kata di luar 8: tidak ada tangan, dilaporkan available:false; kembali kosong setelah selesai', () => {
  const { p } = mk(); const seen = []; p.subscribe(s => seen.push([s.word, s.available]));
  p.play(['pulang']);
  const st = p.sample(1500);
  assert.equal(st.available, false); assert.deepEqual(visibleSides(st), []);
  p.sample(3500);
  assert.deepEqual(seen, [['pulang', false], [null, false]]);
  assert.deepEqual(visibleSides(p.sample(9999)), []);
});

test('urutan campuran: tangan muncul, hilang pada kata tak tersedia, muncul lagi, kosong di akhir', () => {
  const { p } = mk(); p.play(['rumah', 'pulang', 'saya']);
  assert.equal(visibleSides(p.sample(1500)).length, 2);             // rumah
  assert.equal(visibleSides(p.sample(2000 + 1200)).length, 0);      // pulang (sudah selesai bertransisi keluar)
  assert.equal(visibleSides(p.sample(4000 + 1500)).length, 1);      // saya
  assert.equal(visibleSides(p.sample(6000 + 2000)).length, 0);      // selesai
});

test('UI: pesan "belum tersedia" di model (Teman Dengar) dan teks+suara (Teman Tuli)', () => {
  const a = txt('../src/App.jsx');
  assert.ok(/stageMessage/.test(a) && /belum tersedia/.test(a) && /sb-stage__empty/.test(a));
  assert.ok(/player\.play\(result\.words\.filter\(w => w\.status !== 'punctuation'\)/.test(a), 'semua kata dikirim ke pemutar');
  assert.ok(/NOT_AVAILABLE_SPEECH = 'Isyarat belum tersedia'/.test(a));
  assert.ok(/event\.status === 'unverified'[\s\S]{0,200}speakIndonesian\(NOT_AVAILABLE_SPEECH\)/.test(a), 'suara otomatis mengucapkan belum tersedia');
  assert.ok(/lastResult\?\.status === 'unverified' \? NOT_AVAILABLE_SPEECH/.test(a), 'tombol Dengarkan juga');
  assert.ok(/>Belum tersedia</.test(a), 'teks hasil Teman Tuli');
  assert.ok(/holder\.current\.visible = !!visible/.test(txt('../src/components/SignStage.jsx')));
});
