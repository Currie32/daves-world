"""Add elevation stats to frontend/public/trails.json.

Samples AWS Terrain Tiles (Terrarium PNG, zoom 14, ~10 m/pixel, free) along every
way and stores, in the way's drawn direction:
  g  = metres climbed, d = metres descended, e = elevation at the first point.

Usage: python3 scripts/trails/add_elevation.py   (re-run after fetch_trails.py)
"""
import io, json, math, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
FILE = ROOT / 'frontend/public/trails.json'
CACHE = pathlib.Path(__import__('os').environ.get('TILE_CACHE', '/tmp/trail-tiles'))
Z = 14
STEP_M = 10        # resample spacing along a way
SMOOTH = 5         # moving-average window (samples) to damp DEM noise
THRESH_M = 2.0     # ignore wiggles smaller than this when summing gain/loss


def tile_xy(lon, lat):
    n = 2 ** Z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def load_tile(tx, ty):
    path = CACHE / f'{Z}_{tx}_{ty}.png'
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{tx}/{ty}.png'
        path.write_bytes(urllib.request.urlopen(url, timeout=60).read())
    a = np.asarray(Image.open(path).convert('RGB'), dtype=np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def main():
    d = json.loads(FILE.read_text())
    feats = d['features']
    tiles_needed = set()
    for f in feats:
        for lo, la in f['geometry']['coordinates']:
            x, y = tile_xy(lo, la)
            tiles_needed.add((int(x), int(y)))
    print(len(tiles_needed), 'tiles')
    with ThreadPoolExecutor(8) as ex:
        tiles = dict(zip(tiles_needed, ex.map(lambda t: load_tile(*t), tiles_needed)))

    def elev(lo, la):
        x, y = tile_xy(lo, la)
        tx, ty = int(x), int(y)
        px, py = (x - tx) * 256 - 0.5, (y - ty) * 256 - 0.5
        if (tx, ty) not in tiles:  # a resampled point can cross into a tile no vertex touched
            tiles[(tx, ty)] = load_tile(tx, ty)
        t = tiles[(tx, ty)]
        x0, y0 = int(math.floor(px)), int(math.floor(py))
        fx, fy = px - x0, py - y0
        g = lambda i, j: t[min(max(j, 0), 255), min(max(i, 0), 255)]  # edge pixels clamp; fine at 10 m
        return (g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy)
                + g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy)

    for f in feats:
        c = f['geometry']['coordinates']
        samples = []
        for (lo1, la1), (lo2, la2) in zip(c, c[1:]):
            m = math.hypot((lo2 - lo1) * 111320 * math.cos(math.radians(la1)), (la2 - la1) * 110540)
            n = max(1, round(m / STEP_M))
            samples += [elev(lo1 + (lo2 - lo1) * i / n, la1 + (la2 - la1) * i / n) for i in range(n)]
        samples.append(elev(*c[-1]))
        z = np.array(samples)
        if len(z) >= SMOOTH:
            k = np.ones(SMOOTH) / SMOOTH
            pad = SMOOTH // 2
            sm = np.convolve(np.pad(z, pad, mode='edge'), k, mode='valid')
            sm[0], sm[-1] = z[0], z[-1]  # keep the true end heights so joined segments line up
            z = sm
        up = down = 0.0
        ref = z[0]
        for v in z[1:]:
            if v - ref >= THRESH_M: up += v - ref; ref = v
            elif ref - v >= THRESH_M: down += ref - v; ref = v
        p = f['properties']
        p['g'], p['d'], p['e'] = round(up), round(down), round(float(z[0]))
    FILE.write_text(json.dumps(d, separators=(',', ':')))
    print('done', FILE.stat().st_size // 1024, 'KB')


main()
