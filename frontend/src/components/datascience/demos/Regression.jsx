import { useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import PointPlot from '../PointPlot';
import { Panel, PointTools, Segmented, Slider, Stat } from '../Controls';
import { usePyResult } from '../../../lib/datascience/py';
import { curve } from '../../../lib/datascience/datasets';

const PRESETS = {
  'Straight line': () => curve(x => 1.5 + 0.7 * x, 14, 0.6),
  'Curve': () => curve(x => 8 - 0.45 * (x - 5) ** 2 * 0.6 - 1, 14, 0.5, 9),
  'Wave': () => curve(x => 5 + 3 * Math.sin(x * 0.75), 22, 0.4, 3),
  'Pure noise': () => curve(() => 5, 16, 1.6, 11),
  'Outlier': () => [...curve(x => 2 + 0.6 * x, 12, 0.4, 5), { x: 9, y: 1, c: 0 }],
};

export default function Regression() {
  const [points, setPoints] = useState(PRESETS['Straight line']);
  const [degree, setDegree] = useState(1);
  const [alpha, setAlpha] = useState(0);
  const [tool, setTool] = useState(0);
  const args = useMemo(() => ({ points: points.map(p => [p.x, p.y]), degree, alpha }), [points, degree, alpha]);
  const { data } = usePyResult('regression', args);

  return (
    <DemoShell title="Regression and correlation"
      overview="Fit a curve to the points by least squares. R² is the share of the spread the curve explains; a high-degree curve explains almost everything, including noise. Ridge shrinks the wiggles back."
      presets={Object.keys(PRESETS)} onPreset={n => setPoints(PRESETS[n]())}>
      <PointPlot points={points} onChange={setPoints} tool={tool} colorByClass={false}>
        {({ sx, sy }) => data && (
          <polyline fill="none" stroke="#c0622f" strokeWidth="4" strokeLinejoin="round"
            points={data.curve.filter(([, y]) => y > -3 && y < 13).map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')} />
        )}
      </PointPlot>
      <Panel>
        <Slider name="Polynomial degree" value={degree} min={1} max={9} onChange={setDegree} />
        <Segmented name="Ridge penalty" value={alpha} onChange={setAlpha}
          options={[0, 0.1, 1, 10, 100].map(v => ({ value: v, label: v === 0 ? 'None' : v }))} />
        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          <Stat name="R²" value={data?.r2 != null ? data.r2.toFixed(2) : '–'} />
          <Stat name="Correlation r" value={data?.r != null ? data.r.toFixed(2) : '–'} />
          <Stat name="RMSE" value={data?.rmse != null ? data.rmse.toFixed(2) : '–'} />
        </div>
        <PointTools tool={tool} setTool={setTool} onClear={() => setPoints([])} />
      </Panel>
    </DemoShell>
  );
}
