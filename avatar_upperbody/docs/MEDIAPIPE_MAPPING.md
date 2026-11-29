# Pemetaan MediaPipe → bone

Data mesin-baca: `web/public/models/upperbody_boneMap.json` (`chains`). Retargeter: `web/src/lib/upperBodyRetarget.js`.

**Prinsip:** landmark tidak dipasangkan satu-ke-satu ke posisi bone. Tiap bone menerima **rotasi** yang dihitung dari arah atau kerangka (frame) landmark, sehingga panjang tulang avatar tetap dan proporsi tubuh pengguna tidak perlu cocok dengan avatar.

## Koordinat
MediaPipe world landmarks: x kanan, **y bawah**, z menjauhi kamera. Avatar (Three.js): x kanan, y atas, z ke penonton. Konversi: `(x, −y, −z)` (rotasi proper 180° sumbu X, fungsi `toAvatarSpace`). Karakter menghadap penonton; **landmark "left" milik orang = bone `*_L` = +X**.
Mode cermin (pratinjau selfie): `mirrorInput()` membalik x dan menukar kiri/kanan.

## Pose (33 landmark) → badan dan lengan
| Landmark | Dipakai untuk | Cara |
|---|---|---|
| 11 / 12 (shoulder) | `upper_arm_L/R` (arah ke siku); `clavicle_L/R` (gerak bahu); `chest` | arah 11→13, 12→14; gerak garis bahu relatif dada → rotasi clavicle (maks 30°) |
| 13 / 14 (elbow) | `forearm_L/R` | arah 13→15, 14→16 |
| 15 / 16 (wrist) | ujung `forearm`; posisi `hand_*` | arah lengan bawah |
| 23 / 24 (hip) | `hips`, `spine` | kerangka (lateral pinggul, atas = pinggul→bahu); `spine` = campuran hips/chest |
| 11,12,23,24 | `chest` | kerangka (lateral bahu, atas) |
| 0 (nose), 7 / 8 (ear) | `head`, `neck` | kerangka kepala (telinga = lateral, hidung = depan, dikoreksi pitch 15° karena hidung berada ±3 cm di bawah garis telinga); `neck` = campuran chest/head |

Swing minimal dari rest: bone mempertahankan relasi rest terhadap parent, lalu diputar minimal agar menunjuk ke arah target. Twist diwarisi dari parent (tidak diketahui dari dua titik).

## Hands (21 landmark per tangan) → telapak dan jari
| Landmark | Bone (suffix `_L`/`_R`) |
|---|---|
| 0 wrist, 5 index MCP, 9 middle MCP, 17 pinky MCP | **orientasi `hand_*`**: basis telapak (x = index−pinky, y = wrist→middle, z = x×y) disejajarkan dengan basis rest |
| 1→2, 2→3, 3→4 | `thumb_1`, `thumb_2`, `thumb_3` (swing, twist diwarisi dari parent) |
| 5→6, 6→7, 7→8 | `index_1`, `index_2`, `index_3` |
| 9→10, 10→11, 11→12 | `middle_1..3` |
| 13→14, 14→15, 15→16 | `ring_1..3` |
| 17→18, 18→19, 19→20 | `pinky_1..3` |

Jari memakai `solveHandPose()` yang sama dengan avatar tangan lama (frame penuh dengan sumbu lateral telapak/hinge terukur, DIP sebidang dengan PIP, batas anatomis). Tangan kanan dan kiri berlawanan chirality: parameter `chiralSign` (+1 L, −1 R).

## Menentukan sisi tangan
Gunakan kedekatan wrist tangan terhadap pose 15/16 (`assignHandsToSides`). Label handedness MediaPipe pada frame **tanpa mirror** adalah kebalikan tangan fisik ("Right" = tangan kiri orang), sehingga tidak disarankan sebagai satu-satunya sumber.

## Data yang hilang
Pose tak ada → badan dan lengan di rest. Tangan tak ada → telapak dan jari di rest relatif terhadap forearm. Tidak ada eksepsi; aman dipanggil tiap frame.

## Aturan cermin L ↔ R
Quaternion lokal `(x,y,z,w)` pada bone `*_L` setara `(−x,−y,z,w)` pada `*_R`. Gunakan untuk menyalin animasi simetris.
