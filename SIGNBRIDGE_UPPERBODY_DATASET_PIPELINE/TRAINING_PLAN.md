# Training berikutnya
- Hanya gunakan labeled_manifest.csv yang sudah diverifikasi.
- Split data berdasarkan subjek atau sesi pengambilan; jangan split acak per foto.
- Mulai dari klasifikasi pose statis berbasis landmark.
- Simpan label map, preprocessing, versi dataset, dan metrik per kelas.
- Uji pada subjek/sesi yang tidak pernah muncul saat training.
- Foto tidak mengajarkan urutan gerakan; model temporal memerlukan klip/video berurutan.
