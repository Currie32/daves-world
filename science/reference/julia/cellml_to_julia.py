"""Translate a CellML 1.0 model into a Julia mass-matrix DAE, mechanically.

The point is independence from the hand-written Rust model: equations come
straight from the curated CellML file, with no manual transcription.

    python3 cellml_to_julia.py ../cellml/smith_chase_nokes_shaw_wake_2004.cellml generated/smith2004.jl

Output defines:
    STATE_NAMES   names of differential states, then algebraic unknowns
    u0            initial values (algebraic unknowns start at 0 and are
                  solved consistently by the DAE initialisation)
    MASS          diagonal mass matrix (1 = differential, 0 = algebraic)
    f!(du, u, p, t)

Supported MathML: apply with plus, minus, times, divide, power, exp, ln, floor,
root (square root only), eq, lt, gt, leq, geq, and, or, diff; piecewise; ci; cn
(including e-notation with sep). Anything else raises.
"""
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict

C = '{http://www.cellml.org/cellml/1.0#}'
M = '{http://www.w3.org/1998/Math/MathML}'


def main(src, dst):
    root = ET.parse(src).getroot()

    # ── variables and connections → one canonical name per physical variable ──
    parent = {}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    init = {}
    for comp in root.findall(C + 'component'):
        for v in comp.findall(C + 'variable'):
            key = (comp.get('name'), v.get('name'))
            parent[key] = key
            if v.get('initial_value') is not None:
                init[key] = float(v.get('initial_value'))
    for conn in root.findall(C + 'connection'):
        mc = conn.find(C + 'map_components')
        c1, c2 = mc.get('component_1'), mc.get('component_2')
        for mv in conn.findall(C + 'map_variables'):
            union((c1, mv.get('variable_1')), (c2, mv.get('variable_2')))

    classes = defaultdict(list)
    for key in parent:
        classes[find(key)].append(key)
    canon = {}
    value = {}
    for members in classes.values():
        # name a class after the member that owns the initial value, else the first
        owner = next((m for m in members if m in init), members[0])
        name = f'{owner[0]}__{owner[1]}'
        for m in members:
            canon[m] = name
        if owner in init:
            value[name] = init[owner]

    # ── equations ──
    def expr(e, comp):
        tag = e.tag.replace(M, '')
        if tag == 'ci':
            return canon[(comp, e.text.strip())]
        if tag == 'cn':
            sep = e.find(M + 'sep')
            if sep is not None:   # e-notation: <cn>mantissa<sep/>exponent</cn>
                return f'({float(e.text.strip() + "e" + sep.tail.strip())!r})'
            return f'({float(e.text.strip())!r})'
        if tag == 'piecewise':
            out = None
            for part in reversed(list(e)):
                ptag = part.tag.replace(M, '')
                if ptag == 'otherwise':
                    out = expr(part[0], comp)
                else:
                    val, cond = expr(part[0], comp), expr(part[1], comp)
                    out = f'(({cond}) ? ({val}) : ({out if out is not None else "NaN"}))'
            return out
        if tag == 'apply':
            op = e[0].tag.replace(M, '')
            args = [a for a in e[1:] if a.tag.replace(M, '') not in ('bvar', 'degree')]
            a = [expr(x, comp) for x in args]
            binary = {'plus': '+', 'times': '*', 'divide': '/', 'lt': '<', 'gt': '>', 'leq': '<=', 'eq': '==', 'geq': '>=', 'and': '&&', 'or': '||'}
            if op in binary:
                return '(' + f' {binary[op]} '.join(a) + ')'
            if op == 'minus':
                return f'(-{a[0]})' if len(a) == 1 else f'({a[0]} - {a[1]})'
            if op == 'power':
                return f'({a[0]} ^ {a[1]})'
            if op == 'exp':
                return f'exp({a[0]})'
            if op == 'ln':
                return f'log({a[0]})'
            if op == 'floor':
                return f'floor({a[0]})'
            if op == 'root':
                if any(x.tag.replace(M, '') == 'degree' for x in e[1:]):
                    raise ValueError('root with degree is not supported')
                return f'sqrt({a[0]})'
            raise ValueError(f'unsupported operator {op}')
        if tag in ('true', 'false'):
            return tag
        raise ValueError(f'unsupported element {tag}')

    odes = {}        # state name → rhs
    assigns = {}     # variable → rhs
    residuals = []   # expressions that must equal 0
    for comp in root.findall(C + 'component'):
        cname = comp.get('name')
        for math in comp.findall(M + 'math'):
            for ap in math:
                op = ap[0].tag.replace(M, '')
                if op != 'eq':
                    raise ValueError('top-level equation is not eq')
                lhs, rhs = ap[1], ap[2]
                ltag = lhs.tag.replace(M, '')
                if ltag == 'apply' and lhs[0].tag == M + 'diff':
                    var = lhs.find(M + 'ci')
                    odes[canon[(cname, var.text.strip())]] = expr(rhs, cname)
                elif ltag == 'ci':
                    assigns[canon[(cname, lhs.text.strip())]] = expr(rhs, cname)
                elif ltag == 'cn' and float(lhs.text) == 0.0:
                    residuals.append(expr(rhs, cname))
                else:
                    raise ValueError(f'unsupported equation form in {cname}')

    time = next(n for (c, v), n in canon.items() if v == 'time')
    states = list(odes)
    params = {n: v for n, v in value.items() if n not in odes and n not in assigns}
    known = set(states) | set(params) | {time}
    # algebraic unknowns: used but neither a state, a parameter, nor assigned
    used = set()
    for text in list(odes.values()) + list(assigns.values()) + residuals:
        for name in set(canon.values()):
            if name in text:
                used.add(name)
    algebraic = sorted(n for n in used if n not in known and n not in assigns)
    if len(algebraic) != len(residuals):
        raise ValueError(f'{len(algebraic)} algebraic unknowns {algebraic} but {len(residuals)} residuals')

    # order assignments so each uses only already-computed names
    order, done = [], set(known) | set(algebraic)
    pending = dict(assigns)
    while pending:
        progressed = False
        for name, rhs in list(pending.items()):
            deps = {n for n in set(canon.values()) if n in rhs and n != name}
            # match whole identifiers only
            deps = {d for d in deps if _whole(d, rhs)}
            if deps <= done:
                order.append(name)
                done.add(name)
                del pending[name]
                progressed = True
        if not progressed:
            raise ValueError(f'cyclic assignments: {list(pending)}')

    unknowns = states + algebraic
    with open(dst, 'w') as out:
        out.write(f'# GENERATED by cellml_to_julia.py from {src.split("/")[-1]} — do not edit.\n\n')
        out.write('const STATE_NAMES = ' + repr(unknowns).replace("'", '"') + '\n')
        out.write('const u0 = [' + ', '.join(repr(value.get(n, 0.0)) for n in unknowns) + ']\n')
        out.write('const MASS = [' + ', '.join('1.0' if n in odes else '0.0' for n in unknowns) + ']\n\n')
        out.write('function f!(du, u, p, t)\n')
        out.write(f'    {time} = t\n')
        for n, v in params.items():
            out.write(f'    {n} = {v!r}\n')
        for i, n in enumerate(unknowns):
            out.write(f'    {n} = u[{i + 1}]\n')
        for n in order:
            out.write(f'    {n} = {assigns[n]}\n')
        for i, n in enumerate(states):
            out.write(f'    du[{i + 1}] = {odes[n]}\n')
        for k, r in enumerate(residuals):
            out.write(f'    du[{len(states) + k + 1}] = {r}\n')
        out.write('    return nothing\nend\n')
    print(f'{len(states)} states, {len(algebraic)} algebraic, {len(order)} assignments, {len(params)} parameters → {dst}')


def _whole(name, text):
    import re
    return re.search(r'(?<![A-Za-z0-9_])' + re.escape(name) + r'(?![A-Za-z0-9_])', text) is not None


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
