"""Tree -> Python expression string (used by the tests as an independent evaluator)."""
import math

from .expr import Const, Num, Op, Piecewise, Var

_FUNCS = {
    'exp': 'math.exp', 'ln': 'math.log', 'abs': 'abs', 'floor': 'math.floor', 'ceiling': 'math.ceil',
    'sin': 'math.sin', 'cos': 'math.cos', 'tan': 'math.tan', 'arcsin': 'math.asin', 'arccos': 'math.acos',
    'arctan': 'math.atan', 'sinh': 'math.sinh', 'cosh': 'math.cosh', 'tanh': 'math.tanh',
}
_CMP = {'eq': '==', 'neq': '!=', 'lt': '<', 'gt': '>', 'leq': '<=', 'geq': '>='}


def to_python(e):
    """Variables become identifiers; evaluate with `math` in scope."""
    if isinstance(e, Num):
        return repr(e.value)
    if isinstance(e, Var):
        return e.name
    if isinstance(e, Const):
        return {'pi': 'math.pi', 'exponentiale': 'math.e', 'true': 'True', 'false': 'False',
                'infinity': 'math.inf', 'notanumber': 'math.nan'}[e.name]
    if isinstance(e, Piecewise):
        out = 'math.nan' if e.otherwise is None else to_python(e.otherwise)
        for value, cond in reversed(e.pieces):
            out = '(%s if %s else %s)' % (to_python(value), to_python(cond), out)
        return out
    op, a = e.op, [to_python(x) for x in e.args]
    if op in ('plus', 'times', 'min', 'max') and len(a) == 1:
        return a[0]
    if op == 'plus':
        return '(' + ' + '.join(a) + ')'
    if op == 'times':
        return '(' + ' * '.join(a) + ')'
    if op == 'minus':
        return '(-%s)' % a[0] if len(a) == 1 else '(%s - %s)' % tuple(a)
    if op == 'divide':
        return '(%s / %s)' % tuple(a)
    if op == 'power':
        return '(%s ** %s)' % tuple(a)
    if op == 'root':
        return '(%s ** (1.0 / %s))' % tuple(a)
    if op == 'log':
        return '(math.log(%s) / math.log(%s))' % tuple(a)
    if op in ('min', 'max'):
        return '%s(%s)' % (op, ', '.join(a))
    if op == 'rem':
        return 'math.fmod(%s, %s)' % tuple(a)
    if op in _FUNCS:
        return '%s(%s)' % (_FUNCS[op], a[0])
    if op in _CMP:
        return '(%s %s %s)' % (a[0], _CMP[op], a[1])
    if op in ('and', 'or'):
        return '(' + (' %s ' % op).join(a) + ')'
    if op == 'not':
        return '(not %s)' % a[0]
    if op == 'xor':
        return '(' + ' != '.join('bool(%s)' % x for x in a) + ')' if len(a) == 2 else \
            '(sum(bool(x) for x in (%s,)) %% 2 == 1)' % ', '.join(a)
    raise ValueError(op)
