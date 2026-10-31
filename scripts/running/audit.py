"""Privacy check: nearest published point to each run's true start/end. Usage: audit.py EXPORT_DIR"""
import glob, json, os, sys
from parse_tracks import load_points
from process import haversine_m

E = os.path.join(sys.argv[1], 'activities')
close, n = [], 0
for f in glob.glob('out/*.json'):
    r = json.load(open(f))['route']
    if not r:
        continue
    p = load_points(os.path.join(E, os.path.basename(f)[:-5] + '.gpx'))
    ends = [(p[0]['lat'], p[0]['lon']), (p[-1]['lat'], p[-1]['lon'])]
    m = min(haversine_m(la, lo, a, b) for la, lo in zip(r['lat'], r['lon']) for a, b in ends)
    n += 1
    if m < 250:
        close.append((os.path.basename(f), round(m)))
print(f'{n} routes; published point within 250 m of true start/end: {len(close)}', close[:5])
