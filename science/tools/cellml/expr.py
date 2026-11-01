"""Expression tree for CellML MathML. Equations are kept as trees, never as strings."""
from collections import namedtuple

# A number. `value` is a float.
Num = namedtuple('Num', 'value')
# A canonical model variable (or, before name resolution, a (component, name) pair).
Var = namedtuple('Var', 'name')
# pi, exponentiale, true, false, infinity, notanumber
Const = namedtuple('Const', 'name')
# An operator application. `args` is a tuple of expressions.
#   root: (x, degree)      log: (x, base)      everything else: operands in order
Op = namedtuple('Op', 'op args')
# `pieces` is a tuple of (value, condition); `otherwise` is an expression or None.
Piecewise = namedtuple('Piecewise', 'pieces otherwise')

CONSTANTS = ('pi', 'exponentiale', 'true', 'false', 'infinity', 'notanumber')

# operator name -> (min arity, max arity or None); root and log always carry their second argument.
ARITY = {
    'plus': (1, None), 'minus': (1, 2), 'times': (1, None), 'divide': (2, 2), 'power': (2, 2),
    'root': (2, 2), 'exp': (1, 1), 'ln': (1, 1), 'log': (2, 2), 'abs': (1, 1), 'floor': (1, 1),
    'ceiling': (1, 1), 'min': (1, None), 'max': (1, None), 'rem': (2, 2),
    'sin': (1, 1), 'cos': (1, 1), 'tan': (1, 1), 'arcsin': (1, 1), 'arccos': (1, 1), 'arctan': (1, 1),
    'sinh': (1, 1), 'cosh': (1, 1), 'tanh': (1, 1),
    'eq': (2, 2), 'neq': (2, 2), 'lt': (2, 2), 'gt': (2, 2), 'leq': (2, 2), 'geq': (2, 2),
    'and': (2, None), 'or': (2, None), 'not': (1, 1), 'xor': (2, None),
}
OPERATORS = tuple(ARITY)
BOOLEAN_OPS = ('eq', 'neq', 'lt', 'gt', 'leq', 'geq', 'and', 'or', 'not', 'xor')


def children(e):
    if isinstance(e, Op):
        return list(e.args)
    if isinstance(e, Piecewise):
        out = []
        for value, cond in e.pieces:
            out += [value, cond]
        if e.otherwise is not None:
            out.append(e.otherwise)
        return out
    return []


def free_vars(e):
    """Set of variable names an expression reads."""
    if isinstance(e, Var):
        return {e.name}
    out = set()
    for c in children(e):
        out |= free_vars(c)
    return out


def map_vars(e, fn):
    """Rebuild a tree with every Var name passed through `fn`."""
    if isinstance(e, Var):
        return Var(fn(e.name))
    if isinstance(e, Op):
        return Op(e.op, tuple(map_vars(a, fn) for a in e.args))
    if isinstance(e, Piecewise):
        return Piecewise(tuple((map_vars(v, fn), map_vars(c, fn)) for v, c in e.pieces),
                         None if e.otherwise is None else map_vars(e.otherwise, fn))
    return e
