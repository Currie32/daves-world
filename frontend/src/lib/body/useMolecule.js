import { useEffect, useState } from 'react';
import { parseMolecule } from './molecules';

const cache = new Map();

// Loads one drug-bound structure (public/science/models/proteins/<file>.json)
// once `file` is set; returns { mol, error }.
export function useMolecule(file) {
  const [loaded, setLoaded] = useState({ file: null, mol: null, error: null });
  useEffect(() => {
    if (!file) return;
    if (cache.has(file)) return;
    let alive = true;
    fetch(`/science/models/proteins/${file}.json`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(doc => {
        const mol = parseMolecule(doc);
        cache.set(file, mol);
        if (alive) setLoaded({ file, mol, error: null });
      })
      .catch(e => alive && setLoaded({ file, mol: null, error: e.message }));
    return () => { alive = false; };
  }, [file]);
  const current = loaded.file === file;
  return { mol: (file && cache.get(file)) || (current ? loaded.mol : null), error: current ? loaded.error : null };
}
