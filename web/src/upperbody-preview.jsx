import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

/** Halaman uji gerak avatar upper body: pose sederhana (bahu, siku, pergelangan, kepalan, menunjuk) kiri & kanan. */
const MODEL_URL = '/models/signbridge_upperbody.glb';
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const SIDES = ['L', 'R'];
// Rotasi LOKAL bone (sumbu lokal: Y sepanjang tulang). Aturan cermin L->R untuk sumbu: (x, y, z) -> (-x, -y, z).
const mirrorAxis = (side, a) => (side === 'L' ? a : [-a[0], -a[1], a[2]]);

function curl(side, finger, [a1, a2, a3]) {
  return [[`${finger}_1_${side}`, [0, 0, -1], a1], [`${finger}_2_${side}`, [0, 0, -1], a2], [`${finger}_3_${side}`, [0, 0, -1], a3]];
}
const fist = side => [...FINGERS.flatMap(f => curl(side, f, [80, 95, 65])), ...curl(side, 'thumb', [25, 45, 50])];
const POSES = {
  'T-pose': () => [],
  'Lengan naik': () => SIDES.map(s => [`upper_arm_${s}`, [0, 0, 1], 90]),
  'Siku ditekuk': () => SIDES.flatMap(s => [[`upper_arm_${s}`, [0, 0, -1], 70], [`forearm_${s}`, mirrorAxis(s, [1, 0, 0]), 100]]),
  'Pergelangan menekuk': () => SIDES.flatMap(s => [[`upper_arm_${s}`, [0, 0, -1], 70], [`forearm_${s}`, mirrorAxis(s, [1, 0, 0]), 100], [`hand_${s}`, [0, 0, 1], 40]]),
  'Kepalan': () => SIDES.flatMap(s => [[`upper_arm_${s}`, [0, 0, -1], 70], [`forearm_${s}`, mirrorAxis(s, [1, 0, 0]), 100], ...fist(s)]),
  'Menunjuk': () => SIDES.flatMap(s => [[`upper_arm_${s}`, [0, 0, -1], 70], [`forearm_${s}`, mirrorAxis(s, [1, 0, 0]), 100], ...['middle', 'ring', 'pinky'].flatMap(f => curl(s, f, [80, 95, 65])), ...curl(s, 'thumb', [25, 45, 50])]),
  'Kepala menoleh': () => [['neck', [0, 1, 0], 25], ['head', [0, 1, 0], 15]],
};

function Avatar({ pose }) {
  const gltf = useGLTF(MODEL_URL);
  const rest = useRef(new Map());
  useMemo(() => {
    gltf.scene.traverse(o => { if (o.isBone) rest.current.set(o.name, o.quaternion.clone()); if (o.isSkinnedMesh) o.frustumCulled = false; });
  }, [gltf]);
  const target = useMemo(() => {
    const map = new Map(rest.current);
    for (const [name, axis, deg] of POSES[pose]()) {
      const q = (map.get(name) ?? new THREE.Quaternion()).clone();
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(), THREE.MathUtils.degToRad(deg)));
      map.set(name, q);
    }
    return map;
  }, [pose, gltf]);
  useFrame((_, dt) => {
    const a = 1 - Math.exp(-8 * Math.min(dt, 0.1));
    gltf.scene.traverse(o => { if (o.isBone && target.has(o.name)) o.quaternion.slerp(target.get(o.name), a); });
  });
  return <primitive object={gltf.scene} />;
}

function Page() {
  const [pose, setPose] = useState('T-pose');
  return (
    <main style={{ minHeight: '100vh', boxSizing: 'border-box', padding: 24, background: '#0f172a', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <h1 style={{ margin: '0 0 6px', fontSize: 26 }}>SignBridge · Avatar Upper Body</h1>
      <p style={{ margin: '0 0 14px', color: '#94a3b8' }}>Uji gerak: pilih pose. Karakter menghadap +Z; sisi L = +X. Drag untuk memutar, scroll untuk zoom.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {Object.keys(POSES).map(name => (
          <button key={name} onClick={() => setPose(name)} style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #475569', background: pose === name ? '#2563eb' : '#1e293b', color: '#fff', cursor: 'pointer' }}>{name}</button>
        ))}
      </div>
      <section style={{ height: 'min(72vh, 760px)', minHeight: 460, border: '1px solid #334155', borderRadius: 18, overflow: 'hidden', background: 'linear-gradient(145deg,#1e293b,#0f172a)' }}>
        <Canvas camera={{ position: [0, 1.4, 2.8], fov: 40 }}>
          <ambientLight intensity={1.1} />
          <directionalLight position={[2, 4, 5]} intensity={2} />
          <Suspense fallback={null}><Avatar pose={pose} /></Suspense>
          <OrbitControls target={[0, 1.35, 0]} />
        </Canvas>
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<Page />);
