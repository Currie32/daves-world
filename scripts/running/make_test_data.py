"""Synthetic 8 km out-and-loop GPX with a hill, for testing without real data."""
import math
import sys
from datetime import datetime, timedelta, timezone

out = sys.argv[1]
t0 = datetime(2026, 5, 1, 15, 0, tzinfo=timezone.utc)
lat0, lon0 = 49.35, -123.05
lines = ['<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="x"><trk><trkseg>']
for s in range(0, 2400):  # 1 pt/s, 3.4 m/s
    d = s * 3.4
    ang = d / 8200 * 2 * math.pi
    lat = lat0 + 0.009 * math.sin(ang)
    lon = lon0 + 0.014 * (1 - math.cos(ang))
    ele = 100 + 250 * math.sin(math.pi * min(d / 4100, 1)) ** 2 if d < 8200 else 100
    t = (t0 + timedelta(seconds=s)).strftime('%Y-%m-%dT%H:%M:%SZ')
    hr = 150 + int(10 * math.sin(s / 200))
    lines.append(f'<trkpt lat="{lat:.6f}" lon="{lon:.6f}"><ele>{ele:.1f}</ele><time>{t}</time>'
                 f'<extensions><gpxtpx:hr>{hr}</gpxtpx:hr></extensions></trkpt>')
lines.append('</trkseg></trk></gpx>')
open(out, 'w').write('\n'.join(lines))
