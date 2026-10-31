import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { db } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';

// ─── Formatting ─────────────────────────────────────────────────────────────

const km = (m) => (m / 1000).toFixed(m >= 100000 ? 0 : 1);
const pace = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '–');
const hms = (s) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(Math.round(s % 60)).padStart(2, '0')}s`;
};
const fmtDate = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// ─── Styles ─────────────────────────────────────────────────────────────────

const s = {
  page: { maxWidth: '900px', margin: '0 auto', padding: '2rem 1.5rem' },
  card: {
    background: 'var(--color-surface)', border: '1px solid var(--color-border)',
    borderLeft: '4px solid var(--color-accent)', borderRadius: '12px',
    padding: '1.25rem 1.5rem', marginBottom: '1.25rem',
  },
  h2: { fontSize: '1.1rem', fontFamily: 'var(--font-display)', color: 'var(--color-text)', margin: '0 0 1rem' },
  tiles: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '1rem' },
  tileLabel: {
    fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600,
    textTransform: 'uppercase', letterSpacing: '0.04em',
  },
  tileValue: { fontSize: '1.5rem', fontFamily: 'var(--font-display)', color: 'var(--color-text)' },
  row: {
    display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: '1rem', alignItems: 'baseline',
    padding: '0.65rem 0', borderTop: '1px solid var(--color-border)', color: 'var(--color-text)',
    textDecoration: 'none', fontSize: '0.95rem',
  },
  muted: { color: 'var(--color-text-muted)', fontSize: '0.85rem' },
  tab: (on) => ({
    padding: '0.35rem 0.8rem', borderRadius: '999px', fontSize: '0.85rem', cursor: 'pointer',
    border: '1px solid var(--color-accent)', fontFamily: 'var(--font-body)',
    background: on ? 'var(--color-accent)' : 'transparent', color: on ? '#fff' : 'var(--color-accent)',
  }),
};

function Tile({ label, value, sub }) {
  return (
    <div>
      <div style={s.tileLabel}>{label}</div>
      <div style={s.tileValue}>{value}</div>
      {sub && <div style={s.muted}>{sub}</div>}
    </div>
  );
}

// ─── Charts (inline SVG) ────────────────────────────────────────────────────

const HR_COLOR = '#2f4858';
const PACE_COLOR = '#4a8f3f';
const PACE_WINDOW_M = 500; // pace at a point uses the stretch within this distance either side
const PACE_SMOOTH_M = 250; // the resulting pace curve is then averaged over this distance either side
const HR_SMOOTH_M = 100; // heart rate is averaged over this distance either side (route points are ~15-30 m apart)

// Splits [0..n) into index ranges at the privacy-zone gaps.
function segments(n, breaks = []) {
  const cuts = [0, ...breaks, n];
  return cuts.slice(1).map((end, i) => [cuts[i], end]);
}

// Smoothed pace (s/km) per route point, from distance and time within the same unbroken stretch.
function paceSeries({ dist, t, breaks }) {
  if (!t) return null;
  const out = new Array(dist.length).fill(null);
  for (const [a, b] of segments(dist.length, breaks)) {
    for (let i = a; i < b; i++) {
      let j = i, k = i;
      while (j > a && dist[i] - dist[j - 1] <= PACE_WINDOW_M) j--;
      while (k < b - 1 && dist[k + 1] - dist[i] <= PACE_WINDOW_M) k++;
      const d = dist[k] - dist[j], sec = t[k] - t[j];
      if (d >= 60 && sec > 0) out[i] = sec / (d / 1000);
    }
  }
  return out;
}

// Moving average over +/- halfM metres, never reaching across a privacy-zone gap.
function smoothByDistance(values, { dist, breaks }, halfM) {
  if (!values) return values;
  const out = new Array(values.length).fill(null);
  for (const [a, b] of segments(values.length, breaks)) {
    for (let i = a; i < b; i++) {
      if (values[i] == null) continue;
      let sum = 0, n = 0;
      for (let k = i; k >= a && dist[i] - dist[k] <= halfM; k--) if (values[k] != null) { sum += values[k]; n++; }
      for (let k = i + 1; k < b && dist[k] - dist[i] <= halfM; k++) if (values[k] != null) { sum += values[k]; n++; }
      out[i] = sum / n;
    }
  }
  return out;
}

const paceLabel = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

// Elevation (area), heart rate and pace (lines) against distance. `cursor` is a route point index shared
// with the map: moving over the chart moves the dot on the map, and moving over the route moves this cursor.
function RunChart({ track, hr: rawHr, cursor, onCursor }) {
  const [hidden, setHidden] = useState({});
  const hr = useMemo(() => smoothByDistance(rawHr, track, HR_SMOOTH_M), [rawHr, track]);
  const { dist, ele } = track;
  const pace = useMemo(() => smoothByDistance(paceSeries(track), track, PACE_SMOOTH_M), [track]);
  const eles = ele.filter((e) => e != null);
  const hrs = hr ? hr.filter((v) => v != null) : [];
  const paces = pace ? pace.filter((v) => v != null) : [];
  if (eles.length < 2) return null;

  const showEle = !hidden.ele;
  const showHr = hrs.length > 0 && !hidden.hr;
  const showPace = paces.length > 1 && !hidden.pace;
  const W = 600, H = 150, L = 38, R = 8 + (showHr ? 30 : 0) + (showPace ? 34 : 0), T = 6, B = 20;
  const x0 = dist[0], x1 = dist[dist.length - 1];
  const eLo = Math.min(...eles), eHi = Math.max(...eles);
  const hLo = hrs.length ? Math.min(...hrs) - 3 : 0, hHi = hrs.length ? Math.max(...hrs) + 3 : 1;
  // Pace range ignores stops and GPS blips (5th to 95th percentile); faster pace plots higher.
  const sortedPace = [...paces].sort((p, q) => p - q);
  const pLo = sortedPace.length ? sortedPace[Math.floor(sortedPace.length * 0.05)] : 0;
  const pHi = sortedPace.length ? sortedPace[Math.min(sortedPace.length - 1, Math.floor(sortedPace.length * 0.95))] : 1;
  const X = (d) => L + ((d - x0) / Math.max(x1 - x0, 1)) * (W - L - R);
  const frac = (v, lo, hi) => Math.min(1, Math.max(0, (v - lo) / Math.max(hi - lo, 1e-9)));
  const YE = (e) => T + (1 - frac(e, eLo, eHi)) * (H - T - B);
  const YH = (v) => T + (1 - frac(v, hLo, hHi)) * (H - T - B);
  const YP = (v) => T + frac(v, pLo, pHi) * (H - T - B);
  const segs = segments(dist.length, track.breaks);
  const base = H - B;
  const hrX = W - R + 4;
  const paceX = W - R + 4 + (showHr ? 30 : 0);

  const move = (ev) => {
    const box = ev.currentTarget.getBoundingClientRect();
    const d = x0 + (((ev.clientX - box.left) / box.width) * W - L) / (W - L - R) * (x1 - x0);
    let best = 0;
    for (let i = 1; i < dist.length; i++) if (Math.abs(dist[i] - d) < Math.abs(dist[best] - d)) best = i;
    onCursor(best);
  };

  const at = cursor;
  const readout = at == null
    ? 'Move over the chart or the route'
    : [
        `${(dist[at] / 1000).toFixed(1)} km`,
        showEle && ele[at] != null && `${Math.round(ele[at])} m`,
        showHr && hr[at] != null && `${Math.round(hr[at])} bpm`,
        showPace && pace[at] != null && `${paceLabel(pace[at])}/km`,
      ].filter(Boolean).join('  ·  ');

  const chip = (key, label, color, available) => available && (
    <button
      key={key} type="button" onClick={() => setHidden((h) => ({ ...h, [key]: !h[key] }))}
      style={{
        border: 'none', background: 'none', padding: 0, cursor: 'pointer', font: 'inherit',
        color: 'var(--color-text-muted)', opacity: hidden[key] ? 0.4 : 1,
      }}
      aria-pressed={!hidden[key]}
    >
      <span style={{ color }}>&#9632;</span> {label}
    </button>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', margin: '0.75rem 0 0.25rem' }}>
        <span style={{ ...s.muted, fontVariantNumeric: 'tabular-nums' }}>{readout}</span>
        <span style={{ ...s.muted, display: 'flex', gap: '0.9rem' }}>
          {chip('ele', 'Elevation', 'var(--color-accent)', true)}
          {chip('hr', 'Heart rate', HR_COLOR, hrs.length > 0)}
          {chip('pace', 'Pace', PACE_COLOR, paces.length > 1)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', touchAction: 'pan-y', cursor: 'crosshair' }}
        role="img" aria-label="Elevation, heart rate and pace along the route"
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => onCursor(null)}
      >
        {showEle && segs.map(([a, b], i) => {
          const pts = [];
          for (let k = a; k < b; k++) if (ele[k] != null) pts.push([X(dist[k]), YE(ele[k])]);
          if (pts.length < 2) return null;
          const line = pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');
          return (
            <g key={i}>
              <polygon points={`${pts[0][0]},${base} ${line} ${pts[pts.length - 1][0]},${base}`} fill="var(--color-accent)" opacity="0.2" />
              <polyline points={line} fill="none" stroke="var(--color-accent)" strokeWidth="1.5" />
            </g>
          );
        })}
        {showPace && segs.map(([a, b], i) => {
          const pts = [];
          for (let k = a; k < b; k++) if (pace[k] != null) pts.push(`${X(dist[k]).toFixed(1)},${YP(pace[k]).toFixed(1)}`);
          return pts.length > 1 ? <polyline key={i} points={pts.join(' ')} fill="none" stroke={PACE_COLOR} strokeWidth="1.5" /> : null;
        })}
        {showHr && segs.map(([a, b], i) => {
          const pts = [];
          for (let k = a; k < b; k++) if (hr[k] != null) pts.push(`${X(dist[k]).toFixed(1)},${YH(hr[k]).toFixed(1)}`);
          return pts.length > 1 ? <polyline key={i} points={pts.join(' ')} fill="none" stroke={HR_COLOR} strokeWidth="1.5" /> : null;
        })}
        {showEle && (
          <>
            <text x={L - 4} y={T + 8} fontSize="10" textAnchor="end" fill="var(--color-accent)">{Math.round(eHi)} m</text>
            <text x={L - 4} y={base} fontSize="10" textAnchor="end" fill="var(--color-accent)">{Math.round(eLo)}</text>
          </>
        )}
        {showHr && (
          <>
            <text x={hrX} y={T + 8} fontSize="10" fill={HR_COLOR}>{Math.round(hHi)}</text>
            <text x={hrX} y={base} fontSize="10" fill={HR_COLOR}>{Math.round(hLo)}</text>
          </>
        )}
        {showPace && (
          <>
            <text x={paceX} y={T + 8} fontSize="10" fill={PACE_COLOR}>{paceLabel(pLo)}</text>
            <text x={paceX} y={base} fontSize="10" fill={PACE_COLOR}>{paceLabel(pHi)}</text>
          </>
        )}
        <text x={L} y={H - 4} fontSize="10" fill="var(--color-text-muted)">{(x0 / 1000).toFixed(1)} km</text>
        <text x={W - R} y={H - 4} fontSize="10" textAnchor="end" fill="var(--color-text-muted)">{(x1 / 1000).toFixed(1)} km</text>
        {at != null && (
          <g pointerEvents="none">
            <line x1={X(dist[at])} x2={X(dist[at])} y1={T} y2={base} stroke="var(--color-text-muted)" strokeWidth="1" />
            {showEle && ele[at] != null && <circle cx={X(dist[at])} cy={YE(ele[at])} r="3.5" fill="var(--color-accent)" />}
            {showHr && hr[at] != null && <circle cx={X(dist[at])} cy={YH(hr[at])} r="3.5" fill={HR_COLOR} />}
            {showPace && pace[at] != null && <circle cx={X(dist[at])} cy={YP(pace[at])} r="3.5" fill={PACE_COLOR} />}
          </g>
        )}
      </svg>
    </div>
  );
}

// ─── Map ────────────────────────────────────────────────────────────────────

function FitBounds({ bbox }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], { padding: [20, 20] });
  }, [map, bbox]);
  return null;
}

// Hovering near the route moves the shared cursor to the closest published point.
function MapCursor({ track, onCursor }) {
  const map = useMap();
  useMapEvents({
    mousemove(e) {
      let best = null, bestD = 30; // px
      for (let i = 0; i < track.lat.length; i++) {
        const p = map.latLngToContainerPoint([track.lat[i], track.lon[i]]);
        const d = Math.hypot(p.x - e.containerPoint.x, p.y - e.containerPoint.y);
        if (d < bestD) { best = i; bestD = d; }
      }
      onCursor(best);
    },
    mouseout() { onCursor(null); },
  });
  return null;
}

function RouteMap({ track, cursor, onCursor }) {
  // `breaks` marks where a privacy zone removed a section, so no line is drawn across it.
  const lines = segments(track.lat.length, track.breaks).map(([a, b]) =>
    track.lat.slice(a, b).map((la, j) => [la, track.lon[a + j]]));
  return (
    <MapContainer center={lines[0][0]} zoom={13} style={{ height: 360, borderRadius: 12 }}>
      <TileLayer
        url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
        attribution='&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap (CC-BY-SA)'
        maxZoom={17}
      />
      {lines.map((line, i) => <Polyline key={i} positions={line} pathOptions={{ color: '#c0622f', weight: 4 }} />)}
      {cursor != null && (
        <CircleMarker
          center={[track.lat[cursor], track.lon[cursor]]} radius={7}
          pathOptions={{ color: '#2f4858', weight: 3, fillColor: '#fff', fillOpacity: 1 }}
        />
      )}
      <MapCursor track={track} onCursor={onCursor} />
      <FitBounds bbox={track.bbox} />
    </MapContainer>
  );
}

// ─── Heatmap ────────────────────────────────────────────────────────────────

const PORT_MOODY = [49.2827, -122.831];
const NEAR_HOME_KM = 25;

function nearPortMoody(lat, lon) {
  const dy = (lat - PORT_MOODY[0]) * 111;
  const dx = (lon - PORT_MOODY[1]) * 111 * Math.cos((PORT_MOODY[0] * Math.PI) / 180);
  return Math.hypot(dx, dy) <= NEAR_HOME_KM;
}

// Splits a thinned run into line segments at the privacy-zone gaps.
function runLines(r) {
  const cuts = [0, ...(r.breaks || []), r.lat.length];
  return cuts.slice(1).map((end, i) => r.lat.slice(cuts[i], end).map((la, j) => [la, r.lon[cuts[i] + j]]));
}

function Heatmap({ runs: allRuns }) {
  const [heat, setHeat] = useState(null);
  const latest = allRuns[0]?.start;

  useEffect(() => {
    if (!latest) return;
    const years = [latest.getFullYear(), latest.getFullYear() - 1];
    Promise.all(years.map((y) => getDoc(doc(db, 'heatmap', String(y)))))
      .then((snaps) => setHeat(snaps.flatMap((sn) => (sn.exists() ? sn.data().runs : []))))
      .catch(() => setHeat([]));
  }, [latest]);

  const view = useMemo(() => {
    if (!heat || !latest) return null;
    const since = latest.getTime() / 1000 - 365 * 86400;
    const runs = heat.filter((r) => r.t >= since);
    const lines = runs.flatMap(runLines);
    // Frame where most of the running is: centre on the median of points near Port Moody and
    // size the view to hold ~75% of them, so a few far-off runs don't drag the map off-centre.
    const near = runs.flatMap((r) => r.lat.map((la, i) => [la, r.lon[i]])).filter(([la, lo]) => nearPortMoody(la, lo));
    const sorted = (arr) => [...arr].sort((a, b) => a - b);
    const q = (arr, p) => sorted(arr)[Math.min(arr.length - 1, Math.floor(arr.length * p))];
    let bounds = null;
    if (near.length > 10) {
      const lats = near.map((p) => p[0]);
      const lons = near.map((p) => p[1]);
      const cLat = q(lats, 0.5), cLon = q(lons, 0.5);
      const eLat = q(lats.map((v) => Math.abs(v - cLat)), 0.75);
      const eLon = q(lons.map((v) => Math.abs(v - cLon)), 0.75);
      bounds = [cLat - eLat, cLon - eLon, cLat + eLat, cLon + eLon]; // [south, west, north, east]
    }
    return { count: runs.length, lines, bounds };
  }, [heat, latest]);

  if (!view || view.count === 0) return null;
  return (
    <div style={s.card}>
      <h2 style={s.h2}>Last 12 months <span style={s.muted}>({view.count} runs, around Port Moody)</span></h2>
      <MapContainer
        center={PORT_MOODY} zoom={12} preferCanvas scrollWheelZoom={false}
        style={{ height: 420, borderRadius: 12 }}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; OpenStreetMap contributors'
          maxZoom={19}
        />
        {view.lines.map((line, i) => (
          <Polyline key={i} positions={line} pathOptions={{ color: '#c0622f', weight: 3, opacity: 0.2 }} />
        ))}
        {view.bounds && <FitBounds bbox={view.bounds} />}
      </MapContainer>
    </div>
  );
}

// ─── Pages ──────────────────────────────────────────────────────────────────

function useRuns() {
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getDocs(query(collection(db, 'runs'), orderBy('start', 'desc')))
      .then((snap) => setRuns(snap.docs.map((d) => {
        const x = d.data();
        return { id: d.id, ...x, start: x.start.toDate() };
      })))
      .catch((e) => setError(e.message));
  }, []);
  return { runs, error };
}

function Dashboard({ runs }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const years = useMemo(() => [...new Set(runs.map((r) => r.start.getFullYear()))], [runs]);
  const yr = runs.filter((r) => r.start.getFullYear() === year);
  const sum = (arr, f) => arr.reduce((a, r) => a + (f(r) || 0), 0);
  return (
    <>
      <div style={s.card}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          {years.map((y) => (
            <button key={y} style={s.tab(y === year)} onClick={() => setYear(y)}>{y}</button>
          ))}
        </div>
        <div style={s.tiles}>
          <Tile label="Runs" value={yr.length} />
          <Tile label="Distance" value={`${km(sum(yr, (r) => r.distance_m))} km`} />
          <Tile label="Vertical" value={`${Math.round(sum(yr, (r) => r.gain_m)).toLocaleString()} m`} />
          <Tile label="Time" value={hms(sum(yr, (r) => r.moving_s))} />
        </div>
      </div>

      <Heatmap runs={runs} />

      <div style={s.card}>
        <h2 style={s.h2}>Recent runs</h2>
        {runs.slice(0, 15).map((r) => (
          <Link key={r.id} to={`/running/${r.id}`} style={s.row}>
            <span>{r.name} <span style={s.muted}>{fmtDate(r.start)}</span></span>
            <span>{km(r.distance_m)} km</span>
            <span>{r.gain_m ?? '–'} m</span>
            <span style={s.muted}>{pace(r.pace_s_per_km)}/km</span>
          </Link>
        ))}
      </div>
    </>
  );
}

function RunDetail({ run: baseRun }) {
  const { isAdmin } = useAuth();
  const [track, setTrack] = useState(null);
  const [health, setHealth] = useState(null);
  const [cursor, setCursor] = useState(null); // route point index shared by the map and the chart
  // Heart rate lives in an admin-only collection; the public run doc never has it.
  const run = health ? { ...baseRun, ...health } : baseRun;
  useEffect(() => {
    if (!baseRun.hasRoute) return;
    getDoc(doc(db, 'runs', baseRun.id, 'track', 'main')).then((d) => d.exists() && setTrack(d.data()));
  }, [baseRun]);
  useEffect(() => {
    if (!isAdmin) return;
    getDoc(doc(db, 'run_health', baseRun.id)).then((d) => d.exists() && setHealth(d.data()));
  }, [isAdmin, baseRun.id]);
  const t = run.terrain;
  const labels = { climb: 'Climbing', flat: 'Flat', descent: 'Descending' };

  return (
    <>
      <Link to="/running" style={{ ...s.muted, textDecoration: 'none' }}>&larr; All runs</Link>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', margin: '0.5rem 0 0.25rem' }}>{run.name}</h2>
      <p style={{ ...s.muted, margin: '0 0 1.25rem' }}>{fmtDate(run.start)}</p>

      {track && (
        <div style={s.card}>
          <RouteMap track={track} cursor={cursor} onCursor={setCursor} />
          <RunChart track={track} hr={run.hr_pts} cursor={cursor} onCursor={setCursor} />
        </div>
      )}

      <div style={s.card}>
        <div style={s.tiles}>
          <Tile label="Distance" value={`${km(run.distance_m)} km`} />
          <Tile label="Time" value={hms(run.moving_s)} />
          <Tile label="Vertical" value={`${run.gain_m ?? '–'} m`} sub={run.loss_m != null ? `${run.loss_m} m down` : null} />
          <Tile label="Pace" value={`${pace(run.pace_s_per_km)}/km`} sub={`GAP ${pace(run.gap_s_per_km)}/km`} />
          {run.avg_hr && <Tile label="Heart rate" value={`${run.avg_hr} bpm`} sub={`max ${run.max_hr}`} />}
        </div>
      </div>

      <div style={s.card}>
        <h2 style={s.h2}>Terrain</h2>
        {['climb', 'flat', 'descent'].map((k) => (
          <div key={k} style={s.row}>
            <span>{labels[k]}</span>
            <span>{km(t[k].dist_m)} km</span>
            <span>{pace(t[k].pace_s_per_km)}/km</span>
            <span style={s.muted}>{hms(t[k].time_s)}</span>
          </div>
        ))}
      </div>

      <div style={s.card}>
        <h2 style={s.h2}>Splits</h2>
        {run.splits.map((sp, i) => (
          <div key={i} style={s.row}>
            <span>km {i + 1}</span>
            <span>{pace(sp.pace_s_per_km)}/km</span>
            <span>+{sp.gain_m ?? 0} / -{sp.loss_m ?? 0} m</span>
            <span style={s.muted}>{sp.hr ? `${sp.hr} bpm` : ''}</span>
          </div>
        ))}
      </div>

      <p style={s.muted}>
        The first and last kilometre of each route, and anywhere near where I usually start, are hidden for privacy. Distance, time and vertical use the full run.
      </p>
    </>
  );
}

export default function Running() {
  const { runId } = useParams();
  const { runs, error } = useRuns();
  const run = runs && runId ? runs.find((r) => r.id === runId) : null;

  return (
    <div style={s.page}>
      {!runId && <PageHeader title="Running" subtitle="Mostly trail. Pulled from Strava." />}
      {error && <EmptyState message={`Couldn't load runs: ${error}`} />}
      {!error && !runs && <p style={s.muted}>Loading...</p>}
      {runs && runs.length === 0 && <EmptyState message="No runs imported yet." />}
      {runs && runs.length > 0 && runId && (run ? <RunDetail run={run} key={run.id} /> : <EmptyState message="Run not found." />)}
      {runs && runs.length > 0 && !runId && <Dashboard runs={runs} />}
    </div>
  );
}
