# SIGNBRIDGE — Integrasi Avatar Anatomis Real-Time

## Perubahan
- `Hand3D.jsx` sekarang menampilkan `SignAvatar` yang memakai model anatomis `hand_anatomical_baked.glb`, bukan pose tangan statis.
- `handExtractor.js` tetap menghasilkan `hands` 2D yang sama untuk pipeline pengenalan. Ditambahkan `worldHands` dari MediaPipe `worldLandmarks` beserta handedness dan confidence.
- Avatar membaca frame 3D terbaru langsung dari modul extractor melalui render loop Three.js. `App.jsx`, kamera, speech, dan pipeline klasifikasi tidak diubah.
- `SignAvatar.jsx` menginspeksi skeleton GLB aktual, memetakan 20 ruas jari ke boneMap, lalu menggerakkan tulang sesuai landmark MediaPipe.
- `liveRetarget.js` membentuk basis telapak dari wrist/index MCP/middle MCP/pinky MCP. Basis MediaPipe disejajarkan dengan basis rest pose yang dihitung dari posisi joint GLB aktual; arah tiap ruas kemudian diubah ke ruang parent bone.
- Gerakan dihaluskan dengan quaternion slerp berbasis delta time. Saat tangan tidak terdeteksi, avatar kembali perlahan ke rest pose.
- Arah ruas terminal diambil dari geometri kuku yang memiliki skin weights pada bone distal, bukan memakai sumbu tebakan.

## Yang sengaja tidak dilakukan
- Tidak memasukkan matriks MediaPipe→GLB hard-coded.
- Tidak mengubah sumbu/rotasi GLB secara global.
- Tidak mengubah `App.jsx`, kamera, speech recognition, atau klasifikasi.
- Tidak mengubah dataset maupun model pengenalan.

## Batasan
- Model GLB ini satu tangan. Jika MediaPipe mendeteksi dua tangan, avatar menampilkan tangan dengan confidence tertinggi; pengenalan tetap menerima seluruh tangan seperti sebelumnya.
- Retarget menggunakan `worldLandmarks` MediaPipe dan basis telapak yang dihitung setiap frame. Ini menyelaraskan pose telapak dan ruas jari, tetapi bukan kalibrasi posisi tangan di ruang kamera atau translasi avatar.
- Akurasi visual tetap perlu diuji langsung di browser dengan beberapa orientasi tangan, terutama saat telapak hampir sejajar dengan arah kamera. Jika basis telapak degenerat, avatar mempertahankan pose terakhir sampai basis valid lagi.
- Build produksi belum dapat dijalankan pada lingkungan Linux pemeriksaan ini karena ZIP menyertakan binary optional Rollup untuk Windows. `npm test` dan parsing JSX/ESM berhasil; build perlu dijalankan di Windows pada mesin proyek.

## Verifikasi
- `npm test`: LULUS, termasuk 4 pengujian baru untuk basis telapak, penyelarasan basis, retarget bone pada ruang parent, dan konversi quaternion.
- Babel parser: semua file JS/JSX yang diubah berhasil diparse.
- `npm run build`: tidak dapat dieksekusi pada lingkungan Linux pemeriksaan ini karena `@rollup/rollup-linux-x64-gnu` tidak tersedia; error terkait binary platform, bukan error sintaks dari source yang diubah.

## Cara menjalankan
Di folder `UTAMA/web`:
```powershell
npm test
npm run dev
```
Buka `http://localhost:5173`, nyalakan kamera, lalu arahkan tangan ke kamera. Avatar anatomis pada bagian Model tangan 3D akan mengikuti tangan yang terdeteksi.
