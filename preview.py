"""Preview the portfolio on this computer. Close the terminal to stop.

Hosted mode (python preview.py --serve) runs the same site and studio editor on a
web host. It reads these settings from the environment:
  PORT                 port to listen on (set by the host)
  PUBLIC_HOST          the site's public host name, e.g. dragana.onrender.com
                       (RENDER_EXTERNAL_HOSTNAME is used when this is not set)
  ADMIN_PASSWORD_HASH  scrypt hash from  python preview.py --set-password  (.env)
  DATA_DIR             folder on a persistent disk for content.json
  NOINDEX=1            ask search engines not to index the site
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import json
import os
from tempfile import NamedTemporaryFile
import webbrowser
import threading
from urllib.request import urlopen
import hashlib
import hmac
import secrets
import time
from getpass import getpass

ROOT = Path(__file__).resolve().parent / "dist"
HOSTED = '--serve' in sys.argv
PORT = (int(os.environ.get('PORT', '10000')) if HOSTED else
        int(sys.argv[sys.argv.index('--port')+1]) if '--port' in sys.argv else 4173)
URL = f"http://localhost:{PORT}/"
WRITE_LOCK = threading.Lock()
# Host header -> the origin that the site's own pages send with their requests.
ORIGINS = {f'localhost:{PORT}': f'http://localhost:{PORT}', f'127.0.0.1:{PORT}': f'http://127.0.0.1:{PORT}'}
PUBLIC_HOST = (os.environ.get('PUBLIC_HOST') or os.environ.get('RENDER_EXTERNAL_HOSTNAME') or '').strip().lower()
if HOSTED:   # on a web host the editor only answers on its public https address
    ORIGINS = {PUBLIC_HOST: 'https://' + PUBLIC_HOST} if PUBLIC_HOST else {}
HOSTS = set(ORIGINS)
DATA = Path(os.environ['DATA_DIR']) if os.environ.get('DATA_DIR') else ROOT
CONTENT = DATA / 'content.json'
NOINDEX = os.environ.get('NOINDEX') == '1'

# ---- Studio editor login -------------------------------------------------
# The password is never stored. .env (next to this file, outside the served
# dist folder) holds a salted scrypt hash, created with:
#     python preview.py --set-password
ENV_FILE = Path(__file__).resolve().parent / '.env'
SCRYPT = dict(n=2**15, r=8, p=1, maxmem=64 * 1024**2, dklen=32)
SESSION_HOURS = 8
MAX_FAILURES, FAILURE_WINDOW = 5, 15 * 60   # 5 wrong tries per 15 minutes
SESSIONS = {}                                # token -> expiry time
FAILURES = []                                # times of recent wrong tries
AUTH_LOCK = threading.Lock()

def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode('utf-8'), salt=salt, **SCRYPT)
    return f"scrypt${SCRYPT['n']}${SCRYPT['r']}${SCRYPT['p']}${salt.hex()}${digest.hex()}"

def read_env():
    values = {}
    if ENV_FILE.is_file():
        for line in ENV_FILE.read_text(encoding='utf-8').splitlines():
            key, sep, value = line.strip().partition('=')
            if sep and not key.startswith('#'):
                values[key.strip()] = value.strip().strip('"\'')
    return values

def password_hash():
    return os.environ.get('ADMIN_PASSWORD_HASH') or read_env().get('ADMIN_PASSWORD_HASH', '')

def check_password(password):
    stored = password_hash()
    try:
        kind, n, r, p, salt, expected = stored.split('$')
        if kind != 'scrypt':
            return False
        digest = hashlib.scrypt(password.encode('utf-8'), salt=bytes.fromhex(salt), n=int(n), r=int(r),
                                p=int(p), maxmem=SCRYPT['maxmem'], dklen=len(expected) // 2)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest.hex(), expected)

def set_password():
    password = getpass('New studio editor password: ')
    if len(password) < 8:
        sys.exit('Use at least 8 characters.')
    if getpass('Type it again: ') != password:
        sys.exit('The passwords did not match. Nothing was changed.')
    lines = [l for l in (ENV_FILE.read_text(encoding='utf-8').splitlines() if ENV_FILE.is_file() else [])
             if not l.startswith('ADMIN_PASSWORD_HASH=')]
    lines.append('ADMIN_PASSWORD_HASH=' + hash_password(password))
    ENV_FILE.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print(f'Password saved (as a scrypt hash) in {ENV_FILE}. It works from the next login.')

class Portfolio(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if args and str(args[0]).isdigit() and int(args[0]) >= 400:
            super().log_message(fmt, *args)

    def same_site(self):
        """Requests that change things must come from this site's own pages."""
        host = (self.headers.get('Host') or '').lower()
        return (host in ORIGINS and self.headers.get('Origin') == ORIGINS[host]
                and self.headers.get('X-Portfolio-Editor') == 'local')

    def secure(self):
        return ORIGINS.get((self.headers.get('Host') or '').lower(), '').startswith('https:')

    def cookie(self, value, age):
        return (f'dc_session={value}; HttpOnly; SameSite=Strict; Path=/; Max-Age={age}'
                + ('; Secure' if self.secure() else ''))

    def session_token(self):
        for part in self.headers.get('Cookie', '').split(';'):
            name, _, value = part.strip().partition('=')
            if name == 'dc_session':
                return value
        return ''

    def logged_in(self):
        token = self.session_token()
        with AUTH_LOCK:
            expiry = SESSIONS.get(token)
            if expiry and expiry > time.time():
                return True
            SESSIONS.pop(token, None)
        return False

    def reply(self, code, cookie=None, retry=None):
        self.send_response(code)
        if cookie is not None:
            self.send_header('Set-Cookie', cookie)
        if retry:
            self.send_header('Retry-After', str(retry))
        self.send_header('Content-Length', '0')
        self.end_headers()

    def login(self):
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length < 4096:
                return self.reply(400)
            password = json.loads(self.rfile.read(length).decode('utf-8')).get('password', '')
            if not isinstance(password, str):
                return self.reply(400)
        except (ValueError, AttributeError):
            return self.reply(400)
        now = time.time()
        with AUTH_LOCK:
            FAILURES[:] = [t for t in FAILURES if t > now - FAILURE_WINDOW]
            if len(FAILURES) >= MAX_FAILURES:
                return self.reply(429, retry=int(FAILURES[0] + FAILURE_WINDOW - now) + 1)
        if not check_password(password):
            with AUTH_LOCK:
                FAILURES.append(time.time())
            return self.reply(401)
        token = secrets.token_urlsafe(32)
        with AUTH_LOCK:
            FAILURES.clear()
            SESSIONS[token] = now + SESSION_HOURS * 3600
        self.reply(204, self.cookie(token, SESSION_HOURS * 3600))

    def do_GET(self):
        if HOSTED and self.headers.get('X-Forwarded-Proto') == 'http' and PUBLIC_HOST:
            self.send_response(301)
            self.send_header('Location', 'https://' + PUBLIC_HOST + self.path)
            self.send_header('Content-Length', '0')
            return self.end_headers()
        if self.path == '/api/session':
            return self.reply(204 if self.logged_in() else 401)
        if self.path.split('?')[0] == '/content.json' and DATA != ROOT:
            body = CONTENT.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        if self.path == '/favicon.ico':
            self.path = '/mark.svg'
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-cache')
        if NOINDEX:
            self.send_header('X-Robots-Tag','noindex, nofollow')
        if self.secure():
            self.send_header('Strict-Transport-Security','max-age=31536000')
        if self.path.split('?')[0] == '/content.json' and (self.headers.get('Host') or '').lower() in HOSTS:
            self.send_header('X-Portfolio-Editor','local')
        super().end_headers()

    def do_POST(self):
        if not self.same_site() or self.headers.get_content_type() != 'application/json':
            return self.send_error(403)
        if self.path == '/api/login':
            return self.login()
        if self.path == '/api/logout':
            with AUTH_LOCK:
                SESSIONS.pop(self.session_token(), None)
            return self.reply(204, self.cookie('', 0))
        if self.path != '/content.json':
            return self.send_error(404)
        if not self.logged_in():
            return self.send_error(401)
        target = CONTENT
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length < 50 * 1024**2:
                return self.send_error(413)
            doc = json.loads(self.rfile.read(length).decode('utf-8'))
            if not (isinstance(doc, dict) and doc.get('format') == 'dragana-portfolio-v1'
                    and isinstance(doc.get('news'), list) and isinstance(doc.get('edits'), dict)
                    and isinstance(doc.get('profile'), dict) and isinstance(doc.get('revision'), int)):
                return self.send_error(400)
            with WRITE_LOCK:
                current = target.read_bytes()
                if self.headers.get('If-Match') != str(json.loads(current)['revision']):
                    return self.send_error(409)
                if doc['revision'] <= int(self.headers['If-Match']):
                    return self.send_error(409)
                with NamedTemporaryFile(dir=DATA if DATA != ROOT else ROOT.parent, delete=False) as new:
                    new.write(json.dumps(doc, ensure_ascii=False, indent=2).encode('utf-8'))
                ((DATA if DATA != ROOT else ROOT.parent) / 'content.previous.json').write_bytes(current)
                os.replace(new.name, target)
        except (ValueError, TypeError):
            return self.send_error(400)
        except OSError:
            return self.send_error(500)
        self.send_response(204)
        self.end_headers()

if __name__ == '__main__':
    if '--set-password' in sys.argv:
        set_password()
        sys.exit(0)
    if not (ROOT / 'index.html').is_file():
        raise FileNotFoundError(ROOT / 'index.html')
    if HOSTED:
        if DATA != ROOT and not CONTENT.is_file():
            DATA.mkdir(parents=True, exist_ok=True)
            CONTENT.write_bytes((ROOT / 'content.json').read_bytes())
        print(f"Dragana Crnjak  |  serving on port {PORT} for {PUBLIC_HOST or '(no PUBLIC_HOST set: editor off)'}", flush=True)
        print(f"Content file: {CONTENT}", flush=True)
        if not password_hash():
            print('ADMIN_PASSWORD_HASH is not set: the studio editor cannot log in.', flush=True)
        with ThreadingHTTPServer(('0.0.0.0', PORT), partial(Portfolio, directory=str(ROOT))) as server:
            server.serve_forever()
        sys.exit(0)
    checking = '--check' in sys.argv
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), partial(Portfolio, directory=str(ROOT)))
    except OSError:
        with urlopen(URL,timeout=3) as check:
            if b'Dragana Crnjak' not in check.read(2048):
                raise RuntimeError('Port 4173 is already being used by another program.')
        if not checking:
            webbrowser.open(URL)
        sys.exit(0)
    with server:
        print(f"Dragana Crnjak  |  {URL}",flush=True)
        if not password_hash():
            print('Studio editor login is off: run  python preview.py --set-password  to choose a password.', flush=True)
        if checking:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:
                for item in ROOT.rglob('*'):
                    if item.is_file():
                        addr = URL if item.name == 'index.html' else URL.replace('localhost','127.0.0.1') + item.relative_to(ROOT).as_posix()
                        with urlopen(addr, timeout=4) as response:
                            assert response.status == 200 and response.read() == item.read_bytes(), addr
                print("Verified all assets and the homepage over HTTP.")
            finally:
                server.shutdown()
        else:
            print('Keep this window open while viewing. Press Ctrl+C to stop.')
            if '--no-open' not in sys.argv:
                threading.Timer(.4,webbrowser.open,args=(URL,)).start()
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass

