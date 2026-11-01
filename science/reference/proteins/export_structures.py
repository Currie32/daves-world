"""Export protein structures for the Human Body Model's Proteins level.

Downloads the mmCIF files from the RCSB PDB, keeps one C-alpha atom per
residue for every polymer chain (a backbone trace), superposes the second
state on the first using the actin C-alpha atoms (Kabsch), and writes a
compact JSON file with full provenance.

Single-structure sets (a drug bound to its target) also keep the heavy atoms of
the named ligands and drop fusion partners / toxins / other small molecules,
listing everything dropped under "removed".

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
    'at1r-olmesartan': {
        'single': '4ZUD',
        'title': 'Human angiotensin II type 1 receptor (AT1R) bound to the blocker olmesartan',
        'reference': {
            'cite': 'Zhang H, Unal H, Desnoyer R, et al. Structural basis for ligand recognition and functional selectivity at angiotensin receptor. J Biol Chem 2015;290:29127-29139.',
            'doi': '10.1074/jbc.M115.689000',
        },
        'keep_ligands': ['OLM'],
        # the crystallised chain is a chimera: soluble cytochrome b562 (BRIL, UniProt P0ABE7) fused to the receptor
        'drop_refs': {'P0ABE7': 'Soluble cytochrome b562 (BRIL) fusion domain'},
        'keep_uniprot': 'P30556',
        'chain_organism': ['Homo sapiens'],  # the E. coli BRIL partner is removed
        'chain_name': 'Type-1 angiotensin II receptor',  # RCSB entity name is the whole chimera
        'kinds': [('angiotensin ii receptor', 'at1-receptor')],
    },
    'ace-lisinopril': {
        'single': '1O86',
        'title': 'Human angiotensin-converting enzyme (ACE) bound to the inhibitor lisinopril',
        'reference': {
            'cite': 'Natesh R, Schwager SLU, Sturrock ED, Acharya KR. Crystal structure of the human angiotensin-converting enzyme-lisinopril complex. Nature 2003;421:551.',
            'doi': '10.1038/nature01370',
        },
        'keep_ligands': ['LPR', 'ZN'],
        'kinds': [('angiotensin converting enzyme', 'ace')],
    },
    'cav12-amlodipine': {
        'single': '8WE8',
        'title': 'Human L-type calcium channel Cav1.2 bound to the blocker amlodipine',
        'reference': {
            'cite': 'Gao S, Yao X, Chen J, et al. Structural basis for human Cav1.2 inhibition by multiple drugs and the neurotoxin calciseptine. Cell 2023;186:5363-5374.',
            'doi': '10.1016/j.cell.2023.10.007',
        },
        'keep_ligands': ['6UB'],
        'drop_entities': ['Calciseptin'],
        'kinds': [('alpha-1c', 'cav-alpha1'), ('beta', 'cav-beta'), ('alpha-2/delta', 'cav-alpha2delta')],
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


def nonpolymer_names(pdb_id):
    """comp_id -> chemical name for every non-polymer entity (RCSB REST API)."""
    out = {}
    for e in range(1, 60):
        try:
            with urllib.request.urlopen(f'https://data.rcsb.org/rest/v1/core/nonpolymer_entity/{pdb_id}/{e}') as r:
                d = json.load(r)
        except Exception:
            continue  # polymer / branched entity numbers are skipped
        out[d['pdbx_entity_nonpoly']['comp_id']] = d['pdbx_entity_nonpoly']['name']
    return out


def export_single(name, spec):
    pid = spec['single']
    text, sha = fetch(pid)
    ents = entities(pid)
    names = nonpolymer_names(pid)
    drop_names = set(spec.get('drop_entities', []))
    # residue ranges (author numbering) of fusion partners to drop, per chain
    drop_res = {}
    for r in loop(text, '_struct_ref_seq'):
        if r['pdbx_db_accession'] in spec.get('drop_refs', {}):
            drop_res.setdefault(r['pdbx_strand_id'], []).append(
                (int(r['pdbx_auth_seq_align_beg']), int(r['pdbx_auth_seq_align_end']), r['pdbx_db_accession']))
    by_chain, ligs, removed = {}, {}, []
    dropped_ca = {}
    other = {}
    for a in loop(text, '_atom_site'):
        if a.get('label_alt_id', '.') not in ('.', 'A'):
            continue
        xyz = [float(a['Cartn_x']), float(a['Cartn_y']), float(a['Cartn_z'])]
        if a['group_PDB'] == 'ATOM':
            if a['label_atom_id'] != 'CA':
                continue
            ent = ents[a['label_entity_id']]
            if ent['name'] in drop_names:
                dropped_ca.setdefault(('entity', a['label_entity_id']), set()).add(a['auth_asym_id'])
                continue
            res = int(a['auth_seq_id'])
            hit = [x for x in drop_res.get(a['auth_asym_id'], []) if x[0] <= res <= x[1]]
            if hit:
                k = ('ref', hit[0][2], a['auth_asym_id'], hit[0][0], hit[0][1])
                dropped_ca[k] = dropped_ca.get(k, 0) + 1
                continue
            c = by_chain.setdefault(a['auth_asym_id'], {'entity': a['label_entity_id'], 'res': [], 'xyz': []})
            c['res'].append(res)
            c['xyz'].append(xyz)
        elif a['group_PDB'] == 'HETATM':
            comp = a['label_comp_id']
            if comp == 'HOH' or a['type_symbol'] in ('H', 'D'):
                continue
            if comp in spec['keep_ligands']:
                ligs.setdefault(comp, []).append({'el': a['type_symbol'].capitalize(), 'xyz': xyz})
            else:
                other[comp] = other.get(comp, 0) + 1
    for k, v in dropped_ca.items():
        if k[0] == 'entity':
            removed.append({'type': 'polymer', 'entity': k[1], 'name': ents[k[1]]['name'], 'chains': sorted(v),
                            'why': 'not part of the drug target'})
        else:
            removed.append({'type': 'fusion domain', 'name': spec['drop_refs'][k[1]], 'uniprot': k[1], 'chain': k[2],
                            'residues': f'{k[3]}-{k[4]}', 'c_alpha_atoms': v,
                            'why': 'engineered crystallisation partner, not part of the receptor'})
    for comp, n in other.items():
        removed.append({'type': 'ligand', 'comp_id': comp, 'name': names.get(comp, comp), 'heavy_atoms': n,
                        'why': 'not the drug under study'})
    missing = [c for c in spec['keep_ligands'] if c not in ligs]
    assert not missing, missing
    centre = np.concatenate([np.array(c['xyz']) for c in by_chain.values()]).mean(0)
    rd = lambda arr: [round(float(v), 1) for v in (np.array(arr) - centre).ravel()]
    chains_out = []
    for cid, c in by_chain.items():
        e = ents[c['entity']]
        kd = next((k for sub, k in spec['kinds'] if sub in e['name'].lower()), 'other')
        uni = [u for u in e['uniprot'] if u == spec.get('keep_uniprot', u)]
        chains_out.append({'chain': cid, 'entity': c['entity'], 'name': spec.get('chain_name', e['name']), 'organism': spec.get('chain_organism', e['organism']),
                           'uniprot': uni, 'kind': kd, 'res': c['res'], 'xyz': rd(c['xyz'])})
    ligands = [{'comp_id': comp, 'name': names[comp],
                'atoms': [{'el': a['el'], 'xyz': rd(a['xyz'])} for a in atoms]} for comp, atoms in ligs.items()]
    doc = {
        'title': spec['title'], 'reference': spec['reference'],
        'source': 'RCSB Protein Data Bank (files.rcsb.org); C-alpha atoms and bound-ligand heavy atoms, coordinates in Å, centred on the kept protein',
        'generated_by': 'science/reference/proteins/export_structures.py',
        'id': pid, 'method': value(text, '_exptl.method'),
        'resolution_A': float(value(text, '_em_3d_reconstruction.resolution') or value(text, '_refine.ls_d_res_high') or 'nan'),
        'sha256_cif_gz': sha,
        'chains': chains_out, 'ligands': ligands, 'removed': removed,
    }
    (OUT / f'{name}.json').write_text(json.dumps(doc, separators=(',', ':')))
    print(name, pid, doc['resolution_A'], [(c['chain'], c['name'], len(c['res'])) for c in chains_out],
          [(l['comp_id'], len(l['atoms'])) for l in ligands], removed)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, spec in SETS.items():
        if 'single' in spec:
            export_single(name, spec)
            continue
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
