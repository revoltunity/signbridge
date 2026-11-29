# Perbaikan avatar kata → SIBI (tahap 1)

## Temuan penyebab (terbukti dari kode + data)
- Pose tiap kata = **satu foto-pose** dari `landmarks.npz` (`ml/landmark_mlp/make_sign_poses.py`), bukan gerakan. Jumlah tangan ditentukan mayoritas sampel (`>=50%` dua tangan).
- Dataset: MediaPipe sering hanya mendeteksi satu tangan pada kata dua-tangan → jumlah tangan salah.
  | Kata | n=0 | n=1 | n=2 |
  |---|---|---|---|
  | jalan | 0 | 135 | 65 |
  | kasih | 22 | 141 | 37 |
  | makan | 78 | 120 | 2 |
  | nama | **162** | 34 | 4 |
  | selamat | 0 | 198 | 101 |
  | siapa | 24 | 176 | 0 |
  | tolong | 17 | 179 | 4 |
- Sisi tangan tunggal **tidak tercatat** di dataset; dipilih voting 3 sinyal. Kepercayaan voting hanya 0,5 untuk jalan, makan, selamat, siapa → sisi bisa salah.
- Dispersi rata-rata tinggi (nama 1,13; kasih 0,47) → rata-rata 12 sampel yang berbeda = bentuk tangan kabur.
- Kode solver/rig/koordinat: **bukan** penyebab (tes round-trip lulus).

## Perubahan
- `ml/landmark_mlp/make_sign_poses.py`: `FORCE_TWO={'jalan'}` (dua tangan dari 65 sampel dua-tangan nyata), `FORCE_SIDE={'siapa':'right'}` (titik dicerminkan agar chirality konsisten).
- `web/public/models/sign_poses.json`: hanya `jalan` dan `siapa` berubah (23 kata lain identik, dijaga tes sha1).
- Tes baru: `web/tests/avatarFixes.test.mjs` + `fixtures/sign_poses_unchanged.sha1.json`; masuk `npm test`.

## Belum diverifikasi / belum bisa
- Tidak ada video referensi SIBI di proyek → bentuk tangan, orientasi, dan lintasan gerak **belum diverifikasi** terhadap SIBI.
- nama, tolong: data dua-tangan hanya 4 sampel → tidak bisa diturunkan tanpa referensi.
- `npm run build` dan tampilan browser belum dijalankan.
