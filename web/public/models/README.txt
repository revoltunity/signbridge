Berkas model di folder ini (dimuat dari web lewat /models/...):

hand_mlp.json                 Model MLP pengenalan pose tangan (25 kelas, 131 fitur). Dimuat src/lib/recognition/handMlp.js.
                              Dibuat otomatis oleh ml/landmark_mlp/train.py (sama dengan ml/landmark_mlp/out/model.json).
sign_poses.json               Pose isyarat per kata untuk teks -> isyarat. Dimuat src/App.jsx dan src/lib/signPlayback.js.
                              Dibuat oleh ml/landmark_mlp/make_sign_poses.py.
hand_anatomical_baked.glb     Model tangan 3D anatomis. Dimuat SignStage.jsx, SignAvatar.jsx, RigCalibrationPreview.jsx. Lihat THIRD_PARTY.md.
boneMap.json                  Pemetaan 21 landmark MediaPipe ke tulang GLB tangan. Dimuat bersama GLB di atas.
signbridge_upperbody.glb      Avatar upper body. Hanya dipakai halaman dev upperbody-preview.html (src/upperbody-preview.jsx).
upperbody_boneMap.json        Pemetaan tulang avatar upper body. Hanya untuk upperbody-preview.html.

hand_landmarker.task             Model detektor tangan MediaPipe, disajikan dari situs ini (bukan dari Google). Dimuat src/lib/recognition/mediapipeAssets.js.
../mediapipe/wasm/               WASM MediaPipe (vision_wasm_internal.js/.wasm wajib; versi *_module_* tidak dipakai). Disajikan lokal; CDN hanya cadangan terakhir.
