# Hierarki bone — SignBridge Upper Body

Total **55 bone** (43 deform, 12 non-deform: root + penanda ujung).
Dihasilkan otomatis oleh `make_docs.py` dari `upperbody_spec.py`.

## Konvensi

- Satuan meter. Y atas, **karakter menghadap +Z**. Sisi `_L` = sisi kiri karakter = **+X** (di kanan layar bagi penonton di depan karakter).
- Sumbu **+Y lokal bone = arah head → tail** (menuju child). Ini sama dengan hasil ekspor Blender.
- Rest pose = **T-pose**: lengan horizontal, telapak ke bawah, jempol ke depan (+Z).
- Sumbu lokal bone T-pose sisi L: `Y` sepanjang tulang, `Z` = depan, `X` = bawah (arah telapak). Sisi R dicerminkan (`Z` = belakang) sehingga rotasi lokal yang sama menghasilkan gerak cermin **dengan aturan**: quaternion lokal `(x,y,z,w)` sisi L menjadi `(-x,-y,z,w)` untuk sisi R. Contoh: kurl jari = putar −Z lokal pada kedua sisi.

## Pohon

```
root  (non-deform)
  └ hips
    └ spine
      └ chest
        └ neck
          └ head
            └ head_end  (non-deform)
        └ clavicle_L
          └ upper_arm_L
            └ forearm_L
              └ hand_L
                └ thumb_1_L
                  └ thumb_2_L
                    └ thumb_3_L
                      └ thumb_end_L  (non-deform)
                └ index_1_L
                  └ index_2_L
                    └ index_3_L
                      └ index_end_L  (non-deform)
                └ middle_1_L
                  └ middle_2_L
                    └ middle_3_L
                      └ middle_end_L  (non-deform)
                └ ring_1_L
                  └ ring_2_L
                    └ ring_3_L
                      └ ring_end_L  (non-deform)
                └ pinky_1_L
                  └ pinky_2_L
                    └ pinky_3_L
                      └ pinky_end_L  (non-deform)
        └ clavicle_R
          └ upper_arm_R
            └ forearm_R
              └ hand_R
                └ thumb_1_R
                  └ thumb_2_R
                    └ thumb_3_R
                      └ thumb_end_R  (non-deform)
                └ index_1_R
                  └ index_2_R
                    └ index_3_R
                      └ index_end_R  (non-deform)
                └ middle_1_R
                  └ middle_2_R
                    └ middle_3_R
                      └ middle_end_R  (non-deform)
                └ ring_1_R
                  └ ring_2_R
                    └ ring_3_R
                      └ ring_end_R  (non-deform)
                └ pinky_1_R
                  └ pinky_2_R
                    └ pinky_3_R
                      └ pinky_end_R  (non-deform)
```

## Tabel bone

| Bone | Parent | Deform | Head (x,y,z) m | Panjang (m) | Peran | MediaPipe |
|---|---|---|---|---|---|---|
| `root` | — | tidak | 0.000, 0.000, 0.000 | 0.980 | root (kontrol, tanpa mesh) |  |
| `hips` | `root` | ya | 0.000, 0.980, 0.000 | 0.070 | panggul | pose:23,24 (titik tengah pinggul) |
| `spine` | `hips` | ya | 0.000, 1.050, 0.000 | 0.170 | tulang belakang bawah |  |
| `chest` | `spine` | ya | 0.000, 1.220, 0.000 | 0.240 | dada / torso atas | pose:11,12 (garis bahu) |
| `neck` | `chest` | ya | 0.000, 1.460, 0.000 | 0.080 | leher |  |
| `head` | `neck` | ya | 0.000, 1.540, 0.000 | 0.220 | kepala | pose:0,7,8 (hidung, telinga) |
| `head_end` | `head` | tidak | 0.000, 1.760, 0.000 | 0.040 | penanda ujung kepala |  |
| `clavicle_L` | `chest` | ya | 0.025, 1.425, 0.000 | 0.166 | tulang selangka / bahu |  |
| `upper_arm_L` | `clavicle_L` | ya | 0.190, 1.445, 0.000 | 0.300 | lengan atas | pose:11 (shoulder) |
| `forearm_L` | `upper_arm_L` | ya | 0.490, 1.445, 0.000 | 0.260 | lengan bawah | pose:13 (elbow) |
| `hand_L` | `forearm_L` | ya | 0.750, 1.445, 0.000 | 0.095 | telapak tangan (orientasi tangan) | pose:15 (wrist) + hand:0 |
| `thumb_1_L` | `hand_L` | ya | 0.770, 1.441, 0.024 | 0.042 | metacarpal ibu jari | hand:1 |
| `thumb_2_L` | `thumb_1_L` | ya | 0.797, 1.439, 0.056 | 0.033 | proximal ibu jari | hand:2 |
| `thumb_3_L` | `thumb_2_L` | ya | 0.819, 1.437, 0.081 | 0.027 | distal ibu jari | hand:3 |
| `thumb_end_L` | `thumb_3_L` | tidak | 0.836, 1.436, 0.101 | 0.022 | ujung ibu jari | hand:4 |
| `index_1_L` | `hand_L` | ya | 0.842, 1.445, 0.030 | 0.040 | proximal index | hand:5 |
| `index_2_L` | `index_1_L` | ya | 0.882, 1.445, 0.030 | 0.023 | middle index | hand:6 |
| `index_3_L` | `index_2_L` | ya | 0.905, 1.445, 0.030 | 0.019 | distal index | hand:7 |
| `index_end_L` | `index_3_L` | tidak | 0.924, 1.445, 0.030 | 0.016 | ujung index | hand:8 |
| `middle_1_L` | `hand_L` | ya | 0.845, 1.445, 0.010 | 0.044 | proximal middle | hand:9 |
| `middle_2_L` | `middle_1_L` | ya | 0.889, 1.445, 0.010 | 0.027 | middle middle | hand:10 |
| `middle_3_L` | `middle_2_L` | ya | 0.916, 1.445, 0.010 | 0.021 | distal middle | hand:11 |
| `middle_end_L` | `middle_3_L` | tidak | 0.937, 1.445, 0.010 | 0.016 | ujung middle | hand:12 |
| `ring_1_L` | `hand_L` | ya | 0.840, 1.445, -0.010 | 0.040 | proximal ring | hand:13 |
| `ring_2_L` | `ring_1_L` | ya | 0.880, 1.445, -0.010 | 0.025 | middle ring | hand:14 |
| `ring_3_L` | `ring_2_L` | ya | 0.905, 1.445, -0.010 | 0.020 | distal ring | hand:15 |
| `ring_end_L` | `ring_3_L` | tidak | 0.925, 1.445, -0.010 | 0.015 | ujung ring | hand:16 |
| `pinky_1_L` | `hand_L` | ya | 0.831, 1.445, -0.029 | 0.032 | proximal pinky | hand:17 |
| `pinky_2_L` | `pinky_1_L` | ya | 0.863, 1.445, -0.029 | 0.018 | middle pinky | hand:18 |
| `pinky_3_L` | `pinky_2_L` | ya | 0.881, 1.445, -0.029 | 0.017 | distal pinky | hand:19 |
| `pinky_end_L` | `pinky_3_L` | tidak | 0.898, 1.445, -0.029 | 0.013 | ujung pinky | hand:20 |
| `clavicle_R` | `chest` | ya | -0.025, 1.425, 0.000 | 0.166 | tulang selangka / bahu |  |
| `upper_arm_R` | `clavicle_R` | ya | -0.190, 1.445, 0.000 | 0.300 | lengan atas | pose:12 (shoulder) |
| `forearm_R` | `upper_arm_R` | ya | -0.490, 1.445, 0.000 | 0.260 | lengan bawah | pose:14 (elbow) |
| `hand_R` | `forearm_R` | ya | -0.750, 1.445, 0.000 | 0.095 | telapak tangan (orientasi tangan) | pose:16 (wrist) + hand:0 |
| `thumb_1_R` | `hand_R` | ya | -0.770, 1.441, 0.024 | 0.042 | metacarpal ibu jari | hand:1 |
| `thumb_2_R` | `thumb_1_R` | ya | -0.797, 1.439, 0.056 | 0.033 | proximal ibu jari | hand:2 |
| `thumb_3_R` | `thumb_2_R` | ya | -0.819, 1.437, 0.081 | 0.027 | distal ibu jari | hand:3 |
| `thumb_end_R` | `thumb_3_R` | tidak | -0.836, 1.436, 0.101 | 0.022 | ujung ibu jari | hand:4 |
| `index_1_R` | `hand_R` | ya | -0.842, 1.445, 0.030 | 0.040 | proximal index | hand:5 |
| `index_2_R` | `index_1_R` | ya | -0.882, 1.445, 0.030 | 0.023 | middle index | hand:6 |
| `index_3_R` | `index_2_R` | ya | -0.905, 1.445, 0.030 | 0.019 | distal index | hand:7 |
| `index_end_R` | `index_3_R` | tidak | -0.924, 1.445, 0.030 | 0.016 | ujung index | hand:8 |
| `middle_1_R` | `hand_R` | ya | -0.845, 1.445, 0.010 | 0.044 | proximal middle | hand:9 |
| `middle_2_R` | `middle_1_R` | ya | -0.889, 1.445, 0.010 | 0.027 | middle middle | hand:10 |
| `middle_3_R` | `middle_2_R` | ya | -0.916, 1.445, 0.010 | 0.021 | distal middle | hand:11 |
| `middle_end_R` | `middle_3_R` | tidak | -0.937, 1.445, 0.010 | 0.016 | ujung middle | hand:12 |
| `ring_1_R` | `hand_R` | ya | -0.840, 1.445, -0.010 | 0.040 | proximal ring | hand:13 |
| `ring_2_R` | `ring_1_R` | ya | -0.880, 1.445, -0.010 | 0.025 | middle ring | hand:14 |
| `ring_3_R` | `ring_2_R` | ya | -0.905, 1.445, -0.010 | 0.020 | distal ring | hand:15 |
| `ring_end_R` | `ring_3_R` | tidak | -0.925, 1.445, -0.010 | 0.015 | ujung ring | hand:16 |
| `pinky_1_R` | `hand_R` | ya | -0.831, 1.445, -0.029 | 0.032 | proximal pinky | hand:17 |
| `pinky_2_R` | `pinky_1_R` | ya | -0.863, 1.445, -0.029 | 0.018 | middle pinky | hand:18 |
| `pinky_3_R` | `pinky_2_R` | ya | -0.881, 1.445, -0.029 | 0.017 | distal pinky | hand:19 |
| `pinky_end_R` | `pinky_3_R` | tidak | -0.898, 1.445, -0.029 | 0.013 | ujung pinky | hand:20 |

## Catatan desain

- **hand_{L,R}** = tulang telapak/pergelangan. Orientasi tangan MediaPipe (basis telapak) menggerakkan bone ini; twist pronasi/supinasi ditampung bobot kulit forearm→hand (zona transisi 20 cm) agar pergelangan tidak "memeras".
- **Jari**: `{finger}_1` = proksimal (sendi MCP), `_2` = tengah (PIP), `_3` = distal (DIP), `{finger}_end` = penanda ujung (non-deform, memberi arah ruas distal). Ibu jari: `thumb_1` = metakarpal (CMC), `thumb_2` = proksimal, `thumb_3` = distal. Setiap jari 3 bone independen.
- Tidak ada bone metakarpal terpisah untuk jari: telapak adalah satu bone kaku (sama dengan model landmark MediaPipe).
- `root` bukan deform; gunakan untuk memindahkan karakter. `head_end` dan `*_end_*` hanya penanda arah.
