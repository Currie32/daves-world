import { useEffect, useState } from 'react';
import { parseStructureSet } from './proteins';

const URL = '/science/models/proteins/thin-filament.json';

// Loads the thin filament structures once `enabled` is true.
export function useThinFilament(enabled) {
  const [set, setSet] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!enabled || set) return;
    let alive = true;
    fetch(URL)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(doc => alive && setSet(parseStructureSet(doc)))
      .catch(e => alive && setError(e.message));
    return () => { alive = false; };
  }, [enabled, set]);
  return { set, error };
}
