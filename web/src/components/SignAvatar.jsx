import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Bounds, Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/addons/utils/SkeletonUtils.js';
import { getLatestHandFrame } from '../lib/recognition/handExtractor.js';
import { buildRigData, solveHandPose, updatePalmPivot } from '../lib/handAvatarRig.js';
import { getHandSlots } from '../lib/handSlots.js';
import { HandPoseFilter } from '../lib/handPoseFilter.js';

const BASE = import.meta.env?.BASE_URL ?? '/';
const MODEL_URL = `${BASE}models/hand_anatomical_baked.glb`;
const BONE_MAP_URL = `${BASE}models/boneMap.json`;
const noop = () => {};
// A detection frame older than this is treated as "no hand" (camera stopped / hand lost).
const STALE_MS = 350;
// The webcam preview in App is mirrored (selfie view); the avatar follows the same convention.
const MIRROR_VIEW = true;

function AvatarScene({ debug, onInspection, slot = 'right', mirrorView = MIRROR_VIEW }) {
  const gltf = useGLTF(MODEL_URL);
  const scene = useMemo(() => cloneSkinnedScene(gltf.scene), [gltf.scene]);
  const [boneMap, setBoneMap] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    fetch(BONE_MAP_URL)
      .then(response => {
        if (!response.ok) throw new Error(`boneMap HTTP ${response.status}`);
        return response.json();
      })
      .then(data => { if (active) setBoneMap(data); })
      .catch(error => { if (active) setLoadError(error.message); });
    return () => { active = false; };
  }, []);

  const rig = useMemo(() => {
    if (!boneMap) return null;
    try {
      return buildRigData(scene, boneMap);
    } catch (error) {
      return { error: error?.message || String(error) };
    }
  }, [scene, boneMap]);

  const skeletonHelper = useMemo(() => {
    if (!debug) return null;
    const helper = new THREE.SkeletonHelper(scene);
    helper.name = 'SignAvatarSkeletonDebug';
    helper.material = new THREE.LineBasicMaterial({ color: 0x16a34a, depthTest: false });
    helper.renderOrder = 10;
    return helper;
  }, [debug, scene]);

  useEffect(() => {
    if (loadError) {
      onInspection({ error: loadError });
      return;
    }
    if (!rig) return;
    if (rig.error) {
      onInspection({ error: rig.error });
      return;
    }
    onInspection({
      expectedCount: rig.expectedCount,
      detectedCount: rig.detectedCount,
      allDetected: rig.detectedCount === 21,
      meshNames: rig.meshNames,
      boneNames: [...rig.bones.keys()],
      animationNames: gltf.animations.map(clip => clip.name),
      liveRetargetReady: true,
      mappingMethod: 'palm-frame alignment + full-frame bone solve from MediaPipe worldLandmarks (y/z axis flip, chirality-aware)',
      avatarIsRight: rig.avatarIsRight,
      chiralitySource: rig.chiralitySource,
      animatedSegments: rig.segments.length,
    });
  }, [rig, loadError, gltf.animations, onInspection]);

  const pivotRef = useRef(null);
  const live = useRef(null);
  if (live.current === null) {
    live.current = {
      filter: new HandPoseFilter(),
      lastFrameTs: -1,
      lastSeenAt: -Infinity,
      pose: null,
      presence: 0,
      status: { hand: false, label: '-', shape: '-', curl: 0 },
    };
  }
  const tmpParentQ = useMemo(() => new THREE.Quaternion(), []);
  const restQ = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    if (!rig || rig.error) return;
    const st = live.current;
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const now = performance.now();

    const frame = getLatestHandFrame();
    const fresh = frame && now - (frame.receivedAt ?? 0) < STALE_MS;
    // One shared assignment per frame decides which hand drives which avatar (see handSlots.js).
    const slots = fresh ? getHandSlots(frame, mirrorView) : getHandSlots(null, mirrorView);
    const points = slots[slot];

    if (points && frame.timestampMs !== st.lastFrameTs) {
      st.lastFrameTs = frame.timestampMs;
      st.filter.push(points, (frame.receivedAt ?? now) / 1000);
      st.lastSeenAt = now;
      st.status = { hand: true };
    }

    const present = now - st.lastSeenAt < STALE_MS;
    if (!present && st.status.hand) st.status = { hand: false };

    // Solve every frame from the eased landmarks (keeps motion fluid between detection frames).
    if (present) {
      const display = st.filter.step(dt);
      if (display) {
        const parentQ = rig.root.parent
          ? rig.root.parent.getWorldQuaternion(tmpParentQ)
          : tmpParentQ.identity();
        // A degenerate palm keeps the previous valid pose instead of snapping to rest.
        const solved = solveHandPose(rig, display, parentQ);
        if (solved) st.pose = solved.local;
      }
    } else {
      st.filter.reset();
    }

    // Presence blend: ease between rest pose and live pose when the hand appears/disappears.
    const goal = present && st.pose ? 1 : 0;
    st.presence += (goal - st.presence) * (1 - Math.exp(-9 * dt));
    if (Math.abs(goal - st.presence) < 1e-3) st.presence = goal;
    const weight = st.presence * st.presence * (3 - 2 * st.presence);

    const apply = (bone, liveQ, rest) => {
      if (!liveQ || weight <= 0) { bone.quaternion.copy(rest); return; }
      if (weight >= 1) { bone.quaternion.copy(liveQ); return; }
      restQ.copy(rest);
      bone.quaternion.copy(restQ.slerp(liveQ, weight));
    };
    apply(rig.root, st.pose?.get(rig.root.name), rig.rootRestLocal);
    for (const segment of rig.segments) apply(segment.bone, st.pose?.get(segment.joint), segment.restLocalQ);
    // Rotate about the palm centre, not the wrist pivot, so the hand never swings out of the frame.
    if (pivotRef.current) updatePalmPivot(rig, pivotRef.current);
  });

  return (
    <>
      <ambientLight intensity={1.15} />
      <hemisphereLight skyColor="#ffffff" groundColor="#8c7868" intensity={1.1} />
      <directionalLight position={[3, 5, 4]} intensity={2.2} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} />
      <directionalLight position={[-4, 1, -3]} intensity={0.8} />
      <spotLight position={[0, 4, 3]} intensity={0.65} angle={0.55} penumbra={0.7} />
      <Bounds fit clip observe margin={1.35}>
        <group ref={pivotRef}>
          <primitive object={scene} />
        </group>
      </Bounds>
      {skeletonHelper && <primitive object={skeletonHelper} />}
      {debug && rig && !rig.error && [...rig.bones.values()].map(bone => (
        <Html key={bone.uuid} position={bone.getWorldPosition(new THREE.Vector3()).toArray()} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
          <span style={{ color: '#073b25', background: 'rgba(220,252,231,.9)', border: '1px solid #16a34a', borderRadius: 4, padding: '1px 4px', fontSize: 9, whiteSpace: 'nowrap' }}>{bone.name}</span>
        </Html>
      ))}
      {(loadError || rig?.error) && <Html center><span style={{ color: '#991b1b', background: '#fff', padding: 8, borderRadius: 6 }}>{loadError || rig.error}</span></Html>}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
    </>
  );
}

export default function SignAvatar({ debug = false, height = '100%', onInspection = noop, slot = 'right' }) {
  const [inspection, setInspection] = useState(null);
  const handleInspection = useCallback(result => {
    setInspection(result);
    onInspection(result);
  }, [onInspection]);

  return (
    <div style={{ position: 'relative', width: '100%', height, minHeight: 360, overflow: 'hidden', borderRadius: 16, background: 'radial-gradient(circle at 50% 35%, #f8fafc 0%, #dbe4ee 100%)' }}>
      <div style={{ position: 'absolute', inset: 0, transform: slot === 'left' ? 'scaleX(-1)' : 'none' }}>
      <Canvas camera={{ position: [0, 0.1, 3.2], fov: 38 }} shadows dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={<Html center><span style={{ color: '#334155' }}>Memuat model tangan…</span></Html>}>
          <AvatarScene debug={debug} onInspection={handleInspection} slot={slot} />
        </Suspense>
      </Canvas>
      </div>
      {debug && (
        <div style={{ position: 'absolute', left: 12, top: 12, maxWidth: 'min(340px, calc(100% - 24px))', maxHeight: '75%', overflow: 'auto', padding: 12, borderRadius: 10, background: 'rgba(15,23,42,.88)', color: '#e2e8f0', font: '12px/1.5 ui-monospace, SFMono-Regular, monospace' }}>
          <strong style={{ display: 'block', marginBottom: 6 }}>SignAvatar · Debug</strong>
          {!inspection && 'Memeriksa boneMap dan skeleton…'}
          {inspection?.error && <span style={{ color: '#fca5a5' }}>Error: {inspection.error}</span>}
          {inspection && !inspection.error && <>
            <div>Joint cocok: {inspection.detectedCount}/{inspection.expectedCount}</div>
            <div>Skinned mesh: {inspection.meshNames.join(', ') || 'tidak ditemukan'}</div>
            <div>Animasi GLB: {inspection.animationNames.join(', ') || 'tidak ada'}</div>
            <div>Ruas dianimasikan: {inspection.animatedSegments ?? 0}/20</div>
            <div style={{ color: inspection.liveRetargetReady ? '#86efac' : '#fca5a5' }}>
              {inspection.liveRetargetReady ? 'Retarget MediaPipe aktif' : 'Retarget belum siap'}
            </div>
            {inspection.extra?.length > 0 && <div>Joint tambahan: {inspection.extra.join(', ')}</div>}
          </>}
        </div>
      )}
    </div>
  );
}

useGLTF.preload(MODEL_URL);
