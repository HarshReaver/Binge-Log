"""A stand-in for the few GitHub API calls the admin page makes, for testing on this PC.

It applies commits to a folder instead of a repository, so the real repo is never touched.
  1. Copy the site to a scratch folder (the "repo").
  2. python tools/mock_github.py --root <scratch folder> --port 8771
  3. Serve the scratch folder:  python -m http.server 8772 --directory <scratch folder>
  4. Open http://127.0.0.1:8772/admin/?api=http://127.0.0.1:8771 and connect with the token "test-token".
--conflict-once makes the first save fail as if another device had saved first, to test the retry.
Only for local tests: the admin page honours ?api= on localhost only.
"""
import argparse, base64, hashlib, json, os, re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = 'test-token'
blobs, trees, commits = {}, {}, {}
state = {'head': 'c0', 'conflict': False}
commits['c0'] = {'tree': 't0', 'parents': [], 'message': 'start'}


def sha(b):
    return hashlib.sha1(b).hexdigest()


class H(BaseHTTPRequestHandler):
    def _send(self, code, obj=None):
        body = b'' if obj is None else json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, X-GitHub-Api-Version')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send(204)

    def _auth(self):
        if self.headers.get('Authorization') != 'Bearer ' + TOKEN:
            self._send(401, {'message': 'Bad credentials'})
            return False
        return True

    def _body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n) or b'{}')

    def do_GET(self):
        if not self._auth():
            return
        p = self.path.split('?')[0]
        if p == '/user':
            return self._send(200, {'login': 'HarshReaver'})
        m = re.match(r'^/repos/([^/]+)/([^/]+)(/.*)?$', p)
        if not m:
            return self._send(404, {'message': 'Not Found'})
        rest = m.group(3) or ''
        if rest == '':
            return self._send(200, {'full_name': f'{m.group(1)}/{m.group(2)}', 'default_branch': 'main', 'permissions': {'push': True}})
        if rest.startswith('/contents/'):
            f = os.path.join(ROOT, *rest[len('/contents/'):].split('/'))
            if not os.path.isfile(f):
                return self._send(404, {'message': 'Not Found'})
            raw = open(f, 'rb').read()
            return self._send(200, {'type': 'file', 'encoding': 'base64', 'content': base64.encodebytes(raw).decode(), 'sha': sha(raw)})
        if rest == '/git/ref/heads/main':
            return self._send(200, {'object': {'sha': state['head']}})
        mm = re.match(r'^/git/commits/(\w+)$', rest)
        if mm and mm.group(1) in commits:
            return self._send(200, {'sha': mm.group(1), 'tree': {'sha': commits[mm.group(1)]['tree']}})
        mm = re.match(r'^/git/blobs/(\w+)$', rest)
        if mm and mm.group(1) in blobs:
            return self._send(200, {'content': base64.b64encode(blobs[mm.group(1)]).decode(), 'encoding': 'base64'})
        return self._send(404, {'message': 'Not Found'})

    def do_POST(self):
        if not self._auth():
            return
        rest = re.sub(r'^/repos/[^/]+/[^/]+', '', self.path.split('?')[0])
        b = self._body()
        if rest == '/git/blobs':
            raw = base64.b64decode(b['content']) if b.get('encoding') == 'base64' else b['content'].encode()
            k = sha(raw)
            blobs[k] = raw
            return self._send(201, {'sha': k})
        if rest == '/git/trees':
            k = sha(json.dumps(b, sort_keys=True).encode())
            trees[k] = b
            return self._send(201, {'sha': k})
        if rest == '/git/commits':
            k = sha(json.dumps(b, sort_keys=True).encode() + os.urandom(4))
            commits[k] = b
            return self._send(201, {'sha': k})
        return self._send(404, {'message': 'Not Found'})

    def do_PATCH(self):
        if not self._auth():
            return
        rest = re.sub(r'^/repos/[^/]+/[^/]+', '', self.path.split('?')[0])
        if rest != '/git/refs/heads/main':
            return self._send(404, {'message': 'Not Found'})
        new = self._body()['sha']
        c = commits.get(new)
        if state['conflict']:  # pretend another device saved first
            state['conflict'] = False
            other = 'x' + sha(os.urandom(8))[:12]
            commits[other] = {'tree': commits[state['head']]['tree'], 'parents': [state['head']], 'message': 'other device'}
            state['head'] = other
            print('  simulated a save from another device; this one must retry', flush=True)
        if not c or c['parents'][:1] != [state['head']]:
            return self._send(422, {'message': 'Update is not a fast forward'})
        for e in trees[c['tree']]['tree']:
            f = os.path.join(ROOT, *e['path'].split('/'))
            if 'content' in e:
                os.makedirs(os.path.dirname(f), exist_ok=True)
                open(f, 'w', encoding='utf-8', newline='\n').write(e['content'])
            elif e.get('sha') is None:
                if os.path.exists(f):
                    os.remove(f)
            else:
                os.makedirs(os.path.dirname(f), exist_ok=True)
                open(f, 'wb').write(blobs[e['sha']])
        state['head'] = new
        print(f"  commit {new[:7]}: {c['message']} ({len(trees[c['tree']]['tree'])} files)", flush=True)
        return self._send(200, {'object': {'sha': new}})

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    ap.add_argument('--port', type=int, default=8771)
    ap.add_argument('--conflict-once', action='store_true')
    a = ap.parse_args()
    import sys
    sys.stdout.reconfigure(encoding='utf-8')  # titles such as Pokémon in the commit log
    ROOT = os.path.abspath(a.root)
    state['conflict'] = a.conflict_once
    print(f'mock GitHub API on http://127.0.0.1:{a.port} for {ROOT}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', a.port), H).serve_forever()
