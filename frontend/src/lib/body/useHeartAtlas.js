import { useEffect, useRef, useState } from 'react';
import { parseAtlas, fitToVolumes } from './heartAtlas';

const MIN_REFIT_MS = 400;
const MIN_CHANGE_ML = 0.5;

/**
 * Loads the UK Biobank heart atlas and keeps a shape fitted to the model's
 * latest beat (LV/RV end-diastolic and end-systolic volumes).
 */
export function useHeartAtlas(targets) {
  const [atlas, setAtlas] = useState(null);
  const [fit, setFit] = useState(null);
  const last = useRef({ t: 0, targets: null, z: null });

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/science/models/heart-atlas.json').then(r => r.json()),
      fetch('/science/models/heart-atlas.bin').then(r => r.arrayBuffer()),
    ]).then(([manifest, buffer]) => alive && setAtlas(parseAtlas(manifest, buffer)));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!atlas || !targets) return;
    const prev = last.current;
    const now = performance.now();
    const changed = !prev.targets || Object.keys(targets).some(k => Math.abs(targets[k] - prev.targets[k]) > MIN_CHANGE_ML);
    if (!changed || now - prev.t < MIN_REFIT_MS) return;
    // start from the previous scores so consecutive fits are fast
    const result = fitToVolumes(atlas, targets, prev.z);
    last.current = { t: now, targets, z: result.z };
    setFit(result);
  }, [atlas, targets]);

  return { atlas, fit };
}
