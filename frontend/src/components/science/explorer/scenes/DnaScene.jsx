import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import genome from '../../../../data/science/genome';
import { Lights, Tube, Label } from '../three-helpers';

// B-DNA double helix carrying the real first coding bases of a gene (Ensembl).
// 1 unit = 1 nm: radius 1 nm, 0.34 nm rise and ~10.5 bp per turn.
const RISE = 0.34;
const TWIST = (2 * Math.PI) / 10.5;
const RADIUS = 1;
const STRAND_OFFSET = 2.3; // angle between the two backbones (minor/major groove)
const BASE_COLORS = { A: '#5cc17d', T: '#e0625a', G: '#e0b040', C: '#6fa3e0' };
const PAIR = { A: 'T', T: 'A', G: 'C', C: 'G' };
const CODON = {
  TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L', CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L', ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M',
  GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V', TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S', CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
  ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T', GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A', TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*',
  CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q', AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K', GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
  TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W', CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R', AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R',
  GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
};

export default function DnaScene({ level }) {
  const gene = genome.genes[level.gene];
  const seq = gene.cdsStart.slice(0, 36);
  const n = seq.length;
  const top = ((n - 1) * RISE) / 2; // first base at the top, reading downward
  const spin = useRef();
  useFrame((_, dt) => { if (spin.current) spin.current.rotation.y += dt * 0.25; });

  const strands = useMemo(() => {
    const a = [];
    const b = [];
    for (let i = -1; i <= n; i += 0.25) {
      const t = i * TWIST;
      const y = top - i * RISE;
      a.push([Math.cos(t) * RADIUS, y, Math.sin(t) * RADIUS]);
      b.push([Math.cos(t + STRAND_OFFSET) * RADIUS, y, Math.sin(t + STRAND_OFFSET) * RADIUS]);
    }
    return { a, b };
  }, [n, top]);

  const bases = useMemo(() => seq.split('').map((base, i) => {
    const t = i * TWIST;
    const y = top - i * RISE;
    const pa = new THREE.Vector3(Math.cos(t) * RADIUS, y, Math.sin(t) * RADIUS);
    const pb = new THREE.Vector3(Math.cos(t + STRAND_OFFSET) * RADIUS, y, Math.sin(t + STRAND_OFFSET) * RADIUS);
    const mid = pa.clone().lerp(pb, 0.5);
    return { base, pair: PAIR[base], pa, pb, mid, i };
  }), [seq, top]);

  const halfBar = (from, to, color, key) => {
    const len = from.distanceTo(to);
    const pos = from.clone().lerp(to, 0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    return (
      <mesh key={key} position={pos} quaternion={q}>
        <cylinderGeometry args={[0.13, 0.13, len, 10]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
    );
  };

  const codons = [];
  for (let i = 0; i + 2 < n; i += 3) codons.push({ i, codon: seq.slice(i, i + 3), aa: CODON[seq.slice(i, i + 3)] });

  return (
    <group rotation={[0, 0, -0.12]}>
      <Lights />
      <group ref={spin}>
        <Tube points={strands.a} radius={0.16} color="#d8dee8" segments={n * 8} />
        <Tube points={strands.b} radius={0.16} color="#aab4c4" segments={n * 8} />
        {bases.map(b => (
          <group key={b.i}>
            {halfBar(b.pa, b.mid, BASE_COLORS[b.base], 'a')}
            {halfBar(b.mid, b.pb, BASE_COLORS[b.pair], 'b')}
            <mesh position={b.pa}><sphereGeometry args={[0.2, 10, 10]} /><meshStandardMaterial color="#eef2f7" /></mesh>
            <mesh position={b.pb}><sphereGeometry args={[0.2, 10, 10]} /><meshStandardMaterial color="#c3ccd8" /></mesh>
          </group>
        ))}
      </group>
      {/* codon read-out beside the helix */}
      {codons.map(c => (
        <Label key={c.i} position={[2.2, top - (c.i + 1) * RISE, 0]}>
          <div style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11, color: '#c9d6e3', whiteSpace: 'nowrap', transform: 'translateY(-50%)' }}>
            {c.codon.split('').map((b, k) => <span key={k} style={{ color: BASE_COLORS[b] }}>{b}</span>)}
            <span style={{ color: '#8597aa' }}> → </span>
            <span style={{ color: '#fff', fontWeight: 600 }}>{c.aa}</span>
          </div>
        </Label>
      ))}
      <Label position={[0, -top - 1.6, 0]} center>
        <div style={{ fontSize: 11.5, color: '#9fb2c6', whiteSpace: 'nowrap', textAlign: 'center' }}>
          {gene.name} ({level.gene}) · chr{gene.chromosome}:{gene.start.toLocaleString()} · first {n} coding bases<br />
          <span style={{ color: BASE_COLORS.A }}>A</span>–<span style={{ color: BASE_COLORS.T }}>T</span> and{' '}
          <span style={{ color: BASE_COLORS.G }}>G</span>–<span style={{ color: BASE_COLORS.C }}>C</span> pairs
        </div>
      </Label>
    </group>
  );
}
