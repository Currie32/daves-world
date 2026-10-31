import { useCallback, useEffect, useRef, useState } from 'react';
import { loadEngine } from './engine';

// Seconds of simulated time kept for the scrolling traces.
const HISTORY_S = 4;
// The model needs ~100 beats for slow volume shifts to settle (see
// science/README.md); warm up before showing anything.
const WARM_UP_S = 75;
// Never advance more than this much *wall-clock* time in one frame (e.g. after
// the tab was in the background).
const MAX_FRAME_S = 0.1;
// UI refresh rate for charts and numbers.
const UI_INTERVAL_MS = 1000 / 30;
const FLOW_KEYS = ['q_tc', 'q_pv', 'q_pul', 'q_mt', 'q_av', 'q_sys'];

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
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [values, setValues] = useState({});
  const [normal, setNormal] = useState(null);
  const [view, setView] = useState({ samples: [], latest: null, beat: null, time: 0, volumeMoved: {} });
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
    setNormal({
      beat: engine.lastBeat(),
      loop: warm.filter(s => s.t > t - period - 1e-9),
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
    engine.setControl(key, value);
    setValues(v => ({ ...v, [key]: engine.controlValue(key) }));
  }, []);

  // Every condition back to its normal value, without restarting the clock.
  const resetControls = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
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

  const setSpeed = useCallback(s => {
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

  return { status, error, metadata, values, normal, view, running, speed, setControl, resetControls, resetAll, setRunning, setSpeed, getLatest, getHistory };
}
