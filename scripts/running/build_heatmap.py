"""Build compact per-year heatmap docs (heatmap/{year}) from the published, already
privacy-masked routes in Firestore, so the dashboard needs 2 reads instead of 100+.

  python build_heatmap.py
"""
import json

import firebase_admin
from firebase_admin import firestore

POINTS_PER_RUN = 120
MAX_DOC_BYTES = 900_000

firebase_admin.initialize_app(options={'projectId': 'daves-world-32'})
db = firestore.client()

by_year = {}
for d in db.collection('runs').where('hasRoute', '==', True).stream():
    start = d.to_dict()['start']
    t = db.collection('runs').document(d.id).collection('track').document('main').get().to_dict()
    n = len(t['lat'])
    step = max(1, n // POINTS_PER_RUN)
    keep = list(range(0, n, step))
    if keep[-1] != n - 1:
        keep.append(n - 1)
    # breaks are indices into the full route; remap to indices into the thinned list
    breaks = sorted({next(k for k, i in enumerate(keep) if i >= b) for b in t.get('breaks', []) if b > keep[0]})
    by_year.setdefault(start.year, []).append({
        'id': d.id,
        't': int(start.timestamp()),
        'lat': [round(t['lat'][i], 4) for i in keep],
        'lon': [round(t['lon'][i], 4) for i in keep],
        'breaks': breaks,
    })

for year, runs in sorted(by_year.items()):
    size = len(json.dumps(runs))
    assert size < MAX_DOC_BYTES, f'{year} too large: {size}'
    db.collection('heatmap').document(str(year)).set({'year': year, 'runs': runs})
    print(year, len(runs), 'runs', size // 1024, 'KB')
