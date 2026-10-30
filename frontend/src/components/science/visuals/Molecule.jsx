import { useEffect, useRef, useState } from 'react';
import { C } from '../shared';
import { Chip, RichText, VisualFrame } from '../ui';

// Interactive 3D structure from the RCSB Protein Data Bank, rendered with
// 3Dmol.js (loaded on demand so it isn't in the main bundle).

const pdbCache = new Map();

async function fetchPdb(id) {
  if (!pdbCache.has(id)) {
    pdbCache.set(id, fetch(`https://files.rcsb.org/download/${id}.pdb`).then(r => {
      if (!r.ok) throw new Error(`RCSB returned ${r.status}`);
      return r.text();
    }));
  }
  return pdbCache.get(id);
}

export default function Molecule({ pdb, title, caption, style = 'cartoon-chain' }) {
  const el = useRef(null);
  const viewer = useRef(null);
  const libRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [rep, setRep] = useState('cartoon');
  const [spin, setSpin] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [mod, text] = await Promise.all([import('3dmol'), fetchPdb(pdb)]);
        if (cancelled || !el.current) return;
        const lib = mod.createViewer ? mod : mod.default;
        libRef.current = lib;
        const v = lib.createViewer(el.current, { backgroundColor: 'white', antialias: true });
        v.addModel(text, 'pdb');
        viewer.current = v;
        setStatus('ready');
      } catch (e) {
        console.error(e);
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      viewer.current?.clear?.();
      viewer.current = null;
    };
  }, [pdb]);

  useEffect(() => {
    const v = viewer.current;
    if (!v || status !== 'ready') return;
    v.removeAllSurfaces();
    v.setStyle({}, {});
    const chainSizes = {};
    for (const a of v.selectedAtoms({ atom: 'CA' })) chainSizes[a.chain] = (chainSizes[a.chain] || 0) + 1;
    const peptideChains = Object.keys(chainSizes).filter(ch => chainSizes[ch] < 15);

    if (rep === 'cartoon') {
      v.setStyle({ hetflag: false }, { cartoon: { colorscheme: 'chain', opacity: style === 'cartoon-ligand' ? 0.85 : 1 } });
      if (style === 'cartoon-ligand') {
        v.setStyle({ hetflag: false }, { cartoon: { color: '#b9c9de', opacity: 0.8 } });
      }
      if (style === 'cartoon-ligand-peptide' && peptideChains.length) {
        v.setStyle({ chain: peptideChains }, { stick: { colorscheme: 'orangeCarbon', radius: 0.3 } });
      }
    } else if (rep === 'surface') {
      v.setStyle({ hetflag: false }, { cartoon: { colorscheme: 'chain', opacity: 0.4 } });
      v.addSurface(libRef.current.SurfaceType.VDW, { opacity: 0.85, colorscheme: 'chain' }, { hetflag: false });
    } else {
      v.setStyle({ hetflag: false }, { sphere: { colorscheme: 'chain', scale: 0.9 } });
    }
    // Ligands (drugs) as sticks; skip water.
    v.setStyle({ hetflag: true, not: { resn: ['HOH', 'NAG', 'SO4', 'GOL', 'EDO', 'PEG'] } }, { stick: { colorscheme: 'magentaCarbon', radius: 0.25 } });
    v.zoomTo();
    v.render();
  }, [rep, status, style]);

  useEffect(() => {
    const v = viewer.current;
    if (!v || status !== 'ready') return;
    v.spin(spin ? 'y' : false, 0.6);
  }, [spin, status]);

  return (
    <VisualFrame
      title={`3D: ${title}`}
      hint={`Drag to rotate, scroll/pinch to zoom. PDB ${pdb}.`}
      controls={<>
        <Chip active={rep === 'cartoon'} color={C.ink} onClick={() => setRep('cartoon')}>Ribbon</Chip>
        <Chip active={rep === 'surface'} color={C.ink} onClick={() => setRep('surface')}>Surface</Chip>
        <Chip active={rep === 'spheres'} color={C.ink} onClick={() => setRep('spheres')}>Atoms</Chip>
        <Chip active={spin} color={C.ink} onClick={() => setSpin(s => !s)}>Spin</Chip>
      </>}
    >
      <div style={{ position: 'relative', height: 360, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--color-border)' }}>
        <div ref={el} style={{ position: 'absolute', inset: 0 }} />
        {status !== 'ready' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            {status === 'loading' ? 'Loading structure from the Protein Data Bank…' : 'Couldn\'t load the structure.'}
          </div>
        )}
      </div>
      {caption && (
        <p style={{ fontSize: '0.88rem', lineHeight: 1.55, margin: '0.65rem 0 0' }}>
          <RichText text={caption} />{' '}
          <a href={`https://www.rcsb.org/structure/${pdb}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>
            View on RCSB ↗
          </a>
        </p>
      )}
    </VisualFrame>
  );
}
