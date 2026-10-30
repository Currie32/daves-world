import { useMemo } from 'react';
import genome from '../../../../data/science/genome';
import { Drift, Hotspot, Lights, Label } from '../three-helpers';

// Metaphase chromosomes 17 and 21 with their real G-band pattern (Ensembl,
// GRCh38). 1 unit = 8 Mb. Centromeres line up at y = 0, p arm on top.
const MB = 8e6;
const STAIN = {
  gneg: '#f1ece2',
  gpos25: '#cfc8bc',
  gpos50: '#a9a197',
  gpos75: '#7d766d',
  gpos100: '#4f4a45',
  acen: '#d0675a',
  gvar: '#9fb8d6',
  stalk: '#b9c9da',
};

function Chromatid({ bands, cen, offset, radius }) {
  return (
    <group position={[offset, 0, 0]}>
      {bands.map(([id, start, end, stain]) => {
        const y0 = (cen - start) / MB;
        const y1 = (cen - end) / MB;
        const h = Math.abs(y0 - y1);
        const isAcen = stain === 'acen';
        const isStalk = stain === 'stalk';
        const r = isAcen ? radius * 0.55 : isStalk ? radius * 0.35 : radius;
        return (
          <mesh key={id} position={[0, (y0 + y1) / 2, 0]}>
            <cylinderGeometry args={[r, r, h, 24]} />
            <meshStandardMaterial color={STAIN[stain] || '#ddd'} roughness={0.7} />
          </mesh>
        );
      })}
    </group>
  );
}

function Chromosome({ chr, x, gene, onGene, hotspot }) {
  const info = genome.chromosomes[chr];
  const bands = info.bands;
  // centromere = boundary between p11.1 and q11.1 (the two acen bands)
  const cen = useMemo(() => bands.find(b => b[0].startsWith('q') && b[3] === 'acen')?.[1] ?? info.length / 3, [bands, info.length]);
  const top = (cen - 0) / MB;
  const bottom = (cen - info.length) / MB;
  const g = genome.genes[gene];
  const gy = (cen - (g.start + g.end) / 2) / MB;
  const band = bands.find(b => b[1] <= g.start && b[2] >= g.start);
  const radius = 0.38;
  return (
    <group position={[x, 0, 0]}>
      <Chromatid bands={bands} cen={cen} offset={-0.42} radius={radius} />
      <Chromatid bands={bands} cen={cen} offset={0.42} radius={radius} />
      {/* rounded ends */}
      {[-0.42, 0.42].map(o => [top, bottom].map((y, i) => (
        <mesh key={`${o}-${i}`} position={[o, y, 0]}>
          <sphereGeometry args={[radius, 20, 12, 0, Math.PI * 2, i ? Math.PI / 2 : 0, Math.PI / 2]} />
          <meshStandardMaterial color={STAIN[i ? bands[bands.length - 1][3] : bands[0][3]]} roughness={0.7} />
        </mesh>
      )))}
      {/* gene marker ring */}
      <mesh position={[0, gy, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.05, 0.06, 12, 48]} />
        <meshStandardMaterial color="#ffb27a" emissive="#ffb27a" emissiveIntensity={0.8} />
      </mesh>
      <Label position={[0, top + 0.9, 0]} center>
        <div style={{ color: '#e8eef5', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>Chromosome {chr}</div>
      </Label>
      <Label position={[1.3, gy, 0]}>
        <div style={{ color: '#9fb2c6', fontSize: 11, whiteSpace: 'nowrap', transform: 'translateY(-50%)' }}>{chr}{band?.[0]}</div>
      </Label>
      {hotspot && <Hotspot position={[-1.6, gy, 0]} label={hotspot.label} onClick={() => onGene(hotspot, [x, gy, 0])} />}
    </group>
  );
}

export default function ChromosomeScene({ level, onHotspot }) {
  const hs = Object.fromEntries(level.hotspots.map(h => [h.id, h]));
  const legend = useMemo(() => Object.entries({ 'G-negative (gene-rich)': 'gneg', 'G-positive (dense)': 'gpos75', Centromere: 'acen', 'Variable / stalk': 'gvar' }), []);
  return (
    <group>
      <Lights />
      <Drift amp={0.03} speed={0.4}>
        <Chromosome chr="17" x={-2.4} gene="MAPT" hotspot={hs.MAPT} onGene={onHotspot} />
        <Chromosome chr="21" x={2.6} gene="APP" hotspot={hs.APP} onGene={onHotspot} />
      </Drift>
      <Label position={[0, -8.6, 0]} center>
        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#9fb2c6', whiteSpace: 'nowrap' }}>
          {legend.map(([label, stain]) => (
            <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 10, height: 10, background: STAIN[stain], borderRadius: 2, display: 'inline-block' }} />
              {label}
            </span>
          ))}
        </div>
      </Label>
    </group>
  );
}

