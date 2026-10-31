"""Google Health API client: OAuth token storage/refresh and paged GETs (stdlib only).

Credentials come from functions/.env; the refresh token lives outside the repo at
~/.config/daves-world/health_token.json.
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ENV_PATH = os.path.join(HERE, '..', '..', 'functions', '.env')
TOKEN_PATH = os.path.expanduser('~/.config/daves-world/health_token.json')

AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
API = 'https://health.googleapis.com/v4'
LOOPBACK_PORT = 8765
REDIRECT_URI = f'http://localhost:{LOOPBACK_PORT}'
SCOPES = [
    'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
    'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
]


def _env():
    out = {}
    for line in open(ENV_PATH):
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            out[k] = v.strip().strip('"\'')
    return out['GOOGLE_HEALTH_CLIENT_ID'], out['GOOGLE_HEALTH_CLIENT_SECRET']


def _post(url, data):
    req = urllib.request.Request(url, urllib.parse.urlencode(data).encode(), method='POST')
    try:
        with urllib.request.urlopen(req) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f'{url} -> {e.code}: {e.read().decode()[:400]}')


def auth_url():
    cid, _ = _env()
    q = urllib.parse.urlencode({
        'client_id': cid, 'redirect_uri': REDIRECT_URI, 'response_type': 'code',
        'scope': ' '.join(SCOPES), 'access_type': 'offline', 'prompt': 'consent',
    })
    return f'{AUTH_URL}?{q}'


def exchange_code(code):
    cid, secret = _env()
    tok = _post(TOKEN_URL, {
        'code': code, 'client_id': cid, 'client_secret': secret,
        'redirect_uri': REDIRECT_URI, 'grant_type': 'authorization_code',
    })
    if 'refresh_token' not in tok:
        raise SystemExit('No refresh token returned; re-run the sign-in (it uses prompt=consent).')
    os.makedirs(os.path.dirname(TOKEN_PATH), exist_ok=True)
    with open(os.open(TOKEN_PATH, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
        json.dump({'refresh_token': tok['refresh_token'], 'scope': tok.get('scope')}, f)
    return tok


def access_token():
    cid, secret = _env()
    refresh = json.load(open(TOKEN_PATH))['refresh_token']
    return _post(TOKEN_URL, {
        'refresh_token': refresh, 'client_id': cid, 'client_secret': secret, 'grant_type': 'refresh_token',
    })['access_token']


def get(path, params=None, token=None):
    token = token or access_token()
    url = f'{API}{path}' + ('?' + urllib.parse.urlencode(params) if params else '')
    req = urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f'GET {path} -> {e.code}: {e.read().decode()[:600]}')


def list_points(data_type, filter_expr, page_size=None, token=None, max_pages=1000):
    """Yield dataPoints across pages."""
    token = token or access_token()
    params = {'filter': filter_expr}
    if page_size:
        params['page_size'] = page_size
    for _ in range(max_pages):
        resp = get(f'/users/me/dataTypes/{data_type}/dataPoints', params, token)
        yield from resp.get('dataPoints', [])
        nxt = resp.get('nextPageToken')
        if not nxt:
            return
        params['page_token'] = nxt
