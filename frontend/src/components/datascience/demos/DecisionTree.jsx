import { useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import PointPlot from '../PointPlot';
import { Panel, PointTools, Segmented, Slider, Stat } from '../Controls';
import { usePyResult } from '../../../lib/datascience/py';
import { blobs, moons, rings, xor } from '../../../lib/datascience/datasets';

const PRESETS = {
  'Two blobs': () => blobs([[3, 5], [7, 5]], 30, 1.1),
  'Three blobs': () => blobs([[2.5, 3], [7.5, 3], [5, 7.5]], 25, 1.0, 6),
  'Moons': () => moons(40, 0.4),
  'Rings': () => rings(40, 0.3),
  'XOR': () => xor(),
};

export default function DecisionTree() {
  const [points, setPoints] = useState(PRESETS['Moons']);
  const [depth, setDepth] = useState(3);
  const [criterion, setCriterion] = useState('gini');
  const [tool, setTool] = useState(0);

  const args = useMemo(() => ({
    points: points.map(p => [p.x, p.y]), labels: points.map(p => p.c), depth: depth > 10 ? 0 : depth, criterion,
  }), [points, depth, criterion]);
  const { data } = usePyResult('tree', args);

  return (
    <DemoShell title="Decision tree"
      overview="The tree repeatedly cuts the plane with one straight vertical or horizontal line, choosing the cut that makes the two sides purest. Deeper trees fit more closely, including the noise."
      presets={Object.keys(PRESETS)} onPreset={n => setPoints(PRESETS[n]())}>
      <PointPlot points={points} onChange={setPoints} tool={tool} bg={data && { labels: data.labels }}>
        {({ sx, sy }) => data?.splits.map((l, i) => (
          <line key={i} x1={sx(l.x1)} y1={sy(l.y1)} x2={sx(l.x2)} y2={sy(l.y2)} stroke="#1a1a1a"
            strokeWidth={Math.max(1, 3 - l.depth * 0.5)} opacity={Math.max(0.3, 0.9 - l.depth * 0.12)} />
        ))}
      </PointPlot>
      <Panel>
        <Slider name="Max depth" value={depth} min={1} max={11} onChange={setDepth} format={v => (v > 10 ? 'unlimited' : v)} />
        <Segmented name="Split quality" value={criterion} onChange={setCriterion}
          options={[{ value: 'gini', label: 'Gini' }, { value: 'entropy', label: 'Entropy' }]} />
        <div style={{ display: 'flex', gap: '2rem' }}>
          <Stat name="Training accuracy" value={data ? `${Math.round(data.accuracy * 100)}%` : '–'} />
          <Stat name="Leaves" value={data ? data.leaves : '–'} />
        </div>
        <PointTools classes={3} tool={tool} setTool={setTool} onClear={() => setPoints([])} />
      </Panel>
    </DemoShell>
  );
}
