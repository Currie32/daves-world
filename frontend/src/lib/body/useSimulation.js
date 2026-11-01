import { useCallback, useEffect, useRef, useState } from 'react';
import { loadEngine } from './engine';
import { beatNumbers } from './measures';
import { rampValue } from './ramp';

// Seconds of simulated time kept for the scrolling traces.
const HISTORY_S = 4;
// The model needs ~100 beats for slow volume shifts to settle (see
// science/README.md); warm up before showing anything.
const WARM_UP_S = 100;
// Never advance more than this much *wall-clock* time in one frame (e.g. after
// the tab was in the background).
const MAX_FRAME_S = 0.1;
// UI refresh rate for charts and numbers.
const UI_INTERVAL_MS = 1000 / 30;
const FLOW_KEYS = ['q_tc', 'q_pv', 'q_pul', 'q_mt', 'q_av', 'q_sys'];
// Simulated seconds of beat-by-beat readouts kept for the trend charts.
const TREND_S = 300;

/**
 * Runs the WebAssembly circulation model from requestAnimationFrame.
 * Returns the latest samples and beat summary plus controls.
 */
export function useSimulation(wasmUrl = '/engine/engine.wasm') {
  const engineRef = useRef(null);
  const historyRef = useRef([]);
  // cumulative volume (mL) through each flow path, for the flow animation
  const movedRef = useRef({});
  const runningRef = useRef(true);
  const speedRef = useRef(1);
  // gradual change of controls: { from, to, t0, dur } in simulated seconds
  const rampRef = useRef(null);
  // one entry per beat: { t, n: beatNumbers, mark? }
  const trendRef = useRef([]);
  const lastTrendT = useRef(-Infinity);
  const pendingMark = useRef(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [values, setValues] = useState({});
  const [normal, setNormal] = useState(null);
  const [view, setView] = useState({ samples: [], latest: null, beat: null, time: 0, volumeMoved: {}, trend: [], ramp: null });
  const [running, setRunningState] = useState(true);
  const [speed, setSpeedState] = useState(1);

  const readValues = engine =>
    Object.fromEntries(engine.metadata.controls.map(c => [c.key, engine.controlValue(c.key)]));

  // Load, warm up, and record the "normal" reference beat.
  const start = useCallback(async engine => {
    engine.reset();
    const warm = engine.advance(WARM_UP_S);
    const period = 60 / engine.lastBeat().heart_rate_bpm;
    const t = engine.time();
    historyRef.current = warm.filter(s => s.t > t - HISTORY_S);
    rampRef.current = null;
    trendRef.current = [];
    lastTrendT.current = -Infinity;
    setNormal({
      beat: engine.lastBeat(),
      loop: warm.filter(s => s.t > t - period - 1e-9),
      numbers: beatNumbers(historyRef.current, engine.lastBeat()),
    });
    setValues(readValues(engine));
  }, []);

  useEffect(() => {
    let alive = true;
    loadEngine(wasmUrl)
      .then(async engine => {
        if (!alive) return;
        engineRef.current = engine;
        setMetadata(engine.metadata);
        await start(engine);
        if (alive) setStatus('ready');
      })
      .catch(e => {
        if (alive) {
          setError(e.message);
          setStatus('error');
        }
      });
    return () => { alive = false; };
  }, [wasmUrl, start]);

  // Animation loop.
  useEffect(() => {
    if (status !== 'ready') return undefined;
    let raf;
    let last = performance.now();
    let lastUi = 0;
    const frame = now => {
      const engine = engineRef.current;
      const wall = Math.min(MAX_FRAME_S, (now - last) / 1000);
      last = now;
      if (runningRef.current && wall > 0) {
        try {
          const ramp = rampRef.current;
          if (ramp) {
            const k = Math.min(1, Math.max(0, (engine.time() - ramp.t0) / ramp.dur));
            for (const c of engine.metadata.controls) {
              if (c.key in ramp.to) engine.setControl(c.key, rampValue(ramp.from[c.key], ramp.to[c.key], k, c.min, c.max));
            }
            ramp.k = k;
            if (k >= 1) {
              rampRef.current = null;
              if (ramp.thenSpeed != null) {
                speedRef.current = ramp.thenSpeed;
                setSpeedState(ramp.thenSpeed);
              }
            }
            setValues(readValues(engine));
          }
          const fresh = engine.advance(wall * speedRef.current);
          const hist = historyRef.current;
          const moved = movedRef.current;
          let prevT = hist.length ? hist[hist.length - 1].t : null;
          for (const s of fresh) {
            if (prevT != null) {
              for (const q of FLOW_KEYS) moved[q] = (moved[q] || 0) + Math.max(0, s[q]) * (s.t - prevT);
            }
            prevT = s.t;
            hist.push(s);
          }
          const cutoff = engine.time() - HISTORY_S;
          let drop = 0;
          while (drop < hist.length && hist[drop].t < cutoff) drop++;
          if (drop) hist.splice(0, drop);
          // one trend point per beat
          const beat = engine.lastBeat();
          const now = engine.time();
          if (beat && now - lastTrendT.current >= 60 / beat.heart_rate_bpm) {
            lastTrendT.current = now;
            const trend = trendRef.current;
            trend.push({ t: now, n: beatNumbers(hist, beat), mark: pendingMark.current, k: rampRef.current ? rampRef.current.k : null });
            pendingMark.current = null;
            let cut = 0;
            while (cut < trend.length && trend[cut].t < now - TREND_S) cut++;
            if (cut) trend.splice(0, cut);
          }
        } catch (e) {
          setError(e.message);
          setStatus('error');
          return;
        }
      }
      if (now - lastUi >= UI_INTERVAL_MS) {
        lastUi = now;
        const hist = historyRef.current;
        setView({
          samples: hist.slice(),
          latest: hist[hist.length - 1] || null,
          beat: engine.lastBeat(),
          time: engine.time(),
          volumeMoved: { ...movedRef.current },
          trend: trendRef.current.slice(),
          ramp: rampRef.current ? { k: rampRef.current.k ?? 0, to: rampRef.current.to } : null,
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [status]);

  const setControl = useCallback((key, value) => {
    const engine = engineRef.current;
    if (!engine) return;
    rampRef.current = null;
    engine.setControl(key, value);
    setValues(v => ({ ...v, [key]: engine.controlValue(key) }));
  }, []);

  /**
   * Move controls gradually to `targets` over `durationS` simulated seconds,
   * starting from `from` (default: their current values). `mark` labels the
   * start on the trend charts; `speed` is the playback speed while changing
   * and `thenSpeed` the speed once done (unless the user picks one meanwhile).
   */
  const rampTo = useCallback((targets, durationS, { from, mark, speed, thenSpeed } = {}) => {
    const engine = engineRef.current;
    if (!engine) return;
    const start = {};
    for (const c of engine.metadata.controls) {
      start[c.key] = from && c.key in from ? from[c.key] : engine.controlValue(c.key);
      engine.setControl(c.key, start[c.key]);
    }
    rampRef.current = { from: start, to: targets, t0: engine.time(), dur: durationS, k: 0, thenSpeed };
    pendingMark.current = mark || null;
    setValues(readValues(engine));
    if (speed != null) {
      speedRef.current = speed;
      setSpeedState(speed);
    }
  }, []);

  /**
   * Set controls to `targets` at once and compute `settleS` simulated seconds
   * ahead in one call, so the body is (nearly) settled immediately: 30 s gets
   * every condition within ~1 mmHg / 1.5 mL of its steady state. Returns the
   * settled beat's numbers (beatNumbers), or null.
   */
  const jumpTo = useCallback((targets, settleS, { mark, speed } = {}) => {
    const engine = engineRef.current;
    if (!engine) return null;
    rampRef.current = null;
    for (const c of engine.metadata.controls) {
      if (c.key in targets) engine.setControl(c.key, Math.min(c.max, Math.max(c.min, targets[c.key])));
    }
    const fresh = engine.advance(settleS);
    const t = engine.time();
    historyRef.current = fresh.filter(x => x.t > t - HISTORY_S);
    const beat = engine.lastBeat();
    if (beat) {
      trendRef.current.push({ t, n: beatNumbers(historyRef.current, beat), mark: mark || null, k: null });
      lastTrendT.current = t;
    }
    setValues(readValues(engine));
    if (speed != null) {
      speedRef.current = speed;
      setSpeedState(speed);
    }
    return beat ? beatNumbers(historyRef.current, beat) : null;
  }, []);

  /** Label the next trend point (e.g. "Severe aortic stenosis"). */
  const markTrend = useCallback(label => { pendingMark.current = label; }, []);

  // Every condition back to its normal value, without restarting the clock.
  const resetControls = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    rampRef.current = null;
    for (const c of engine.metadata.controls) engine.setControl(c.key, c.default);
    setValues(readValues(engine));
  }, []);

  const resetAll = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setStatus('loading');
    await start(engine);
    setStatus('ready');
  }, [start]);

  const setRunning = useCallback(r => {
    runningRef.current = r;
    setRunningState(r);
  }, []);

  // A speed picked by the user also cancels a pending automatic change.
  // With { afterChange: true } it waits for a running change to finish.
  const setSpeed = useCallback((s, { afterChange = false } = {}) => {
    if (afterChange && rampRef.current) {
      rampRef.current.thenSpeed = s;
      return;
    }
    if (rampRef.current) rampRef.current.thenSpeed = undefined;
    speedRef.current = s;
    setSpeedState(s);
  }, []);

  // For per-frame consumers (the 3D body): read the newest samples without
  // waiting for a React render.
  const getLatest = useCallback(() => {
    const h = historyRef.current;
    return h.length ? h[h.length - 1] : null;
  }, []);
  const getHistory = useCallback(() => historyRef.current, []);

  return { status, error, metadata, values, normal, view, running, speed, setControl, rampTo, jumpTo, markTrend, resetControls, resetAll, setRunning, setSpeed, getLatest, getHistory };
}
