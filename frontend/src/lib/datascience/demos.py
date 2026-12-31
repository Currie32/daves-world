"""scikit-learn / scipy functions behind the Data Science demos.

Every public function takes one dict (decoded JSON) and returns something
JSON-able; `dispatch` is what the worker calls.
"""
import json
import numpy as np
from scipy import stats
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.tree import DecisionTreeClassifier

SIZE = 10.0   # every 2-D plot spans 0..SIZE on both axes
GRID = 80     # background decision maps are GRID x GRID, row 0 at the top


def _f(x):
    x = float(x)
    return x if np.isfinite(x) else None


def _pts(p):
    return np.array(p['points'], dtype=float).reshape(-1, 2)


def _grid():
    xs = (np.arange(GRID) + 0.5) / GRID * SIZE
    ys = SIZE - xs
    gx, gy = np.meshgrid(xs, ys)
    return np.c_[gx.ravel(), gy.ravel()]


# ---------- clustering ----------

def kmeans(p):
    X = _pts(p)
    if len(X) < 2:
        return {'steps': []}
    k = max(1, min(int(p['k']), len(X)))
    init = X[np.random.RandomState(int(p['seed'])).choice(len(X), k, replace=False)]
    labels = np.argmin(((X[:, None] - init[None]) ** 2).sum(-1), axis=1)
    steps = [{'centers': init.tolist(), 'labels': labels.tolist(),
              'inertia': _f(((X - init[labels]) ** 2).sum())}]
    for it in range(1, 25):
        km = KMeans(n_clusters=k, init=init, n_init=1, max_iter=it, tol=0,
                    algorithm='lloyd').fit(X)
        steps.append({'centers': km.cluster_centers_.tolist(),
                      'labels': km.labels_.tolist(), 'inertia': _f(km.inertia_)})
        if np.allclose(steps[-1]['centers'], steps[-2]['centers']):
            break
    return {'steps': steps}


def kmeans_elbow(p):
    X = _pts(p)
    return {'inertia': [_f(KMeans(n_clusters=k, n_init=2, random_state=0).fit(X).inertia_)
                        for k in range(1, min(8, len(X)) + 1)]}


# ---------- classification ----------

def _fit_ok(p):
    X = _pts(p)
    y = np.array(p['labels'], dtype=int)
    return X, y, len(X) > 0


def _splits(tree, x0, x1, y0, y1, node=0, depth=0, out=None):
    out = [] if out is None else out
    if tree.children_left[node] == -1:
        return out
    f, t = tree.feature[node], float(tree.threshold[node])
    if f == 0:
        out.append({'x1': t, 'y1': y0, 'x2': t, 'y2': y1, 'depth': depth})
        _splits(tree, x0, t, y0, y1, tree.children_left[node], depth + 1, out)
        _splits(tree, t, x1, y0, y1, tree.children_right[node], depth + 1, out)
    else:
        out.append({'x1': x0, 'y1': t, 'x2': x1, 'y2': t, 'depth': depth})
        _splits(tree, x0, x1, y0, t, tree.children_left[node], depth + 1, out)
        _splits(tree, x0, x1, t, y1, tree.children_right[node], depth + 1, out)
    return out


def tree(p):
    X, y, ok = _fit_ok(p)
    if not ok:
        return None
    depth = int(p['depth'])
    clf = DecisionTreeClassifier(max_depth=depth if depth > 0 else None,
                                 criterion=p['criterion'], random_state=0).fit(X, y)
    return {'labels': clf.predict(_grid()).tolist(),
            'splits': _splits(clf.tree_, 0, SIZE, 0, SIZE),
            'leaves': int(clf.get_n_leaves()), 'depth': int(clf.get_depth()),
            'accuracy': _f(clf.score(X, y))}


def knn(p):
    X, y, ok = _fit_ok(p)
    if not ok:
        return None
    clf = KNeighborsClassifier(n_neighbors=max(1, min(int(p['k']), len(X))),
                               weights=p['weights']).fit(X, y)
    g = _grid()
    proba = clf.predict_proba(g)
    return {'labels': clf.classes_[proba.argmax(1)].tolist(),
            'conf': proba.max(1).round(3).tolist(),
            'accuracy': _f(clf.score(X, y))}


# ---------- regression & dimensionality reduction ----------

def regression(p):
    X = _pts(p)
    if len(X) < 2:
        return None
    x, y = X[:, :1], X[:, 1]
    alpha = float(p['alpha'])
    model = make_pipeline(PolynomialFeatures(int(p['degree']), include_bias=False),
                          StandardScaler(),
                          Ridge(alpha=alpha) if alpha > 0 else LinearRegression()).fit(x, y)
    xs = np.linspace(0, SIZE, 160)
    r = np.corrcoef(x[:, 0], y)[0, 1] if len(X) > 2 and x.std() > 0 and y.std() > 0 else None
    return {'curve': np.c_[xs, model.predict(xs[:, None])].tolist(),
            'r2': _f(model.score(x, y)), 'r': None if r is None else _f(r),
            'rmse': _f(np.sqrt(np.mean((model.predict(x) - y) ** 2)))}


def pca(p):
    X = _pts(p)
    if len(X) < 3:
        return None
    m = PCA(n_components=2).fit(X)
    z = m.transform(X)
    z[:, 1] = 0
    return {'mean': m.mean_.tolist(), 'components': m.components_.tolist(),
            'sd': np.sqrt(m.explained_variance_).tolist(),
            'ratio': m.explained_variance_ratio_.tolist(),
            'projected': m.inverse_transform(z).tolist()}


# ---------- distributions & inference ----------

CONTINUOUS = {
    'normal': lambda a: stats.norm(a['mean'], a['sd']),
    't': lambda a: stats.t(a['df']),
    'uniform': lambda a: stats.uniform(a['low'], a['high'] - a['low']),
    'exponential': lambda a: stats.expon(scale=1 / a['rate']),
    'gamma': lambda a: stats.gamma(a['shape'], scale=a['scale']),
    'beta': lambda a: stats.beta(a['a'], a['b']),
}
DISCRETE = {
    'binomial': lambda a: stats.binom(int(a['n']), a['p']),
    'poisson': lambda a: stats.poisson(a['rate']),
    'geometric': lambda a: stats.geom(a['p']),
}


def distribution(p):
    discrete = p['name'] in DISCRETE
    d = (DISCRETE if discrete else CONTINUOUS)[p['name']](p['params'])
    lo, hi = d.ppf(0.0005), d.ppf(0.9995)
    lo, hi = _f(lo), _f(hi)
    lo = 0.0 if lo is None else lo
    hi = lo + 1 if hi is None else hi
    if p['name'] == 't':  # heavy tails would squash the picture
        lo, hi = max(lo, -8.0), min(hi, 8.0)
    if discrete:
        xs = np.arange(int(np.floor(lo)), int(np.ceil(hi)) + 1)
        ys = d.pmf(xs)
    else:
        pad = (hi - lo) * 0.05
        lo, hi = lo - pad, hi + pad
        xs = np.linspace(lo, hi, 300)
        ys = d.pdf(xs)
    return {'discrete': discrete, 'x': xs.tolist(), 'y': [_f(v) or 0 for v in ys],
            'cdf': d.cdf(xs).tolist(),
            'mean': _f(d.mean()), 'sd': _f(d.std())}


def beta_posterior(p):
    xs = np.linspace(0.001, 0.999, 200)
    out = {'x': xs.tolist()}
    for name, (a, b) in (('prior', (p['a0'], p['b0'])),
                         ('posterior', (p['a0'] + p['heads'], p['b0'] + p['tails']))):
        lo, hi = stats.beta.interval(0.95, a, b)
        out[name] = {'y': stats.beta.pdf(xs, a, b).tolist(), 'mean': _f(stats.beta.mean(a, b)),
                     'lo': _f(lo), 'hi': _f(hi)}
    return out


def confidence_intervals(p):
    n, m = int(p['n']), int(p['count'])
    mu, sigma = p['mu'], p['sigma']
    data = np.random.RandomState(int(p['seed'])).normal(mu, sigma, (m, n))
    mean, sd = data.mean(1), data.std(1, ddof=1)
    half = stats.t.ppf(0.5 + p['level'] / 2, n - 1) * sd / np.sqrt(n)
    return {'mean': mean.tolist(), 'lo': (mean - half).tolist(), 'hi': (mean + half).tolist(),
            'covers': ((mean - half <= mu) & (mu <= mean + half)).tolist()}


FUNCS = {f.__name__: f for f in (kmeans, kmeans_elbow, tree, knn, regression, pca,
                                 distribution, beta_posterior, confidence_intervals)}


def dispatch(fn, payload):
    return json.dumps(FUNCS[fn](json.loads(payload)))
