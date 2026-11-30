# Pengenalan isyarat di HP: tanpa instal, langsung siap

## Jawaban singkat
**Pengguna tidak perlu memasang MediaPipe atau apa pun.** Kode MediaPipe ikut di bundle JavaScript; WASM (`public/mediapipe/wasm`) dan model tangan (`public/models/hand_landmarker.task`) disajikan dari situs yang sama. Dugaan "harus instal MediaPipe di perangkat lain" tidak benar. Penyebab yang nyata ada di bawah.

## Penyebab yang ditemukan dan perbaikannya
| Masalah | Dampak di HP | Perbaikan |
|---|---|---|
| Model baru dimuat setelah menekan "Nyalakan kamera" | Model terlihat tidak ada/lama menggantung | **Pemanasan saat halaman dibuka** (`recognition/warmup.js`); status "Detektor tangan / Model kata" tampil sejak awal |
| Detektor dihancurkan tiap kamera dimatikan | Setiap nyala-ulang memuat 20+ MB lagi | Model dipertahankan; hanya ditutup saat halaman ditutup |
| GLB tangan 20 MB di-*preload* saat halaman dibuka | Berebut bandwidth dengan WASM (14 MB) + model (8 MB) | Avatar 3D dimuat malas dan **setelah** pengenalan siap |
| Delegate GPU kadang menggantung tanpa error di HP tertentu | Pemuatan tak pernah selesai | Batas waktu 15 dtk, lalu otomatis CPU |
| Galat hanya tertulis "gagal" | Tidak bisa didiagnosis | Pesan menyebut berkas dan alasannya (mis. `hand_landmarker.task (HTTP 404)`, atau server mengembalikan HTML) + tombol **Coba muat ulang model** |
| Kunjungan berikutnya mengunduh ulang semuanya | Lambat di sinyal buruk | **Service worker** (`public/sw.js`): WASM/model/GLB di-cache di perangkat |
| Path absolut `/models/...` | Rusak bila situs diletakkan di sub-folder | Memakai `BASE_URL` |

## HTTPS wajib untuk kamera
Browser HP **hanya mengizinkan kamera di HTTPS** (atau `localhost`). `http://192.168.x.x:5173` dari `npm run dev` akan memblokir kamera, dan itu penyebab paling umum "tidak jalan di HP" saat diuji lokal. Cara menguji:
1. **Paling mudah:** deploy ke GitHub Pages (HTTPS otomatis) dan buka `https://signbridge.web.id`.
2. Android + Chrome: sambungkan USB, aktifkan USB debugging, jalankan `adb reverse tcp:5173 tcp:5173`, lalu buka `http://localhost:5173` di HP (dianggap aman).
3. Terowongan HTTPS: `npx cloudflared tunnel --url http://localhost:5173` (atau ngrok).
Bila situs tidak HTTPS, aplikasi menampilkan peringatan jelas di tab Kamera.

## Debug cepat di HP
- `?cpu` di URL: lewati GPU (bila GPU bermasalah).
- `?nosw` di URL: matikan service worker dan hapus cache SignBridge.
- Tab Kamera menampilkan "Detektor tangan · siap (GPU/CPU)" dan "Model kata · siap (25 kata)"; bila gagal, alasannya tertulis di bawahnya.

## Setelah deploy
GitHub Actions (`.github/workflows/deploy.yml`) menjalankan `npm test` lalu `npm run build`. **File workflow harus ada di repo** (di salinan yang saya terima file itu terhapus dari working tree; sudah dikembalikan). Kunjungan pertama mengunduh ±30 MB (sekali); selanjutnya dari cache. Bila Anda mengganti `hand_landmarker.task`, `.wasm` atau `.glb` tanpa mengganti nama, naikkan `VERSION` di `public/sw.js`.
