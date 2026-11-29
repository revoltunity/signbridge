# CLEANUP_REPORT

Sumber: `UTAMA_1.zip`. Tidak ada commit, push, atau normalisasi line ending. `.git/`, `.venv/`, `node_modules/` tidak disentuh.

## Hasil uji (loop `node tests/*.test.mjs`, 11 suite)
| Suite | Sebelum | Sesudah |
|---|---|---|
| avatarFixes | pass 1 / fail 2 | pass 1 / fail 2 (TIDAK diubah, lihat keputusan di bawah) |
| avatarPose | 16 / 0 | 16 / 0 |
| bonemap, handmlp, referencePose, retarget, rigCalibration | OK | OK |
| liveRetarget | 5 / 0 | 5 / 0 |
| signPlayback | 8 / 0 | 8 / 0 |
| upperBody | 13 / 0 | 13 / 0 |
| upperBodyRetarget | 6 / 0 | 6 / 0 |

**Gate "0 kegagalan" TIDAK tercapai: 10 dari 11 suite lulus.**

## Keputusan `sign_poses.json` (Phase 2) — TIDAK dijalankan
Prompt menyebut file 9 kata sebagai regresi dan meminta pemulihan 25 kata. Namun 9 kata itu adalah keputusan pemilik proyek: hanya kata yang diverifikasi terhadap SIBI web Kementerian (kamu, kasih, makan, mari, rumah, saya, sedang, siapa, terima) yang boleh diperagakan, karena deadline. `signPlayback.test.mjs` dan `VERIFIED_SIGNS` memang menuntut 9 kata. Memulihkan 25 kata akan membatalkan keputusan itu dan membuat `signPlayback` gagal, jadi file dibiarkan apa adanya dan tidak ada test yang diubah.
`avatarFixes.test.mjs` adalah test era 25 kata (menuntut `jalan`, hash 23 kata lain) sehingga gagal. Pilihan untuk pemilik: (a) sesuaikan/arsipkan `avatarFixes.test.mjs` agar sesuai 9 kata, atau (b) kembali ke 25 kata dan ubah `signPlayback.test.mjs` serta `VERIFIED_SIGNS`.

## Build
`npm run build` TIDAK dijalankan: `node_modules` di snapshot berisi binary Windows (tanpa Rollup Linux) dan jaringan nonaktif. Karena itu `web/dist/` TIDAK dihapus (syarat: build sukses dulu) dan dikecualikan dari `UTAMA_clean.zip` karena usang dan bisa dibuat ulang. Jalankan `npm run build` di Windows lalu hapus `web/dist`.

## Dipindahkan / dihapus
| Dari | Ke | Alasan |
|---|---|---|
| `web/signbridge_rig_audit.zip` | `_archive/web/signbridge_rig_audit.zip` | dump kode lama (kode ada di repo) |
| `web/signbridge_source_only.zip` | `_archive/web/signbridge_source_only.zip` | dump kode lama |
| `web/signbridge_source_dump.txt` | `_archive/web/signbridge_source_dump.txt` | dump kode lama |
| `web/audit-glb.txt` | `_archive/web/audit-glb.txt` | output debugging sekali pakai |
| `web/audit-world.txt` | `_archive/web/audit-world.txt` | output debugging sekali pakai |
| `web/inspect-glb.mjs` | `_archive/web/inspect-glb.mjs` | skrip debugging sekali pakai |
| `web/inspect-world.mjs` | `_archive/web/inspect-world.mjs` | skrip debugging sekali pakai |
| `web/inspect-bind.mjs` | `_archive/web/inspect-bind.mjs` | skrip debugging sekali pakai |
| `web/inspect-bind-world.mjs` | `_archive/web/inspect-bind-world.mjs` | skrip debugging sekali pakai |
| `web/docs/render-check` | `_archive/web/docs/render-check` | screenshot render perbaikan lama |
| `AUDIT_SIGNBRIDGE.md` | `_archive/AUDIT_SIGNBRIDGE.md` | laporan historis |
| `AVATAR_POSE_FIX_REPORT.md` | `_archive/AVATAR_POSE_FIX_REPORT.md` | laporan historis |
| `AVATAR_RETARGET_FIX_REPORT.md` | `_archive/AVATAR_RETARGET_FIX_REPORT.md` | laporan historis |
| `AVATAR_SIBI_WORDS_REPORT.md` | `_archive/AVATAR_SIBI_WORDS_REPORT.md` | laporan historis |
| `SIGNBRIDGE_LIVE_AVATAR_REPORT.md` | `_archive/SIGNBRIDGE_LIVE_AVATAR_REPORT.md` | laporan historis |
| `SIGNBRIDGE_LIVE_AVATAR_FIX_REPORT.md` | `_archive/SIGNBRIDGE_LIVE_AVATAR_FIX_REPORT.md` | laporan historis |
| `RIG_REST_DIRECTION_REPORT.md` | `_archive/RIG_REST_DIRECTION_REPORT.md` | laporan historis |
| `RIG_REST_DIRECTION_REPORT.json` | `_archive/RIG_REST_DIRECTION_REPORT.json` | laporan historis |
| `PATCH_REST_DIRECTION_README.txt` | `_archive/PATCH_REST_DIRECTION_README.txt` | catatan patch lama |
| `README.txt` | `_archive/README.txt` | catatan lama (usang) |
| `ml/landmark_mlp/extract.py.backup` | `_archive/ml/landmark_mlp/extract.py.backup` | backup tergantikan |
| `ml/legacy_video_gru` | `_archive/ml/legacy_video_gru` | pipeline GRU video yang sudah pensiun |
| `ml/image_cnn` | `_archive/ml/image_cnn` | alternatif tak dipakai; akurasi 100% tidak dapat dipercaya (kebocoran foto burst) |
| `anatomical-hand-model-main` | `_archive/anatomical-hand-model-main` | repo pihak ketiga; GLB sudah disalin ke web/public/models (lisensi di THIRD_PARTY.md) |
| `avatar_upperbody` | `experimental/avatar_upperbody` | avatar upper body; bukan bagian produk |
| `SIGNBRIDGE_UPPERBODY_DATASET_PIPELINE` | `experimental/SIGNBRIDGE_UPPERBODY_DATASET_PIPELINE` | pipeline dataset upper body |
| `ml/upperbody_static` | `experimental/ml_upperbody_static` | eksperimen upper body statis |
| `export_signbridge_extratrees.py` | `experimental/export_signbridge_extratrees.py` | tidak direferensi kode |
| `web/public/models/hand_extratrees.json` | `experimental/hand_extratrees.json` | 6,4 MB, tidak direferensi kode |

Dihapus: seluruh `__pycache__/` (`ml/landmark_mlp/__pycache__`) dan `package-lock.json` root (stub 84 byte).
Tidak dihapus: `web/dist/` (lihat Build). Tidak di-dedupe: dua salinan `hand_landmarker.task`.

## Referensi yang ditemukan (tidak ada yang menahan pemindahan)
Hanya berkas yang ikut diarsipkan/dipindah yang saling menyebut (laporan lama, `ml/upperbody_static/README_INTEGRASI.md` menyebut `image_cnn`), dan `README.md` menyebut `ml/legacy_video_gru` (jalur sudah diperbarui). Tidak ada kode di `web/src`, `web/tests`, `web/tools`, `ml/landmark_mlp` yang menunjuk ke `_archive`/`experimental` (gate 4 bersih).

## Edit teks (hanya yang diizinkan)
`.gitignore` (+`_archive/`, `web/*.zip`, `*.backup`, CRLF dipertahankan), `web/public/models/README.txt`, `README.md` (bagian baru + satu jalur diperbarui), baru: `_archive/INDEX.md`, `experimental/README.md`, `THIRD_PARTY.md`.

## Ukuran (tanpa `.venv`, `node_modules`, `.git`)
Sebelum 310 MB; sesudah 310 MB di folder (berkas dipindah, bukan dibuang) termasuk `_archive` 165 MB, `experimental` 30 MB, `web/dist` 57 MB; **produk tanpa `_archive`: 146 MB**. `UTAMA_clean.zip` tanpa `_archive`, `.git`, `web/dist`.

## Git
Tidak ada commit. `git status`: 93 berkas tercatat terhapus (dipindah), 15 termodifikasi (termasuk CRLF lama), 2 untracked (`experimental/`, `THIRD_PARTY.md`); `_archive/` diabaikan git.

## Pertanyaan untuk pemilik
1. `avatarFixes.test.mjs`: opsi (a) atau (b) di atas?
2. Lisensi GLB tangan adalah CC BY-NC 4.0 (non-komersial). Aman untuk lomba/non-komersial; perlu dipertimbangkan bila dipakai komersial.
3. Jalankan `npm ci && npm run build` di Windows untuk memverifikasi build.
