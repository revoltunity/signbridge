# SignBridge — Perbaikan Retarget Avatar Anatomis (MediaPipe → GLB)

## Akar masalah (terbukti, bukan tebakan)
1. **Rotasi arah dua kali.** `SignAvatar.jsx` menjalankan `targetDirectionWorld.applyQuaternion(alignmentDelta)`. Root sudah diputar dengan `alignmentDelta`, sehingga frame dunia avatar sama dengan frame MediaPipe; arah landmark sudah benar di frame itu. Rotasi kedua memutar semua ruas jari menjauhi telapak.
2. **Tidak ada konversi koordinat.** MediaPipe: y ke bawah, z menjauhi kamera. Three.js: y ke atas, z ke arah penonton. Dipakai mentah, tangan terbalik. Sekarang `(x,y,z) → (x,−y,−z)` (rotasi proper 180° sumbu X).
3. **Chirality/handedness tidak ditangani.** GLB adalah tangan **kanan** (kuku di sisi −Z; terdeteksi otomatis). Tangan berbentuk kiri menghasilkan basis telapak yang tercermin, jari menekuk ke punggung tangan. Kini bentuk kiri dicerminkan pada bidang sagital telapak (arah jari & normal telapak tetap). Data capture membuktikan: label "Right" pada frame tanpa mirror = bentuk kanan (jari mengepal menekuk ke −z basis telapak). Label yang berkedip diredam (hysteresis 8 frame) dan dikalahkan oleh arah tekukan jari bila bukti kuat.
4. **Twist tulang tidak ditentukan.** Hanya arah yang dipakai (`setFromUnitVectors`), jadi puntiran akumulatif/acak. Kini tiap tulang memakai frame penuh: sumbu lateral telapak (atau sumbu engsel terukur untuk jari yang menekuk); ibu jari mewarisi twist dari parent + swing minimal (CMC pelana tidak punya satu sumbu engsel).
5. **Arah tulang terminal salah.** Centroid kuku miring 5–12° ke sisi dorsal → ujung jari melorot. Terbukti semua offset child non-terminal tepat di +Y lokal, maka terminal memakai +Y (diverifikasi saat load; fallback ke kuku bila konvensi tidak berlaku).
6. **Titik wrist rest salah.** Basis telapak rest kini memakai asal `*_meta` (setara landmark 0), bukan pivot `radius_ulna`.
7. **Lag bertingkat.** Per-tulang `slerp` terhadap parent yang juga masih tertinggal. Kini solusi dihitung penuh dari target (parent→child), dihaluskan di level landmark (One-Euro + easing per render frame).
8. **Frame basi.** Frame >350 ms dianggap tidak ada tangan; avatar kembali halus ke rest.
9. **Tambahan:** batas anatomis (sudut tekuk & kerucut metakarpal), `thumb_trapez` rigid (landmark CMC hanya noise), rotasi di sekitar pusat telapak agar tangan tidak keluar frame.

Struktur skeleton, GLB, boneMap, pipeline recognition, kamera, speech: **tidak diubah**.

## File
Baru: `web/src/lib/handAvatarRig.js`, `web/src/lib/handPoseFilter.js`, `web/tests/avatarPose.test.mjs`, `web/tests/helpers/{loadRig,poseTools}.mjs`, `web/tests/fixtures/reference-poses.json`, `web/tools/{dump_poses.mjs,render_poses.py}`, `web/docs/render-check/*.png`.
Diubah: `web/src/components/SignAvatar.jsx`, `web/src/lib/recognition/handExtractor.js` (hanya tambah `receivedAt`; output recognition sama), `web/package.json` (script test).
`liveRetarget.js` tidak diubah (masih dipakai tes lama).

## Pengujian
`npm test`: semua suite lulus (5 lama + 15 baru). Tes baru memakai GLB asli di Node:
- Rest pose di-feed balik → rotasi tulang identik (<0,05°).
- 300 pose anatomis acak + rotasi global acak: error arah ruas median 0,000°, p95 0,000°; twist lokal p95 jari <9°, ibu jari <12° (median 1–4°).
- Hasil identik pada 200 orientasi tangan berbeda; tangan kiri ≡ tangan kanan setara (mirror & non-mirror).
- Jari selalu menekuk ke sisi telapak; label handedness salah tidak membalik kepalan; palm degenerat → null.
- 4 capture MediaPipe nyata: finite, terbatas, tanpa scaling tulang.
- Sapuan terbuka→kepal→tunjuk sambil berputar 360°: tidak ada lompatan rotasi (>12°/langkah).
- Mesh ter-skin tidak NaN/meledak; pusat telapak tetap saat rotasi; filter menurunkan noise.
- Render offline (`web/docs/render-check`): lama vs baru untuk telapak terbuka, kepal, menunjuk, ibu jari, punggung tangan, samping, miring, rotasi acak, dan 4 capture nyata.

## Batasan jujur
- **`vite build` tidak dapat dijalankan di sini**: `node_modules` berisi binary Windows saja dan jaringan nonaktif. Sintaks semua file diparse (Babel) dan logika diuji di Node, tetapi build produksi & tampilan di browser dengan kamera **belum** saya jalankan. Jalankan `npm run build` di mesin Anda.
- Render "LAMA" pada gambar adalah rekonstruksi offline logika lama, bukan tangkapan layar browser.
- Hanya arah ruas yang diretarget (tanpa translasi/skala); proporsi avatar tetap. Twist ibu jari adalah perkiraan.
- Avatar adalah tangan kanan; tangan kiri ditampilkan sebagai cerminnya. Tampilan mengikuti pratinjau kamera yang dicerminkan (`MIRROR_VIEW` di `SignAvatar.jsx`).
- Debug panel bisa dinyalakan lewat `sign-avatar-preview.html`.

## Menjalankan
```powershell
cd UTAMA\web
npm install   # bila perlu
npm test
npm run build
npm run dev   # buka http://localhost:5173, nyalakan kamera
```

## Pembaruan: dua tangan + suara otomatis
- `web/src/lib/handSlots.js` (baru): menugaskan tangan terdeteksi ke dua avatar sekali per frame. Dua tangan dengan label berbeda → per bentuk; label sama (salah deteksi) → per posisi layar; satu tangan → avatar sesuai bentuknya (dengan peredam label berkedip).
- `Hand3D.jsx`: dua avatar berdampingan. Kiri = tangan kiri Anda, kanan = tangan kanan Anda (mengikuti pratinjau kamera yang dicerminkan). Avatar kanan memakai GLB yang sama, titik dicerminkan lalu kanvas di-flip `scaleX(-1)`, sehingga tampil sebagai tangan kiri tanpa mengubah GLB.
- `SignAvatar.jsx`: prop `slot`; logika solver tidak berubah.
- `App.jsx`: isyarat terkonfirmasi (bukan duplikat) langsung dibacakan; tombol "Suara otomatis: Hidup/Mati" untuk mematikan. Tombol Dengarkan tetap ada.
- Tes baru: penugasan dua tangan, label sama, satu tangan (16 tes avatar, semua lulus).
- Belum diuji di browser: browser dapat menunda suara sampai ada interaksi pengguna; klik tombol kamera biasanya sudah cukup.

## Pembaruan 2: kata → isyarat dari data nyata, reset otomatis, sudut pandang penonton
**Koreksi penting:** model GLB secara fisik adalah tangan **KIRI** (jempol di sisi −X dengan telapak menghadap penonton). Nama "kanan" pada kode solver kamera adalah label chirality MediaPipe, bukan sisi fisik. Perhitungan solver tidak terpengaruh (semuanya relatif).

1. **Reset otomatis:** `staticEngine` punya opsi `rearmAfterConfirm` (aktif di App). Setelah satu isyarat dikenali dan dibunyikan, mesin langsung siap untuk isyarat berikutnya tanpa tangan turun. Isyarat yang sama yang hanya ditahan tidak diulang; kata yang sama baru dihitung lagi setelah tangan turun atau isyarat berganti. Ada tes.
2. **Model tangan hanya untuk kata → isyarat:** tidak lagi mengikuti kamera. Bekerja saat tombol Terjemahkan ditekan: kata yang dikenali dimainkan berurutan (ada Putar ulang / Berhenti). Dua tangan dalam satu kanvas (satu halaman, kolom Teman Dengar).
3. **Pose tidak dikarang:** `ml/landmark_mlp/make_sign_poses.py` menurunkan pose 25 kata dari `landmarks.npz` (4.999 foto nyata): medoid sampel, dirata-ratakan dengan 12 tetangga terdekat → `web/public/models/sign_poses.json`. Dua tangan memakai pasangan nyata beserta posisi relatifnya. Kiri/kanan tangan tunggal tidak tercatat di dataset, jadi ditentukan lewat voting 3 sinyal (pengklasifikasi bentuk tangan akurasi 85% lintas-kelas, arah tekukan jari, posisi) dan dikoreksi bukti tekukan kuat.
4. **Sudut pandang penonton:** kamera 3D di depan penanda; tangan kanan penanda tampil di sisi kiri layar. Foto diasumsikan tidak dicerminkan (`MIRRORED_PHOTOS` di skrip).
5. **Terpelintir:** transisi antar pose kini di ruang sendi (tiap ujung di-solve lalu rotasi tulang di-slerp) → lompatan maksimum 4,2°/frame (sebelumnya 177° saat memadukan posisi landmark). Tanda sumbu engsel tidak lagi dibalik berdasarkan dot-product (penyebab flip 180°). Ruas distal dipaksa sebidang dengan engsel PIP (DIP parallel PIP).
6. **Tes:** `tests/signPlayback.test.mjs` (25 kata ada, solve di rig asli, mesh utuh, sisi konsisten dengan tekukan jari, timeline, kontinuitas) dan tes rearm. Render 25 kata: `web/docs/render-check/25_kata_sudut_pandang_penonton.png`.

**Batasan:** dataset berisi foto statis, jadi tiap kata adalah satu pose kunci (ditahan ±2 dtk), bukan gerakan; kata yang aslinya bergerak (mis. "Pulang", "Jalan") hanya tampil pada pose fotonya. Jumlah tangan per kata ditentukan dari mayoritas sampel (kata ambigu: Apa 40% dua tangan, Mau 55%, Selamat 34%, Terima 35%, Jalan 33%). Pose belum dibandingkan dengan referensi resmi SIBI. Kedalaman antar tangan tidak tercatat (tangan sejajar di bidang yang sama; "Siang" memiliki jarak tangan data yang lebar). Build browser belum dijalankan.

## Pembaruan 3: avatar upper body rigged (folder `avatar_upperbody/`)
Model humanoid bagian atas dengan Armature lengkap (55 bone: kepala, leher, torso, bahu, lengan, siku, pergelangan, telapak, 5 jari × 2 tangan; T-pose), skin weights, GLB ringan (±130 KB) dan retargeting MediaPipe Pose + Hands. **Avatar tangan lama tidak diubah** dan tetap menjadi cadangan. Lihat `avatar_upperbody/README.md`. Perubahan kecil pada kode lama hanya penambahan (parameter `chiralSign`, `buildHandRigFromBones`, argumen target pada `updatePalmPivot`); seluruh tes lama tetap lulus. File `.blend` belum dibuat karena Blender tidak tersedia di lingkungan pembuatan.
