# SignBridge

Penerjemah dua arah antara **Bahasa Indonesia** dan **SIBI** (Sistem Isyarat Bahasa Indonesia) yang berjalan di browser, untuk membantu komunikasi di kelas inklusif.

- **Website:** `[signbridge.web.id]`
- **Sub-tema:** Minimnya Akses Pendidikan Inklusif bagi Anak Berkebutuhan Khusus (Website Development)
- **Status:** tahap pengembangan; kosakata masih terbatas (lihat [Batasan](#batasan-yang-diketahui))

## Latar belakang

Di kelas inklusif, siswa Tuli dan guru atau teman sekelas yang mendengar sering tidak berbagi bahasa yang sama. Kebanyakan orang yang mendengar tidak mengenal SIBI, sedangkan siswa Tuli tidak selalu dapat mengandalkan suara atau teks yang cepat. Akibatnya komunikasi sederhana sehari-hari di kelas menjadi hambatan, dan materi belajar jarang tersedia dalam bentuk visual isyarat.

SignBridge mencoba menjembatani hal itu dengan alat yang dapat dibuka langsung di browser, tanpa instalasi dan tanpa perangkat khusus selain kamera dan mikrofon.

## Tujuan dan pengguna sasaran

**Tujuan:** membantu percakapan dasar antara orang yang mendengar dan pengguna SIBI, serta menjadi alat bantu belajar isyarat lewat peragaan visual.

**Pengguna sasaran:**
- Siswa Tuli atau tunarungu yang memakai SIBI.
- Guru, teman sekelas, dan keluarga yang mendengar dan belum mengenal SIBI.

## Fitur

Aplikasi punya dua halaman, dipilih lewat tab di bagian atas.

### Teman Dengar (Indonesia → SIBI)
Untuk orang yang mendengar agar dapat "berbicara" dengan pengguna SIBI.
- Input teks atau suara (tombol "Tekan untuk bicara"). Teks hasil suara mengisi kotak teks secara bertahap.
- Saat merekam, gelombang suara ditampilkan. Di laptop gelombang mengikuti volume mikrofon; di ponsel gelombang berupa animasi agar mikrofon tidak berebut dengan pengenal suara.
- Setiap kata diperagakan oleh avatar tangan 3D secara otomatis, tanpa perlu menekan tombol terjemahkan. Tombol "Putar ulang" dan "Berhenti" tersedia.
- Kata yang belum tersedia ditandai di daftar kata, disertai keterangan dan tombol "Cek kata yang tersedia".

### Teman Tuli (SIBI → Indonesia)
Untuk pengguna SIBI agar isyaratnya terbaca sebagai teks dan suara.
- Kamera membaca isyarat tangan; hasilnya tampil sebagai teks.
- Isyarat yang tidak cocok dengan kata terverifikasi tidak ditebak: aplikasi menampilkan "Isyarat belum terverifikasi".
- **Suara otomatis:** saat hidup, setiap kata yang dikenali langsung dibacakan; saat mati, tombol "Dengarkan" membacakan hasil. Pilihan saklar disimpan di browser.

## Cara kerja

```
Teman Dengar : teks/suara -> parser teks -> pose per kata -> avatar tangan 3D
Teman Tuli   : kamera -> MediaPipe HandLandmarker -> MLP (pose tangan statis) -> teks -> suara
```

Kedua alur terpisah. Pose di `sign_poses.json` diturunkan dari foto dataset SignBridge, dan hanya kata yang sudah dicocokkan dengan SIBI web Kementerian yang diperagakan. Sumber referensi dataset dan verifikasi dijelaskan di bagian [Sumber data dan verifikasi](#sumber-data-dan-verifikasi).

## Sumber data dan verifikasi

- **Referensi dataset:** dataset SignBridge mendapat referensi dari dataset publik *Isyarat Kata SIBI* di Kaggle oleh zalfahumaira: <https://www.kaggle.com/datasets/zalfahumaira/isyarat-kata-sibi>.
- **Verifikasi kata:** setiap kata dicocokkan dengan web resmi SIBI Kementerian Pendidikan Dasar dan Menengah (PKPLK): <https://pkplk.kemendikdasmen.go.id/sibi/>. Hanya kata yang sudah dicocokkan yang masuk kosakata terverifikasi (avatar dan kamera).
- Pencocokan dilakukan untuk bentuk isyarat statis (satu pose per kata). Gerakan dinamis belum diverifikasi.

## Tech stack

| Bagian | Teknologi |
|---|---|
| Antarmuka | React 18, Vite 6, CSS kustom (Plus Jakarta Sans) |
| Avatar 3D | three.js, @react-three/fiber, @react-three/drei, model tangan GLB |
| Deteksi tangan | MediaPipe HandLandmarker (WASM, berjalan di browser) |
| Pengenalan isyarat | MLP landmark statis (131 fitur; 25 kelas di model, hanya 9 kata terverifikasi yang boleh dilaporkan), dilatih dengan Python dan scikit-learn |
| Suara | Web Speech API (pengenalan suara dan pembaca suara), Web Audio API untuk gelombang (di laptop) |
| Ikon | lucide-react |
| Pengujian | skrip `node` (11 suite) |

Pemrosesan kamera dan model berjalan di perangkat pengguna, dan model deteksi tangan disajikan dari web sendiri; gambar kamera tidak dikirim ke server. Paket `@supabase/supabase-js` sudah disiapkan untuk pengembangan berikutnya, tetapi belum dipakai untuk menyimpan data.

## Aksesibilitas

- Target sentuh minimal 44 px dan kontras warna yang dipilih untuk keterbacaan.
- Fokus keyboard terlihat; saklar memakai `role="switch"` dan `aria-checked`.
- Menghormati `prefers-reduced-motion`.
- Tata letak responsif: dua kolom di desktop (satu layar tanpa scroll), satu kolom di bawah 900 px dengan kamera di atas pada halaman Teman Tuli.
- Pesan singkat saat izin mikrofon atau kamera ditolak.

## Pengujian

- **Otomatis:** `npm test` menjalankan 11 suite (model, retarget avatar, pose, pemutaran isyarat, dan lainnya); `npm run build` dijalankan untuk memastikan build berhasil.
- **Tata letak:** diperiksa di Chromium headless pada ukuran desktop dan ponsel.
- **Belum diuji:** `[ISI: perangkat/browser nyata yang sudah dicoba, termasuk mikrofon, kamera, dan suara]`

## Batasan yang diketahui

- **Kosakata avatar:** 9 kata yang sudah diverifikasi (kamu, kasih, makan, mari, rumah, saya, sedang, siapa, terima). Kata lain ditandai "belum tersedia".
- **Model kamera:** hanya melaporkan 9 kata terverifikasi (kelas lain di model hanya dipakai untuk menolak isyarat di luar daftar). Hanya **pose tangan statis**. Isyarat yang bergantung pada gerakan tidak dapat dijamin benar.
- **Akurasi:** validasi 98,98% dan uji 95,20% pada data sendiri. Pembagian train/validasi/test memakai heuristik blok nomor foto, sehingga angka ini cenderung optimistis dan bukan akurasi di dunia nyata.
- Kamera dan mikrofon memerlukan HTTPS atau localhost, dan pengenalan suara bergantung pada dukungan browser. Model MediaPipe `hand_landmarker.task` disertakan di `web/public/models/` (Google hanya dipakai sebagai cadangan).

## Menjalankan di komputer sendiri

Prasyarat: Node.js dan browser dengan kamera/mikrofon.

```powershell
cd web
npm ci
npm test
npm run build
npm run dev
```

Buka alamat localhost yang ditampilkan Vite.

## Melatih ulang model kamera (opsional)

Prasyarat: Python 3.11, dataset foto isyarat per kata.

```powershell
py -3.11 -m venv C:\venvs\signbridge
C:\venvs\signbridge\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r ml\requirements-landmark.txt scikit-learn

cd ml\landmark_mlp
python extract.py --data "C:\path\ke\IsyaratKata" --out landmarks.npz --block-size 30
python audit_groups.py --npz landmarks.npz
python train.py --npz landmarks.npz --out out
```

`--block-size 30` adalah heuristik (foto dibagi per 30 nomor per kelas), bukan deteksi sesi sebenarnya; periksa hasilnya dengan `audit_groups.py`. Ekstraksi dapat dilanjutkan, dan untuk memaksa ulang hapus `landmarks.npz`. Hasil training disalin ke `web/public/models/hand_mlp.json`.

## Struktur folder

```
web/            Aplikasi React + Vite (src/, tests/, public/models/, public/mediapipe/)
ml/             Pipeline training aktif (landmark_mlp/)
experimental/   Eksperimen di luar produk
THIRD_PARTY.md  Atribusi dan lisensi pihak ketiga
CLEANUP_REPORT.md  Laporan pembersihan
```

Halaman preview dev (`sign-avatar-preview.html`, `rig-calibration-preview.html`, `upperbody-preview.html`) hanya tersedia lewat `npm run dev` dan tidak ikut build.

## Orisinalitas dan penggunaan AI

Karya ini dikerjakan tim untuk lomba ini dan belum dipublikasikan di tempat lain. Tim menggunakan alat AI sebagai bantuan pengembangan kode dan dokumentasi, dan bertanggung jawab atas hasil akhirnya. Atribusi model tangan 3D dan komponen pihak ketiga ada di `THIRD_PARTY.md`; referensi dataset dan sumber verifikasi kata ada di bagian [Sumber data dan verifikasi](#sumber-data-dan-verifikasi).