"""Import runs from a Strava bulk export into Firestore.

  python import_strava.py EXPORT_DIR [--dry-run] [--limit N]

Raw tracks are read locally; only stats and the privacy-trimmed route are
written (runs/{id} and runs/{id}/track/main). Re-running overwrites by activity id.
"""
import argparse
import csv
import json
import os
import sys

from parse_tracks import load_points
from process import build_run, clean, find_zones

RUN_TYPES = {'Run', 'Trail Run'}
HERE = os.path.dirname(os.path.abspath(__file__))


def read_activities(export_dir):
    with open(os.path.join(export_dir, 'activities.csv'), newline='', encoding='utf-8') as f:
        rows = list(csv.reader(f))
    header = rows[0]
    col = {}
    for i, h in enumerate(header):
        col.setdefault(h, i)  # the export repeats some headers; first one wins
    for r in rows[1:]:
        yield {
            'id': r[col['Activity ID']],
            'name': r[col['Activity Name']],
            'type': r[col['Activity Type']],
            'file': r[col['Filename']],
        }


def to_json(obj):
    return json.loads(json.dumps(obj, default=lambda o: o.isoformat()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('export_dir')
    ap.add_argument('--dry-run', action='store_true', help='write JSON to ./out instead of Firestore')
    ap.add_argument('--limit', type=int)
    args = ap.parse_args()

    db = None
    if args.dry_run:
        os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    else:
        import firebase_admin
        from firebase_admin import firestore
        firebase_admin.initialize_app(options={'projectId': 'daves-world-32'})
        db = firestore.client()

    # Pass 1: parse every run so privacy zones can be found across all of them.
    loaded, skipped = [], 0
    for act in read_activities(args.export_dir):
        if act['type'] not in RUN_TYPES or not act['file']:
            continue
        if args.limit and len(loaded) >= args.limit:
            break
        try:
            points = load_points(os.path.join(args.export_dir, act['file']))
            if len(points) < 10:
                raise ValueError('no GPS track')
            loaded.append((act, clean(points)))
        except Exception as e:  # keep going; report at the end
            print(f"skip {act['id']} ({act['file']}): {e}", file=sys.stderr)
            skipped += 1
    zones = find_zones([p for _, p in loaded])
    print(f'{len(loaded)} runs parsed, {len(zones)} privacy zones:')
    for z in zones:
        print(f'  zone near {z[0]:.2f}, {z[1]:.2f}')

    # Pass 2: stats from the full track, route trimmed and zone-masked.
    done = 0
    for act, points in loaded:
        summary, route = build_run(points, act, zones)
        summary['trail'] = act['type'] == 'Trail Run'
        if args.dry_run:
            with open(os.path.join(HERE, 'out', f"{act['id']}.json"), 'w') as f:
                json.dump({'summary': to_json(summary), 'route': route}, f)
        else:
            ref = db.collection('runs').document(act['id'])
            ref.set(summary)
            if route:
                ref.collection('track').document('main').set(route)
            else:
                ref.collection('track').document('main').delete()
        done += 1
        if done % 100 == 0:
            print(f'{done} runs...')
    print(f'imported {done}, skipped {skipped}')


if __name__ == '__main__':
    main()
