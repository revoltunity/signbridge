SIGNBRIDGE - RIG CALIBRATION PATCH

Ekstrak isi folder web ke folder web proyek SignBridge (merge, jangan hapus folder yang ada).

File baru:
- web/src/lib/rigCalibration.js
- web/tests/rigCalibration.test.mjs
- web/src/pages/RigCalibrationPreview.jsx
- web/rig-calibration-preview.html

File diperbarui:
- web/package.json (menambahkan test rigCalibration dan script preview:rig)

Pastikan file asli ini tetap tersedia:
- web/public/models/hand_anatomical_baked.glb
- web/public/models/boneMap.json

Jalankan dari folder web:
  npm test
  npm run preview:rig

Buka:
  http://localhost:5173/rig-calibration-preview.html

Warna sumbu lokal: X merah, Y hijau, Z biru.
MediaPipe -> GLB sengaja berstatus UNCALIBRATED karena belum ada pasangan data landmark MediaPipe dan pose GLB yang diketahui sama secara fisik. Tidak ada sumbu/orientasi yang diasumsikan.
