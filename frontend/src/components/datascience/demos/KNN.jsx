import { useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import PointPlot from '../PointPlot';
import { Panel, PointTools, Segmented, Slider, Stat } from '../Controls';
import { CLASS_COLORS } from '../../../lib/datascience/colors';
import { usePyResult } from '../../../lib/datascience/py';
import { blobs, moons, rings } from '../../../lib/datascience/datasets';

const PRESETS = {
  'Two blobs': () => blobs([[3.5, 5], [6.5, 5]], 30, 1.3),
  'Three blobs': () => blobs([[2.5, 3], [7.5, 3], [5, 7.5]], 25, 1.2, 6),
  'Moons': () => moons(40, 0.4),
  'Rings': () => rings(40, 0.35),
};

export default function KNN() {
  const [points, setPoints] = useState(PRESETS['Two blobs']);
  const [k, setK] = useState(5);
  const [weights, setWeights] = useState('uniform');
  const [tool, setTool] = useState(0);
  const [hover, setHover] = useState(null);

  const args = useMemo(() => ({ points: points.map(p => [p.x, p.y]), labels: points.map(p => p.c), k, weights }), [points, k, weights]);
  const { data } = usePyResult('knn', args);

  const near = hover
    ? points.map(p => ({ p, d: Math.hypot(p.x - hover.x, p.y - hover.y) })).sort((a, b) => a.d - b.d).slice(0, k)
    : [];

  return (
    <DemoShell title="k-nearest neighbours"
      overview="To classify a spot, look at the k closest training points and let them vote. Small k follows every wiggle; large k smooths the boundary. Hover to see the vote."
      presets={Object.keys(PRESETS)} onPreset={n => setPoints(PRESETS[n]())}>
      <PointPlot points={points} onChange={setPoints} tool={tool} onHover={setHover} bg={data && { labels: data.labels, conf: data.conf }}>
        {({ sx, sy }) => hover && (
          <>
            {near.map(({ p }, i) => (
              <line key={i} x1={sx(hover.x)} y1={sy(hover.y)} x2={sx(p.x)} y2={sy(p.y)} stroke={CLASS_COLORS[p.c]} strokeWidth="2.5" />
            ))}
            <circle cx={sx(hover.x)} cy={sy(hover.y)} r="6" fill="#fff" stroke="#1a1a1a" strokeWidth="2.5" />
          </>
        )}
      </PointPlot>
      <Panel>
        <Slider name="k (neighbours)" value={k} min={1} max={25} onChange={setK} />
        <Segmented name="Vote weight" value={weights} onChange={setWeights}
          options={[{ value: 'uniform', label: 'Equal' }, { value: 'distance', label: 'Closer counts more' }]} />
        <Stat name="Training accuracy" value={data ? `${Math.round(data.accuracy * 100)}%` : '–'} />
        <PointTools classes={3} tool={tool} setTool={setTool} onClear={() => setPoints([])} />
      </Panel>
    </DemoShell>
  );
}
