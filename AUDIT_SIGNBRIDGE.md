# SignBridge — hasil audit ZIP

Tanggal audit: 28 November 2026  
Sumber: `UTAMA.zip` yang diunggah pada percakapan ini.

## Ringkasan kondisi aktual

Proyek React/Vite yang sudah ada berhasil ditemukan. Aplikasi tidak dibuat ulang. Struktur utama, dependensi, kode pengenalan, model GLB, `boneMap.json`, halaman kalibrasi, dan lima test suite diperiksa.

### Yang sudah tersedia

- React 18 + Vite; dependensi proyek mencantumkan Three.js 0.170, React Three Fiber 8, Drei 9, dan MediaPipe Tasks Vision.
- Input teks dan input suara Bahasa Indonesia melalui Web Speech API.
- Pipeline pengenalan pose statis dua tangan melalui MediaPipe dan MLP browser.
- Model MLP aktif memiliki 25 kelas dan `feature_dim: 131`.
- `SignAvatar.jsx` dapat memuat GLB anatomi; halaman preview rig dan capture referensi juga tersedia.
- `boneMap.json` memuat 21 entri tulang dan cakupan landmark 0–20.
- Schema capture v2 menyimpan image landmarks, worldLandmarks, handedness, ukuran frame, dan `isMirrored`.
- Lima test suite ada dan lulus setelah koreksi audit di patch ini.

### Batasan yang ditemukan

1. `VERIFIED_SIGNS` di `src/lib/signText.js` masih kosong. Akibatnya, parser teks belum memiliki kosakata gerakan SIBI terverifikasi untuk dimainkan.
2. `App.jsx` masih merender `Hand3D.jsx`, yaitu prototipe dua tangan berbasis geometri sederhana untuk pose contoh NAMA. `SignAvatar.jsx` (model GLB anatomi) belum dihubungkan ke alur utama.
3. `SignAvatar.jsx` hanya memuat dan memeriksa model; belum menerapkan pose/animasi retargeting.
4. `retarget.js` menghasilkan pose abstrak dan sengaja menolak konfigurasi tanpa `coordinateMatrix` dan `restDirection`. Hasil quaternion belum aman dipasang langsung pada `Bone.quaternion` karena ruang koordinat dan komposisi terhadap bind/rest quaternion belum dituntaskan.
5. Model GLB memiliki dua animasi bawaan (`Pose_OK`, `RigAction`), tetapi keberadaan animasi itu bukan bukti bahwa gerakannya adalah kosakata SIBI.
6. Model klasifikasi aktif adalah MLP pose statis, bukan model temporal. Isyarat yang memerlukan lintasan/urutan gerak tidak bisa dianggap terwakili oleh satu pose.
7. Folder `ml/legacy_video_gru` dan `ml/image_cnn` ada, tetapi tidak menjadi pipeline inferensi web aktif menurut kode dan README.

## Hasil pemeriksaan model GLB

Pemeriksaan langsung pada struktur GLB menemukan:

- 24 node, 1 skin, 21 joints.
- Dua skinned mesh: `Hand` dan `Nails` pada node GLB (mesh internal bernama `Hand_Mesh` dan `Nails_Mesh`).
- Dua animasi bawaan, masing-masing 63 channel.
- Hierarki lima rantai jari berada di bawah `radius_ulna`.
- Transformasi node dan 21 inverse-bind matrices konsisten: hasil `inverseBindMatrix × jointWorldBindMatrix` memiliki galat maksimum sekitar `6.97e-6` dari matriks identitas. Ini memvalidasi konsistensi bind pose GLB; **bukan** kalibrasi koordinat MediaPipe.

Sumbu lokal dan quaternion memang berbeda antar tulang, khususnya ibu jari dan tulang pangkal jari. Karena itu satu sumbu global tidak boleh dipaksakan ke semua jari.

### Koreksi audit pada patch

Sebelumnya, `rigCalibration.js` menggunakan `joint.position` sebagai fallback arah ketika tulang tidak memiliki child bone. Untuk tulang distal, nilai itu adalah offset dari parent menuju joint tersebut (ruas sebelumnya), bukan arah dari joint distal menuju fingertip yang dipetakan. Ini dapat memberi laporan arah ruas distal yang keliru.

Patch menghapus fallback tersebut. Arah ruas hanya dilaporkan bila ada child-bone offset aktual. Untuk tulang terminal, arah dinyatakan belum tersedia dan harus diturunkan dari geometri/skin bind mesh. Test regresi ditambahkan untuk memastikan offset parent tidak disalahartikan sebagai arah fingertip.

## Evaluasi model MLP yang ada

Model web berisi 25 kelas. Laporan training yang disertakan mencatat:
- validation accuracy: 98.98%
- test accuracy: 95.20%

Angka tersebut adalah hasil split dataset yang dilaporkan, bukan jaminan akurasi penggunaan nyata. Laporan training sendiri memperingatkan bahwa pembagian grup berdasarkan blok nomor file merupakan heuristik, bukan bukti bahwa grup benar-benar sesi perekaman terpisah.

## Capture referensi

ZIP ini memuat implementasi capture dan schema v2, tetapi tidak memuat file ekspor JSON empat capture yang pernah dianalisis pada percakapan sebelumnya. Data empat capture tersebut tidak diminta untuk diambil ulang. Hasil analisis sebelumnya tetap menjadi konteks; file JSON perlu disertakan dalam paket kerja bila ingin audit numerik yang dapat direproduksi hanya dari ZIP.

## Pengujian

`npm test` berhasil:
- `handmlp.test`
- `bonemap.test`
- `retarget.test`
- `rigCalibration.test`
- `referencePose.test`

`npm run build` belum dapat diverifikasi di lingkungan audit ini. ZIP menyertakan `node_modules` dari lingkungan Windows, sedangkan audit dijalankan di Linux; executable `.bin/vite` tidak memiliki bit executable dan paket optional Rollup untuk Linux tidak tersedia. Ini adalah ketidakcocokan dependency tree lintas platform pada lingkungan audit, bukan bukti bahwa source build gagal di Windows. Jalankan `npm ci` di Windows proyek untuk build bersih.

## Urutan teknis selanjutnya

1. Turunkan arah ruas terminal dari skin mesh dan inverse-bind data GLB, bukan dari posisi parent.
2. Gunakan empat capture yang sudah ada untuk mengevaluasi basis telapak dan handedness; jangan membuat matriks final sebelum pemadanan landmark/ruas dan residual error dapat dibuktikan.
3. Pisahkan transformasi koordinat global, orientasi root/pergelangan, dan delta rotasi lokal setiap tulang.
4. Baru setelah itu uji retargeting pada preview rig, lalu integrasikan GLB ke alur utama tanpa mengubah pengenalan kamera/speech yang sudah ada.
5. Tambahkan kosakata SIBI hanya dari referensi gerakan yang dapat diverifikasi; jangan mengisi `VERIFIED_SIGNS` dengan pose tebakan.
