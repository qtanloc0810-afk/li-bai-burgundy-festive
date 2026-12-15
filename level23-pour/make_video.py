#!/usr/bin/env python3
"""Pour reel + seamless "23" logo outro.

The outro grows out of the shot itself instead of cutting away:
  6.4s  the shaker has left frame -> a slow camera push into the glowing glass begins
  7.4s  golden dust starts rising out of the drink, the light blooms
  8.13s source clip ends; its last frames ping-pong so the light keeps breathing
  ~9.0s (music hit) the frame has melted into warm bokeh, a soft flash, the logo
        resolves out of the glow at the exact spot the glass was
 10.0s  a light sweep runs across the logo (on the music-box cascade)
 12.4s  fade to black, 13.0s end

Usage:
  python3 make_video.py SRC.mov MUSIC.wav OUT.mp4 [--logo logo.png] [--logo-tint gold|keep]   (gold is the default)
Without --logo a typographic "23" placeholder is drawn.
"""
import argparse
import collections
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30
DUR = 13.0
HIT = 9.0                       # music downbeat of the reveal (see make_music.py)
GLASS = np.array([520.0, 1250.0])   # glass centre in the source frame
LOGO_C = np.array([540.0, 900.0])   # where the glass ends up / logo centre
HERE = Path(__file__).resolve().parent
FONT = HERE / "assets" / "CormorantGaramond-Light.ttf"

GOLD_HI = np.array([1.00, 0.93, 0.74])
GOLD = np.array([0.93, 0.76, 0.42])
GOLD_LO = np.array([0.62, 0.43, 0.18])


def _num(r):
    return float(r) if np.ndim(r) == 0 else r


def sstep(x):
    x = np.clip(x, 0.0, 1.0)
    return _num(x * x * (3 - 2 * x))


def ease_out(x):
    x = np.clip(x, 0.0, 1.0)
    return _num(1 - (1 - x) ** 3)


def ramp(t, a, b):
    return float(np.clip((t - a) / (b - a), 0, 1))


# ---------------------------------------------------------------- timeline curves

def cam(t):
    """Scale + where the glass centre lands in the output frame."""
    p = sstep((t - 6.4) / 2.9)
    s = 1.0 + 0.62 * p + 0.03 * max(0.0, t - 9.3)
    o = GLASS + (LOGO_C - GLASS) * p
    # keep the frame covered (no borders) at the current scale
    lo = np.array([W, H]) - s * (np.array([W, H]) - GLASS)
    hi = s * GLASS
    o = np.clip(o, lo, hi)
    return s, o


def blur_r(t):
    return float(38.0 * sstep((t - 7.5) / 1.9) ** 1.3)


def darken(t):
    return float(sstep((t - 7.9) / 1.4))


def bloom_k(t):
    k = 0.75 * sstep((t - 7.0) / 1.9)
    k += 0.9 * math.exp(-((t - HIT) / 0.22) ** 2)                  # flash on the hit
    k -= 0.45 * sstep((t - HIT) / 1.2)                              # settle
    return max(0.0, k)


def burst_k(t):
    if t < HIT - 0.35:
        return 0.0
    rise = sstep((t - (HIT - 0.35)) / 0.35)
    return rise * math.exp(-max(0.0, t - HIT) / 0.55)


def fade_out(t):
    return 1.0 - sstep((t - 12.4) / 0.6)


# ---------------------------------------------------------------- image helpers

def to_img(a):
    return Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8))


def to_arr(im):
    return np.asarray(im, dtype=np.float32) / 255.0


def soft_blur(arr, radius, factor=4):
    """Big, cheap gaussian: downscale, blur, upscale."""
    h, w = arr.shape[:2]
    im = to_img(arr).resize((w // factor, h // factor), Image.BILINEAR)
    im = im.filter(ImageFilter.GaussianBlur(radius / factor))
    return to_arr(im.resize((w, h), Image.BICUBIC))


def transform(frame_u8, s, o):
    """Scale by s about GLASS and place GLASS at o (inverse affine for PIL)."""
    a, e = 1.0 / s, 1.0 / s
    c = GLASS[0] - o[0] / s
    f = GLASS[1] - o[1] / s
    im = Image.fromarray(frame_u8)
    return im.transform((W, H), Image.AFFINE, (a, 0, c, 0, e, f), resample=Image.BICUBIC)


YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)


def radial(cx, cy, sigma):
    return np.exp(-(((XX - cx) ** 2 + (YY - cy) ** 2) / (2 * sigma ** 2)))


VIGNETTE = 1.0 - 0.55 * np.clip(np.sqrt(((XX - W / 2) / (W * 0.62)) ** 2 + ((YY - H * 0.47) / (H * 0.6)) ** 2), 0, 1) ** 2.2


# ---------------------------------------------------------------- logo

def gold_gradient(h, w):
    y = np.linspace(0, 1, h)[:, None, None]
    x = np.linspace(0, 1, w)[None, :, None]
    g = np.where(y < 0.45, GOLD_HI + (GOLD - GOLD_HI) * (y / 0.45), GOLD + (GOLD_LO - GOLD) * ((y - 0.45) / 0.55))
    g = g * (0.94 + 0.06 * np.sin(x * 6.0 + y * 3.0))
    return np.broadcast_to(g, (h, w, 3)).astype(np.float32)


def placeholder_logo():
    """Typographic '23' stand-in until the real logo file is supplied."""
    font = ImageFont.truetype(str(FONT), 560)
    w, h = 900, 760
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)
    bb = d.textbbox((0, 0), "23", font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((w - tw) / 2 - bb[0], (h - th) / 2 - bb[1] - 40), "23", font=font, fill=255)
    # hairline rule under the numerals
    y = (h + th) / 2 + 10
    d.line([(w / 2 - 150, y), (w / 2 + 150, y)], fill=200, width=3)
    alpha = to_arr(m)
    bbox = m.getbbox()
    alpha = alpha[bbox[1]:bbox[3], bbox[0]:bbox[2]]
    rgb = gold_gradient(*alpha.shape)
    return rgb, alpha


def load_logo(path, tint):
    im = Image.open(path)
    im.load()
    if im.mode in ("RGBA", "LA") or "transparency" in im.info:
        im = im.convert("RGBA")
        arr = to_arr(im)
        rgb, alpha = arr[..., :3], arr[..., 3]
    else:
        # no transparency: assume a light logo on a dark background and key on luminance
        arr = to_arr(im.convert("RGB"))
        lum = arr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        alpha = np.clip((lum - 0.08) / 0.5, 0, 1)
        rgb = np.where(alpha[..., None] > 0, arr / np.maximum(alpha[..., None], 1e-3), 0).clip(0, 1)
    ys, xs = np.nonzero(alpha > 0.02)
    rgb, alpha = rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1], alpha[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    if tint == "gold":
        lum = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        g = gold_gradient(*alpha.shape)
        rgb = g * (0.55 + 0.45 * lum[..., None] / max(lum.max(), 1e-3))
    return rgb.astype(np.float32), alpha.astype(np.float32)


def fit_logo(rgb, alpha, box_w=600, box_h=520):
    h, w = alpha.shape
    k = min(box_w / w, box_h / h)
    nw, nh = max(1, int(w * k)), max(1, int(h * k))
    rgba = np.dstack([rgb, alpha])
    im = Image.fromarray(np.clip(rgba * 255 + 0.5, 0, 255).astype(np.uint8), "RGBA").resize((nw, nh), Image.LANCZOS)
    a = to_arr(im)
    return a[..., :3], a[..., 3]


class Logo:
    def __init__(self, rgb, alpha):
        pad = 160
        h, w = alpha.shape
        self.rgb = np.zeros((h + 2 * pad, w + 2 * pad, 3), np.float32)
        self.alpha = np.zeros((h + 2 * pad, w + 2 * pad), np.float32)
        self.rgb[pad:pad + h, pad:pad + w] = rgb
        self.alpha[pad:pad + h, pad:pad + w] = alpha
        self.glow = to_arr(to_img(self.alpha).filter(ImageFilter.GaussianBlur(26)))
        self.glow_wide = to_arr(to_img(self.alpha).filter(ImageFilter.GaussianBlur(70)))
        self.premult = self.rgb * self.alpha[..., None]
        self.masks = np.dstack([self.alpha, self.glow, self.glow_wide])

    def layer(self, t):
        """Return (rgb_premult_full, alpha_full, glow_full) for time t, or None."""
        a = sstep((t - (HIT - 0.05)) / 0.8)
        if a <= 0:
            return None
        sharp = sstep((t - (HIT - 0.05)) / 1.0)
        blur = 16.0 * (1 - sharp)
        scale = 1.07 - 0.07 * ease_out((t - HIT) / 1.4) + 0.006 * max(0.0, t - 10.4)

        h, w = self.alpha.shape
        nw, nh = int(round(w * scale)), int(round(h * scale))
        chans = []
        for c3, blur_it in ((self.premult, True), (self.masks, False)):
            im = to_img(c3).resize((nw, nh), Image.BICUBIC)
            if blur_it and blur > 0.3:
                im = im.filter(ImageFilter.GaussianBlur(blur))
            arr = to_arr(im)
            if not blur_it and blur > 0.3:       # blur the alpha too, but not the glows
                aim = to_img(arr[..., 0]).filter(ImageFilter.GaussianBlur(blur))
                arr = arr.copy()
                arr[..., 0] = to_arr(aim)
            chans.append(arr)
        layer = np.dstack(chans)                 # premult rgb, alpha, glow, glow_wide

        # light sweep across the logo (diagonal band, left -> right)
        sp = ramp(t, HIT + 1.0, HIT + 1.9)
        if 0 < sp < 1:
            yy, xx = np.mgrid[0:nh, 0:nw].astype(np.float32)
            pos = -0.3 * nw + sp * 1.6 * nw
            d = (xx + 0.35 * yy) - pos
            band = np.exp(-(d / (0.09 * nw)) ** 2)
            layer[..., :3] += (band * layer[..., 3])[..., None] * GOLD_HI * 0.85

        full = np.zeros((H, W, 6), np.float32)
        x0 = int(round(LOGO_C[0] - nw / 2))
        y0 = int(round(LOGO_C[1] - nh / 2))
        xs0, ys0 = max(0, x0), max(0, y0)
        xs1, ys1 = min(W, x0 + nw), min(H, y0 + nh)
        full[ys0:ys1, xs0:xs1] = layer[ys0 - y0:ys1 - y0, xs0 - x0:xs1 - x0]
        breathe = 1.0 + 0.08 * math.sin(2 * math.pi * (t - HIT) / 2.6)
        glow_k = (0.55 + 0.9 * math.exp(-max(0.0, t - HIT) / 0.6)) * breathe
        prem = full[..., :3] * a
        alpha = full[..., 3] * a
        glow = (full[..., 4] * 0.55 + full[..., 5] * 0.45) * a * glow_k
        return prem, alpha, glow


# ---------------------------------------------------------------- particles

class Dust:
    """Golden motes rising out of the glass, plus a radial burst on the hit."""

    def __init__(self, seed=23):
        r = np.random.default_rng(seed)
        P = []

        def spawn(t0, pos, vel, size, life, bright, drag):
            P.append(dict(t0=t0, pos=None if pos is None else np.array(pos, float), vel=np.array(vel, float), size=size,
                          life=life, bright=bright, drag=drag, ph=r.uniform(0, 6.28), fr=r.uniform(2, 6)))

        t = 7.4
        while t < 12.5:                                   # steady rising motes from the drink
            rate = 16 if t < HIT else 9
            t += r.exponential(1.0 / rate)
            spawn(t, None, (r.normal(0, 22), r.uniform(-150, -60)), r.uniform(1.2, 4.2),
                  r.uniform(1.6, 3.4), r.uniform(0.5, 1.0), 0.15)
            P[-1]["off"] = np.array([r.normal(0, 55), r.uniform(-90, 10)])
        for _ in range(110):                              # the burst
            ang = r.uniform(0, 2 * math.pi)
            sp = r.uniform(120, 620)
            spawn(HIT + r.uniform(-0.03, 0.12), LOGO_C + r.normal(0, 30, 2),
                  (math.cos(ang) * sp, math.sin(ang) * sp * 0.8 - 60), r.uniform(1.0, 4.5),
                  r.uniform(1.2, 3.2), r.uniform(0.6, 1.0), 1.6)
        for _ in range(26):                               # big soft bokeh motes (depth)
            spawn(r.uniform(8.6, 10.5), (r.uniform(80, W - 80), r.uniform(300, 1600)),
                  (r.normal(0, 10), r.uniform(-45, -15)), r.uniform(9, 20), r.uniform(2.5, 4.0),
                  r.uniform(0.12, 0.28), 0.0)
        self.P = P
        self.sprites = {}

    def sprite(self, size):
        k = int(round(size * 2)) / 2
        if k not in self.sprites:
            rad = int(math.ceil(k * 3)) + 1
            y, x = np.mgrid[-rad:rad + 1, -rad:rad + 1].astype(np.float32)
            core = np.exp(-(x * x + y * y) / (2 * (k * 0.5) ** 2))
            halo = 0.25 * np.exp(-(x * x + y * y) / (2 * (k * 1.4) ** 2))
            self.sprites[k] = core + halo
        return self.sprites[k]

    def render(self, t):
        acc = np.zeros((H, W), np.float32)
        for p in self.P:
            age = t - p["t0"]
            if age < 0 or age > p["life"]:
                continue
            if p["pos"] is None:   # born at wherever the glass is at that moment
                p["pos"] = cam(p["t0"])[1] * 1.0 + p["off"] * cam(p["t0"])[0]
            # integrate analytically: velocity decays with drag, plus gentle sway
            d = p["drag"]
            if d > 0:
                disp = p["vel"] * (1 - math.exp(-d * age)) / d
            else:
                disp = p["vel"] * age
            sway = np.array([18 * math.sin(age * 1.7 + p["ph"]), -25 * age])
            x, y = p["pos"] + disp + sway
            env = min(1.0, age / 0.25) * min(1.0, (p["life"] - age) / 0.8)
            tw = 0.65 + 0.35 * math.sin(p["fr"] * age + p["ph"])
            amp = p["bright"] * env * tw
            if amp <= 0.01:
                continue
            spr = self.sprite(p["size"])
            r = spr.shape[0] // 2
            xi, yi = int(round(x)), int(round(y))
            x0, y0, x1, y1 = xi - r, yi - r, xi + r + 1, yi + r + 1
            sx0, sy0 = max(0, -x0), max(0, -y0)
            x0c, y0c, x1c, y1c = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
            if x1c <= x0c or y1c <= y0c:
                continue
            acc[y0c:y1c, x0c:x1c] += amp * spr[sy0:sy0 + (y1c - y0c), sx0:sx0 + (x1c - x0c)]
        return acc


# ---------------------------------------------------------------- main

def frames_from(src):
    cmd = ["ffmpeg", "-v", "error", "-i", str(src), "-vf",
           f"scale={W}:{H}:in_color_matrix=bt709:in_range=tv,format=rgb24", "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    n = W * H * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 3)
    p.wait()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("music")
    ap.add_argument("out")
    ap.add_argument("--logo")
    ap.add_argument("--logo-tint", choices=["keep", "gold"], default="gold")
    ap.add_argument("--preview", help="write PNG stills at these comma-separated times and exit")
    a = ap.parse_args()

    if a.logo:
        rgb, alpha = load_logo(a.logo, a.logo_tint)
    else:
        rgb, alpha = placeholder_logo()
    logo = Logo(*fit_logo(rgb, alpha))
    dust = Dust()

    src = frames_from(a.src)
    tail = collections.deque(maxlen=18)
    src_done = False
    pingpong = []
    end_i = 0

    total = int(round(DUR * FPS))
    preview = sorted(float(x) for x in a.preview.split(",")) if a.preview else None
    enc = None
    if not preview:
        enc = subprocess.Popen([
            "ffmpeg", "-v", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
            "-i", a.music,
            "-map", "0:v", "-map", "1:a",
            "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-c:a", "aac", "-b:a", "320k", "-ar", "48000",
            "-t", f"{DUR}", "-movflags", "+faststart", a.out], stdin=subprocess.PIPE)

    for i in range(total):
        t = i / FPS
        frame = None
        if not src_done:
            frame = next(src, None)
            if frame is None:
                src_done = True
                seq = list(tail)
                pingpong = seq[-2::-1] + seq[1:]         # back and forth through the last frames
                end_i = i
            else:
                tail.append(frame)
        if frame is None:
            frame = pingpong[(i - end_i) % len(pingpong)]

        if preview and not any(abs(t - p) < 0.5 / FPS for p in preview):
            continue

        if t < 6.4:
            out_u8 = frame
        else:
            s, o = cam(t)
            im = transform(frame, s, o)
            r = blur_r(t)
            if r > 0.3:
                im = im.filter(ImageFilter.GaussianBlur(r))
            img = to_arr(im)

            # bloom from the highlights (warm)
            bk = bloom_k(t)
            if bk > 0.005:
                lum = img @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
                bright = img * (np.clip((lum - 0.55) / 0.4, 0, 1) ** 1.5)[..., None]
                bl = soft_blur(bright, 70) * np.array([1.0, 0.82, 0.55], np.float32)
                img = img + bk * bl * 1.3

            # melt into a dark, warm backdrop
            dk = darken(t)
            if dk > 0:
                tint = np.array([1.0, 0.66, 0.50], np.float32)
                dim = img * tint * 0.30
                img = img + (dim - img) * dk
                img = img * (1 - dk + dk * VIGNETTE[..., None])

            # radial flash at the reveal, centred where the glass landed
            bu = burst_k(t)
            if bu > 0.003:
                img = img + bu * (0.75 * radial(o[0], o[1], 210) + 0.25 * radial(o[0], o[1], 520))[..., None] * np.array(
                    [1.0, 0.80, 0.50], np.float32)

            # logo
            L = logo.layer(t)
            if L is not None:
                prem, la, glow = L
                img = img + glow[..., None] * GOLD * 0.55
                img = img * (1 - la[..., None]) + prem

            # dust
            d = dust.render(t)
            img = img + d[..., None] * np.array([1.0, 0.86, 0.58], np.float32)

            # filmic soft shoulder so highlights roll off instead of clipping
            sh = ramp(t, 6.4, 7.8)
            if sh > 0:
                soft = np.where(img > 0.8, 0.8 + 0.2 * np.tanh((img - 0.8) / 0.2), img)
                img = img + (soft - img) * sh
            img *= fade_out(t)
            out_u8 = np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8)

        if preview:
            Image.fromarray(out_u8).save(f"{a.out}_{t:05.2f}.png")
        else:
            enc.stdin.write(np.ascontiguousarray(out_u8).tobytes())
        if i % 30 == 0:
            print(f"  frame {i}/{total}", file=sys.stderr, flush=True)

    if enc:
        enc.stdin.close()
        enc.wait()
        print("wrote", a.out)


if __name__ == "__main__":
    main()
