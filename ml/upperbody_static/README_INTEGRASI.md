# SignBridge — integrasi cepat Upper Body + Hands

Paket ini sengaja terpisah dari `landmark_mlp`, `image_cnn`, dan model web yang sedang dipakai.
Jangan salin hasil eksperimen ke `web/public/models` sebelum evaluasi selesai.

## 1. Salin folder `upperbody_static` ke:
`C:\AL KAUTSAR\DATA YAZID\LOMBA\UTAMA\ml\upperbody_static`

## 2. Jalankan dari PowerShell
```powershell
cd "C:\AL KAUTSAR\DATA YAZID\LOMBA\UTAMA"
.\.venv\Scripts\python.exe ml\upperbody_static\scripts\01_extract.py --data "PATH_DATASET_FOTO" --out ml\upperbody_static\results\landmarks.csv
```

Pose dan tangan diekstrak per foto. Dataset harus berbentuk:
`dataset\NamaKelas\foto.jpg`
Jika foto belum berada dalam subfolder kelas, jangan jalankan training dulu; ekstraksi tetap dapat dilakukan dengan folder kelas sementara, tetapi labelnya harus diverifikasi.

## 3. Buat lembar anotasi
```powershell
.\.venv\Scripts\python.exe ml\upperbody_static\scripts\02_prepare_labels.py --input ml\upperbody_static\results\landmarks.csv --out ml\upperbody_static\results\annotation.csv
```
Isi kolom `sign_label` secara manual. Kolom `verified` harus `yes` setelah label diperiksa manusia.
Cluster/kelompok visual bukan label SIBI.

## 4. Training setelah anotasi
```powershell
.\.venv\Scripts\python.exe ml\upperbody_static\scripts\03_train.py --input ml\upperbody_static\results\annotation.csv --out ml\upperbody_static\results\model.joblib
```

## Catatan penting
- Pipeline ini adalah baseline eksperimen foto statis, bukan penerjemah kalimat dan bukan model gerakan dinamis.
- Fitur mentah: Pose 33x4 + Hands 2x21x3 = 258 nilai, ditambah flag deteksi.
- Model hanya dilatih dari baris `verified=yes` dan `sign_label` terisi.
- Split dilakukan berdasarkan `group_id` (berbasis hash file; hash hanya menggabungkan file identik, bukan membuktikan sesi pengambilan).
- File produksi `web/public/models/hand_mlp.json` tidak disentuh.
- Jika foto tidak memiliki subfolder kelas, jangan memberi label otomatis berdasarkan nama folder induk yang tidak mewakili kata.
