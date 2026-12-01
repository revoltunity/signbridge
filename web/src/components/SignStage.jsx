import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/addons/utils/SkeletonUtils.js';
import { buildRigData, updatePalmPivot } from '../lib/handAvatarRig.js';
import { restHandPose, solveHandBlend } from '../lib/signPlayback.js';

const BASE = import.meta.env?.BASE_URL ?? '/';
const MODEL_URL = `${BASE}models/hand_anatomical_baked.glb`;
const BONE_MAP_URL = `${BASE}models/boneMap.json`;

/**
 * One hand of the signer. The GLB has the chirality of a LEFT hand. The signer's right hand is the same model
 * under a horizontal mirror (scale.x = -1) and receives x-mirrored points, so the mirrored result is the true
 * right hand. Viewer POV: right hand on the viewer's left.
 */
function HandRig({ side, player, boneMap }) {
  const gltf = useGLTF(MODEL_URL);
  const scene = useMemo(() => cloneSkinnedScene(gltf.scene), [gltf.scene]);
  const holder = useRef(null);
  const rig = useMemo(() => {
    try { return buildRigData(scene, boneMap); } catch (error) { return { error: error.message }; }
  }, [scene, boneMap]);

  const rest = useMemo(() => {
    if (!rig || rig.error) return null;
    const wristToMid = rig.restPoints[9].distanceTo(rig.restPoints[0]);
    return { wristToMid, pose: restHandPose(side, rig.restPoints.map(p => p.clone().sub(rig.restPoints[0]).divideScalar(wristToMid))) };
  }, [rig, side]);

  useEffect(() => {
    scene.traverse(o => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; } });
  }, [scene]);

  useFrame(() => {
    if (!rig || rig.error || !rest || !holder.current) return;
    const state = player.sample();
    const { a, b, f, visible } = state.hands[side];
    holder.current.visible = !!visible;          // default kosong; muncul hanya untuk kata terverifikasi (1 atau 2 tangan)
    if (!visible) return;
    const solved = solveHandBlend(rig, side, a ?? rest.pose, b ?? rest.pose, f, rig.rootParentWorldQ);
    if (!solved) return;
    rig.root.quaternion.copy(solved.local.get(rig.root.name));
    for (const seg of rig.segments) seg.bone.quaternion.copy(solved.local.get(seg.joint));
    holder.current.scale.x = side === 'right' ? -1 : 1;
    // position is applied outside the mirror, so the true-space palm centre can be used directly
    updatePalmPivot(rig, holder.current, solved.center.clone().multiplyScalar(rest.wristToMid));
  });

  if (rig?.error) return <Html center><span style={{ color: '#991b1b' }}>{rig.error}</span></Html>;
  return (
    <group ref={holder} visible={false}>
      {/* Skala tampilan terpisah dari solver agar ukuran tangan tidak mengubah koordinat pose. */}
      <group scale={0.58}>
        <primitive object={scene} />
      </group>
    </group>
  );
}

// Layar sentuh (HP/tablet): OrbitControls memasang touch-action:none sehingga jari di atas avatar mengunci scroll halaman.
// Kamera avatar tetap, jadi di layar sentuh kontrol tidak dipasang sama sekali.
const isTouchScreen = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

function Stage({ player }) {
  const [boneMap, setBoneMap] = useState(null);
  const [mapError, setMapError] = useState('');
  useEffect(() => {
    let active = true;
    fetch(BONE_MAP_URL).then(r => { if (!r.ok) throw new Error(`boneMap.json (HTTP ${r.status})`); return r.json(); })
      .then(d => { if (active) setBoneMap(d); })
      .catch(error => { if (active) setMapError(error?.message || 'boneMap.json gagal dimuat'); });
    return () => { active = false; };
  }, []);
  return (
    <>
      <ambientLight intensity={1.15} />
      <hemisphereLight skyColor="#ffffff" groundColor="#8c7868" intensity={1.1} />
      <directionalLight position={[3, 6, 10]} intensity={2.2} />
      <directionalLight position={[-6, 2, 6]} intensity={0.8} />
      {mapError && <Html center><span style={{ color: '#991b1b', fontWeight: 600 }}>{mapError}</span></Html>}
      {boneMap && <>
        <HandRig side="right" player={player} boneMap={boneMap} />
        <HandRig side="left" player={player} boneMap={boneMap} />
      </>}
      {!isTouchScreen() && <OrbitControls makeDefault enablePan={false} minDistance={55} maxDistance={160} target={[0, 0, 0]} />}
    </>
  );
}

export default function SignStage({ player, caption = '', height = 380, onLost }) {
  // Avatar dilepas saat pindah ke tab kamera: kosongkan cache GLB agar memori terbebas, dan agar tekstur yang sudah
  // dibuang R3F tidak dipakai ulang ketika tab ini dibuka lagi.
  useEffect(() => () => { try { useGLTF.clear(MODEL_URL); } catch { /* abaikan */ } }, []);
  return (
    <div style={{ position: 'relative', width: '100%', height, borderRadius: 18, overflow: 'hidden', background: 'linear-gradient(145deg, #f4eee8, #e7ded4)' }}>
      {/* Sudut pandang penonton: kamera di depan penanda isyarat. Tangan kanan penanda tampak di sisi kiri layar. */}
      <Canvas
        camera={{ position: [0, 0, 82], fov: 34 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        style={{ touchAction: 'pan-y' }}
        onCreated={({ gl }) => {
          // HP kadang membuang konteks WebGL (memori GPU habis). Beri tahu pengguna, jangan diam saja.
          gl.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onLost?.(); });
        }}
      >
        <Suspense fallback={<Html center><span style={{ color: '#334155' }}>Memuat model tangan…</span></Html>}>
          <Stage player={player} />
        </Suspense>
      </Canvas>
      {caption && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 10, textAlign: 'center', pointerEvents: 'none' }}>
          <span style={{ display: 'inline-block', padding: '4px 14px', borderRadius: 999, background: 'rgba(255,255,255,.85)', color: '#3b2f27', fontWeight: 700, fontSize: 15 }}>{caption}</span>
        </div>
      )}
    </div>
  );
}

