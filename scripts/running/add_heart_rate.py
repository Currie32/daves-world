"""Add Fitbit heart rate to imported runs.

  python add_heart_rate.py            # dry run: writes ./out_hr/{id}.json, nothing uploaded
  python add_heart_rate.py --upload   # also writes run_health/{id} (admin-only in firestore.rules)
  python add_heart_rate.py --upload-saved   # upload ./out_hr without re-querying Fitbit

Heart rate is deliberately NOT stored on the public runs/{id} docs.

Walks runs newest-first and stops after STOP_AFTER_MISSES consecutive runs with no
heart-rate data (history starts when the device did) unless --all is given.
hr_pts holds one value per published route point (same order as track.lat), so the run page can
plot heart rate against elevation and the map. Needs the route docs to have the `t` array.
"""
import argparse
import bisect
import datetime as dt
import json
import os
import time

import health_client as h

MAX_GAP_S = 20  # a route point takes the nearest heart-rate sample only if it is this close in time
STOP_AFTER_MISSES = 25
HERE = os.path.dirname(os.path.abspath(__file__))
fmt = lambda t: t.strftime('%Y-%m-%dT%H:%M:%SZ')


def hr_for_run(start, elapsed_s, route_t, token):
    """route_t: seconds-since-start for each published route point (None if the run has no route)."""
    end = start + dt.timedelta(seconds=elapsed_s)
    flt = (f'heart_rate.sample_time.physical_time >= "{fmt(start)}" '
           f'AND heart_rate.sample_time.physical_time < "{fmt(end)}"')
    samples = []
    for p in h.list_points('heart-rate', flt, page_size=10000, token=token):
        hr = p.get('heartRate')
        if hr:
            t = dt.datetime.fromisoformat(hr['sampleTime']['physicalTime'].replace('Z', '+00:00'))
            samples.append(((t - start).total_seconds(), int(hr['beatsPerMinute'])))
    if len(samples) < 20:
        return None
    samples.sort()
    secs = [x for x, _ in samples]
    bpm = [b for _, b in samples]
    out = {'avg_hr': round(sum(bpm) / len(bpm)), 'max_hr': max(bpm)}
    if route_t:
        pts = []
        for t in route_t:
            i = bisect.bisect_left(secs, t)
            near = [j for j in (i - 1, i) if 0 <= j < len(secs) and abs(secs[j] - t) <= MAX_GAP_S]
            pts.append(bpm[min(near, key=lambda j: abs(secs[j] - t))] if near else None)
        out['hr_pts'] = pts
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--upload', action='store_true')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--upload-saved', action='store_true')
    args = ap.parse_args()

    import firebase_admin
    from firebase_admin import firestore
    firebase_admin.initialize_app(options={'projectId': 'daves-world-32'})
    db = firestore.client()
    os.makedirs(os.path.join(HERE, 'out_hr'), exist_ok=True)

    if args.upload_saved:
        n = 0
        for f in os.listdir(os.path.join(HERE, 'out_hr')):
            if f.endswith('.json'):
                db.collection('run_health').document(f[:-5]).set(json.load(open(os.path.join(HERE, 'out_hr', f))))
                n += 1
        print(f'uploaded {n} docs to run_health')
        return

    token, token_at = h.access_token(), time.time()
    found = misses = 0
    oldest = None
    for d in db.collection('runs').order_by('start', direction='DESCENDING').stream():
        if time.time() - token_at > 2400:
            token, token_at = h.access_token(), time.time()
        r = d.to_dict()
        route_t = None
        if r.get('hasRoute'):
            route_t = d.reference.collection('track').document('main').get().to_dict().get('t')
        res = hr_for_run(r['start'], r['elapsed_s'], route_t, token)
        if res is None:
            misses += 1
            if not args.all and misses >= STOP_AFTER_MISSES:
                break
            continue
        misses = 0
        found += 1
        oldest = r['start']
        json.dump(res, open(os.path.join(HERE, 'out_hr', f'{d.id}.json'), 'w'))
        if args.upload:
            db.collection('run_health').document(d.id).set(res)
        if found % 25 == 0:
            print(f'{found} runs with HR (back to {oldest:%Y-%m-%d})...', flush=True)
    print(f'{found} runs with heart rate; oldest {oldest:%Y-%m-%d}' if oldest else 'no heart rate found')


if __name__ == '__main__':
    main()
