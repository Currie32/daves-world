"""Model + plan -> a self-contained Rust module implementing `solver::OdeSystem`."""
import hashlib
import json
import math
import os

from .analyze import plan_model
from .errors import CellMLError
from .expr import Const, Num, Op, Piecewise, Var, free_vars
from .model import parse_file

SCIENCE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# ─────────────────────────────── expressions ───────────────────────────────

_METHODS = {
    'exp': 'exp', 'ln': 'ln', 'abs': 'abs', 'floor': 'floor', 'ceiling': 'ceil',
    'sin': 'sin', 'cos': 'cos', 'tan': 'tan', 'arcsin': 'asin', 'arccos': 'acos', 'arctan': 'atan',
    'sinh': 'sinh', 'cosh': 'cosh', 'tanh': 'tanh',
}
_CMP = {'eq': '==', 'neq': '!=', 'lt': '<', 'gt': '>', 'leq': '<=', 'geq': '>='}
_CONSTS = {'pi': 'std::f64::consts::PI', 'exponentiale': 'std::f64::consts::E', 'true': 'true',
           'false': 'false', 'infinity': 'f64::INFINITY', 'notanumber': 'f64::NAN'}


def rust_float(v):
    """A Rust f64 literal with full precision (repr round-trips)."""
    if math.isnan(v):
        return 'f64::NAN'
    if math.isinf(v):
        return 'f64::INFINITY' if v > 0 else 'f64::NEG_INFINITY'
    r = repr(float(v))
    if '.' not in r and 'e' not in r and 'E' not in r:
        r += '.0'
    lit = r.lstrip('-') + '_f64'
    return '(-%s)' % lit if r.startswith('-') else lit


def _int_literal(e):
    """Integer value of a literal exponent such as 2 or -2, else None."""
    if isinstance(e, Num) and e.value == int(e.value) and abs(e.value) < 2 ** 31:
        return int(e.value)
    if isinstance(e, Op) and e.op == 'minus' and len(e.args) == 1:
        inner = _int_literal(e.args[0])
        return None if inner is None else -inner
    return None


def rust_expr(e):
    """Every result is a complete, parenthesised unit, safe as a method receiver."""
    if isinstance(e, Num):
        return rust_float(e.value)
    if isinstance(e, Var):
        return e.name
    if isinstance(e, Const):
        return _CONSTS[e.name]
    if isinstance(e, Piecewise):
        out = ''
        for value, cond in e.pieces:
            out += 'if %s { %s } else ' % (rust_expr(cond), rust_expr(value))
        out += '{ %s }' % ('f64::NAN' if e.otherwise is None else rust_expr(e.otherwise))
        return '(%s)' % out
    op, args = e.op, e.args
    a = [rust_expr(x) for x in args]
    if op in ('plus', 'times', 'min', 'max', 'and', 'or', 'xor') and len(a) == 1:
        return a[0]
    if op == 'plus':
        return '(%s)' % ' + '.join(a)
    if op == 'times':
        return '(%s)' % ' * '.join(a)
    if op == 'minus':
        return '(-%s)' % a[0] if len(a) == 1 else '(%s - %s)' % (a[0], a[1])
    if op == 'divide':
        return '(%s / %s)' % (a[0], a[1])
    if op == 'power':
        n = _int_literal(args[1])
        return '%s.powi(%d)' % (a[0], n) if n is not None else '%s.powf(%s)' % (a[0], a[1])
    if op == 'root':
        n = _int_literal(args[1])
        if n == 2:
            return '%s.sqrt()' % a[0]
        if n == 3:
            return '%s.cbrt()' % a[0]
        return '%s.powf((1.0_f64 / %s))' % (a[0], a[1])
    if op == 'log':
        n = _int_literal(args[1])
        if n == 10:
            return '%s.log10()' % a[0]
        if n == 2:
            return '%s.log2()' % a[0]
        return '(%s.ln() / %s.ln())' % (a[0], a[1])
    if op in ('min', 'max'):
        out = a[0]
        for x in a[1:]:
            out = '%s.%s(%s)' % (out, op, x)
        return out
    if op == 'rem':
        return '(%s %% %s)' % (a[0], a[1])
    if op in _METHODS:
        return '%s.%s()' % (a[0], _METHODS[op])
    if op in _CMP:
        return '(%s %s %s)' % (a[0], _CMP[op], a[1])
    if op == 'and':
        return '(%s)' % ' && '.join(a)
    if op == 'or':
        return '(%s)' % ' || '.join(a)
    if op == 'xor':
        return '(%s)' % ' ^ '.join(a)
    if op == 'not':
        return '(!%s)' % a[0]
    raise CellMLError('no Rust emitter for operator %s' % op)


# ──────────────────────────────── hints ────────────────────────────────

def load_hints(path):
    """Read `<model>.hints.json`: {"algebraic": {"<canonical name>": {"guess": x, "bracket": [lo, hi]}}}."""
    with open(path, 'rb') as f:
        raw = f.read()
    try:
        data = json.loads(raw.decode('utf-8'))
    except ValueError as e:
        raise CellMLError('%s: invalid JSON: %s' % (path, e))
    if not isinstance(data, dict) or set(data) - {'algebraic', 'comment'}:
        raise CellMLError('%s: top level may only contain "algebraic" (and "comment")' % path)
    hints = data.get('algebraic', {})
    for name, h in hints.items():
        extra = set(h) - {'guess', 'bracket', 'comment'}
        if extra:
            raise CellMLError('%s: hint for %s has unknown keys %s' % (path, name, sorted(extra)))
        if 'bracket' in h and (len(h['bracket']) != 2 or not h['bracket'][0] < h['bracket'][1]):
            raise CellMLError('%s: bracket for %s must be [lo, hi] with lo < hi' % (path, name))
    return hints, hashlib.sha256(raw).hexdigest()


# ────────────────────────────── module text ──────────────────────────────

def _str_array(name, values):
    items = ',\n'.join('    "%s"' % v for v in values)
    return 'pub const %s: [&str; %d] = [%s];\n' % (name, len(values), '\n%s,\n' % items if values else '')


def _f64_array(name, values):
    return 'pub const %s: [f64; %d] = [%s];\n' % (name, len(values), ', '.join(rust_float(v) for v in values))


def generate_rust(model, module_name, source_label, source_sha, hints=None, hints_label=None, hints_sha=None):
    hints = hints or {}
    plan = plan_model(model)
    solves = [s for s in plan.steps if s.kind == 'solve']
    for name in hints:
        if name not in [s.name for s in solves]:
            raise CellMLError('hint for %s, which is not solved numerically (solved: %s)'
                              % (name, [s.name for s in solves]))

    states, params, algebraic = model.states, model.parameters, plan.algebraic
    residuals = [r.expr for r in model.residuals]
    n, p, a = len(states), len(params), len(algebraic)
    units = lambda names: [model.variables[x].units or 'dimensionless' for x in names]

    used = set()
    for e in list(model.odes.values()) + list(model.assigns.values()) + residuals:
        used |= free_vars(e)

    o = []
    o.append('// @generated by tools/cellml_to_rust.py from %s\n' % source_label)
    o.append('// source sha256: %s\n' % source_sha)
    if hints_sha:
        o.append('// hints: %s (sha256 %s)\n' % (hints_label, hints_sha))
    o.append('// DO NOT EDIT. Regenerate with tools/generate_all.sh; the equations come from the CellML file.\n')
    o.append('//!\n//! `%s`: CellML model `%s` compiled to Rust.\n//!\n' % (module_name, model.name))
    o.append('//! %d states, %d parameters, %d computed (algebraic) variables. `Model::compute` returns every\n'
             '//! algebraic value; `OdeSystem::rhs` shares the same generated evaluation.\n' % (n, p, a))
    o.append('#![allow(clippy::all, unused_parens, non_snake_case, unused_variables)]\n\n')
    o.append('use solver::OdeSystem;\n\n')
    o.append('/// Name of the variable of integration.\npub const TIME_NAME: &str = "%s";\n' % model.time)
    o.append('pub const TIME_UNITS: &str = "%s";\n\n' % (model.variables[model.time].units or 'dimensionless'))
    o.append('/// Canonical names are `component__variable`; connected variables share the name of the component that owns them.\n')
    o.append(_str_array('STATE_NAMES', states))
    o.append(_str_array('STATE_UNITS', units(states)))
    o.append(_str_array('PARAMETER_NAMES', params))
    o.append(_str_array('PARAMETER_UNITS', units(params)))
    o.append('/// Every computed variable, assigned or implicit, in evaluation order.\n')
    o.append(_str_array('ALGEBRAIC_NAMES', algebraic))
    o.append(_str_array('ALGEBRAIC_UNITS', units(algebraic)))
    o.append('\n/// Parameter values from the CellML file (order of `PARAMETER_NAMES`).\n')
    o.append(_f64_array('DEFAULT_PARAMETERS', [model.defaults[x] for x in params]))
    o.append('\n/// Initial state from the CellML file (order of `STATE_NAMES`).\n')
    o.append('pub fn initial_state() -> [f64; %d] {\n    [%s]\n}\n\n' % (n, ', '.join(rust_float(model.initial[x]) for x in states)))
    o.append('pub struct Model {\n    pub parameters: [f64; %d],\n}\n\n' % p)
    o.append('impl Default for Model {\n    fn default() -> Self {\n        Self::new()\n    }\n}\n\n')
    o.append('impl Model {\n    pub fn new() -> Self {\n        Model { parameters: DEFAULT_PARAMETERS }\n    }\n\n')
    o.append('    pub fn parameter_index(name: &str) -> Option<usize> {\n        PARAMETER_NAMES.iter().position(|n| *n == name)\n    }\n\n')
    o.append('    /// All algebraic values (`ALGEBRAIC_NAMES` order) at time `t` and state `y`.\n'
             '    /// A failed implicit solve leaves NaN in that variable.\n')
    o.append('    pub fn compute(&self, t: f64, y: &[f64], out: &mut [f64; %d]) {\n' % a)
    o.append('        let mut dydt = [0.0_f64; %d];\n        self.evaluate(t, y, out, &mut dydt);\n    }\n\n' % n)

    # the shared evaluation
    o.append('    /// Returns false when an implicit equation could not be solved.\n')
    o.append('    fn evaluate(&self, t: f64, y: &[f64], out: &mut [f64; %d], dydt: &mut [f64; %d]) -> bool {\n' % (a, n))
    if solves:
        o.append('        let mut ok = true;\n')
    o.append('        let %s = t;\n' % model.time)
    for i, x in enumerate(params):
        if x in used:
            o.append('        let %s = self.parameters[%d];\n' % (x, i))
    for i, x in enumerate(states):
        if x in used:
            o.append('        let %s = y[%d];\n' % (x, i))
    for step in plan.steps:
        if step.kind == 'assign':
            o.append('        let %s = %s;\n' % (step.name, rust_expr(model.assigns[step.name])))
            continue
        h = hints.get(step.name, {})
        guess = h.get('guess', model.variables[step.name].initial or 0.0)
        bracket = 'Some((%s, %s))' % (rust_float(h['bracket'][0]), rust_float(h['bracket'][1])) if 'bracket' in h else 'None'
        o.append('        // implicit equation %d: solved numerically for %s\n' % (step.residual, step.name))
        o.append('        let %s = {\n' % step.name)
        o.append('            let residual = |%s: f64| -> f64 {\n' % step.name)
        for inner in step.inner:
            o.append('                let %s = %s;\n' % (inner, rust_expr(model.assigns[inner])))
        o.append('                %s\n            };\n' % rust_expr(residuals[step.residual]))
        o.append('            match solve_scalar(&residual, %s, %s) {\n' % (rust_float(guess), bracket))
        o.append('                Some(x) => x,\n                None => {\n                    ok = false;\n'
                 '                    f64::NAN\n                }\n            }\n        };\n')
    for i, x in enumerate(states):
        o.append('        dydt[%d] = %s;\n' % (i, rust_expr(model.odes[x])))
    for i, x in enumerate(algebraic):
        o.append('        out[%d] = %s;\n' % (i, x))
    o.append('        %s\n    }\n}\n\n' % ('ok' if solves else 'true'))

    o.append('impl OdeSystem for Model {\n    fn dim(&self) -> usize {\n        %d\n    }\n\n' % n)
    o.append('    /// A failed implicit solve (or any NaN) makes every derivative NaN, so the solver reports `NonFinite`.\n')
    o.append('    fn rhs(&self, t: f64, y: &[f64], dy: &mut [f64]) {\n')
    o.append('        let mut out = [0.0_f64; %d];\n        let mut d = [0.0_f64; %d];\n' % (a, n))
    o.append('        if self.evaluate(t, y, &mut out, &mut d) {\n            dy[..%d].copy_from_slice(&d);\n' % n)
    o.append('        } else {\n            for v in dy.iter_mut() {\n                *v = f64::NAN;\n            }\n        }\n    }\n}\n')
    if solves:
        o.append(SOLVER)
    return ''.join(o)


SOLVER = '''
/// Scalar root finder for implicit equations: damped Newton (central-difference derivative), then
/// bracketed bisection. Tolerance 1e-12 (absolute, scaled by 1 + |x|), at most 100 iterations.
/// Returns None on failure; never panics.
fn solve_scalar(f: &dyn Fn(f64) -> f64, guess: f64, bracket: Option<(f64, f64)>) -> Option<f64> {
    const TOL: f64 = 1e-12;
    const MAX_ITER: usize = 100;

    let mut x = guess;
    let mut fx = f(x);
    for _ in 0..MAX_ITER {
        if !fx.is_finite() {
            break;
        }
        if fx == 0.0 {
            return Some(x);
        }
        let h = 1e-6 * (1.0 + x.abs());
        let d = (f(x + h) - f(x - h)) / (2.0 * h);
        if !d.is_finite() || d == 0.0 {
            break;
        }
        let step = fx / d;
        if step.abs() <= TOL * (1.0 + x.abs()) {
            return Some(x - step);
        }
        let mut lambda = 1.0;
        let mut next = None;
        for _ in 0..30 {
            let xn = x - lambda * step;
            let fxn = f(xn);
            if fxn.is_finite() && fxn.abs() < fx.abs() {
                next = Some((xn, fxn));
                break;
            }
            lambda *= 0.5;
        }
        match next {
            Some((xn, fxn)) => {
                x = xn;
                fx = fxn;
            }
            None => break,
        }
    }

    // bisection on a bracket (the hint, else around the guess), widened until the sign changes
    let (mut lo, mut hi) = bracket.unwrap_or((guess - 1.0, guess + 1.0));
    let mut width = hi - lo;
    let (mut flo, mut fhi) = (f(lo), f(hi));
    for _ in 0..60 {
        if flo.is_finite() && fhi.is_finite() && ((flo <= 0.0 && fhi >= 0.0) || (flo >= 0.0 && fhi <= 0.0)) {
            break;
        }
        lo -= width;
        hi += width;
        width *= 2.0;
        flo = f(lo);
        fhi = f(hi);
    }
    if !(flo.is_finite() && fhi.is_finite() && ((flo <= 0.0 && fhi >= 0.0) || (flo >= 0.0 && fhi <= 0.0))) {
        return None;
    }
    for _ in 0..200 {
        let mid = 0.5 * (lo + hi);
        let fm = f(mid);
        if !fm.is_finite() {
            return None;
        }
        if fm == 0.0 || hi - lo <= TOL * (1.0 + mid.abs()) {
            return Some(mid);
        }
        if (fm <= 0.0) == (flo <= 0.0) {
            lo = mid;
            flo = fm;
        } else {
            hi = mid;
        }
    }
    None
}
'''


def generate_file(src, module_name, out, hints_path=None):
    """Compile the CellML file `src` to the Rust module `out`."""
    model = parse_file(src)
    with open(src, 'rb') as f:
        sha = hashlib.sha256(f.read()).hexdigest()
    if hints_path is None:
        guess = os.path.splitext(src)[0] + '.hints.json'
        hints_path = guess if os.path.exists(guess) else None
    hints, hints_sha = ({}, None) if hints_path is None else load_hints(hints_path)
    text = generate_rust(model, module_name, _label(src), sha, hints,
                         _label(hints_path) if hints_path else None, hints_sha)
    d = os.path.dirname(os.path.abspath(out))
    os.makedirs(d, exist_ok=True)
    with open(out, 'w', newline='\n') as f:
        f.write(text)
    return text


def _label(path):
    full = os.path.abspath(path)
    rel = os.path.relpath(full, SCIENCE_DIR)
    return rel if not rel.startswith('..') else path
