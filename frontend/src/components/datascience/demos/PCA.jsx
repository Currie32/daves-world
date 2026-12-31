import { useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import PointPlot from '../PointPlot';
import { Panel, PointTools, Stat } from '../Controls';
import { usePyResult } from '../../../lib/datascience/py';
import { blobs, gauss, rng } from '../../../lib/datascience/datasets';

function stretched(angle, long, short, n = 60, seed = 4) {
  const r = rng(seed), c = Math.cos(angle), s = Math.sin(angle);
  return Array.from({ length: n }, () => {
    const a = gauss(r) * long, b = gauss(r) * short;
    return { x: 5 + a * c - b * s, y: 5 + a * s + b * c, c: 0 };
  });
}

const PRESETS = {
  'Diagonal stretch': () => stretched(0.7, 2.2, 0.5),
  'Nearly a line': () => stretched(-0.4, 2.4, 0.15, 50, 8),
  'Round blob': () => stretched(0, 1.5, 1.5, 70, 2),
  'Two clumps': () => blobs([[3, 3], [7, 7]], 25, 0.7, 3),
};

export default function PCA() {
  const [points, setPoints] = useState(PRESETS['Diagonal stretch']);
  const [tool, setTool] = useState(0);
  const args = useMemo(() => ({ points: points.map(p => [p.x, p.y]) }), [points]);
  const { data } = usePyResult('pca', args);
  const ok = data && data.projected.length === points.length;

  return (
    <DemoShell title="Principal component analysis"
      overview="PCA finds the direction in which the data varies most (PC1), then the next one at right angles (PC2). Squashing every point onto PC1 keeps as much of the spread as one dimension can."
      presets={Object.keys(PRESETS)} onPreset={n => setPoints(PRESETS[n]())}>
      <PointPlot points={points} onChange={setPoints} tool={tool} colorByClass={false}>
        {({ sx, sy }) => ok && (
          <>
            {points.map((p, i) => (
              <line key={i} x1={sx(p.x)} y1={sy(p.y)} x2={sx(data.projected[i][0])} y2={sy(data.projected[i][1])}
                stroke="#1a1a1a" strokeWidth="1" opacity="0.3" />
            ))}
            {[0, 1].map(i => {
              const [dx, dy] = data.components[i], len = data.sd[i] * 2.2;
              const [mx, my] = data.mean;
              return (
                <line key={i} x1={sx(mx - dx * len)} y1={sy(my - dy * len)} x2={sx(mx + dx * len)} y2={sy(my + dy * len)}
                  stroke={i ? '#3f7fbf' : '#c0622f'} strokeWidth={i ? 3 : 4.5} strokeLinecap="round" />
              );
            })}
            {data.projected.map((q, i) => <circle key={i} cx={sx(q[0])} cy={sy(q[1])} r="3.5" fill="#c0622f" />)}
          </>
        )}
      </PointPlot>
      <Panel>
        <div style={{ display: 'flex', gap: '2rem' }}>
          <Stat name="PC1 keeps" value={ok ? `${(data.ratio[0] * 100).toFixed(0)}%` : '–'} />
          <Stat name="PC2 keeps" value={ok ? `${(data.ratio[1] * 100).toFixed(0)}%` : '–'} />
        </div>
        <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
          <span style={{ color: '#c0622f', fontWeight: 700 }}>PC1</span> (orange) and <span style={{ color: '#3f7fbf', fontWeight: 700 }}>PC2</span> (blue). Drag points to see the axes turn.
        </div>
        <PointTools tool={tool} setTool={setTool} onClear={() => setPoints([])} />
      </Panel>
    </DemoShell>
  );
}
