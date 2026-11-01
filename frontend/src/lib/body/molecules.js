// Drug-bound protein structures for the molecule views (exported from the PDB
// by science/reference/proteins/export_structures.py): C-alpha traces plus the
// heavy atoms of the bound drug. Coordinates in Å, centred on the kept protein.

export const MOLECULES = {
  'molecule-at1r': {
    file: 'at1r-olmesartan',
    protein: 'Angiotensin II type 1 receptor',
    drug: 'olmesartan',
    pdb: '4ZUD',
    source: 'pdb4zud',
    mainKinds: ['at1-receptor'],
    color: '#3b82c4',
  },
  'molecule-ace': {
    file: 'ace-lisinopril',
    protein: 'Angiotensin-converting enzyme (ACE)',
    drug: 'lisinopril',
    pdb: '1O86',
    source: 'pdb1o86',
    mainKinds: ['ace'],
    color: '#2f9e6b',
  },
  'molecule-cav': {
    file: 'cav12-amlodipine',
    protein: 'L-type calcium channel (Cav1.2)',
    drug: 'amlodipine',
    pdb: '8WE8',
    source: 'pdb8we8',
    mainKinds: ['cav-alpha1'],
    color: '#8a5cc0',
  },
};

// CPK-style element colours; the glow is drawn around the drug only.
export const ELEMENT_COLORS = { C: '#909090', N: '#3050f8', O: '#ff0d0d', Cl: '#1ff01f', S: '#ffff30', Zn: '#7d80b0' };
export const elementColor = el => ELEMENT_COLORS[el] || '#ff69b4';

export function parseMolecule(doc) {
  return {
    title: doc.title,
    id: doc.id,
    reference: doc.reference,
    chains: doc.chains.map(c => ({ ...c, xyz: Float32Array.from(c.xyz) })),
    ligands: doc.ligands.map(l => ({ comp_id: l.comp_id, name: l.name, atoms: l.atoms.map(a => ({ el: a.el, xyz: a.xyz })) })),
  };
}

/** Bounding box of the C-alpha atoms: { center: [x,y,z], extent (largest side, Å) }. */
export function moleculeBox(mol) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const c of mol.chains) {
    for (let i = 0; i < c.xyz.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], c.xyz[i + k]);
        hi[k] = Math.max(hi[k], c.xyz[i + k]);
      }
    }
  }
  return { center: lo.map((v, k) => (v + hi[k]) / 2), extent: Math.max(...hi.map((v, k) => v - lo[k])) };
}

/** Scene scale (units per Å) and centre so the protein spans `size` scene units. */
export function fitMolecule(mol, size = 8) {
  const { center, extent } = moleculeBox(mol);
  return { center, scale: size / extent };
}

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Continuous stretches of one chain as arrays of [x,y,z]: a new stretch starts
 * where residues are missing from the structure or neighbouring C-alphas are
 * implausibly far apart (> 5 Å; consecutive ones are ~3.8 Å).
 */
export function chainSegments(chain) {
  const segs = [];
  let cur = [];
  for (let i = 0; i < chain.res.length; i++) {
    const p = [chain.xyz[3 * i], chain.xyz[3 * i + 1], chain.xyz[3 * i + 2]];
    if (cur.length && (chain.res[i] - chain.res[i - 1] !== 1 || dist3(cur[cur.length - 1], p) > 5)) { segs.push(cur); cur = []; }
    cur.push(p);
  }
  if (cur.length) segs.push(cur);
  return segs;
}

/** Centre (Å) and scene scale of the bound drug, so the drug spans `size` scene units. */
export function fitLigand(mol, size = 4.5) {
  const pts = mol.ligands.flatMap(l => l.atoms.map(a => a.xyz));
  const lo = [0, 1, 2].map(k => Math.min(...pts.map(p => p[k])));
  const hi = [0, 1, 2].map(k => Math.max(...pts.map(p => p[k])));
  const extent = Math.max(...hi.map((v, k) => v - lo[k]), 1);
  return { center: pts.reduce((c, p) => c.map((v, k) => v + p[k] / pts.length), [0, 0, 0]), scale: size / extent };
}

/**
 * Covalent bonds inside one ligand: pairs [i, j] of atom indices closer than
 * 1.9 Å. Metal ions (Zn) are held by coordination, not covalent bonds, so
 * they get none.
 */
export function findBonds(atoms, maxDist = 1.9) {
  const out = [];
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      if (atoms[i].el === 'Zn' || atoms[j].el === 'Zn') continue;
      if (dist3(atoms[i].xyz, atoms[j].xyz) < maxDist) out.push([i, j]);
    }
  }
  return out;
}
