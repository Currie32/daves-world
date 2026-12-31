import { useEffect, useState, useSyncExternalStore } from 'react';
import demosSource from './demos.py?raw';

// One shared Pyodide worker for the whole Data Science section; it is only
// created when a demo that needs Python mounts, and stays alive across demos.
let worker = null;
let status = 'idle'; // idle | loading | packages | ready | error
let nextId = 1;
const pending = new Map();
const listeners = new Set();

function setStatus(s) {
  status = s;
  listeners.forEach(fn => fn());
}

function start() {
  if (worker) return;
  setStatus('loading');
  worker = new Worker(new URL('./pyodideWorker.js', import.meta.url));
  worker.onmessage = ({ data }) => {
    if (data.type === 'status') return setStatus(data.status);
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.ok) p.resolve(data.result); else p.reject(new Error(data.error));
  };
  worker.onerror = () => setStatus('error');
  send({ type: 'init', source: demosSource })
    .then(() => setStatus('ready'))
    .catch(() => setStatus('error'));
}

function send(msg) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, ...msg });
  });
}

// Calls a Python demo function with a JSON-able payload; resolves to its JSON result.
export function callPy(fn, args) {
  return send({ type: 'call', fn, payload: JSON.stringify(args) }).then(JSON.parse);
}

// Starts the engine (once) and returns its status.
export function usePyodide() {
  useEffect(start, []);
  return useSyncExternalStore(
    fn => { listeners.add(fn); return () => listeners.delete(fn); },
    () => status,
  );
}

// Re-runs fn(args) in Python whenever args change; keeps the previous result
// while a new one computes and drops answers that arrive out of date.
export function usePyResult(fn, args, enabled = true) {
  const engine = usePyodide();
  const [data, setData] = useState(null);
  const key = JSON.stringify(args);
  useEffect(() => {
    if (engine !== 'ready' || !enabled) return;
    let stale = false;
    callPy(fn, JSON.parse(key)).then(r => { if (!stale) setData(r); }).catch(() => {});
    return () => { stale = true; };
  }, [engine, fn, key, enabled]);
  return { data, engine };
}
