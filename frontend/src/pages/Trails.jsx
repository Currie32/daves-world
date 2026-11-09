import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import PageHeader from '../components/PageHeader';

const PORT_MOODY = [49.2828, -122.8312];
const AREA = L.latLngBounds([49.15, -123.04], [49.42, -122.62]); // roughly the preloaded ~15 km
const LAST_POS_KEY = 'trails:lastPos';
const JOIN_M = 80; // same-named pieces whose ends are this close count as one trail (bridges road crossings and short gaps)

// 'Dilly  Dally trail' and 'dilly dally Trail' are the same trail.
const normName = (n) => n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Meters between two [lat, lon] points (flat-earth is fine at this scale).
const metersBetween = (a, b) => Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));

// Snaps segment ends within JOIN_M of each other onto one shared node id.
function makeNodeIndex() {
  const cells = new Map(); // grid cell -> [{id, pt}]
  const cell = (la, lo) => [Math.floor(la / 0.001), Math.floor(lo / 0.0014)];
  let count = 0;
  return (la, lo) => {
    const [cy, cx] = cell(la, lo);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const n of cells.get(`${cy + dy},${cx + dx}`) || []) {
          if (metersBetween([la, lo], n.pt) <= JOIN_M) return n.id;
        }
      }
    }
    const node = { id: count++, pt: [la, lo] };
    const k = `${cy},${cx}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(node);
    return node.id;
  };
}

const KINDS = {
  h: { label: 'Hiking', color: '#c0622f' },
  m: { label: 'Mountain biking', color: '#7a3fa0' },
  b: { label: 'Cycling paths', color: '#2f6fa8' },
  s: { label: 'Stairs', color: '#8a8a8a' },
};

const SAC = {
  hiking: 'Easy', mountain_hiking: 'Moderate', demanding_mountain_hiking: 'Hard',
  alpine_hiking: 'Hard', demanding_alpine_hiking: 'Very hard', difficult_alpine_hiking: 'Very hard',
};
const difficulty = (p) => (p.mt != null ? `MTB level ${p.mt}` : SAC[p.sa] || null);
const cap = (v) => v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function readLastPos() {
  try { return JSON.parse(localStorage.getItem(LAST_POS_KEY)); } catch { return null; }
}

const s = {
  chip: (on, color) => ({
    padding: '0.35rem 0.8rem', borderRadius: '999px', fontSize: '0.85rem', cursor: 'pointer',
    border: `1px solid ${color}`, fontFamily: 'var(--font-body)',
    background: on ? color : 'transparent', color: on ? '#fff' : color,
  }),
  muted: { color: 'var(--color-text-muted)', fontSize: '0.85rem' },
};

export default function Trails() {
  const mapEl = useRef(null);
  const map = useRef(null);
  const layers = useRef({}); // kind -> L.LayerGroup
  const ways = useRef([]);   // {layer, p}
  const me = useRef(null);
  const ends = useRef(new Map()); // snapped end node -> way indices, for joining segments into whole trails
  const highlight = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [on, setOn] = useState({ h: true, m: true, b: true, s: false });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [locError, setLocError] = useState(null);

  // Map first (centered on the last known position, else Port Moody) so the page is never blank.
  useEffect(() => {
    const last = readLastPos();
    const start = last && AREA.contains(last) ? last : PORT_MOODY;
    const m = L.map(mapEl.current, {
      center: start, zoom: 14, preferCanvas: true, maxBounds: AREA.pad(0.5),
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(m);
    m.on('click', () => setSelected(null));
    map.current = m;
    if (last) placeMe(last, false);
    return () => { m.remove(); map.current = null; me.current = null; };
  }, []);

  // trails.json is precached by the service worker, so this is a local read after the first visit.
  useEffect(() => {
    fetch('/trails.json').then((r) => r.json()).then(setData).catch((e) => setError(e.message));
  }, []);

  // Draw every way once; filters just add/remove whole groups.
  useEffect(() => {
    if (!data || !map.current) return;
    const renderer = L.canvas({ padding: 0.3, tolerance: 8 });
    ways.current = [];
    ends.current = new Map();
    const nodeAt = makeNodeIndex();
    for (const k of Object.keys(KINDS)) layers.current[k] = L.layerGroup();
    for (const f of data.features) {
      const p = f.properties;
      const kind = KINDS[p.k] ? p.k : 'h';
      const line = L.polyline(f.geometry.coordinates.map(([lo, la]) => [la, lo]), {
        renderer, bubblingMouseEvents: false, color: KINDS[kind].color, weight: p.n ? 3 : 2, opacity: p.n ? 0.9 : 0.65,
      });
      const i = ways.current.length;
      line.on('click', () => selectTrail(i));
      layers.current[kind].addLayer(line);
      const c = f.geometry.coordinates;
      const [na, nb] = [c[0], c[c.length - 1]].map(([lo, la]) => nodeAt(la, lo));
      ways.current.push({ line, p, na, nb, name: p.n && normName(p.n) });
      for (const n of [na, nb]) {
        if (!ends.current.has(n)) ends.current.set(n, []);
        ends.current.get(n).push(i);
      }
    }
    syncLayers();
    return () => { Object.values(layers.current).forEach((g) => g.remove()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Climb for the whole trail: walk its segments from the lowest end, so each segment counts uphill
  // in the direction you'd go up it (segments are stored in arbitrary drawing direction).
  function climb(indices) {
    const edges = indices.map((i) => {
      const { na, nb, p } = ways.current[i];
      return { a: na, b: nb, p };
    });
    if (edges.some((e) => e.p.g == null)) return null;
    const height = new Map(); // node -> elevation
    const deg = new Map();
    for (const { a, b, p } of edges) {
      height.set(a, p.e); height.set(b, p.e + p.g - p.d);
      deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1);
    }
    const lowest = (nodes) => nodes.reduce((m, n) => (height.get(n) < height.get(m) ? n : m));
    const todo = new Set(edges);
    let gain = 0;
    while (todo.size) {
      const nodes = [...new Set([...todo].flatMap((e) => [e.a, e.b]))];
      const ends = nodes.filter((n) => deg.get(n) === 1);
      let at = lowest(ends.length ? ends : nodes);
      for (;;) {
        const e = [...todo].find((x) => x.a === at || x.b === at);
        if (!e) break;
        todo.delete(e);
        gain += e.a === at ? e.p.g : e.p.d;
        at = e.a === at ? e.b : e.a;
      }
    }
    return Math.round(gain);
  }

  // A trail is every same-named segment reachable through (nearly) shared endpoints; unnamed ways stand alone.
  function selectTrail(start) {
    const first = ways.current[start];
    const members = new Set([start]);
    if (first.name) {
      const queue = [start];
      while (queue.length) {
        const { na, nb } = ways.current[queue.pop()];
        for (const n of [na, nb]) {
          for (const j of ends.current.get(n) || []) {
            if (!members.has(j) && ways.current[j].name === first.name) { members.add(j); queue.push(j); }
          }
        }
      }
    }
    const picked = [...members].map((i) => ways.current[i]);
    setSelected({ ...first.p, gain: climb([...members]), total: picked.reduce((a, w) => a + w.p.l, 0), count: picked.length, lines: picked.map((w) => w.line.getLatLngs()) });
  }

  function syncLayers() {
    if (!map.current) return;
    for (const [k, g] of Object.entries(layers.current)) {
      if (on[k]) g.addTo(map.current); else g.remove();
    }
  }
  useEffect(syncLayers, [on, data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Draw the selected trail on top: dark casing plus a bright line.
  useEffect(() => {
    highlight.current?.remove();
    highlight.current = null;
    if (!selected?.lines || !map.current) return;
    const group = L.layerGroup();
    for (const [weight, color] of [[11, '#1a1a1a'], [7, '#ffd23f']]) {
      group.addLayer(L.polyline(selected.lines, { weight, color, opacity: 0.95, interactive: false, lineCap: 'round', lineJoin: 'round' }));
    }
    group.addTo(map.current);
    highlight.current = group;
    return () => { group.remove(); };
  }, [selected]);

  // Highlight matches for the name search.
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !data) return [];
    return ways.current.filter(({ p }) => p.n && p.n.toLowerCase().includes(q));
  }, [search, data]);
  useEffect(() => {
    for (const { line, p } of ways.current) {
      line.setStyle({ weight: p.n ? 3 : 2, color: KINDS[KINDS[p.k] ? p.k : 'h'].color });
    }
    for (const { line } of matches) line.setStyle({ weight: 6, color: '#e0b000' });
  }, [matches]);

  function goToMatches() {
    if (!matches.length || !map.current) return;
    const b = L.latLngBounds(matches.flatMap(({ line }) => line.getLatLngs()));
    map.current.fitBounds(b, { padding: [40, 40], maxZoom: 16 });
  }

  function placeMe(pos, recenter) {
    const m = map.current;
    if (!m) return;
    if (me.current) me.current.setLatLng(pos);
    else {
      me.current = L.circleMarker(pos, {
        radius: 8, color: '#fff', weight: 3, fillColor: '#2a7de1', fillOpacity: 1,
      }).addTo(m);
    }
    if (recenter) m.setView(pos, Math.max(m.getZoom(), 15));
  }

  function locate(recenter) {
    if (!navigator.geolocation) { setLocError('Location is not available in this browser'); return; }
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const pos = [coords.latitude, coords.longitude];
        try { localStorage.setItem(LAST_POS_KEY, JSON.stringify(pos)); } catch { /* private mode */ }
        // Only jump to the user when they are inside the preloaded area; otherwise stay on Port Moody.
        placeMe(pos, recenter && AREA.contains(pos));
        if (recenter && !AREA.contains(pos)) setLocError('You are outside the Port Moody area');
      },
      (e) => setLocError(e.code === 1 ? 'Location permission denied' : 'Could not get your location'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }
  useEffect(() => { locate(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const c = {};
    for (const f of data?.features || []) c[f.properties.k] = (c[f.properties.k] || 0) + 1;
    return c;
  }, [data]);

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '2rem 1rem' }}>
      <PageHeader title="Trails" subtitle="Every trail around Port Moody, preloaded from OpenStreetMap." />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginBottom: '0.75rem' }}>
        {Object.entries(KINDS).map(([k, { label, color }]) => (
          <button key={k} style={s.chip(on[k], color)} onClick={() => setOn((o) => ({ ...o, [k]: !o[k] }))}>
            {label}{counts[k] ? ` (${counts[k]})` : ''}
          </button>
        ))}
        <input
          value={search} onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && goToMatches()}
          placeholder="Search trail name"
          style={{
            flex: '1 1 160px', minWidth: 0, padding: '0.4rem 0.7rem', borderRadius: '8px',
            border: '1px solid var(--color-border)', fontFamily: 'var(--font-body)', fontSize: '0.9rem',
          }}
        />
        {search && <span style={s.muted}>{matches.length} match{matches.length === 1 ? '' : 'es'}</span>}
        <button style={s.chip(false, '#2a7de1')} onClick={() => locate(true)}>My location</button>
      </div>
      {(error || locError) && <p style={{ ...s.muted, color: error ? '#b00020' : undefined }}>{error ? `Trail data failed to load: ${error}` : locError}</p>}

      <div style={{ position: 'relative' }}>
        <div
          ref={mapEl}
          style={{ height: 'min(75vh, 700px)', borderRadius: 12, border: '1px solid var(--color-border)', zIndex: 0 }}
        />
        {!data && !error && (
          <div style={{ ...s.muted, position: 'absolute', top: 10, right: 10, zIndex: 500, background: 'var(--color-surface)', padding: '0.3rem 0.6rem', borderRadius: 8 }}>
            Loading trails...
          </div>
        )}
        {selected && (
          <div style={{
            position: 'absolute', left: 10, right: 10, bottom: 10, zIndex: 500, maxWidth: 360,
            background: 'var(--color-surface)', border: '1px solid var(--color-border)',
            borderLeft: '4px solid var(--color-accent)', borderRadius: 10, padding: '0.75rem 1rem',
          }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>
              {selected.n || `Unnamed ${KINDS[selected.k]?.label.toLowerCase() || 'trail'}`}
            </div>
            <div style={s.muted}>
              {[
                KINDS[selected.k]?.label,
                difficulty(selected),
                selected.total >= 1000 ? `${(selected.total / 1000).toFixed(1)} km` : `${selected.total} m`,
                selected.gain != null && `${selected.gain} m climb`,
                selected.su && `${cap(selected.su)} surface`,
                selected.w && `${selected.w} m wide`,
              ].filter(Boolean).join(' · ')}
            </div>
          </div>
        )}
      </div>
      <p style={{ ...s.muted, marginTop: '0.5rem' }}>
        Tap a trail for details. Named trails are joined from their connected OpenStreetMap pieces.
      </p>
    </div>
  );
}
