import os
import struct
import sys
import zipfile
import zlib

DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_MODE = "--public" in sys.argv
OUT = os.path.join(DIR, "GridLauncher.wgt")


def make_grid_icon_png(path, size=256):
    """Generate a crisp minimal 3x3 rounded-grid icon PNG without external libs."""
    bg = (20, 20, 24, 255)
    fg = (245, 245, 247, 255)
    raw = bytearray()
    margin = 44
    gap = 16
    cell = (size - 2 * margin - 2 * gap) // 3
    r = 10

    def in_rounded_rect(x, y, rx, ry, rw, rh, rad):
        if x < rx or x >= rx + rw or y < ry or y >= ry + rh:
            return False
        cx = max(rx + rad, min(x, rx + rw - 1 - rad))
        cy = max(ry + rad, min(y, ry + rh - 1 - rad))
        return (x - cx) ** 2 + (y - cy) ** 2 <= rad ** 2

    rects = []
    for row in range(3):
        for col in range(3):
            rects.append((margin + col * (cell + gap), margin + row * (cell + gap), cell, cell))

    for y in range(size):
        raw.append(0)
        for x in range(size):
            hit = any(in_rounded_rect(x, y, rx, ry, rw, rh, r) for rx, ry, rw, rh in rects)
            raw.extend(fg if hit else bg)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


make_grid_icon_png(os.path.join(DIR, "icon.png"))

base_files = ("config.xml", "index.html", "style.css", "app.js", "icon.png", "keepawake.mp4")
if not PUBLIC_MODE:
    base_files = base_files + ("config.local.js",)

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
    for fn in base_files:
        p = os.path.join(DIR, fn)
        if os.path.exists(p):
            zf.write(p, fn)
    if not PUBLIC_MODE:
        tiles_dir = os.path.join(DIR, "tiles")
        if os.path.isdir(tiles_dir):
            for fn in sorted(os.listdir(tiles_dir)):
                if fn.endswith(".png"):
                    zf.write(os.path.join(tiles_dir, fn), os.path.join("tiles", fn))

print("Built:", OUT, os.path.getsize(OUT), "bytes", "(public)" if PUBLIC_MODE else "(local)")
