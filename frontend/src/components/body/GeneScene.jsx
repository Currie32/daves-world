import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHROMOSOME_ORDER, GENES, geneMid, stainColor } from '../../lib/body/genes';

// The four chromosomes that carry the blood-pressure drug-target genes, as
// banded ideograms (band positions and stains from Ensembl, GRCh38), heights
// in proportion to their length, with each gene marked by a glowing ring at
// its position (Ensembl). p-arm up.

const TOP = 3.4; // y of the top of every chromosome
const TALLEST = 6.3; // height of the longest chromosome, scene units
const RADIUS = 0.34;
const GAP = 3;

function coloured(g, color) {
  const n = g.attributes.position.count;
  const c = new THREE.Color(color);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
}

// One chromosome as a stack of band cylinders (the centromere pinched) with rounded ends.
function chromosomeGeometry(chr, unit) {
  const bands = chr.bands.slice().sort((a, b) => a.start - b.start);
  const parts = bands.map(b => {
    const h = Math.max(0.005, (b.end - b.start + 1) * unit);
    const r = b.stain === 'acen' ? RADIUS * 0.62 : RADIUS;
    const g = new THREE.CylinderGeometry(r, r, h, 20, 1, true);
    g.translate(0, TOP - ((b.start + b.end) / 2) * unit, 0);
    return coloured(g, stainColor(b.stain));
  });
  const cap = (stain, top) => {
    const g = new THREE.SphereGeometry(RADIUS, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    if (!top) g.rotateX(Math.PI);
    g.translate(0, top ? TOP : TOP - chr.length * unit, 0);
    return coloured(g, stainColor(stain));
  };
  parts.push(cap(bands[0].stain, true), cap(bands[bands.length - 1].stain, false));
  return mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)));
}

function Chromosome({ id, x, unit }) {
  const chr = GENES.chromosomes[id];
  const geom = useMemo(() => chromosomeGeometry(chr, unit), [chr, unit]);
  useEffect(() => () => geom.dispose(), [geom]);
  const genes = GENES.genes.filter(g => g.chromosome === id);
  return (
    <group position={[x, 0, 0]}>
      <mesh geometry={geom}>
        <meshStandardMaterial vertexColors roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      {genes.map(g => (
        <group key={g.symbol} position={[0, TOP - geneMid(g) * unit, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh>
            <torusGeometry args={[RADIUS * 1.18, 0.045, 10, 40]} />
            <meshBasicMaterial color="#ff7a45" />
          </mesh>
          <mesh>
            <torusGeometry args={[RADIUS * 1.18, 0.16, 10, 40]} />
            <meshBasicMaterial color="#ff7a45" transparent opacity={0.28} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export default function GeneScene() {
  const unit = TALLEST / GENES.chromosomes['1'].length;
  return (
    <group position={[0, 0.15, 0]}>
      {CHROMOSOME_ORDER.map((id, i) => <Chromosome key={id} id={id} x={(i - (CHROMOSOME_ORDER.length - 1) / 2) * GAP} unit={unit} />)}
    </group>
  );
}
