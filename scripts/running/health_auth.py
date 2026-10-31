"""One-time Google Health sign-in using a local loopback redirect.

  python health_auth.py

Opens the consent page, catches the redirect on http://localhost:8765, and stores
the refresh token. For a "Desktop app" OAuth client this works as is; a "Web
application" client needs http://localhost:8765 added to its redirect URIs.
"""
import http.server
import urllib.parse
import webbrowser

import health_client as h

result = {}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        result.update({k: v[0] for k, v in q.items()})
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.end_headers()
        self.wfile.write(b'Signed in. You can close this tab and return to the terminal.' if 'code' in q
                         else b'No code received: ' + str(result).encode())

    def log_message(self, *a):
        pass


server = http.server.HTTPServer(('127.0.0.1', h.LOOPBACK_PORT), Handler)
url = h.auth_url()
print('Opening the consent page. If it does not open, paste this into your browser:\n\n' + url + '\n')
webbrowser.open(url)
server.handle_request()  # one request: the redirect back
if 'code' not in result:
    raise SystemExit(f'Google returned: {result}')
tok = h.exchange_code(result['code'])
print('Granted scopes:', tok.get('scope'))
print('Identity check:', list(h.get('/users/me/identity', token=tok['access_token']).keys()))
