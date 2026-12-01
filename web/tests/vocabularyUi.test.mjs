import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SIGN_PHOTO_FILES, VERIFIED_WORD_LIST } from '../src/lib/signGallery.js';
import { VERIFIED_SIGNS } from '../src/lib/signText.js';

const read = p => fs.readFileSync(new URL(p, import.meta.url));
const txt = p => read(p).toString('utf8');

test('9 kata terverifikasi = 9 foto isyarat (tidak kurang, tidak lebih)', () => {
  assert.equal(VERIFIED_WORD_LIST.length, 9);
  assert.deepEqual(Object.keys(SIGN_PHOTO_FILES).sort(), Object.keys(VERIFIED_SIGNS).sort());
});

test('setiap foto ada, JPEG valid, ringan (<= 120 KB) dan <= 640 px', () => {
  for (const [word, rel] of Object.entries(SIGN_PHOTO_FILES)) {
    const b = read(`../public/${rel}`);
    assert.ok(b.length > 5000 && b.length <= 120 * 1024, `${word}: ${b.length} byte`);
    assert.equal(b[0], 0xff); assert.equal(b[1], 0xd8);
    let i = 2, w = 0, h = 0;
    while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; } i += 2 + len; }
    assert.ok(w > 0 && Math.max(w, h) <= 640, `${word}: ${w}x${h}`);
  }
});

test('dialog: keterangan keterbatasan jujur + tabel (Teman Dengar) + galeri foto (Teman Tuli)', () => {
  const d = txt('../src/components/VocabularyDialog.jsx');
  assert.ok(/Tidak semua kosakata ada di web ini/.test(d));
  assert.ok(/belum memungkinkan/.test(d) && /pkplk\.kemendikdasmen\.go\.id\/sibi/.test(d));
  assert.ok(/<table/.test(d) && /scope="col"/.test(d) && /scope="row"/.test(d), 'tabel semantik');
  assert.ok(/sb-gallery/.test(d) && /<img/.test(d) && /alt=\{/.test(d), 'galeri dengan alt');
  assert.ok(!/classes|25 kata/.test(d), 'tidak menyebut kata lama');
});

test('App: tombol di kedua halaman membuka dialog yang sesuai; Escape menutup keduanya', () => {
  const a = txt('../src/App.jsx');
  assert.ok(/variant="table"/.test(a) && /variant="gallery"/.test(a));
  assert.ok(/setWordsOpen\(true\)[\s\S]*Tidak semua kosakata tersedia/.test(a));
  assert.ok(/setGalleryOpen\(true\)[\s\S]*Tidak semua kosakata tersedia/.test(a));
  assert.ok(/setGalleryOpen\(false\)/.test(a.slice(a.indexOf("e.key === 'Escape'"))));
});
