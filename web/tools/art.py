"""Draws the site's pictures: the durian island and the demo songs' covers. python tools/art.py (needs Pillow, numpy)."""
import math, random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops
OUT = Path(__file__).resolve().parent.parent / "src" / "assets"

def durian(path, w=1500, h=780):
    """A husk seen from a little above: real 3D pyramids on a ball, cut by the sea."""
    S = 2; im = Image.new("RGBA", (w * S, h * S)); d = ImageDraw.Draw(im)
    R = 560 * S; cx, cy = w * S / 2, (h + 10) * S
    light = np.array([-0.55, -0.62, 0.56]); light = light / np.linalg.norm(light)
    tilt = math.radians(14)
    rot = np.array([[1, 0, 0], [0, math.cos(tilt), -math.sin(tilt)], [0, math.sin(tilt), math.cos(tilt)]])
    n = 620; faces = []; rnd = random.Random(3)
    # The ball under the spikes, wider than tall.
    sq = np.array([1.12, 0.98, 1.0])
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n; r = math.sqrt(1 - y * y); a = i * math.pi * (3 - math.sqrt(5))
        p = rot @ np.array([r * math.cos(a), y, r * math.sin(a)])
        if p[2] < -0.35 or p[1] > 0.16: continue
        up = np.array([0, 1, 0.0]) if abs(p[1]) < 0.95 else np.array([1.0, 0, 0])
        u = np.cross(up, p); u /= np.linalg.norm(u); v = np.cross(p, u)
        size = 0.098; tip = p * (1.155 + rnd.uniform(-0.015, 0.02))
        ring = [p + size * (math.cos(t) * u + math.sin(t) * v) for t in [k * math.pi / 3 + 0.3 for k in range(6)]]
        for k in range(6):
            A, B = ring[k], ring[(k + 1) % 6]; nrm = np.cross(B - A, tip - A); nrm /= np.linalg.norm(nrm)
            if nrm @ p < 0: nrm = -nrm
            if nrm[2] < -0.05: continue
            faces.append(((A + B + tip)[2], A, B, tip, max(0, nrm @ light)))
    dark, mid, lit = np.array([38, 60, 8]), np.array([112, 152, 26]), np.array([222, 226, 108])
    d.ellipse((cx - sq[0] * R, cy - sq[1] * R, cx + sq[0] * R, cy + sq[1] * R), fill=(44, 66, 10, 255))
    for _, A, B, T, l in sorted(faces, key=lambda f: f[0]):
        c = dark + (mid - dark) * min(1, l * 1.7) if l < 0.59 else mid + (lit - mid) * min(1, (l - 0.59) / 0.41)
        pts = [(cx + q[0] * sq[0] * R, cy + q[1] * sq[1] * R) for q in (A, B, T)]
        d.polygon(pts, fill=tuple(int(x) for x in c) + (255,))
    # Darker towards the water.
    a = np.asarray(im).astype(float); k = np.linspace(0, 1, a.shape[0])[:, None]; a[..., :3] *= (1 - 0.42 * np.clip((k - .55) / .45, 0, 1))[..., None]
    im = Image.fromarray(a.astype("uint8")).resize((w, h), Image.LANCZOS)
    im.save(path, quality=86, method=6, alpha_quality=90); print(path.name, path.stat().st_size)

def ramp(stops, t):
    for (a, c), (b, e) in zip(stops, stops[1:]):
        if t <= b: k = (t - a) / (b - a); return tuple(int(x + (y - x) * k) for x, y in zip(c, e))
    return stops[-1][1]

def cover(path, kind, N=1200):
    im = Image.new("RGB", (N, N)); d = ImageDraw.Draw(im); rnd = random.Random(4)
    night = kind == "road"
    stops = [(0, (24, 16, 66)), (.35, (84, 40, 122)), (.58, (214, 88, 96)), (.7, (255, 160, 92)), (1, (255, 170, 100))] if night else [(0, (12, 60, 92)), (.45, (44, 148, 168)), (.62, (190, 226, 196)), (1, (190, 226, 196))]
    for y in range(N): d.line([(0, y), (N, y)], fill=ramp(stops, y / N))
    if night:
        for _ in range(90):
            x, y, r = rnd.random() * N, rnd.random() ** 1.6 * N * .45, rnd.choice([1.5, 2, 3]); d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 236, 220))
        g = Image.new("RGB", (N, N)); ImageDraw.Draw(g).ellipse((700, 180, 980, 460), fill=(150, 110, 90)); im = ImageChops.add(im, g.filter(ImageFilter.GaussianBlur(70)))
        d = ImageDraw.Draw(im); d.ellipse((760, 240, 920, 400), fill=(255, 240, 214))
        for base, amp, c, ph in ((800, 70, (92, 40, 96), 0), (860, 60, (56, 26, 80), 2), (930, 40, (28, 16, 54), 4.4)):
            d.polygon([(0, N)] + [(x, base - amp * math.sin(x / 190 + ph) - amp * .5 * math.sin(x / 83 + ph)) for x in range(0, N + 10, 10)] + [(N, N)], fill=c)
        d.polygon([(585, 905), (615, 905), (930, N), (270, N)], fill=(16, 11, 36))
        for a, b in ((925, 945), (970, 1005), (1045, 1100), (1140, 1200)):
            w = lambda y: (y - 895) * .035 + 1
            d.polygon([(600 - w(a), a), (600 + w(a), a), (600 + w(b), b), (600 - w(b), b)], fill=(255, 196, 120))
    else:
        d.ellipse((300, 400, 620, 720), fill=(255, 246, 206))
        for i, c in enumerate([(120, 200, 190), (58, 160, 172), (26, 114, 142), (12, 74, 108), (8, 46, 76)]):
            base = 680 + i * 100; d.polygon([(0, N)] + [(x, base - (34 + i * 9) * math.sin(x / (150 + i * 24) + i * 1.9)) for x in range(0, N + 10, 10)] + [(N, N)], fill=c)
    im.resize((640, 640), Image.LANCZOS).save(path, quality=84, method=6); print(path.name, path.stat().st_size)

durian(OUT / "durian.webp"); cover(OUT / "night-road.webp", "road"); cover(OUT / "low-tide.webp", "tide")
