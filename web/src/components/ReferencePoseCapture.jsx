import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { REFERENCE_POSE_SCHEMA_VERSION, validateReferencePoseCapture } from '../lib/referencePoseSchema.js';

const WASM_ROOT = '/mediapipe/wasm';
// Sama dengan model HandLandmarker yang dipakai pipeline pengenalan SignBridge.
const HAND_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export function makeCapture(result, video) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  const hands = (result.landmarks || []).map((landmarks, index) => {
    const worldLandmarks = result.worldLandmarks?.[index] ?? null;
    const handedness = result.handednesses?.[index]?.[0] ?? null;
    return {
      handedness: handedness?.categoryName ?? null,
      handedness_score: typeof handedness?.score === 'number' ? handedness.score : null,
      landmarks: landmarks.map((point, landmarkIndex) => ({
        index: landmarkIndex,
        x: point.x,
        y: point.y,
        z: point.z,
      })),
      worldLandmarks: worldLandmarks?.map((point, landmarkIndex) => ({
        index: landmarkIndex,
        x: point.x,
        y: point.y,
        z: point.z,
      })) ?? null,
    };
  });
  return {
    schema_version: REFERENCE_POSE_SCHEMA_VERSION,
    // MediaPipe receives the original camera frame; CSS only mirrors the preview.
    isMirrored: false,
    captured_at: new Date().toISOString(),
    source: 'MediaPipe HandLandmarker',
    frame: { width, height },
    hand_count: hands.length,
    hands,
  };
}

function downloadJson(captures) {
  const payload = {
    schema_version: REFERENCE_POSE_SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    capture_count: captures.length,
    captures,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `signbridge-reference-poses-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4], [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12], [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20], [0,17],
];

export default function ReferencePoseCapture() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const landmarkerRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const latestResultRef = useRef(null);
  const lastTimestampRef = useRef(-1);
  const [status, setStatus] = useState('Menyiapkan kamera dan MediaPipe…');
  const [error, setError] = useState('');
  const [latestCount, setLatestCount] = useState(0);
  const [captures, setCaptures] = useState([]);
  const [selectedCapture, setSelectedCapture] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let stream;
    let landmarker;

    const draw = (result, width, height) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.clearRect(0, 0, width, height);
      (result.landmarks || []).forEach((points, handIndex) => {
        ctx.lineWidth = Math.max(2, width / 480);
        ctx.strokeStyle = handIndex === 0 ? '#22c55e' : '#38bdf8';
        ctx.fillStyle = '#facc15';
        for (const [a, b] of CONNECTIONS) {
          const p1 = points[a], p2 = points[b];
          if (!p1 || !p2) continue;
          ctx.beginPath(); ctx.moveTo(p1.x * width, p1.y * height); ctx.lineTo(p2.x * width, p2.y * height); ctx.stroke();
        }
        points.forEach((point, index) => {
          const x = point.x * width, y = point.y * height;
          ctx.beginPath(); ctx.arc(x, y, Math.max(3, width / 180), 0, Math.PI * 2); ctx.fill();
          ctx.font = `${Math.max(10, width / 55)}px sans-serif`;
          ctx.fillStyle = '#111827'; ctx.fillText(String(index), x + 5, y - 5); ctx.fillStyle = '#facc15';
        });
      });
    };

    const loop = () => {
      const video = videoRef.current;
      const detector = landmarkerRef.current;
      if (!video || !detector || video.readyState < 2 || !video.videoWidth) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      const timestamp = Math.max(performance.now(), lastTimestampRef.current + 1);
      lastTimestampRef.current = timestamp;
      try {
        const result = detector.detectForVideo(video, timestamp);
        latestResultRef.current = result;
        const count = result.landmarks?.length ?? 0;
        setLatestCount(previous => previous === count ? previous : count);
        draw(result, video.videoWidth, video.videoHeight);
      } catch (err) {
        setError(`Deteksi frame gagal: ${err?.message || err}`);
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Webcam membutuhkan HTTPS atau localhost dan browser yang mendukung getUserMedia.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
        const options = {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO', numHands: 2,
          minHandDetectionConfidence: 0.3,
          minHandPresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
        };
        try {
          landmarker = await HandLandmarker.createFromOptions(vision, options);
        } catch {
          landmarker = await HandLandmarker.createFromOptions(vision, { ...options, baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' } });
        }
        if (cancelled) { landmarker.close(); return; }
        landmarkerRef.current = landmarker;
        setStatus('Kamera aktif · MediaPipe siap');
        rafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        setError(err?.message || String(err));
        setStatus('Gagal mengaktifkan kamera/detektor');
      }
    };

    start();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    };
  }, []);

  const capture = useCallback(() => {
    const video = videoRef.current;
    const result = latestResultRef.current;
    if (!video || !result || !result.landmarks?.length) {
      setError('Belum ada tangan terdeteksi. Tampilkan tangan di dalam area kamera lalu coba lagi.');
      return;
    }
    const record = makeCapture(result, video);
    const validation = validateReferencePoseCapture(record);
    if (!validation.valid) {
      setError(`Capture dibatalkan: ${validation.error}`);
      return;
    }
    setCaptures(previous => {
      const next = [...previous, record];
      setSelectedCapture(next.length - 1);
      return next;
    });
    setError('');
  }, []);

  const current = captures[selectedCapture] ?? null;

  return <section style={{ background: '#1e293b', borderRadius: 14, padding: 14, color: '#e2e8f0', minWidth: 0 }}>
    <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Capture Reference Pose</h2>
    <div style={{ color: '#94a3b8', fontSize: 12, marginBottom: 10 }}>{status} · Tangan terdeteksi: {latestCount}</div>
    {error && <div role="alert" style={{ background: '#7f1d1d', color: '#fee2e2', padding: 9, borderRadius: 8, marginBottom: 10, fontSize: 12 }}>{error}</div>}
    <div style={{ position: 'relative', width: '100%', aspectRatio: '4 / 3', background: '#020617', borderRadius: 10, overflow: 'hidden' }}>
      <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', transform: 'scaleX(-1)', pointerEvents: 'none' }} />
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
      <button type="button" onClick={capture} disabled={latestCount === 0} style={buttonStyle}>Capture Reference Pose</button>
      <button type="button" onClick={() => downloadJson(captures)} disabled={!captures.length} style={secondaryButtonStyle}>Download JSON ({captures.length})</button>
      <button type="button" onClick={() => { setCaptures([]); setSelectedCapture(0); setError(''); }} disabled={!captures.length} style={secondaryButtonStyle}>Clear captures</button>
    </div>
    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 9 }}>Capture dapat diulang. Schema v2 menyimpan handedness, skor, 21 image landmarks, 21 worldLandmarks, isMirrored, waktu, dan dimensi frame. Preview dicerminkan hanya secara visual; frame yang diproses MediaPipe tidak dicerminkan.</div>
    {captures.length > 0 && <div style={{ marginTop: 12 }}>
      <label style={{ display: 'block', fontSize: 12, marginBottom: 5 }}>Pilih capture untuk diperiksa</label>
      <select value={selectedCapture} onChange={event => setSelectedCapture(Number(event.target.value))} style={{ width: '100%', padding: 8, borderRadius: 7, background: '#0f172a', color: '#e2e8f0', border: '1px solid #475569' }}>
        {captures.map((item, index) => <option key={`${item.captured_at}-${index}`} value={index}>Capture {index + 1} · {new Date(item.captured_at).toLocaleTimeString()}</option>)}
      </select>
      {current && <div style={{ marginTop: 9, padding: 10, background: '#0f172a', borderRadius: 8, maxHeight: 230, overflow: 'auto', font: '11px/1.5 ui-monospace, monospace' }}>
        <div>Waktu: {current.captured_at}</div><div>Frame: {current.frame.width} × {current.frame.height}</div><div>Jumlah tangan: {current.hand_count}</div><div>Schema: v{current.schema_version} · isMirrored: {String(current.isMirrored ?? 'unknown (legacy)')}</div>
        {current.hands.map((hand, index) => <div key={index} style={{ marginTop: 7 }}><b>Tangan {index + 1}: {hand.handedness ?? 'unknown'}</b> · score {hand.handedness_score ?? 'n/a'} · {hand.landmarks.length} image landmarks · {hand.worldLandmarks?.length ?? 'n/a'} world landmarks
          <details style={{ marginTop: 5 }}><summary>Image landmarks</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#cbd5e1' }}>{JSON.stringify(hand.landmarks, null, 1)}</pre></details><details><summary>World landmarks</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#cbd5e1' }}>{JSON.stringify(hand.worldLandmarks, null, 1)}</pre></details>
        </div>)}
      </div>}
    </div>}
  </section>;
}

const buttonStyle = { padding: '9px 12px', border: 0, borderRadius: 8, background: '#2563eb', color: 'white', fontWeight: 700, cursor: 'pointer' };
const secondaryButtonStyle = { padding: '9px 12px', border: '1px solid #475569', borderRadius: 8, background: '#334155', color: '#e2e8f0', cursor: 'pointer' };
