// Pengukur level suara mikrofon untuk gelombang "Mendengarkan…".
// Hanya membaca spektrum (tidak merekam/mengirim audio). Jika izin ditolak atau tidak didukung, mengembalikan null.
export async function startMicMeter(onLevels, bars = 6) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !navigator.mediaDevices?.getUserMedia) return null;

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch { return null; }

  const ctx = new AudioCtx();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 128;               // 64 bin ≈ 0–24 kHz pada 48 kHz
  analyser.smoothingTimeConstant = 0.6;
  ctx.createMediaStreamSource(stream).connect(analyser);
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const data = new Uint8Array(analyser.frequencyBinCount);
  const nyquist = ctx.sampleRate / 2;
  // Rentang suara manusia ±100–4000 Hz dibagi rata (skala log) ke jumlah batang.
  const lo = 100, hi = Math.min(4000, nyquist);
  const edges = Array.from({ length: bars + 1 }, (_, i) => lo * Math.pow(hi / lo, i / bars));
  const binOf = f => Math.min(data.length - 1, Math.max(0, Math.round(f / nyquist * data.length)));
  let raf = 0;
  let stopped = false;

  const tick = () => {
    if (stopped) return;
    analyser.getByteFrequencyData(data);
    const levels = [];
    for (let i = 0; i < bars; i++) {
      const a = binOf(edges[i]);
      const b = Math.max(a + 1, binOf(edges[i + 1]));
      let sum = 0;
      for (let k = a; k < b; k++) sum += data[k];
      const v = sum / (b - a) / 255;
      levels.push(Math.min(1, Math.pow(v, 0.7) * 1.6)); // sedikit dikuatkan agar suara pelan tetap terlihat
    }
    onLevels(levels);
    raf = requestAnimationFrame(tick);
  };
  tick();

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    stream.getTracks().forEach(t => t.stop());
    ctx.close().catch(() => {});
  };
}
