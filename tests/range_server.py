"""Tiny static server with byte-range support (python's built-in one has none)."""
import re, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
ROOT = Path(sys.argv[1])
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def do_GET(self):
        p = ROOT / self.path.lstrip("/")
        if not p.is_file():
            self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers(); return
        b = p.read_bytes(); code = 200
        if m := re.match(r"bytes=(\d+)-(\d*)", self.headers.get("Range", "")):
            b = b[int(m[1]): int(m[2]) + 1 if m[2] else None]; code = 206
        self.send_response(code); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *a): pass
ThreadingHTTPServer(("127.0.0.1", 8001), H).serve_forever()
