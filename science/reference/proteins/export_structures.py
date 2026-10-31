"""Export protein structures for the Human Body Model's Proteins level.

Downloads the mmCIF files from the RCSB PDB, keeps one C-alpha atom per
residue for every polymer chain (a backbone trace), superposes the second
state on the first using the actin C-alpha atoms (Kabsch), and writes a
compact JSON file with full provenance.

Usage:  python3 export_structures.py  (writes frontend/public/science/models/proteins/)
"""
import gzip, hashlib, json, pathlib, shlex, urllib.request
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parents[2] / 'frontend' / 'public' / 'science' / 'models' / 'proteins'

SETS = {
    'thin-filament': {
        'title': 'Human cardiac thin filament, without and with calcium',
        'reference': {
            'cite': 'Yamada Y, Namba K, Fujii T. Cardiac muscle thin filament structures reveal calcium regulatory mechanism. Nat Commun 2020;11:153.',
            'doi': '10.1038/s41467-019-14008-1',
        },
        'states': [('low-calcium', '6KN7'), ('high-calcium', '6KN8')],
        'align_on': 'actin',
    },
}


def fetch(pdb_id):
    cache = HERE / f'{pdb_id}.cif.gz'
    if not cache.exists():
        urllib.request.urlretrieve(f'https://files.rcsb.org/download/{pdb_id}.cif.gz', cache)
    raw = cache.read_bytes()
    return gzip.decompress(raw).decode(), hashlib.sha256(raw).hexdigest()


def loop(text, prefix):
    """Rows of the mmCIF loop whose columns start with `prefix`."""
    lines = text.splitlines()
    for i, l in enumerate(lines):
        if l.startswith(prefix + '.'):
            start = i
            break
    else:
        return []
    cols = []
    i = start
    while lines[i].startswith(prefix + '.'):
        cols.append(lines[i].split('.', 1)[1].strip())
        i += 1
    rows = []
    buf = []
    while i < len(lines) and not lines[i].startswith(('#', 'loop_', '_')):
        buf += shlex.split(lines[i], posix=True) if "'" in lines[i] or '"' in lines[i] else lines[i].split()
        while len(buf) >= len(cols):
            rows.append(dict(zip(cols, buf[:len(cols)])))
            buf = buf[len(cols):]
        i += 1
    return rows


def value(text, key):
    for l in text.splitlines():
        if l.startswith(key + ' '):
            return l[len(key):].strip().strip("'")
    return None


def entities(pdb_id):
    out = {}
    for e in range(1, 50):
        try:
            with urllib.request.urlopen(f'https://data.rcsb.org/rest/v1/core/polymer_entity/{pdb_id}/{e}') as r:
                d = json.load(r)
        except Exception:
            break
        ids = d['rcsb_polymer_entity_container_identifiers']
        out[str(e)] = {
            'name': d['rcsb_polymer_entity']['pdbx_description'],
            'organism': [s.get('ncbi_scientific_name') for s in d.get('rcsb_entity_source_organism', [])],
            'uniprot': ids.get('uniprot_ids') or [],
        }
    return out


def kind(name):
    n = name.lower()
    for k in ['actin', 'tropomyosin', 'troponin t', 'troponin i', 'troponin c', 'myosin']:
        if k in n:
            return k.replace(' ', '-')
    return 'other'


def chains(pdb_id):
    text, sha = fetch(pdb_id)
    ents = entities(pdb_id)
    by_chain = {}
    for a in loop(text, '_atom_site'):
        if a['group_PDB'] != 'ATOM' or a['label_atom_id'] != 'CA' or a.get('label_alt_id', '.') not in ('.', 'A'):
            continue
        c = by_chain.setdefault(a['auth_asym_id'], {'entity': a['label_entity_id'], 'res': [], 'xyz': []})
        c['res'].append(int(a['auth_seq_id']))
        c['xyz'].append([float(a['Cartn_x']), float(a['Cartn_y']), float(a['Cartn_z'])])
    meta = {
        'id': pdb_id,
        'sha256_cif_gz': sha,
        'method': value(text, '_exptl.method'),
        'resolution_A': float(value(text, '_em_3d_reconstruction.resolution') or value(text, '_refine.ls_d_res_high') or 'nan'),
    }
    out = []
    for cid, c in by_chain.items():
        e = ents[c['entity']]
        out.append({'chain': cid, 'entity': c['entity'], 'kind': kind(e['name']), 'name': e['name'],
                    'organism': e['organism'], 'uniprot': e['uniprot'],
                    'res': c['res'], 'xyz': np.array(c['xyz'])})
    return meta, out


def kabsch(P, Q):
    """R, t minimising |R P + t - Q| (rows are points)."""
    pc, qc = P.mean(0), Q.mean(0)
    U, _, Vt = np.linalg.svd((P - pc).T @ (Q - qc))
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    R = Vt.T @ np.diag([1, 1, d]) @ U.T
    return R, qc - R @ pc


def matched(a, b, kind_):
    P, Q = [], []
    bmap = {c['chain']: c for c in b}
    for c in a:
        if c['kind'] != kind_ or c['chain'] not in bmap:
            continue
        rb = dict(zip(bmap[c['chain']]['res'], bmap[c['chain']]['xyz']))
        for r, x in zip(c['res'], c['xyz']):
            if r in rb:
                Q.append(x)
                P.append(rb[r])
    return np.array(P), np.array(Q)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, spec in SETS.items():
        loaded = [(label, *chains(pid)) for label, pid in spec['states']]
        ref = loaded[0][2]
        # common centre: the reference state's centroid
        centre = np.concatenate([c['xyz'] for c in ref]).mean(0)
        states = []
        for i, (label, meta, cs) in enumerate(loaded):
            align = None
            if i > 0:
                P, Q = matched(ref, cs, spec['align_on'])
                R, t = kabsch(P, Q)
                rmsd = float(np.sqrt(((P @ R.T + t - Q) ** 2).sum(1).mean()))
                for c in cs:
                    c['xyz'] = c['xyz'] @ R.T + t
                align = {'on': spec['align_on'], 'atoms': len(P), 'rmsd_A': round(rmsd, 3)}
            states.append({
                'label': label, **meta, 'aligned': align,
                'chains': [{**{k: v for k, v in c.items() if k != 'xyz'},
                            'xyz': [round(float(v), 1) for v in (c['xyz'] - centre).ravel()]} for c in cs],
            })
        doc = {
            'title': spec['title'], 'reference': spec['reference'],
            'source': 'RCSB Protein Data Bank (files.rcsb.org); C-alpha atoms only, coordinates in Å, centred on the first state',
            'generated_by': 'science/reference/proteins/export_structures.py',
            'states': states,
        }
        (OUT / f'{name}.json').write_text(json.dumps(doc, separators=(',', ':')))
        for s in states:
            print(name, s['label'], s['id'], s['resolution_A'], len(s['chains']), 'chains', s['aligned'])


if __name__ == '__main__':
    main()
