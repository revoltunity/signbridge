import { STATIC, DECISION } from './config.js';
import { featurize, createMlp } from './handMlp.js';
import { decide, averageProbabilities, createDuplicateGuard } from './decision.js';

/**
 * Mesin pose statis: tiap frame -> probabilitas -> rata-rata jendela pendek -> label dikonfirmasi bila stabil.
 * Satu isyarat = satu hasil; setelah dikonfirmasi, tangan harus turun dulu sebelum isyarat berikutnya.
 * Event: {type:'state', state}, {type:'result', status:'confirmed'|'uncertain'|'unverified' (di luar kosakata terverifikasi), label, confidence, margin, candidates, duplicate, activeSec}.
 */
export function createStaticEngine({ model, onEvent = () => {}, decision = {}, config = STATIC, rearmAfterConfirm = false }) {
  const predict = createMlp(model);
  const classNames = model.classes;
  const guard = createDuplicateGuard(config.duplicateSuppressSec);
  let state = 'idle', startT = 0, lastHandT = 0, window = [], done = false;
  let cand = -1, candSince = 0, best = null, lastT = 0;
  // Dengan rearmAfterConfirm: setelah satu isyarat dikonfirmasi mesin langsung di-reset untuk isyarat berikutnya;
  // label yang sama baru dihitung lagi setelah tangan turun atau isyarat berganti (tidak mengulang kata saat ditahan).
  let heldLabel = null;

  const setState = s => { if (s !== state) { state = s; onEvent({ type: 'state', state: s }); } };
  const resetSeg = () => { window = []; done = false; cand = -1; best = null; };
  const cfg = () => ({ ...DECISION, ...decision });

  function emit(status, d, t, dup) {
    onEvent({ type: 'result', ...d, status, duplicate: dup, reason: status === 'confirmed' ? 'held' : 'ended', activeSec: t - startT });
  }

  return {
    push({ t, hands, width, height }) {
      lastT = t;
      if (!hands || hands.length === 0) {
        if (state === 'recording' && t - lastHandT >= config.endGapSec) {
          if (!done && lastHandT - startT >= config.minActiveSec && best) emit(best.status === 'unverified' ? 'unverified' : 'uncertain', { ...best }, lastHandT, false);
          resetSeg(); heldLabel = null; setState('idle');
        }
        return;
      }
      lastHandT = t;
      if (state === 'idle') { resetSeg(); startT = t; setState('recording'); }
      window.push(predict(featurize(hands, width, height)));
      if (window.length > config.windowFrames) window.shift();
      if (done || window.length < config.minFrames) return;
      const d = decide(averageProbabilities(window), classNames, cfg());
      if (!best || d.confidence > best.confidence) best = d;
      if (heldLabel !== null) {
        if (d.status === 'confirmed' && d.label === heldLabel) { cand = -1; return; }
        if (d.status === 'confirmed') heldLabel = null; // isyarat lain yang yakin: lepaskan penahan
      }
      const idx = d.status === 'confirmed' ? d.index : -1;
      if (idx !== cand) { cand = idx; candSince = t; }
      if (cand >= 0 && t - candSince >= config.holdSec) {
        const dup = guard.isDuplicate(d.label, startT);
        if (!dup) guard.record(d.label, t);
        emit('confirmed', d, t, dup);
        if (rearmAfterConfirm) { heldLabel = d.label; resetSeg(); startT = t; } else done = true;
      }
    },
    get state() { return state; },
    get recordedSec() { return state === 'recording' ? lastT - startT : 0; },
    setDecision(next) { Object.assign(decision, next); },
    reset() { resetSeg(); heldLabel = null; guard.reset(); setState('idle'); }
  };
}