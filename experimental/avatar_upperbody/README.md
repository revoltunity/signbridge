# SignBridge — Avatar 3D Humanoid Upper Body (rigged)

Karakter manusia bagian atas dengan Armature lengkap untuk bahasa isyarat: kepala, leher, torso, bahu, lengan atas, siku, lengan bawah, pergelangan, telapak, dan **lima jari independen di kedua tangan** (3 bone per jari). Rest pose **T-pose**. 55 bone (43 deform), ±2.1k vertex.

## Isi
| Berkas | Fungsi |
|---|---|
| `upperbody_spec.py` | **Sumber tunggal**: skeleton, mesh, skin weights (numpy saja) |
| `blender/build_upperbody.py` | Script **Blender**: membangun mesh + Armature + vertex groups, menguji gerak, menyimpan `.blend`, mengekspor `.glb` |
| `build_glb.py` | Membangun GLB yang sama **tanpa Blender** |
| `export_bonemap.py`, `make_docs.py` | Menulis `upperbody_boneMap.json` dan `docs/BONE_HIERARCHY.md` |
| `blender/smoke_test_without_blender.py` | Menjalankan script Blender dengan `bpy` tiruan (hanya cek kesalahan Python) |
| `docs/` | Hierarki bone, pemetaan MediaPipe, integrasi Three.js, render uji |
| `../web/public/models/signbridge_upperbody.glb` | Model siap pakai |
| `../web/src/lib/upperBodyRetarget.js` | Retargeting MediaPipe Pose + Hands |
| `../web/tests/upperBody*.test.mjs` | Uji GLB dan retargeting (`npm test`) |

## Menjalankan di Blender (menghasilkan `.blend` dan `.glb`)
```bash
blender --background --python avatar_upperbody/blender/build_upperbody.py
# opsi:  -- --out ./dist --no-render
```
Hasil: `avatar_upperbody/dist/signbridge_upperbody.blend`, `.glb`, `pose_tests/*.png`. Dibutuhkan Blender 3.6–4.x (numpy sudah termasuk). Script membuat mesh, Armature, bobot, memverifikasi gerak (bahu, siku, pergelangan, kepalan kedua tangan, telunjuk menunjuk, independensi jari; gagal bila ada vertex NaN atau jari lain ikut bergerak), lalu menyimpan dan mengekspor. Di GUI: Scripting → Open → Run Script.

## Tanpa Blender
```bash
cd avatar_upperbody
python3 build_glb.py            # -> ../web/public/models/signbridge_upperbody.glb
python3 export_bonemap.py && python3 make_docs.py
cd ../web && npm test
```

## Status verifikasi (jujur)
- **Terverifikasi** (otomatis, `npm test`): GLB `signbridge_upperbody.glb` dimuat dengan GLTFLoader; hierarki, nama, T-pose, simetri, bobot (≤4 pengaruh, jumlah 1), rest skinning = bind pose, bahu/siku/pergelangan/puntir, 5 jari independen kiri-kanan, kepalan, ringan untuk web; retargeting round-trip (200 pose acak: arah tulang 0,0°, ujung jari 0 mm).
- **Belum dijalankan di Blender asli**: lingkungan pembuatan tidak memiliki Blender. `build_upperbody.py` sudah dijalankan penuh dengan `bpy` tiruan (alur dan sintaks), tetapi API Blender sungguhan belum dicoba, dan **file `.blend` belum ada** sampai Anda menjalankannya. Jalankan perintah di atas; jika ada galat, kirim pesannya.
- GLB yang dikirim dibuat oleh `build_glb.py` (bukan ekspor Blender). Setelah menjalankan Blender, uji hasilnya dengan `UB_GLB=avatar_upperbody/dist/signbridge_upperbody.glb npm test`.
- Gaya visual sederhana (mannequin berpolygon rendah, tanpa tekstur/wajah): fungsi rigging diprioritaskan sesuai permintaan.
