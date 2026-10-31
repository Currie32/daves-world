"""Turn a raw GPS track into public run stats plus a privacy-trimmed route.

Stats are computed from the full track. The published route has the first and
last BLUR_M metres removed (by distance), so raw start/end locations never leave
the machine. Runs too short to leave a route after trimming get no route.
"""
import math
from datetime import timezone

BLUR_M = 1000
MIN_ROUTE_TOTAL_M = 2 * BLUR_M + 500
MAX_ROUTE_POINTS = 500

# Privacy zones: places where I often start/finish. Published points within
# ZONE_RADIUS_M of one are removed, so loops that pass back through home and the
# ring of trimmed endpoints around it don't reveal where it is.
ZONE_RADIUS_M = 300
ZONE_CLUSTER_M = 100
ZONE_MIN_VISITS = 3

# Terrain classes by smoothed grade (rise/run).
CLIMB_GRADE = 0.04
DESCENT_GRADE = -0.04

# Tuned against Strava's own totals on 150 of my runs (distance and gain within ~1%).
MAX_SPEED_MS = 9
POSITION_SMOOTH_PTS = 5
ELE_THRESHOLD_M = 1.0
ELE_SMOOTH_PTS = 5

# A point is Point(t: float epoch seconds, lat, lon, ele: metres|None, hr: int|None)


def haversine_m(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(a))


def minetti_cost(g):
    """Metabolic cost (J/kg/m) of running at grade g (Minetti 2002)."""
    g = max(-0.45, min(0.45, g))
    return 155.4 * g**5 - 30.4 * g**4 - 43.3 * g**3 + 46.3 * g**2 + 19.5 * g + 3.6


FLAT_COST = minetti_cost(0)


def _smooth(values, window):
    """Centered moving average that tolerates None (kept as None)."""
    half = window // 2
    out = []
    for i, v in enumerate(values):
        if v is None:
            out.append(None)
            continue
        seg = [x for x in values[max(0, i - half): i + half + 1] if x is not None]
        out.append(sum(seg) / len(seg))
    return out


def _elevation_gain_loss(ele, threshold=ELE_THRESHOLD_M):
    """Hysteresis gain/loss so GPS noise doesn't inflate vertical."""
    vals = [e for e in ele if e is not None]
    if not vals:
        return None, None
    gain = loss = 0.0
    anchor = vals[0]
    for e in vals[1:]:
        if e - anchor >= threshold:
            gain += e - anchor
            anchor = e
        elif anchor - e >= threshold:
            loss += anchor - e
            anchor = e
    return gain, loss


def clean(points):
    """Drop GPS spikes (impossible speeds) and lightly smooth positions."""
    kept = [points[0]]
    for q in points[1:]:
        a = kept[-1]
        dt = q['t'] - a['t']
        if dt > 0 and haversine_m(a['lat'], a['lon'], q['lat'], q['lon']) / dt <= MAX_SPEED_MS:
            kept.append(q)
    half = POSITION_SMOOTH_PTS // 2
    out = []
    for i, q in enumerate(kept):
        seg = kept[max(0, i - half): i + half + 1]
        out.append({**q, 'lat': sum(x['lat'] for x in seg) / len(seg), 'lon': sum(x['lon'] for x in seg) / len(seg)})
    return out


def prepare(points):
    """Cumulative distance, smoothed elevation, per-point grade and speed."""
    n = len(points)
    dist = [0.0] * n
    for i in range(1, n):
        a, b = points[i - 1], points[i]
        dist[i] = dist[i - 1] + haversine_m(a['lat'], a['lon'], b['lat'], b['lon'])
    ele = _smooth([p.get('ele') for p in points], ELE_SMOOTH_PTS)

    # Grade over a ~30 m lookback window; stable against point spacing.
    grade = [0.0] * n
    j = 0
    for i in range(n):
        while dist[i] - dist[j] > 30:
            j += 1
        run = dist[i] - dist[j]
        if run >= 10 and ele[i] is not None and ele[j] is not None:
            grade[i] = (ele[i] - ele[j]) / run
    return dist, ele, grade


def compute_stats(points):
    n = len(points)
    dist, ele, grade = prepare(points)
    total_m = dist[-1]
    elapsed_s = points[-1]['t'] - points[0]['t']

    moving_s = 0.0
    gap_dist = 0.0
    terrain = {k: {'dist_m': 0.0, 'time_s': 0.0, 'gain_m': 0.0} for k in ('climb', 'flat', 'descent')}
    splits = []
    split_start_i = 0
    next_split = 1000.0
    hr_sum = hr_t = 0.0
    max_hr = None

    for i in range(1, n):
        dt = points[i]['t'] - points[i - 1]['t']
        dd = dist[i] - dist[i - 1]
        if dt <= 0:
            continue
        moving = dt <= 30 and dd / dt > 0.3  # drop pauses and signal gaps
        if moving:
            moving_s += dt
            gap_dist += dd * minetti_cost(grade[i]) / FLAT_COST
            kind = 'climb' if grade[i] > CLIMB_GRADE else 'descent' if grade[i] < DESCENT_GRADE else 'flat'
            t = terrain[kind]
            t['dist_m'] += dd
            t['time_s'] += dt
            if ele[i] is not None and ele[i - 1] is not None and ele[i] > ele[i - 1]:
                t['gain_m'] += ele[i] - ele[i - 1]
        hr = points[i].get('hr')
        if hr:
            hr_sum += hr * dt
            hr_t += dt
            max_hr = hr if max_hr is None else max(max_hr, hr)
        if dist[i] >= next_split:
            splits.append(_split(points, dist, ele, split_start_i, i))
            split_start_i, next_split = i, next_split + 1000.0

    gain, loss = _elevation_gain_loss(ele)
    return {
        'distance_m': round(total_m),
        'elapsed_s': round(elapsed_s),
        'moving_s': round(moving_s),
        'gain_m': None if gain is None else round(gain),
        'loss_m': None if loss is None else round(loss),
        'pace_s_per_km': round(moving_s / (total_m / 1000)) if total_m else None,
        'gap_s_per_km': round(moving_s / (gap_dist / 1000)) if gap_dist else None,
        'avg_hr': round(hr_sum / hr_t) if hr_t else None,
        'max_hr': max_hr,
        'terrain': {
            k: {
                'dist_m': round(v['dist_m']),
                'time_s': round(v['time_s']),
                'gain_m': round(v['gain_m']),
                'pace_s_per_km': round(v['time_s'] / (v['dist_m'] / 1000)) if v['dist_m'] > 50 else None,
            }
            for k, v in terrain.items()
        },
        'splits': splits,
    }


def _split(points, dist, ele, a, b):
    d = dist[b] - dist[a]
    t = points[b]['t'] - points[a]['t']
    hrs = [p['hr'] for p in points[a:b + 1] if p.get('hr')]
    g, l = _elevation_gain_loss(ele[a:b + 1])
    return {
        'pace_s_per_km': round(t / (d / 1000)) if d else None,
        'gain_m': None if g is None else round(g),
        'loss_m': None if l is None else round(l),
        'hr': round(sum(hrs) / len(hrs)) if hrs else None,
    }


def find_zones(tracks):
    """Cluster run start/end points; clusters seen >= ZONE_MIN_VISITS become zones."""
    ends = []
    for pts in tracks:
        ends += [(pts[0]['lat'], pts[0]['lon']), (pts[-1]['lat'], pts[-1]['lon'])]
    used = [False] * len(ends)
    zones = []
    for i, (la, lo) in enumerate(ends):
        if used[i]:
            continue
        group = [j for j, (a, b) in enumerate(ends) if not used[j] and haversine_m(la, lo, a, b) <= ZONE_CLUSTER_M]
        if len(group) >= ZONE_MIN_VISITS:
            for j in group:
                used[j] = True
            zones.append((sum(ends[j][0] for j in group) / len(group), sum(ends[j][1] for j in group) / len(group)))
    return zones


def public_route(points, zones=()):
    """Route with the first/last BLUR_M metres removed, or None if too short.

    Output is parallel arrays (compact in Firestore). `dist` is metres along the
    original run, so the climb profile still lines up with the stats.
    """
    dist, ele, _ = prepare(points)
    total = dist[-1]
    if total < MIN_ROUTE_TOTAL_M:
        return None
    # Also mask around this run's own start/end, even when it isn't a frequent spot.
    zones = [*zones, (points[0]['lat'], points[0]['lon']), (points[-1]['lat'], points[-1]['lon'])]
    keep = [
        i for i in range(len(points))
        if BLUR_M <= dist[i] <= total - BLUR_M
        and all(haversine_m(points[i]['lat'], points[i]['lon'], zl, zo) > ZONE_RADIUS_M for zl, zo in zones)
    ]
    if len(keep) < 2:
        return None
    if len(keep) > MAX_ROUTE_POINTS:
        step = (len(keep) - 1) / (MAX_ROUTE_POINTS - 1)
        keep = sorted({keep[round(k * step)] for k in range(MAX_ROUTE_POINTS)})
    # Index into `keep` where a removed section precedes the point (new line segment).
    breaks = [k for k in range(1, len(keep)) if dist[keep[k]] - dist[keep[k - 1]] > 150]
    route = {
        'breaks': breaks,
        'lat': [round(points[i]['lat'], 5) for i in keep],
        'lon': [round(points[i]['lon'], 5) for i in keep],
        'ele': [None if ele[i] is None else round(ele[i], 1) for i in keep],
        'hr': [points[i].get('hr') for i in keep],
        'dist': [round(dist[i]) for i in keep],
        't': [round(points[i]['t'] - points[0]['t']) for i in keep],  # seconds since start, lets heart rate line up with the route
    }
    lats, lons = route['lat'], route['lon']
    route['bbox'] = [min(lats), min(lons), max(lats), max(lons)]
    return route


def build_run(points, meta, zones=()):
    """points must already be clean(). meta: {id, name, type}. Returns (summary_doc, route_or_None)."""
    from datetime import datetime
    route = public_route(points, zones)
    summary = {
        'name': meta.get('name') or 'Run',
        'start': datetime.fromtimestamp(points[0]['t'], tz=timezone.utc),
        **compute_stats(points),
        'hasRoute': route is not None,
    }
    if route:
        summary['bbox'] = route['bbox']
    return summary, route
