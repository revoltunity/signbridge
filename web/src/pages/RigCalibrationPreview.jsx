import React, { Suspense, useMemo, useState, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas } from '@react-three/fiber';
import { Bounds, Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/addons/utils/SkeletonUtils.js';
import { createJointAxisHelpers, inspectRig } from '../lib/rigCalibration.js';
import ReferencePoseCapture from '../components/ReferencePoseCapture.jsx';

const BASE = import.meta.env?.BASE_URL ?? '/';
const MODEL_URL = `${BASE}models/hand_anatomical_baked.glb`;
const BONE_MAP_URL = `${BASE}models/boneMap.json`;

function RigScene({ onReport }) {
  const gltf = useGLTF(MODEL_URL);
  const [boneMap, setBoneMap] = useState(null);
  const [loadError, setLoadError] = useState('');
  const scene = useMemo(() => cloneSkinnedScene(gltf.scene), [gltf.scene]);
  const report = useMemo(() => {
    if (!boneMap) return null;
    const result = inspectRig(scene, boneMap);
    scene.updateMatrixWorld(true);
    const bones = [];
    scene.traverse(object => { if (object.isBone) bones.push(object); });
    createJointAxisHelpers(bones, 2.4);
    return result;
  }, [scene, boneMap]);

  React.useEffect(() => {
    let active = true;
    fetch(BONE_MAP_URL).then(r => { if (!r.ok) throw new Error(`boneMap HTTP ${r.status}`); return r.json(); })
      .then(data => { if (active) setBoneMap(data); })
      .catch(error => { if (active) setLoadError(error.message); });
    return () => { active = false; };
  }, []);
  React.useEffect(() => { if (report) onReport(report); }, [report, onReport]);

  const skeletonHelper = useMemo(() => {
    const helper = new THREE.SkeletonHelper(scene);
    helper.material = new THREE.LineBasicMaterial({ color: 0x00a86b, depthTest: false });
    helper.renderOrder = 20;
    return helper;
  }, [scene]);

  return <>
    <ambientLight intensity={1.1} />
    <hemisphereLight skyColor="#ffffff" groundColor="#8c7868" intensity={1.0} />
    <directionalLight position={[3, 5, 4]} intensity={2.0} />
    <directionalLight position={[-4, 1, -3]} intensity={0.7} />
    <Bounds fit clip observe margin={1.3}>
      <primitive object={scene} />
    </Bounds>
    <primitive object={skeletonHelper} />
    {report?.joints.map(joint => <Html key={joint.name} position={joint.worldPosition} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
      <span style={{ color: '#052e16', background: 'rgba(220,252,231,.92)', border: '1px solid #16a34a', borderRadius: 3, padding: '1px 3px', fontSize: 8, whiteSpace: 'nowrap' }}>{joint.name}</span>
    </Html>)}
    <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
    {loadError && <Html center><div style={{ color: '#991b1b' }}>{loadError}</div></Html>}
  </>;
}

function RigCalibrationPreview() {
  const [report, setReport] = useState(null);
  const onReport = useCallback(setReport, []);
  return <main style={{ minHeight: '100vh', padding: 22, boxSizing: 'border-box', background: '#0f172a', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
    <header style={{ maxWidth: 1400, margin: '0 auto 16px' }}>
      <div style={{ color: '#93c5fd', fontSize: 12, letterSpacing: 2 }}>SIGNBRIDGE · RIG CALIBRATION</div>
      <h1 style={{ margin: '8px 0' }}>GLB Rest Pose & Local Axes</h1>
      <p style={{ color: '#94a3b8', margin: 0 }}>Sumbu X merah · Y hijau · Z biru. Drag untuk orbit, scroll untuk zoom.</p>
    </header>
    <div style={{ maxWidth: 1400, margin: 'auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 390px)', gap: 14 }}>
      <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
        <section style={{ height: 'min(65vh, 760px)', minHeight: 480, overflow: 'hidden', borderRadius: 16, background: '#e8eef5' }}>
          <Canvas camera={{ position: [0, 0.1, 3.2], fov: 38 }} dpr={[1, 1.6]} gl={{ antialias: true }}>
            <Suspense fallback={<Html center>Memuat GLB…</Html>}><RigScene onReport={onReport} /></Suspense>
          </Canvas>
        </section>
        <ReferencePoseCapture />
      </div>
      <aside style={{ background: '#1e293b', borderRadius: 14, padding: 14, overflow: 'auto', maxHeight: '78vh', font: '12px/1.5 ui-monospace, monospace' }}>
        <h3 style={{ marginTop: 0 }}>Hasil inspeksi aktual</h3>
        {!report ? 'Memuat boneMap dan membaca skeleton…' : <>
          <div>Joint cocok: <b>{report.detectedJointCount}/{report.expectedJointCount}</b></div>
          <div>Skinned mesh: {report.skinnedMeshes.join(', ')}</div>
          <div style={{ color: report.allExpectedJointsDetected ? '#86efac' : '#fca5a5' }}>{report.allExpectedJointsDetected ? 'Semua joint ditemukan' : `Hilang: ${report.missingJoints.join(', ')}`}</div>
          <hr style={{ borderColor: '#475569' }}/>
          <b>Hierarki parent → children</b>
          {report.joints.map(j => <div key={j.name} style={{ margin: '6px 0' }}><span style={{ color: '#93c5fd' }}>{j.name}</span><br/><span style={{ color: '#cbd5e1' }}>parent: {j.parent ?? '—'}; child: {j.children.join(', ') || '—'}</span></div>)}
          <hr style={{ borderColor: '#475569' }}/>
          <b>Arah ruas aktual (ruang parent)</b>
          {report.mappedSegments.map(s => <div key={s.joint} style={{ margin: '6px 0' }}><span style={{ color: '#a7f3d0' }}>{s.joint}</span>: {s.directionInParentSpace ? `[${s.directionInParentSpace.map(v => v.toFixed(3)).join(', ')}]` : 'tidak tersedia'}<br/><span style={{ color: '#94a3b8' }}>{s.directionSource}</span></div>)}
          <hr style={{ borderColor: '#475569' }}/>
          <b>Arah rest dalam local joint space</b>
          {report.mappedSegments.map(s => <div key={`local-${s.joint}`} style={{ margin: '6px 0' }}>
            <span style={{ color: '#a7f3d0' }}>{s.joint}</span>: {s.restDirectionInJointLocal ? `[${s.restDirectionInJointLocal.map(v => v.toFixed(3)).join(', ')}]` : 'tidak tersedia'}
            <br/><span style={{ color: '#94a3b8' }}>{s.restDirectionSource}{s.terminalGeometrySampleCount ? ` · ${s.terminalGeometrySampleCount} vertex kuku` : ''}</span>
          </div>)}
          <hr style={{ borderColor: '#475569' }}/>
          <b>MediaPipe → GLB</b>
          <div style={{ color: '#fcd34d' }}>BELUM TERKALIBRASI</div>
          <p>{report.mediapipeToGlb.reason}</p>
          <b>Local TRS per joint</b>
          {report.joints.map(j => <details key={`trs-${j.name}`} style={{ margin: '5px 0' }}><summary>{j.name}</summary><div>pos: {j.localPosition.map(v => v.toFixed(5)).join(', ')}</div><div>quat: {j.localQuaternion.map(v => v.toFixed(5)).join(', ')}</div><div>scale: {j.localScale.map(v => v.toFixed(5)).join(', ')}</div><div>world pos: {j.worldPosition.map(v => v.toFixed(5)).join(', ')}</div></details>)}
        </>}
      </aside>
    </div>
  </main>;
}

createRoot(document.getElementById('root')).render(<RigCalibrationPreview />);
useGLTF.preload(MODEL_URL);
