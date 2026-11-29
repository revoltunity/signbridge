# Integrasi Three.js / React Three Fiber

File: `web/public/models/signbridge_upperbody.glb` (≈130 KB, 2.1k vertex, 4k segitiga, 55 joint, satu material).
Avatar tangan lama (`hand_anatomical_baked.glb`, `SignAvatar.jsx`, `SignStage.jsx`) **tidak diubah**; avatar baru berdiri sendiri dan bisa dipakai sebagai alternatif atau cadangan.

## Muat dan siapkan
```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildUpperBodyRig, solveUpperBody, applyUpperBody, toAvatarSpace, mirrorInput } from './lib/upperBodyRetarget.js';

const gltf = await new GLTFLoader().loadAsync('/models/signbridge_upperbody.glb');
const boneMap = await (await fetch('/models/upperbody_boneMap.json')).json();
scene.add(gltf.scene);
const rig = buildUpperBodyRig(gltf.scene, boneMap);   // memeriksa 55 bone, mengambil rest pose
```
R3F: `const { scene } = useGLTF(url)`, lalu `buildUpperBodyRig(scene, boneMap)` di `useMemo`.

## Per frame
```js
// results.poseWorldLandmarks[0] dan hasil HandLandmarker (worldLandmarks) dari MediaPipe Tasks
const pose = toAvatarSpace(poseResult.worldLandmarks?.[0]);
const hands = {
  L: toAvatarSpace(handForSide('L')?.worldLandmarks),   // pilih tangan lewat kedekatan ke pose wrist 15/16
  R: toAvatarSpace(handForSide('R')?.worldLandmarks),
};
applyUpperBody(rig, solveUpperBody(rig, { pose, hands }));          // karakter menghadap penonton
// selfie / cermin:  solveUpperBody(rig, mirrorInput({ pose, hands }))
```
Haluskan landmark dulu (mis. `HandPoseFilter` di `lib/handPoseFilter.js`) agar gerak tidak bergetar. Tidak ada animasi bawaan; semua gerak lewat `bone.quaternion`.

## Menggerakkan manual
```js
const b = gltf.scene.getObjectByName('index_2_L');
b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), THREE.MathUtils.degToRad(60))); // kurl
```
Contoh lengkap: `web/upperbody-preview.html` (jalankan `npm run dev`, buka `/upperbody-preview.html`).

## Performa
Satu `SkinnedMesh`, 55 joint (jauh di bawah batas uniform WebGL), maks 4 pengaruh per vertex. Set `frustumCulled = false` pada skinned mesh bila kamera sangat dekat.

## Menukar dengan GLB hasil Blender
`UB_GLB=/path/ke/signbridge_upperbody.glb npm test` menjalankan seluruh uji struktur, skinning, dan gerak terhadap file tersebut. Retargeter membaca arah rest dari sumbu **+Y lokal bone**; jika versi Blender Anda mengekspor sumbu bone berbeda, uji "bone convention" akan gagal dan memberi tahu bone mana.
