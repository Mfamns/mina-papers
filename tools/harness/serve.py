import http.server, os, re, socketserver, sys
os.chdir('/downloads/mina-papers')
class H(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path): return super().send_head()
        if not os.path.exists(path):
            self.send_error(404); return None
        rng = self.headers.get('Range')
        f = open(path, 'rb')
        size = os.fstat(f.fileno()).st_size
        ctype = self.guess_type(path)
        if rng:
            m = re.match(r'bytes=(\d*)-(\d*)', rng)
            start = int(m.group(1) or 0); end = int(m.group(2) or size - 1)
            end = min(end, size - 1)
            self.send_response(206)
            self.send_header('Content-Type', ctype)
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Range', 'bytes %d-%d/%d' % (start, end, size))
            self.send_header('Content-Length', str(end - start + 1))
            self.end_headers()
            f.seek(start)
            return _Limited(f, end - start + 1)
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(size))
        self.end_headers()
        return f
class _Limited:
    def __init__(self, f, n): self.f=f; self.n=n
    def read(self, k=65536):
        if self.n <= 0: return b''
        d = self.f.read(min(k, self.n)); self.n -= len(d); return d
    def close(self): self.f.close()
    def __getattr__(self, a): return getattr(self.f, a)
socketserver.TCPServer.allow_reuse_address = True
http.server.ThreadingHTTPServer(('127.0.0.1', 8099), H).serve_forever()
