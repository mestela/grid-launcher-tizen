#!/usr/bin/env python3
"""
Zero-dependency random photo server for Synology NAS -> Grid Launcher screensaver.
Recursively indexes /volume1/photo (skipping @eaDir, #recycle, hidden dirs),
re-scans every 30 minutes, and serves random photos on port 8787.

Run on Synology (DSM Task Scheduler -> Triggered Task -> Boot-up, or via SSH):
    python3 /volume1/photo/nas_photo_server.py
Environment overrides:
    PHOTO_DIR=/volume1/photo   PORT=8787   PREFER_THUMBS=1
"""
import json
import mimetypes
import os
import random
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PHOTO_DIR = os.environ.get("PHOTO_DIR", "/volume1/photo")
PORT = int(os.environ.get("PORT", "8787"))
PREFER_THUMBS = os.environ.get("PREFER_THUMBS", "1") != "0"
RESCAN_SECS = 1800
VALID_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
SKIP_DIRS = {"@eaDir", "#recycle", ".Trashes", ".Spotlight-V100"}

lock = threading.Lock()
photo_list = []
last_scan = 0.0
scanning = False


def resolve_fast_path(orig_path):
    """Prefer Synology's pre-oriented XL thumbnail if present and reasonably large."""
    if not PREFER_THUMBS:
        return orig_path
    parent, fname = os.path.split(orig_path)
    ea_dir = os.path.join(parent, "@eaDir", fname)
    for thumb in ("SYNOPHOTO_THUMB_XL.jpg", "SYNOPHOTO_THUMB_B.jpg"):
        cand = os.path.join(ea_dir, thumb)
        try:
            if os.path.isfile(cand) and os.path.getsize(cand) > 25000:
                return cand
        except OSError:
            pass
    return orig_path


def scan_photos():
    global photo_list, last_scan, scanning
    with lock:
        if scanning:
            return
        scanning = True
    found = []
    try:
        for root, dirs, files in os.walk(PHOTO_DIR):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")]
            for fn in files:
                if fn.startswith("."):
                    continue
                ext = os.path.splitext(fn)[1].lower()
                if ext in VALID_EXTS:
                    found.append(os.path.join(root, fn))
    except Exception as exc:
        print(f"Scan error: {exc}", flush=True)
    with lock:
        photo_list = found
        last_scan = time.time()
        scanning = False
    print(f"Indexed {len(found)} photos from {PHOTO_DIR}", flush=True)


def rescan_loop():
    while True:
        scan_photos()
        time.sleep(RESCAN_SECS)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # keep logs quiet

    def send_cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_cors()
        self.end_headers()

    def send_json(self, obj, code=200):
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/status" or path == "/":
            with lock:
                n = len(photo_list)
                sc = scanning
            self.send_json({"ok": True, "count": n, "scanning": sc, "root": PHOTO_DIR})
            return

        if path == "/rescan":
            threading.Thread(target=scan_photos, daemon=True).start()
            self.send_json({"ok": True, "started": True})
            return

        if path == "/random":
            try:
                count = max(1, min(200, int(qs.get("count", ["40"])[0])))
            except ValueError:
                count = 40
            with lock:
                total = len(photo_list)
                if total == 0:
                    indices = []
                elif total <= count:
                    indices = list(range(total))
                    random.shuffle(indices)
                else:
                    indices = random.sample(range(total), count)
            items = [{"url": f"/img?i={idx}&t={int(time.time())}"} for idx in indices]
            self.send_json({"ok": True, "total": total, "items": items})
            return

        if path == "/img":
            try:
                idx = int(qs.get("i", ["-1"])[0])
            except ValueError:
                self.send_error(400)
                return
            with lock:
                if idx < 0 or idx >= len(photo_list):
                    self.send_error(404)
                    return
                orig = photo_list[idx]
            full = qs.get("full", ["0"])[0] == "1"
            serve_path = orig if full else resolve_fast_path(orig)
            if not os.path.isfile(serve_path):
                serve_path = orig
            try:
                ctype = mimetypes.guess_type(serve_path)[0] or "image/jpeg"
                size = os.path.getsize(serve_path)
                self.send_response(200)
                self.send_cors()
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with open(serve_path, "rb") as f:
                    while True:
                        chunk = f.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
            except OSError:
                self.send_error(404)
            return

        self.send_error(404)


if __name__ == "__main__":
    print(f"Starting NAS photo server on 0.0.0.0:{PORT} watching {PHOTO_DIR}", flush=True)
    threading.Thread(target=rescan_loop, daemon=True).start()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    server.serve_forever()
