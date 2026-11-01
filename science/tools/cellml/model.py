"""CellML 1.0/1.1 parser -> intermediate representation.

Components, variables, connections and equations are read; connected variables
are merged (union-find) and renamed `component__variable`. Equations become
expression trees (see expr.py) and are classified as:

    diff(x, time) = ...   ->  `odes`      (x is a state)
    v = ...               ->  `assigns`   (explicit assignment)
    0 = ...  or  any other eq  ->  `residuals` (implicit equation, solved numerically)

Variables that have an initial value and are never assigned are `parameters`.
"""
import hashlib
import xml.etree.ElementTree as ET
from collections import OrderedDict

from .errors import CellMLError
from .expr import ARITY, CONSTANTS, Const, Num, Op, Piecewise, Var, map_vars

CELLML_NAMESPACES = ('http://www.cellml.org/cellml/1.0#', 'http://www.cellml.org/cellml/1.1#')
MATHML = '{http://www.w3.org/1998/Math/MathML}'


class Variable(object):
    def __init__(self, name, units, initial, members):
        self.name = name
        self.units = units
        self.initial = initial      # float or None
        self.members = members      # [(component, local name)]

    def __repr__(self):
        return 'Variable(%r, %r, %r)' % (self.name, self.units, self.initial)


class Residual(object):
    """An implicit equation `expr = 0`."""
    def __init__(self, component, expr):
        self.component = component
        self.expr = expr


class Model(object):
    def __init__(self):
        self.name = ''
        self.time = None
        self.variables = OrderedDict()   # canonical name -> Variable
        self.states = []                 # canonical names, document order
        self.parameters = []             # canonical names
        self.odes = OrderedDict()        # state -> expr
        self.assigns = OrderedDict()     # variable -> expr
        self.residuals = []              # [Residual]
        self.initial = {}                # state -> initial value
        self.defaults = {}               # parameter -> value


def _local(tag):
    return tag.split('}', 1)[1] if '}' in tag else tag


def parse_file(path):
    with open(path, 'rb') as f:
        return parse_string(f.read())


def source_sha256(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def parse_string(xml):
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as e:
        raise CellMLError('not well-formed XML: %s' % e)
    ns = root.tag[1:].split('}')[0] if root.tag.startswith('{') else ''
    if ns not in CELLML_NAMESPACES or _local(root.tag) != 'model':
        raise CellMLError('not a CellML 1.0/1.1 model (root element %s)' % root.tag)
    C = '{%s}' % ns

    for child in root:
        if _local(child.tag) == 'import':
            raise CellMLError('<import> is not supported yet (flatten the model first)')
        if _local(child.tag) == 'reaction':
            raise CellMLError('<reaction> is not supported')
    for comp in root.iter(C + 'import'):
        raise CellMLError('<import> is not supported yet (flatten the model first)')

    # ── variables ──
    keys = []            # (component, name) in document order
    units = {}
    init = {}
    public = {}
    parent = {}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    components = root.findall(C + 'component')
    for comp in components:
        cname = comp.get('name')
        for v in comp.findall(C + 'variable'):
            key = (cname, v.get('name'))
            if key in parent:
                raise CellMLError('duplicate variable %s in component %s' % (key[1], cname))
            keys.append(key)
            parent[key] = key
            units[key] = v.get('units')
            public[key] = v.get('public_interface') == 'out' or v.get('private_interface') == 'out'
            iv = v.get('initial_value')
            if iv is not None:
                try:
                    init[key] = float(iv)
                except ValueError:
                    raise CellMLError('initial_value of %s.%s is not a number: %r' % (key[0], key[1], iv))

    # ── connections ──
    for conn in root.findall(C + 'connection'):
        mc = conn.find(C + 'map_components')
        c1, c2 = mc.get('component_1'), mc.get('component_2')
        for mv in conn.findall(C + 'map_variables'):
            k1, k2 = (c1, mv.get('variable_1')), (c2, mv.get('variable_2'))
            for k in (k1, k2):
                if k not in parent:
                    raise CellMLError('connection refers to unknown variable %s.%s' % k)
            if units[k1] != units[k2]:
                raise CellMLError('units differ across connection: %s.%s is %r but %s.%s is %r '
                                  '(unit conversion is not supported)' % (k1 + (units[k1],) + k2 + (units[k2],)))
            r1, r2 = find(k1), find(k2)
            if r1 != r2:
                parent[r2] = r1

    # ── equations (variables still keyed by (component, name)) ──
    lhs_keys = set()
    raw = []   # (component, kind, target key | None, expr)
    for comp in components:
        cname = comp.get('name')
        for mathel in comp.findall(MATHML + 'math'):
            for eqn in mathel:
                if _local(eqn.tag) != 'apply' or len(eqn) != 3 or _local(eqn[0].tag) != 'eq':
                    raise CellMLError('component %s: top-level MathML must be <apply><eq/> lhs rhs</apply>' % cname)
                lhs, rhs = eqn[1], eqn[2]
                if _local(lhs.tag) == 'apply' and _local(lhs[0].tag) == 'diff':
                    state, bvar = _parse_diff(lhs, cname)
                    raw.append((cname, 'ode', state, (bvar, _expr(rhs, cname))))
                    lhs_keys.add(state)
                    continue
                if _local(lhs.tag) == 'ci':
                    raw.append((cname, 'assign', (cname, lhs.text.strip()), _expr(rhs, cname)))
                    lhs_keys.add((cname, lhs.text.strip()))
                    continue
                if _local(rhs.tag) == 'ci':    # `expr = v` is `v = expr`
                    raw.append((cname, 'assign', (cname, rhs.text.strip()), _expr(lhs, cname)))
                    lhs_keys.add((cname, rhs.text.strip()))
                    continue
                raw.append((cname, 'implicit', None, Op('minus', (_expr(lhs, cname), _expr(rhs, cname)))))

    for cname, kind, target, payload in raw:
        if target is not None and target not in parent:
            raise CellMLError('component %s: equation for undeclared variable %s' % (cname, target[1]))

    # ── canonical names ──
    classes = OrderedDict()
    for k in keys:
        classes.setdefault(find(k), []).append(k)
    canon = {}
    owner_of = {}
    for members in classes.values():
        # name after the member that owns the value, else the one the model assigns, else the provider
        owner = (next((m for m in members if m in init), None) or next((m for m in members if m in lhs_keys), None)
                 or next((m for m in members if public[m]), None) or members[0])
        name = '%s__%s' % owner
        owner_of[name] = owner
        for m in members:
            canon[m] = name

    model = Model()
    model.name = root.get('name') or ''

    def resolve(key):
        try:
            return canon[key]
        except KeyError:
            raise CellMLError('undeclared variable %s in component %s' % (key[1], key[0]))

    def rename(expr, cname):
        return map_vars(expr, lambda local: resolve((cname, local)))

    time_names = set()
    for cname, kind, target, payload in raw:
        if kind == 'ode':
            bvar, expr = payload
            time_names.add(resolve((cname, bvar)))
            name = resolve(target)
            if name in model.odes:
                raise CellMLError('state %s has more than one differential equation' % name)
            model.odes[name] = rename(expr, cname)
        elif kind == 'assign':
            name = resolve(target)
            if name in model.assigns:
                raise CellMLError('variable %s is assigned more than once' % name)
            model.assigns[name] = rename(payload, cname)
        else:
            model.residuals.append(Residual(cname, rename(payload, cname)))
    if len(time_names) > 1:
        raise CellMLError('differential equations use more than one variable of integration (time): %s'
                          % sorted(time_names))
    if not time_names:
        raise CellMLError('model has no differential equations, so no time variable')
    model.time = time_names.pop()
    for name in model.odes:
        if name in model.assigns:
            raise CellMLError('%s is both a state and an assigned variable' % name)

    for members in classes.values():
        name = canon[members[0]]
        inits = [init[m] for m in members if m in init]
        if len(set(inits)) > 1:
            raise CellMLError('variable %s has conflicting initial values %s' % (name, sorted(set(inits))))
        model.variables[name] = Variable(name, units[members[0]], inits[0] if inits else None, members)

    model.states = list(model.odes)
    for s in model.states:
        if model.variables[s].initial is None:
            raise CellMLError('state %s has no initial value' % s)
        model.initial[s] = model.variables[s].initial
    for name, var in model.variables.items():
        if name in model.odes or name in model.assigns or name == model.time or var.initial is None:
            continue
        model.parameters.append(name)
        model.defaults[name] = var.initial
    if model.variables[model.time].initial is not None:
        pass  # a start time in the file is ignored; the solver chooses t0
    return model


def _parse_diff(node, cname):
    parts = [c for c in node]
    bvar = [c for c in parts if _local(c.tag) == 'bvar']
    rest = [c for c in parts[1:] if _local(c.tag) != 'bvar']
    if len(bvar) != 1 or len(rest) != 1 or _local(rest[0].tag) != 'ci':
        raise CellMLError('component %s: malformed <diff/>' % cname)
    for d in bvar[0]:
        if _local(d.tag) == 'degree':
            raise CellMLError('component %s: higher-order derivatives are not supported' % cname)
    bv = bvar[0].find(MATHML + 'ci')
    if bv is None:
        raise CellMLError('component %s: <bvar> must contain a <ci>' % cname)
    return (cname, rest[0].text.strip()), bv.text.strip()


def _num(el, cname):
    typ = el.get('type', 'real')
    text = (el.text or '').strip()
    try:
        if typ == 'e-notation':
            sep = el.find(MATHML + 'sep')
            if sep is None:
                raise ValueError('missing <sep/>')
            return Num(float('%se%s' % (text, (sep.tail or '').strip())))
        if typ in ('real', 'integer'):
            return Num(float(text))
    except ValueError as e:
        raise CellMLError('component %s: bad <cn>%s</cn> (%s)' % (cname, text, e))
    raise CellMLError('component %s: <cn type="%s"> is not supported' % (cname, typ))


def _expr(el, cname):
    """MathML element -> expression tree with Var((component, local name))-style placeholders (names are local)."""
    tag = _local(el.tag)
    if tag == 'ci':
        return Var((el.text or '').strip())
    if tag == 'cn':
        return _num(el, cname)
    if tag in CONSTANTS:
        return Const(tag)
    if tag == 'piecewise':
        pieces, otherwise = [], None
        for part in el:
            ptag = _local(part.tag)
            if ptag == 'piece':
                if len(part) != 2:
                    raise CellMLError('component %s: <piece> needs a value and a condition' % cname)
                pieces.append((_expr(part[0], cname), _expr(part[1], cname)))
            elif ptag == 'otherwise':
                if len(part) != 1:
                    raise CellMLError('component %s: <otherwise> needs one expression' % cname)
                otherwise = _expr(part[0], cname)
            else:
                raise CellMLError('component %s: unsupported element <%s> inside <piecewise>' % (cname, ptag))
        return Piecewise(tuple(pieces), otherwise)
    if tag == 'apply':
        if len(el) == 0:
            raise CellMLError('component %s: empty <apply>' % cname)
        op = _local(el[0].tag)
        if op not in ARITY:
            raise CellMLError('unsupported MathML element <%s/> in component %s' % (op, cname))
        degree = None
        operands = []
        for a in list(el)[1:]:
            atag = _local(a.tag)
            if atag in ('degree', 'logbase'):
                if (op, atag) not in (('root', 'degree'), ('log', 'logbase')) or len(a) != 1:
                    raise CellMLError('component %s: unexpected <%s> in <%s/>' % (cname, atag, op))
                degree = _expr(a[0], cname)
            elif atag == 'bvar':
                raise CellMLError('component %s: <bvar> outside <diff/>' % cname)
            else:
                operands.append(_expr(a, cname))
        if op == 'root':
            operands.append(degree if degree is not None else Num(2.0))
        elif op == 'log':
            operands.append(degree if degree is not None else Num(10.0))
        lo, hi = ARITY[op]
        n = len(operands)
        if n < lo or (hi is not None and n > hi):
            raise CellMLError('component %s: <%s/> given %d operand(s)' % (cname, op, n))
        return Op(op, tuple(operands))
    raise CellMLError('unsupported MathML element <%s> in component %s' % (tag, cname))
