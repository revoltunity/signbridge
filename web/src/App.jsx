import { translateTextToSigns, VERIFIED_SIGNS } from './lib/signText';
import Hand3D from './components/Hand3D';
import { createSignPlayer, parsePoses } from './lib/signPlayback';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Info, List, Mic, Volume2, X } from 'lucide-react';
import { isSupabaseConfigured } from './lib/supabase';
import { createSpeechRecognition, speakIndonesian } from './lib/speech';
import { startMicMeter } from './lib/micLevel';
import { initializeHandExtractor, extractHands, closeHandExtractor } from './lib/recognition/handExtractor';
import { loadMlpModel } from './lib/recognition/handMlp';
import { createStaticEngine } from './lib/recognition/staticEngine';
import { SENSITIVITY_PRESETS } from './lib/recognition/config';

// Hanya kata yang sudah diverifikasi pengguna terhadap SIBI web Kementerian.
const REGISTERED_WORDS = Object.keys(VERIFIED_SIGNS);

const HAND_LINKS = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],
  [10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],
  [18,19],[19,20],[0,17]
];

function drawHands(canvas, video, hands) {
  const ctx = canvas.getContext('2d');
  const width = video.videoWidth || canvas.clientWidth;
  const height = video.videoHeight || canvas.clientHeight;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.clearRect(0, 0, width, height);
  const baseLine = Math.max(2, width / 450);
  const baseDot = Math.max(3, width / 180);
  const outline = Math.max(1.5, width / 700);

  hands.forEach(hand => {
    [['#ffffff', outline], ['#2FA597', 0]].forEach(([color, extra]) => {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = baseLine + extra * 2;
      HAND_LINKS.forEach(([a, b]) => {
        if (!hand[a] || !hand[b]) return;
        ctx.beginPath();
        ctx.moveTo(hand[a].x * width, hand[a].y * height);
        ctx.lineTo(hand[b].x * width, hand[b].y * height);
        ctx.stroke();
      });
      hand.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x * width, point.y * height, baseDot + extra, 0, Math.PI * 2);
        ctx.fill();
      });
    });
  });
}

const PHASE_TEXT = {
  idle: 'Menunggu isyarat. Angkat tangan ke depan kamera.',
  recording: 'Membaca pose tangan… tahan sebentar, lalu turunkan tangan.',
  release: 'Isyarat terlalu panjang. Turunkan tangan sebelum isyarat berikutnya.',
  classifying: 'Mengenali isyarat…'
};

const AUTO_SPEAK_KEY = 'signbridge.autoSpeak';

function readAutoSpeak() {
  try {
    const v = window.localStorage.getItem(AUTO_SPEAK_KEY);
    return v === null ? true : v === '1';
  } catch { return true; }
}

function writeAutoSpeak(value) {
  try { window.localStorage.setItem(AUTO_SPEAK_KEY, value ? '1' : '0'); } catch { /* penyimpanan tidak tersedia */ }
}

export default function App() {
  const [handCount, setHandCount] = useState(0);
  const [detectorState, setDetectorState] = useState('off');
  const [modelState, setModelState] = useState('off');
  const [detectorNote, setDetectorNote] = useState('');
  const [modelNote, setModelNote] = useState('');
  const [phase, setPhase] = useState('idle');
  const [recordedSec, setRecordedSec] = useState(0);
  const [lastResult, setLastResult] = useState(null);
  const [confirmed, setConfirmed] = useState([]);
  const [sensitivity] = useState('seimbang'); // ambang tetap: seimbang
  const [inferMs] = useState(0);
  const [mode, setMode] = useState('text');
  const [input, setInput] = useState('');
  const [signResult, setSignResult] = useState(null);
  const [listening, setListening] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [videoAspect, setVideoAspect] = useState(0);
  const [diag, setDiag] = useState('');
  const [frameError, setFrameError] = useState('');
  const [status, setStatus] = useState('');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [wordsOpen, setWordsOpen] = useState(false);
  useEffect(() => {
    if (!aboutOpen && !wordsOpen) return undefined;
    const onKey = e => { if (e.key === 'Escape') { setAboutOpen(false); setWordsOpen(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aboutOpen, wordsOpen]);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const waveRef = useRef(null);
  const meterStopRef = useRef(null);
  const meterTokenRef = useRef(0);
  const engineRef = useRef(null);
  const sensitivityRef = useRef('seimbang');
  const player = useMemo(() => createSignPlayer(), []);
  const [signCaption, setSignCaption] = useState('');
  const [posesReady, setPosesReady] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(readAutoSpeak);
  const autoSpeakRef = useRef(autoSpeak);
  const [signProgress, setSignProgress] = useState(-1);

  const output = confirmed.join(' ');
  const recognizerReady = detectorState === 'ready' && modelState === 'ready';

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    recognitionRef.current?.abort?.();
    meterTokenRef.current += 1;
    meterStopRef.current?.();
    closeHandExtractor();
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/models/sign_poses.json').then(r => r.json()).then(json => {
      if (!active) return;
      parsePoses(json).forEach((v, k) => player.poses.set(k, v));
      setPosesReady(true);
    }).catch(() => setStatus('Data pose isyarat (sign_poses.json) gagal dimuat.'));
    const off = player.subscribe(({ word, index, total }) => {
      setSignCaption(word ? `${index + 1} / ${total} · ${word.toUpperCase()}` : '');
      setSignProgress(word ? index : -1);
    });
    return () => { active = false; off(); player.stop(); };
  }, [player]);

  useEffect(() => { autoSpeakRef.current = autoSpeak; writeAutoSpeak(autoSpeak); if (!autoSpeak) window.speechSynthesis?.cancel(); }, [autoSpeak]);

  // Teks Teman Dengar otomatis dimainkan setelah jeda singkat agar tidak memulai ulang pada setiap ketikan.
  useEffect(() => {
    if (!posesReady) return undefined;
    const text = input.trim();
    if (!text) {
      player.stop();
      setSignResult(null);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      const result = translateTextToSigns(text);
      setSignResult(result);
      const playable = result.words.filter(w => w.status === 'available').map(w => w.normalized);
      player.play(playable);
      setStatus('');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [input, posesReady, player]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
    const preset = SENSITIVITY_PRESETS[sensitivity];
    engineRef.current?.setDecision({ minConfidence: preset.minConfidence, minMargin: preset.minMargin });
  }, [sensitivity]);

  useEffect(() => {
    if (!cameraOn) return undefined;
    let cancelled = false;
    let handle = null;
    let usingRvfc = false;
    const video = videoRef.current;

    const run = async () => {
      if (!video || !streamRef.current) return;
      video.srcObject = streamRef.current;
      try { await video.play(); } catch { /* autoplay dapat ditunda browser */ }
      // Pratinjau mengikuti rasio asli kamera (HP biasanya potret) agar tidak terpotong dan garis tangan tetap sejajar.
      const syncAspect = () => { if (video.videoWidth && video.videoHeight) setVideoAspect(video.videoWidth / video.videoHeight); };
      syncAspect();
      video.onloadedmetadata = syncAspect;
      video.onresize = syncAspect;

      setDetectorState('loading');
      setModelState('loading');
      setStatus('Memuat detektor tangan dan model kata…');

      const [det, mdl] = await Promise.allSettled([
        initializeHandExtractor(),
        loadMlpModel(import.meta.env?.BASE_URL ?? '/')
      ]);
      if (cancelled) return;

      const detResult = det.status === 'fulfilled'
        ? det.value
        : { status: 'error', message: det.reason?.message };

      if (detResult.status !== 'ready') {
        setDetectorState('error');
        setDetectorNote(detResult.message || 'gagal');
      } else {
        setDetectorState('ready');
        setDetectorNote(detResult.delegate === 'CPU' ? 'CPU' : 'GPU');
      }

      if (mdl.status !== 'fulfilled') {
        setModelState('error');
        setModelNote(mdl.reason?.message || 'gagal');
      } else {
        setModelState('ready');
        setModelNote(`${mdl.value.classes.length} kata`);
      }

      if (detResult.status !== 'ready' || mdl.status !== 'fulfilled') {
        setStatus('Komponen pengenalan belum siap. Matikan lalu nyalakan kamera untuk mencoba lagi.');
        return;
      }

      const preset = SENSITIVITY_PRESETS[sensitivityRef.current];
      const engine = createStaticEngine({
        model: mdl.value,
        decision: { minConfidence: preset.minConfidence, minMargin: preset.minMargin },
        rearmAfterConfirm: true,
        onEvent: event => {
          if (cancelled) return;
          if (event.type === 'state') setPhase(event.state);
          else if (event.type === 'classifying') setPhase('classifying');
          else if (event.type === 'result') {
            setLastResult(event);
            if (event.status === 'confirmed' && !event.duplicate) {
              setConfirmed(list => [...list.slice(-19), event.label]);
              // Suara otomatis: kata langsung dibacakan tanpa menekan tombol.
              if (autoSpeakRef.current && !speakIndonesian(event.label)) setStatus('Fitur suara tidak tersedia di browser ini.');
              else setStatus(`Isyarat dikenali: ${event.label}`);
            } else if (event.status === 'confirmed') {
              setStatus(`Duplikat diabaikan: ${event.label}`);
            } else {
              setStatus('Isyarat belum dikenali dengan yakin. Coba ulangi.');
            }
          } else if (event.type === 'error') {
            setPhase('idle');
            setStatus(`Klasifikasi gagal: ${event.message}`);
          } else if (event.type === 'dropped') setStatus(event.message);
        }
      });

      engineRef.current = engine;
      setStatus('Siap. Lakukan satu isyarat di depan kamera, lalu turunkan tangan.');

      let lastT = -1;
      let lastUi = 0;
      let frames = 0;
      let fpsT = performance.now();
      let errCount = 0;
      let lastVideoTime = -1;
      const onFrame = (nowMs, metadata) => {
        if (cancelled) return;
        if (!usingRvfc) {
          if (video.currentTime === lastVideoTime) {
            handle = requestAnimationFrame(onFrame);
            return;
          }
          lastVideoTime = video.currentTime;
        }

        const result = extractHands(video, nowMs);
        if (result.status === 'ok' || result.status === 'error') frames += 1;
        if (result.status === 'error') {
          errCount += 1;
          if (errCount === 5) setFrameError(result.message || 'kesalahan frame');
        } else if (result.status === 'ok') {
          errCount = 0;
        }
        const nowPerf = performance.now();
        if (nowPerf - fpsT >= 1000) {
          setDiag(`${detResult.delegate || '?'} · ${video.videoWidth}×${video.videoHeight} · ${frames} fps`);
          frames = 0;
          fpsT = nowPerf;
        }
        if (result.status === 'ok') {
          let t = (metadata?.captureTime ?? nowMs) / 1000;
          if (t <= lastT) t = lastT + 0.001;
          lastT = t;
          const canvas = canvasRef.current;
          if (canvas) drawHands(canvas, video, result.hands);
          engine.push({ t, hands: result.hands, width: result.width, height: result.height });

          if (nowMs - lastUi > 150) {
            lastUi = nowMs;
            setHandCount(result.handCount);
            setRecordedSec(engine.state === 'recording' ? engine.recordedSec : 0);
          }
        }
        handle = usingRvfc
          ? video.requestVideoFrameCallback(onFrame)
          : requestAnimationFrame(onFrame);
      };

      usingRvfc = typeof video.requestVideoFrameCallback === 'function';
      handle = usingRvfc
        ? video.requestVideoFrameCallback(onFrame)
        : requestAnimationFrame(onFrame);
    };

    run();
    return () => {
      cancelled = true;
      if (handle !== null) {
        if (usingRvfc) video?.cancelVideoFrameCallback?.(handle);
        else cancelAnimationFrame(handle);
      }
      engineRef.current?.reset();
      engineRef.current = null;
      if (video) { video.onloadedmetadata = null; video.onresize = null; }
    };
  }, [cameraOn]);

  const stopMeter = () => {
    meterTokenRef.current += 1;
    meterStopRef.current?.();
    meterStopRef.current = null;
    waveRef.current?.querySelectorAll('i').forEach(el => el.style.removeProperty('--l'));
  };

  const startMeter = async () => {
    const token = ++meterTokenRef.current;
    const stop = await startMicMeter(levels => {
      const bars = waveRef.current?.children;
      if (!bars) return;
      levels.forEach((v, i) => bars[i]?.style.setProperty('--l', v.toFixed(3)));
    }, 6);
    if (!stop) return;
    if (token !== meterTokenRef.current) { stop(); return; } // sudah berhenti sebelum izin/stream siap
    meterStopRef.current = stop;
  };

  const startVoiceInput = () => {
    const recognition = createSpeechRecognition();
    if (!recognition) {
      setStatus('Browser ini belum mendukung Speech Recognition. Coba Chrome atau Edge.');
      return;
    }
    recognitionRef.current = recognition;
    recognition.onstart = () => {
      setListening(true);
      setStatus('Mendengarkan suara…');
      startMeter();
    };
    recognition.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0].transcript).join('');
      setInput(transcript);
      setSignResult(null);
    };
    recognition.onerror = event => {
      stopMeter();
      setListening(false);
      setStatus(event?.error === 'not-allowed' || event?.error === 'service-not-allowed'
        ? 'Izin mikrofon ditolak. Izinkan akses mikrofon di browser.'
        : event?.error === 'no-speech'
          ? 'Suara tidak terdengar. Coba bicara lagi.'
          : 'Mikrofon tidak dapat digunakan. Periksa izin browser.');
    };
    recognition.onend = () => {
      stopMeter();
      setListening(false);
      setStatus(prev => (prev === 'Mendengarkan suara…' ? 'Input suara selesai' : prev));
    };
    recognition.start();
  };

  const stopVoiceInput = () => recognitionRef.current?.stop();

  const startCamera = async () => {
    if (cameraOn) return;
    setCameraError('');
    setFrameError('');
    setDiag('');
    setHandCount(0);
    setLastResult(null);
    setConfirmed([]);
    setPhase('idle');
    setDetectorState('off');
    setModelState('off');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Akses kamera memerlukan HTTPS atau localhost.');
      return;
    }

    try {
      const small = window.matchMedia?.('(max-width: 900px)').matches;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: small ? 640 : 1280 }, height: { ideal: small ? 480 : 720 }, frameRate: { ideal: 30 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraOn(true);
      setStatus('Kamera aktif. Memuat model…');
    } catch (error) {
      const message = error?.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Izinkan akses kamera di browser.'
        : error?.name === 'NotFoundError'
          ? 'Perangkat kamera tidak ditemukan.'
          : 'Kamera tidak dapat diakses. Periksa izin dan perangkat kamera.';
      setCameraError(message);
      setStatus('Kamera belum aktif.');
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setCameraOn(false);
    setVideoAspect(0);
    setDiag('');
    setFrameError('');
    setHandCount(0);
    setPhase('idle');
    setRecordedSec(0);
    setDetectorState('off');
    setModelState('off');
    setStatus('Kamera dimatikan.');
    closeHandExtractor();
  };

  const translateText = () => {
    if (!input.trim()) {
      setSignResult(null);
      setStatus('Masukkan teks terlebih dahulu.');
      return;
    }
    const result = translateTextToSigns(input);
    setSignResult(result);
    const playable = result.words.filter(w => w.status === 'available').map(w => w.normalized);
    player.play(playable);
    setStatus('');
  };

  const readOutput = () => {
    if (!output) return;
    if (!speakIndonesian(output)) setStatus('Fitur suara tidak tersedia di browser ini.');
  };

  const phaseText = phase === 'recording'
    ? `${PHASE_TEXT.recording} (${recordedSec.toFixed(1)} dtk)`
    : PHASE_TEXT[phase];

  // Status singkat di atas gambar kamera agar proses dan hasil terlihat di HP tanpa scroll.
  const hudPhase = phase === 'recording' ? `Membaca pose… ${recordedSec.toFixed(1)} dtk`
    : phase === 'classifying' ? 'Mengenali isyarat…'
    : phase === 'release' ? 'Turunkan tangan dulu'
    : handCount > 0 ? 'Tangan terdeteksi' : 'Angkat tangan ke kamera';

  const wordChips = (signResult?.words || []).filter(w => w.status !== 'punctuation');
  const missingWords = wordChips.filter(w => w.status !== 'available');
  const playableWords = (signResult?.words || []).filter(w => w.status === 'available');

  return (
    <main className="sb-page">
      <header className="sb-header">
        <h1 className="sr-only">SignBridge</h1>
        <div className="sb-tabs" role="tablist" aria-label="Arah terjemahan">
          <button type="button" role="tab" id="tab-text" aria-controls="panel-text" aria-selected={mode === 'text'} tabIndex={mode === 'text' ? 0 : -1} className="sb-tab" onClick={() => setMode('text')}>Indonesia → SIBI</button>
          <button type="button" role="tab" id="tab-camera" aria-controls="panel-camera" aria-selected={mode === 'camera'} tabIndex={mode === 'camera' ? 0 : -1} className="sb-tab" onClick={() => setMode('camera')}>SIBI → Indonesia</button>
        </div>
        <div className="sb-header__actions">
          <button type="button" className="sb-btn sb-btn--secondary sb-btn--compact" onClick={() => setAboutOpen(true)}><Info size={18} aria-hidden="true" /> Tentang</button>
        </div>
      </header>

      {/* ===== Indonesia → SIBI ===== */}
      <div className="sb-grid" role="tabpanel" id="panel-text" aria-labelledby="tab-text" hidden={mode !== 'text'}>
        <section className="sb-card" aria-labelledby="hearing-title">
          <div>
            <h2 className="sb-title" id="hearing-title">Teman dengar</h2>
            <p className="sb-note">Ketik atau bicara, lalu lihat peragaan isyaratnya.</p>
          </div>

          <div className="sb-field">
            <label className="sb-label" htmlFor="source-text">Teks</label>
            <textarea
              id="source-text"
              className="sb-input"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Tulis sesuatu untuk temanmu…"
              rows={4}
            />
            <span className="sb-note">{input.length} karakter</span>
          </div>

          <div className={listening ? 'sb-voice-wrap is-listening' : 'sb-voice-wrap'}>
            <button type="button" className="sb-voice" onClick={startVoiceInput} aria-label="Mulai bicara lewat mikrofon">
              <Mic size={20} aria-hidden="true" /> Tekan untuk bicara
            </button>
            <div className="sb-listen" role="status" aria-live="polite">
              <span className="sb-listen__text">Mendengarkan…</span>
              <span className="sb-wave" ref={waveRef} aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
              <button type="button" className="sb-stop" onClick={stopVoiceInput} aria-label="Hentikan mikrofon" />
            </div>
          </div>

          {wordChips.length > 0 && (
            <div aria-live="polite">
              <div className="sb-chips">
                {wordChips.map(item => (
                  <span
                    key={item.id}
                    className={item.status === 'available' ? 'sb-chip' : 'sb-chip sb-chip--missing'}
                    title={item.status === 'available' ? 'Kosakata terverifikasi' : 'Belum tersedia / belum diverifikasi'}
                  >{item.word}</span>
                ))}
              </div>
              {missingWords.length > 0 && (
                <div className="sb-missing">
                  <p className="sb-note">
                    {missingWords.length === 1
                      ? `Kata "${missingWords[0].word}" belum tersedia.`
                      : `Kata ${missingWords.map(w => `"${w.word}"`).join(', ')} belum tersedia.`}
                  </p>
                  <button type="button" className="sb-btn sb-btn--secondary sb-btn--compact" onClick={() => setWordsOpen(true)}><List size={18} aria-hidden="true" /> Cek kata yang tersedia</button>
                </div>
              )}
            </div>
          )}

        </section>

        <section className="sb-stage" aria-label="Peragaan isyarat">
          <div className="sb-stage__top">
            <span className="sb-pill">Teman Dengar</span>
            <span className="sb-pill" role="status">{signCaption || 'Menunggu teks'}</span>
          </div>
          <div className="sb-stage__area sb-stage__area--fill">
            <Hand3D player={player} caption="" />
          </div>
          {playableWords.length > 0 && (
            <div className="sb-chips">
              {playableWords.map((item, i) => (
                <span
                  key={item.id}
                  className={`sb-chip ${signProgress === i ? 'sb-chip--active' : signProgress > i ? 'sb-chip--done' : ''}`}
                  aria-current={signProgress === i ? 'true' : undefined}
                >{item.word}</span>
              ))}
            </div>
          )}
          <div className="sb-stage__actions">
            <button type="button" className="sb-btn sb-btn--on-stage" onClick={translateText} disabled={!input.trim()}>Putar ulang</button>
            <button type="button" className="sb-btn sb-btn--on-stage" onClick={() => player.stop()}>Berhenti</button>
          </div>
        </section>
      </div>

      {/* ===== SIBI → Indonesia ===== */}
      <div className="sb-grid" role="tabpanel" id="panel-camera" aria-labelledby="tab-camera" hidden={mode !== 'camera'}>
        <section className="sb-stage" aria-label="Kamera">
          <div className="sb-stage__top">
            <span className="sb-pill">Kamera</span>
            <span className="sb-pill" role="status">
              {cameraOn
                ? (recognizerReady ? `${phase === 'recording' ? 'Merekam' : 'Siap'} · ${handCount} tangan` : (detectorState === 'error' || modelState === 'error' ? 'Gagal memuat' : 'Menyala · memuat model'))
                : 'Mati'}
            </span>
          </div>
          <div className="sb-stage__area sb-stage__area--camera" style={videoAspect ? { '--ar': videoAspect, aspectRatio: String(videoAspect) } : undefined}>
            {cameraOn
              ? <><video ref={videoRef} autoPlay muted playsInline aria-label="Pratinjau kamera" /><canvas ref={canvasRef} className="landmark-overlay" aria-hidden="true" />
                {recognizerReady && (
                  <div className="sb-hud" aria-hidden="true">
                    <span className="sb-hud__phase">{hudPhase}</span>
                    {lastResult?.status === 'confirmed' && !lastResult.duplicate && <strong className="sb-hud__word">{lastResult.label}</strong>}
                  </div>
                )}</>
              : <span>Kamera belum menyala</span>}
          </div>
          {cameraError && <p className="sb-stage__error" role="alert">{cameraError}</p>}
          {cameraOn && frameError && <p className="sb-stage__error" role="alert">Deteksi tangan bermasalah: {frameError}. Matikan dan nyalakan kamera lagi.</p>}
          {cameraOn && diag && <p className="sb-stage__diag">{diag}</p>}
          {cameraOn && (detectorState === 'error' || modelState === 'error') && (
            <p className="sb-stage__error" role="alert">
              {detectorState === 'error' ? `Detektor tangan gagal dimuat: ${detectorNote}. ` : ''}
              {modelState === 'error' ? `Model kata gagal dimuat: ${modelNote}. ` : ''}
              Periksa koneksi internet, lalu matikan dan nyalakan kamera lagi.
            </p>
          )}
          <div className="sb-stage__actions">
            {cameraOn
              ? <button type="button" className="sb-btn sb-btn--on-stage" onClick={stopCamera}><X size={20} aria-hidden="true" /> Matikan kamera</button>
              : <button type="button" className="sb-btn sb-btn--on-stage sb-btn--solid-on-stage" onClick={startCamera}><Camera size={20} aria-hidden="true" /> Nyalakan kamera</button>}
          </div>
        </section>

        <section className="sb-card" aria-labelledby="deaf-title">
          <div>
            <h2 className="sb-title" id="deaf-title">Teman Tuli</h2>
            <p className="sb-note">Tunjukkan isyarat ke kamera; hasilnya tampil sebagai teks.</p>
          </div>

          <div className="sb-result" aria-live="polite">
            {recognizerReady && <p className="sb-note" role="status">{phaseText}</p>}
            {lastResult?.status === 'confirmed' && !lastResult.duplicate
              ? <><p className="sb-result__text">{lastResult.label}</p><p className="sb-note">Keyakinan model: {(lastResult.confidence * 100).toFixed(1)}% · selisih kandidat ke-2: {(lastResult.margin * 100).toFixed(1)}%</p></>
              : lastResult
                ? <><p className="sb-result__text sb-result__text--quiet">{lastResult.status === 'confirmed' ? `${lastResult.label} (duplikat diabaikan)` : 'Belum yakin'}</p><p className="sb-note">Kandidat (belum terkonfirmasi): {lastResult.candidates.map(c => `${c.label} ${(c.probability * 100).toFixed(0)}%`).join(' · ')}</p></>
                : <p className="sb-result__text sb-result__text--quiet">Belum ada teks.</p>}
          </div>

          <div className="sb-tts">
            <div className="sb-tts__row">
              <span id="tts-label">Suara otomatis</span>
              <button type="button" role="switch" className="sb-switch" aria-checked={autoSpeak} aria-labelledby="tts-label" onClick={() => setAutoSpeak(v => !v)} />
            </div>
            <p className="sb-note">{autoSpeak ? 'Setiap kata yang dikenali langsung dibacakan.' : 'Tekan Dengarkan untuk membacakan hasil.'}</p>
            {!autoSpeak && (
              <button type="button" className="sb-btn sb-btn--secondary sb-btn--listen is-shown" onClick={readOutput} disabled={!output}>
                <Volume2 size={20} aria-hidden="true" /> Dengarkan
              </button>
            )}
          </div>
        </section>
      </div>

      {status && <p className="sb-status" role="status">{status}</p>}

      {wordsOpen && (
        <div className="sb-overlay" onClick={() => setWordsOpen(false)}>
          <div className="sb-modal" role="dialog" aria-modal="true" aria-labelledby="vocab-title" onClick={e => e.stopPropagation()}>
            <div className="sb-modal__head">
              <div>
                <h2 className="sb-title" id="vocab-title">Kata yang tersedia</h2>
                <p className="sb-note">Terverifikasi SIBI · statis · {REGISTERED_WORDS.length} kata</p>
              </div>
              <button type="button" className="sb-btn sb-btn--secondary sb-btn--icon" onClick={() => setWordsOpen(false)} aria-label="Tutup"><X size={20} aria-hidden="true" /></button>
            </div>
            <div className="sb-chips">
              {REGISTERED_WORDS.map(w => <span key={w} className="sb-chip">{w}</span>)}
            </div>
          </div>
        </div>
      )}

      {aboutOpen && (
        <div className="sb-overlay" onClick={() => setAboutOpen(false)}>
          <div className="sb-modal" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={e => e.stopPropagation()}>
            <div className="sb-modal__head">
              <h2 className="sb-title" id="about-title">Tentang web ini</h2>
              <button type="button" className="sb-btn sb-btn--secondary sb-btn--icon" onClick={() => setAboutOpen(false)} aria-label="Tutup"><X size={20} aria-hidden="true" /></button>
            </div>
            <p className="sb-callout"><strong>Masih dalam tahap pengembangan.</strong> Fitur, kosakata, dan akurasi dapat berubah dan belum untuk dipakai sebagai satu-satunya sarana komunikasi.</p>
            <p>SignBridge adalah tempat teman dengar dan teman Tuli berbincang di satu layar, menerjemahkan Bahasa Indonesia ↔ SIBI.</p>
            <h3>Cara kerja</h3>
            <ul>
              <li><strong>Indonesia → SIBI:</strong> teks atau suara Bahasa Indonesia diubah menjadi isyarat yang diperagakan model tangan 3D. Isyarat dilihat dari depan penanda (tangan kanan penanda di sisi kiri layar) dan tidak mengikuti kamera.</li>
              <li><strong>SIBI → Indonesia:</strong> kamera mengenali pose tangan dan menampilkannya sebagai teks. Setiap pose dikenali sebagai satu kata; ini bukan terjemahan kalimat.</li>
            </ul>
            <h3>Privasi</h3>
            <p>Gambar kamera diproses di peramban ini dan tidak dikirim ke server. Model deteksi tangan sudah disertakan bersama web ini, sehingga tidak perlu mengunduh dari server lain.</p>
            <h3>Batasan saat ini</h3>
            <ul>
              <li>Peragaan isyarat hanya tersedia untuk kata yang sudah terverifikasi dengan SIBI di web Kementerian: <a className="sb-link" href="https://pkplk.kemendikdasmen.go.id/sibi/" target="_blank" rel="noopener noreferrer">https://pkplk.kemendikdasmen.go.id/sibi/</a> (jika kata yang Anda ketik belum tersedia, tombol "Cek kata yang tersedia" akan muncul).</li>
              <li>Seluruh kata terverifikasi SIBI masih dalam bentuk statis (satu pose per kata). Gerakan dinamis belum tersedia karena pelatihan model gerakan tidak cukup dikerjakan dalam waktu satu minggu pengerjaan.</li>
              <li>Pengenalan kamera mengenali pose tangan statis.</li>
            </ul>
          </div>
        </div>
      )}
    </main>
  );
}