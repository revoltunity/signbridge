# SignBridge — Pipeline Foto Upper-Body Tanpa Label

Paket ini mengekstrak landmark foto, mengelompokkan kandidat pose, membuat contact sheet, dan menyiapkan manifest berlabel setelah verifikasi manusia. **Cluster bukan label SIBI otomatis.**

## Instalasi (Windows PowerShell)
Gunakan Python 3.11 64-bit:
```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

## Jalankan
```powershell
python scripts/01_extract_landmarks.py --input "D:\FOTO_UPPERBODY" --output "D:\SIGNBRIDGE_WORK"
python scripts/02_cluster_poses.py --work "D:\SIGNBRIDGE_WORK" --clusters 0
python scripts/03_make_contact_sheets.py --work "D:\SIGNBRIDGE_WORK"
```
Buka `annotation_candidates.csv`, isi `sign_label`, `verified=yes`, dan `verified_by` hanya setelah label diperiksa oleh orang yang memahami SIBI. Lalu:
```powershell
python scripts/04_apply_labels.py --work "D:\SIGNBRIDGE_WORK"
```
Output akhir: `labeled_manifest.csv`.

## Batasan
Foto tunggal hanya mendukung pose statis. Jangan klaim model dapat mengenali urutan gerakan dari foto. Untuk training, pisahkan train/validation/test berdasarkan sesi atau subjek, bukan foto acak.
