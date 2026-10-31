"""Read GPX / FIT (optionally .gz) files into the point dicts process.py expects."""
import gzip
import io
import xml.etree.ElementTree as ET
from datetime import datetime, timezone


def _open(path):
    raw = open(path, 'rb').read()
    if path.endswith('.gz'):
        raw = gzip.decompress(raw)
    return raw


def _iso(s):
    return datetime.fromisoformat(s.replace('Z', '+00:00')).astimezone(timezone.utc).timestamp()


def parse_gpx(raw):
    pts = []
    for el in ET.fromstring(raw).iter():
        if not el.tag.endswith('}trkpt') and el.tag != 'trkpt':
            continue
        p = {'lat': float(el.get('lat')), 'lon': float(el.get('lon')), 'ele': None, 'hr': None, 't': None}
        for c in el.iter():
            tag = c.tag.rsplit('}', 1)[-1]
            if tag == 'ele' and c.text:
                p['ele'] = float(c.text)
            elif tag == 'time' and c.text:
                p['t'] = _iso(c.text)
            elif tag == 'hr' and c.text:
                p['hr'] = int(float(c.text))
        if p['t'] is not None:
            pts.append(p)
    return pts


def parse_fit(raw):
    from fitparse import FitFile
    pts = []
    for msg in FitFile(io.BytesIO(raw)).get_messages('record'):
        v = msg.get_values()
        if v.get('position_lat') is None or v.get('position_long') is None or v.get('timestamp') is None:
            continue
        pts.append({
            'lat': v['position_lat'] * 180 / 2**31,
            'lon': v['position_long'] * 180 / 2**31,
            'ele': v.get('enhanced_altitude', v.get('altitude')),
            'hr': v.get('heart_rate'),
            't': v['timestamp'].replace(tzinfo=timezone.utc).timestamp(),
        })
    return pts


def load_points(path):
    base = path[:-3] if path.endswith('.gz') else path
    raw = _open(path)
    if base.endswith('.gpx'):
        return parse_gpx(raw)
    if base.endswith('.fit'):
        return parse_fit(raw)
    raise ValueError(f'unsupported file type: {path}')
