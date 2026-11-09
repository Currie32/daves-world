"""Fetch trails within ~15 km of Port Moody from OpenStreetMap (Overpass) and
write a compact GeoJSON to frontend/public/trails.json.

Usage: python3 scripts/trails/fetch_trails.py
"""
import json, math, urllib.request, urllib.parse, pathlib

CENTER = (49.2828, -122.8312)
RADIUS_M = 15000
OUT = pathlib.Path(__file__).resolve().parents[2] / 'frontend/public/trails.json'
ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']

QUERY = f"""[out:json][timeout:120];
(
  way(around:{RADIUS_M},{CENTER[0]},{CENTER[1]})["highway"~"^(path|footway|track|bridleway|steps)$"]["access"!~"^(private|no)$"]["footway"!="sidewalk"]["footway"!="crossing"]["service"!="driveway"];
  way(around:{RADIUS_M},{CENTER[0]},{CENTER[1]})["highway"="cycleway"];
);
out tags geom;"""


def fetch():
    data = urllib.parse.urlencode({'data': QUERY}).encode()
    for url in ENDPOINTS:
        try:
            req = urllib.request.Request(url, data, {'User-Agent': 'daves-world-trails/1.0 (david.currie32@gmail.com)'})
            return json.load(urllib.request.urlopen(req, timeout=180))
        except Exception as e:
            print('failed', url, e)
    raise SystemExit('all endpoints failed')


def length_m(pts):
    t = 0
    for (a, b), (c, d) in zip(pts, pts[1:]):
        t += math.hypot((c - a) * 111320 * math.cos(math.radians(a)), (d - b) * 110540) if False else \
             math.hypot((d - b) * 111320 * math.cos(math.radians(a)), (c - a) * 110540)
    return t


def kind(t):
    hw = t.get('highway')
    if hw == 'steps': return 's'
    if hw == 'cycleway' or (t.get('bicycle') in ('designated', 'yes') and t.get('foot') not in ('designated', 'yes')): return 'b'
    if t.get('mtb:scale') is not None or t.get('mtb:scale:imba') is not None: return 'm'
    return 'h'


def simplify(pts, tol=0.00003):
    """Douglas-Peucker on [lon, lat] points; tol in degrees (~3 m)."""
    if len(pts) < 3: return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    n = math.hypot(dx, dy)
    best, idx = 0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i]
        d = math.hypot(x - x1, y - y1) if n == 0 else abs(dy * (x - x1) - dx * (y - y1)) / n
        if d > best: best, idx = d, i
    if best <= tol: return [pts[0], pts[-1]]
    return simplify(pts[:idx + 1], tol)[:-1] + simplify(pts[idx:], tol)


def slim(feats):
    """Drop tiny unnamed fragments and thin out vertices so the file loads instantly."""
    out = []
    for f in feats:
        p = f['properties']
        if 'n' not in p and p['l'] < 40: continue
        f['geometry']['coordinates'] = simplify(f['geometry']['coordinates'])
        out.append(f)
    return out


def main():
    import sys
    if sys.argv[1:] == ['slim']:  # re-slim the existing file without refetching
        d = json.loads(OUT.read_text())
        d['features'] = slim(d['features'])
        OUT.write_text(json.dumps(d, separators=(',', ':')))
        print(len(d['features']), 'ways', OUT.stat().st_size // 1024, 'KB')
        return
    els = fetch()['elements']
    feats = []
    for e in els:
        if e.get('type') != 'way' or not e.get('geometry'):
            continue
        t = e.get('tags', {})
        # [lon, lat] rounded to ~1 m
        pts = [(round(g['lat'], 5), round(g['lon'], 5)) for g in e['geometry']]
        props = {'k': kind(t), 'l': round(length_m(pts))}
        for key, short in [('name', 'n'), ('surface', 'su'), ('sac_scale', 'sa'), ('mtb:scale', 'mt'), ('trail_visibility', 'tv'), ('width', 'w')]:
            if t.get(key): props[short] = t[key]
        feats.append({'type': 'Feature', 'properties': props, 'geometry': {'type': 'LineString', 'coordinates': [[p[1], p[0]] for p in pts]}})
    feats = slim(feats)
    OUT.write_text(json.dumps({'type': 'FeatureCollection', 'center': CENTER, 'features': feats}, separators=(',', ':')))
    print(len(feats), 'ways ->', OUT, OUT.stat().st_size // 1024, 'KB')


main()
