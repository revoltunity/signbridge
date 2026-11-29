# SignBridge — Perbaikan retarget avatar anatomis real-time

Tanggal: 2026-11-28

## Basis pengerjaan

Perubahan dibuat langsung pada source proyek `UTAMA` yang diberikan. Model `hand_anatomical_baked.glb`, skeleton 21 joint, `boneMap.json`, `App.jsx`, extractor MediaPipe, dan pipeline pengenalan dipertahankan.

## Akar masalah yang ditemukan

`SignAvatar.jsx` menghitung `alignmentDelta` dari basis rest telapak GLB ke basis telapak MediaPipe live. Delta tersebut memang diperlukan untuk mengarahkan root avatar ke orientasi telapak yang sedang terdeteksi.

Namun arah ruas jari dihitung dari `worldLandmarks` MediaPipe. Data ini sudah berada dalam koordinat dunia MediaPipe. Kode lama masih melakukan:

```js
targetDirectionWorld.normalize().applyQuaternion(alignmentDelta);
```

Akibatnya, arah ruas jari diputar sekali lagi oleh delta yang sama. Ketika telapak berubah orientasi, arah ruas menjadi tidak konsisten terhadap root yang telah disejajarkan. Ini adalah kesalahan ruang koordinat yang nyata, bukan sekadar masalah smoothing.

## Perbaikan

1. Menambahkan `getMediaPipeWorldDirection()` pada `src/lib/liveRetarget.js` untuk membentuk vektor ruas langsung dari dua landmark dunia dan menolak ruas nol.
2. `SignAvatar.jsx` sekarang memakai arah MediaPipe world tersebut apa adanya. `alignmentDelta` hanya dipakai untuk menyelaraskan root GLB, tidak diaplikasikan ulang ke vektor live.
3. Perhitungan target quaternion tetap mengubah arah dunia ke parent-space memakai quaternion parent aktual, lalu membandingkannya dengan arah rest ruas dalam parent-space.
4. Tidak mengubah GLB, bind pose, hierarki skeleton, classifier, dataset, speech, maupun kamera.
5. Menambahkan dua test regresi untuk mencegah rotasi kedua dan untuk menolak ruas degenerat.

## Validasi

- `npm test`: LULUS, seluruh 5 suite dan 7 subtest liveRetarget.
- Build produksi: BELUM TERVERIFIKASI. Perintah `node node_modules/vite/bin/vite.js build` gagal karena ZIP membawa `node_modules` Windows dan tidak memiliki paket native Rollup Linux (`@rollup/rollup-linux-x64-gnu`). Ini masalah dependensi platform pada lingkungan pemeriksaan, bukan error source yang terdeteksi.
- Pengujian visual webcam real-time: BELUM DAPAT DIVERIFIKASI di lingkungan ini. Perlu dijalankan pada browser Windows dengan kamera untuk memeriksa orientasi telapak, tangan mengepal, menunjuk, ibu jari, dan tampak samping.

## File yang diubah

- `web/src/components/SignAvatar.jsx`
- `web/src/lib/liveRetarget.js`
- `web/tests/liveRetarget.test.mjs`

## Cara menjalankan di Windows

Di PowerShell:

```powershell
cd "C:\AL KAUTSAR\DATA YAZID\LOMBA\UTAMA\web"
npm install
npm test
npm run build
npm run dev
```

Buka `http://localhost:5173`, izinkan kamera, lalu uji telapak terbuka, mengepal, menunjuk, gerakan ibu jari, tampak telapak/punggung/samping, dan perpindahan posisi tangan.

Catatan: perbaikan ini menghilangkan rotasi ganda yang terbukti pada alur arah ruas. Ia belum boleh disebut validasi akhir anatomi sebelum pengujian visual langsung pada kamera dilakukan.
