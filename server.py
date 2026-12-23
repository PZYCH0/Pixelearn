#!/usr/bin/env python3
"""Pixelearn server: serves the app and links the teacher's phone to the projector.

    python3 server.py            # http://localhost:3000, phones on the same Wi-Fi/hotspot too

No internet is used. Python standard library only.

How the phone link works
- The projector page (this laptop only) asks /api/pair/new for a one-time pairing code and
  shows it as a QR code. The first phone that opens it gets a long-lived token; the code is
  then spent, so a student who photographs the QR later is refused.
- Phone -> projector: POST /api/send   (token)    -> pushed to the projector's event stream
- Projector -> phone: POST /api/send   (local)    -> pushed to every paired phone
- Both sides listen with Server-Sent Events on /api/events.
Paired phones are remembered in ~/.config/pixelearn/remote.json until "Forget phones".
"""
import hashlib
import json
import os
import posixpath
import queue
import secrets
import socket
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get('PIXELEARN_PORT', sys.argv[1] if len(sys.argv) > 1 else 3000))
CONFIG = os.path.join(os.path.expanduser('~'), '.config', 'pixelearn', 'remote.json')
PAIR_TTL = 10 * 60  # a pairing code works for 10 minutes, once

lock = threading.Lock()
listeners = {'display': set(), 'remote': set()}   # sets of queue.Queue
pairing = {'code': None, 'expires': 0}
deck = {'id': None, 'name': '', 'bytes': b''}   # the deck on the projector, shared with the paired phone (memory only)
DECK_MAX = 300 * 1024 * 1024

# Everything another device on the network may open: the phone page and what it loads.
# The rest of this folder (your lessons, the code, Git) is for this laptop only.
PHONE_FILES = {'/remote', '/remote.html', '/styles/remote.css', '/scripts/remote-app.js',
               '/scripts/pptx-reader.js', '/scripts/slide-render.js'}
PHONE_FOLDER = '/assets/'


def load_tokens():
    try:
        with open(CONFIG) as f:
            return set(json.load(f).get('tokens', []))
    except (OSError, ValueError):
        return set()


def save_tokens():
    os.makedirs(os.path.dirname(CONFIG), exist_ok=True)
    tmp = CONFIG + '.tmp'
    with open(tmp, 'w') as f:
        json.dump({'tokens': sorted(tokens)}, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, CONFIG)


tokens = load_tokens()


def lan_addresses():
    """IPv4 addresses a phone on the same network can reach, best guess first."""
    found = []
    try:  # the address used for the default route (no packet is sent)
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))
        found.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        out = subprocess.run(['ip', '-4', '-o', 'addr'], capture_output=True, text=True, timeout=2).stdout
        for line in out.splitlines():
            parts = line.split()
            name, addr = parts[1], parts[3].split('/')[0]
            if name == 'lo' or name.startswith(('docker', 'br-', 'virbr', 'veth')):
                continue
            if addr not in found:
                found.append(addr)
    except (OSError, subprocess.SubprocessError, IndexError):
        pass
    return [a for a in found if not a.startswith('127.')]


def broadcast(role, msg):
    data = json.dumps(msg)
    with lock:
        for q in list(listeners[role]):
            q.put(data)


def remote_count():
    with lock:
        return len(listeners['remote'])


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):  # quiet: only errors
        if args and str(args[1] if len(args) > 1 else '').startswith(('4', '5')):
            super().log_message(fmt, *args)

    def end_headers(self):
        # always fresh files: a stale script after an update would be confusing in class
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    # ---------------------------------------------------------------- helpers

    def local(self):
        return self.client_address[0] in ('127.0.0.1', '::1', '::ffff:127.0.0.1')

    def query(self):
        return {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}

    def token_ok(self, q):
        t = q.get('t') or self.headers.get('X-Pixelearn-Token', '')
        return bool(t) and t in tokens

    def json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > 64 * 1024:
            return None
        try:
            return json.loads(self.rfile.read(n) or b'{}')
        except ValueError:
            return None

    # ---------------------------------------------------------------- routes

    def allowed(self, path):
        if self.local():
            return True
        clean = posixpath.normpath(unquote(path))
        if clean in PHONE_FILES:
            return True
        return clean.startswith(PHONE_FOLDER) and os.path.isfile(self.translate_path(path))

    def do_HEAD(self):
        path = urlparse(self.path).path
        if not self.allowed(path):
            return self.send_error(404)
        if path == '/remote':
            self.path = '/remote.html'
        return super().do_HEAD()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/events':
            return self.events()
        if path == '/api/info':
            if not self.local():
                return self.json({'error': 'forbidden'}, 403)
            return self.json({'port': PORT, 'addresses': lan_addresses(), 'phones': len(tokens), 'connected': remote_count()})
        if path == '/api/deck':
            if not self.token_ok(self.query()):
                return self.json({'error': 'not paired'}, 401)
            if not deck['id']:
                return self.json({'error': 'no deck'}, 404)
            self.send_response(200)
            self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
            self.send_header('Content-Length', str(len(deck['bytes'])))
            self.send_header('X-Deck-Id', deck['id'])
            self.end_headers()
            self.wfile.write(deck['bytes'])
            return
        if not self.allowed(path):
            return self.send_error(404)
        if path == '/remote':
            self.path = '/remote.html'
        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        q = self.query()
        if path == '/api/pair/new':  # projector asks for a fresh one-time code
            if not self.local():
                return self.json({'error': 'forbidden'}, 403)
            with lock:
                pairing['code'] = secrets.token_urlsafe(9)
                pairing['expires'] = time.time() + PAIR_TTL
            return self.json({'code': pairing['code'], 'addresses': lan_addresses(), 'port': PORT})
        if path == '/api/pair/forget':
            if not self.local():
                return self.json({'error': 'forbidden'}, 403)
            tokens.clear()
            save_tokens()
            broadcast('remote', {'type': 'forgotten'})
            return self.json({'ok': True})
        if path == '/api/deck':  # the projector shares the deck it opened
            if not self.local():
                return self.json({'error': 'forbidden'}, 403)
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0 or n > DECK_MAX:
                return self.json({'error': 'bad size'}, 400)
            data = self.rfile.read(n)
            deck.update(id=hashlib.sha1(data).hexdigest()[:16], bytes=data, name=self.headers.get('X-Deck-Name', '')[:200])
            return self.json({'id': deck['id']})
        if path == '/api/pair':  # the phone trades the code for a token
            data = self.body() or {}
            with lock:
                good = pairing['code'] and secrets.compare_digest(str(data.get('code', '')), pairing['code']) and time.time() < pairing['expires']
                if good:
                    pairing['code'] = None  # spent: nobody else can use it
            if not good:
                return self.json({'error': 'This code was already used or has expired. Show a new QR code on the projector.'}, 403)
            t = secrets.token_urlsafe(24)
            tokens.add(t)
            save_tokens()
            broadcast('display', {'type': 'paired'})
            return self.json({'token': t})
        if path == '/api/send':
            data = self.body()
            if data is None:
                return self.json({'error': 'bad request'}, 400)
            if self.local() and q.get('from') == 'display':
                broadcast('remote', data)
                return self.json({'ok': True})
            if not self.token_ok(q):
                return self.json({'error': 'not paired'}, 401)
            broadcast('display', data)
            return self.json({'ok': True})
        self.json({'error': 'not found'}, 404)

    def events(self):
        q = self.query()
        role = q.get('role')
        if role == 'display':
            if not self.local():
                return self.json({'error': 'forbidden'}, 403)
        elif role == 'remote':
            if not self.token_ok(q):
                return self.json({'error': 'not paired'}, 401)
        else:
            return self.json({'error': 'bad role'}, 400)
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Connection', 'keep-alive')
        self.end_headers()
        mine = queue.Queue()
        with lock:
            listeners[role].add(mine)
        if role == 'remote':
            broadcast('display', {'type': 'hello'})  # the projector answers with its state
        broadcast('display', {'type': 'remotes', 'count': remote_count()})
        try:
            self.wfile.write(b'retry: 1500\n\n')
            self.wfile.flush()
            while True:
                try:
                    data = mine.get(timeout=15)
                    self.wfile.write(('data: ' + data + '\n\n').encode())
                except queue.Empty:
                    self.wfile.write(b': ping\n\n')
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with lock:
                listeners[role].discard(mine)
            broadcast('display', {'type': 'remotes', 'count': remote_count()})


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == '__main__':
    httpd = Server(('0.0.0.0', PORT), Handler)
    addrs = lan_addresses()
    print(f'Pixelearn is running: http://localhost:{PORT}')
    for a in addrs:
        print(f'  on this network:    http://{a}:{PORT}')
    print('Press Ctrl+C to stop.')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
