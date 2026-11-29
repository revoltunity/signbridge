# SignBridge — Patch rest-direction calibration

## Isi patch
- `web/src/lib/rigCalibration.js`
  - Mempertahankan `directionInParentSpace` untuk kompatibilitas panel lama.
  - Menambahkan `restDirectionInJointLocal` untuk arah ruas dalam koordinat lokal joint itu sendiri.
  - Untuk joint nonterminal, arah dihitung dari posisi dunia child joint lalu dikonversi ke local space joint.
  - Untuk joint terminal, arah dihitung dari centroid vertex `Nails` yang memiliki skin weight >= 0.5 pada tulang terminal terkait. Vertex diproses dengan skinning Three.js, lalu dikonversi ke local space tulang.
  - Tidak mengubah transformasi GLB, quaternion, bind pose, atau animasi.
- `web/src/pages/RigCalibrationPreview.jsx`
  - Menampilkan panel baru `Arah rest dalam local joint space`.
- `web/tests/rigCalibration.test.mjs`
  - Menambahkan pengujian arah local joint dan arah terminal dari mesh kuku berbobot.
- `RIG_REST_DIRECTION_REPORT.md/.json`
  - Laporan audit numerik dari GLB asli.

## Verifikasi yang dilakukan
- `npm test`: seluruh 5 test suite lulus.
- Parsing sintaks JS/JSX: OK.
- Helper terminal diuji terhadap GLB aktual dengan merekonstruksi skeleton dan skin mesh Nails dari data GLB; lima terminal menghasilkan arah dan jumlah vertex yang diharapkan.
- Build Vite dan browser belum diverifikasi di lingkungan audit ini.

## Batasan yang masih ada
Arah terminal adalah arah dari joint menuju centroid geometri kuku, bukan titik pusat fingertip anatomis yang diukur secara eksplisit. Ini cukup sebagai arah rest segment awal, tetapi bukan endpoint presisi.
Transformasi MediaPipe -> GLB masih `uncalibrated`. Empat capture sebelumnya tidak ditemukan sebagai file di dalam ZIP ini. Ringkasan numeriknya ada pada percakapan, tetapi koordinat lengkap tidak tersedia untuk fitting matematis. Tidak ada matriks kalibrasi atau quaternion produksi yang dibuat.

## Cara menerapkan
Ekstrak isi ZIP ke folder proyek `C:\AL KAUTSAR\DATA YAZID\LOMBA\UTAMA`, lalu gabungkan folder `web` dan izinkan replace untuk tiga file yang diperbarui. Laporan audit diletakkan di root `UTAMA`.

Setelah diterapkan:
```powershell
cd "C:\AL KAUTSAR\DATA YAZID\LOMBA\UTAMA\web"
npm test
```

Kemudian buka `http://localhost:5173/rig-calibration-preview.html` dan periksa panel baru `Arah rest dalam local joint space`.
