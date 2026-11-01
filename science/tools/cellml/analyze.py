"""Ordering and implicit-equation analysis.

`plan_model` turns a Model into an ordered list of steps:

    assign  name                name = expr           (explicit assignment)
    solve   name, residual, inner   residual = 0 solved numerically for `name`

Rules:
  * an assignment is ready when every variable it reads is known;
  * a residual is ready when, after replacing assigned variables by what they
    read, exactly one unknown remains. That unknown is solved for, and the
    assignments that depend on it (`inner`, in evaluation order) are evaluated
    inside the residual;
  * a residual with no unknown left, or residuals that must be solved together
    (coupled systems), are errors.
"""
from collections import OrderedDict, namedtuple

from .errors import CellMLError
from .expr import free_vars

Step = namedtuple('Step', 'kind name residual inner')
Step.__new__.__defaults__ = (None, ())
# `algebraic` lists every computed variable (assigned and implicit) in computation order.
Plan = namedtuple('Plan', 'steps algebraic')


def plan_model(model, hints=None):
    known = set(model.states) | set(model.parameters) | {model.time}
    assigns = model.assigns
    residuals = [r.expr for r in model.residuals]
    deps = {n: free_vars(e) for n, e in assigns.items()}

    def bases(name, stack=()):
        """Non-assigned variables an assignment reads, through other assignments."""
        out = set()
        for d in deps[name]:
            if d in assigns:
                if d not in stack and d != name:
                    out |= bases(d, stack + (name,))
            else:
                out.add(d)
        return out

    def base_vars(expr):
        out = set()
        for v in free_vars(expr):
            out |= bases(v) if v in assigns else {v}
        return out

    def assigned_in(expr):
        seen = []

        def visit(v):
            if v in assigns and v not in seen:
                seen.append(v)
                for d in sorted(deps[v]):
                    visit(d)
        for v in sorted(free_vars(expr)):
            visit(v)
        return seen

    pending_assign = OrderedDict(assigns)
    pending_res = list(range(len(residuals)))
    steps, algebraic = [], []

    while pending_assign or pending_res:
        progress = False
        for name in list(pending_assign):
            if deps[name] <= known:
                steps.append(Step('assign', name, None, ()))
                algebraic.append(name)
                known.add(name)
                del pending_assign[name]
                progress = True
        for k in list(pending_res):
            unknown = sorted(v for v in base_vars(residuals[k]) if v not in known)
            if not unknown:
                raise CellMLError('implicit equation %d (component %s) has no unknown left to solve for'
                                  % (k, model.residuals[k].component))
            if len(unknown) > 1:
                continue
            u = unknown[0]
            if u not in model.variables:
                raise CellMLError('unknown %s is not a model variable' % u)
            inner = [a for a in assigned_in(residuals[k]) if a not in known and u in bases(a)]
            ordered, placed = [], set()

            def place(a):
                if a in placed:
                    return
                placed.add(a)
                for d in sorted(deps[a]):
                    if d in inner:
                        place(d)
                ordered.append(a)
            for a in inner:
                place(a)
            steps.append(Step('solve', u, k, tuple(ordered)))
            algebraic.append(u)
            known.add(u)
            pending_res.remove(k)
            progress = True
        if not progress:
            if pending_assign:
                blocked = OrderedDict((n, sorted(d for d in deps[n] if d not in known)) for n in pending_assign)
                cyc = _find_cycle(blocked)
                lines = '; '.join('%s waits for %s' % (n, ', '.join(b)) for n, b in blocked.items())
                if cyc:
                    raise CellMLError('cyclic assignments: %s. Blocked: %s' % (' -> '.join(cyc + [cyc[0]]), lines))
                undefined = sorted(set(d for b in blocked.values() for d in b if d not in assigns))
                raise CellMLError('cannot order assignments; undefined variables %s. Blocked: %s' % (undefined, lines))
            raise CellMLError('implicit equations %s must be solved together with other unknowns '
                              '(coupled systems are not supported yet)' % pending_res)
    return Plan(steps, algebraic)


def _find_cycle(blocked):
    for start in blocked:
        path, index, node = [], {}, start
        while node in blocked and node not in index:
            index[node] = len(path)
            path.append(node)
            nxt = [d for d in blocked[node] if d in blocked]
            if not nxt:
                node = None
                break
            node = nxt[0]
        if node is not None and node in index:
            return path[index[node]:]
    return None
