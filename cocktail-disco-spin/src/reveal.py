"""8-second lid-lift reveal, 9:16, layered camera move.

Geometry is authored in 1080x1350 'units' of the original 4:5 photo.  The render canvas covers
units x in [OX, OX+CW], y in [0, 1350] at S pixels per unit; the 9:16 camera window is
x in [WX0, WX0 + 759.375].   python3 reveal.py OUTDIR [S] [frame ...]
"""
import os, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import (SRC, SIN_E, COS_E, PROF_Y, PROF_L, PROF_R, RIM_C, RIM_A, RIM_B, IN_C, IN_A, IN_B,
                   LIQ_C, LIQ_A, LIQ_B, BOT_LEVEL, WIN, BLEND, PEEL_S, PEEL_Z, PEEL_W3, Y_LIQ,
                   BALLS, BALL3, sample, remap, lerp_prof, kratio)

FPS, DUR = 30, 8.0
NF = int(FPS * DUR)
OX, CW, CH = 100.0, 880.0, 1350.0
WX0, WW = 150.0, 1350 * 9 / 16
S_FINAL = 3840 / 1350
GC = (490.0, 700.0)

rng = np.random.default_rng(11)


def sstep(a, b, x):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sstep5(x):
    x = np.clip(x, 0, 1)
    return x * x * x * (x * (6 * x - 15) + 10)


def screen(base, add):
    return 1 - (1 - base) * (1 - np.clip(add, 0, None))


_SRC = None


def load_region(x0, y0, x1, y1, S):
    """Original photo, units [x0,x1)x[y0,y1) resampled to S px/unit (outside = edge clamp)."""
    global _SRC
    if _SRC is None:
        _SRC = cv2.imread(SRC, cv2.IMREAD_COLOR)
    H, W = _SRC.shape[:2]
    kx, ky = W / 1080.0, H / 1350.0
    w, h = int(round((x1 - x0) * S)), int(round((y1 - y0) * S))
    # pre-shrink with area filter, then exact sub-pixel placement
    f = S / kx
    small = cv2.resize(_SRC, (int(round(W * f)), int(round(H * f))), interpolation=cv2.INTER_AREA)
    # map output pixel (i,j) -> small pixel ((x0 + (i+.5)/S) * kx * f' - .5)
    fx, fy = small.shape[1] / W, small.shape[0] / H
    M = np.array([[1 / S * kx * fx, 0, (x0 + 0.5 / S) * kx * fx - 0.5],
                  [0, 1 / S * ky * fy, (y0 + 0.5 / S) * ky * fy - 0.5]], np.float32)
    out = cv2.warpAffine(small, M, (w, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_REPLICATE)
    return out.astype(np.float32) / 255


def highpass_fill(img, fill, avoid, S, donors, step=22.0, patch=56.0, seed=0, hsig=6.0, lsig=(6, 14, 30)):
    """Fill `fill` mask: inpainted low frequencies + quilted high-pass texture from donor offsets."""
    r = np.random.default_rng(seed)
    H, W = img.shape[:2]
    sig = hsig * S
    lo = cv2.GaussianBlur(img, (0, 0), sig)
    hp = img - lo
    avoid = cv2.dilate(avoid.astype(np.uint8), np.ones((int(8 * S) | 1,) * 2, np.uint8)) > 0
    # low frequency: normalised convolution that ignores every masked/foreground pixel
    q = max(1, int(round(4 * S)))
    wgt = (~(avoid | fill)).astype(np.float32)
    small = cv2.resize(img * wgt[..., None], (W // q, H // q), interpolation=cv2.INTER_AREA)
    ws = cv2.resize(wgt, (W // q, H // q), interpolation=cv2.INTER_AREA)
    lo_s = np.zeros_like(small)
    for sg in lsig:   # fine-to-coarse so big holes are covered
        num = cv2.GaussianBlur(small, (0, 0), sg); den = cv2.GaussianBlur(ws, (0, 0), sg)
        est = num / np.maximum(den, 1e-4)[..., None]
        lo_s = np.where((den > 0.02)[..., None] & (lo_s.sum(2, keepdims=True) == 0), est, lo_s)
    lo_s = cv2.GaussianBlur(lo_s, (0, 0), 3)
    lo_f = cv2.resize(lo_s, (W, H), interpolation=cv2.INTER_CUBIC)
    lo_f = cv2.GaussianBlur(lo_f, (0, 0), 2 * S)
    if hsig > 6:
        lo_f = cv2.GaussianBlur(lo_f, (0, 0), (hsig - 6) * S)
    # quilt high-pass
    P = int(patch * S) | 1
    half = P // 2
    yy, xx = np.mgrid[-half:half + 1, -half:half + 1].astype(np.float32) / half
    win = (np.cos(np.clip(np.abs(xx), 0, 1) * np.pi / 2) * np.cos(np.clip(np.abs(yy), 0, 1) * np.pi / 2)).astype(np.float32)
    acc = np.zeros_like(img); wsq = np.zeros((H, W), np.float32)
    ys, xs = np.where(cv2.dilate(fill.astype(np.uint8), np.ones((P // 2, P // 2), np.uint8)) > 0)
    if len(xs) == 0:
        return img
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    st = int(step * S)
    bad = (avoid | fill).astype(np.float32)
    for cy in range(y0, y1 + 1, st):
        for cx in range(x0, x1 + 1, st):
            if not fill[min(cy, H - 1), min(cx, W - 1)] and r.random() < 0.6:
                # still quilt near the border for smooth transitions
                pass
            # choose a donor offset whose patch avoids masked areas
            best = None
            for _ in range(12):
                dx, dy = donors[r.integers(len(donors))]
                dx = int((dx + r.uniform(-25, 25)) * S); dy = int((dy + r.uniform(-15, 15)) * S)
                sx0, sy0 = cx - half + dx, cy - half + dy
                if sx0 < 0 or sy0 < 0 or sx0 + P > W or sy0 + P > H:
                    continue
                if bad[sy0:sy0 + P, sx0:sx0 + P].mean() < 0.02:
                    best = (sx0, sy0)
                    break
            if best is None:
                continue
            tx0, ty0 = cx - half, cy - half
            a0, b0 = max(0, -tx0), max(0, -ty0)
            a1, b1 = P - max(0, tx0 + P - W), P - max(0, ty0 + P - H)
            src = hp[best[1] + b0:best[1] + b1, best[0] + a0:best[0] + a1]
            w = win[b0:b1, a0:a1]
            acc[ty0 + b0:ty0 + b1, tx0 + a0:tx0 + a1] += src * w[..., None]
            wsq[ty0 + b0:ty0 + b1, tx0 + a0:tx0 + a1] += w * w
    tex = acc / np.sqrt(np.maximum(wsq, 1e-3))[..., None]
    filled = lo_f + tex
    m = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.5 * S)[..., None]
    return img * (1 - m) + filled * m


class Star:
    def __init__(self, S):
        self.S, self.cache = S, {}

    def get(self, size, rays=0.35):
        key = (int(round(size * 4)), int(rays * 20))
        if key in self.cache:
            return self.cache[key]
        s = key[0] / 4 * self.S
        R = int(s * 2.6) + 3
        y, x = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
        r = np.sqrt(x * x + y * y) + 1e-3
        core = np.exp(-(r / (0.14 * s + 0.6)) ** 2) + np.exp(-(r / (0.42 * s + 1)) ** 2) * 0.25
        w = 0.035 * s + 0.5
        ray = np.exp(-np.abs(x) / (0.55 * s)) * np.exp(-(y / w) ** 2) + np.exp(-np.abs(y) / (0.7 * s)) * np.exp(-(x / w) ** 2)
        k = core + rays * ray
        k *= sstep(R, R * 0.6, r)
        self.cache[key] = k.astype(np.float32)
        return self.cache[key]


def stamp(buf, k, x, y, gain):
    H, W = buf.shape[:2]
    R = k.shape[0] // 2
    xi, yi = int(round(x)), int(round(y))
    x0, x1, y0, y1 = xi - R, xi + R + 1, yi - R, yi + R + 1
    if x1 <= 0 or y1 <= 0 or x0 >= W or y0 >= H:
        return
    kx0, ky0 = max(0, -x0), max(0, -y0)
    kx1, ky1 = k.shape[1] - max(0, x1 - W), k.shape[0] - max(0, y1 - H)
    sub = k[ky0:ky1, kx0:kx1]
    tgt = buf[max(0, y0):min(H, y1), max(0, x0):min(W, x1)]
    if buf.ndim == 3:
        tgt += sub[..., None] * np.asarray(gain, np.float32)[None, None]
    else:
        tgt += sub * gain


def blob(sx, sy, p=2.0):
    R = int(max(sx, sy) * 3) + 2
    y, x = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
    d = (np.abs(x / sx) ** p + np.abs(y / sy) ** p)
    return (np.exp(-d) * 0.9 + np.exp(-((x / (2.5 * sx)) ** 2 + (y / (2.5 * sy)) ** 2)) * 0.12).astype(np.float32)


# ---------------------------------------------------------------------------- timeline
LID_PIVOT = (300.0, 440.0)       # lid disc bottom-left, original photo
LID_REST = (366.0, 550.0)        # where that point sits when the lid rests on the rim
T_TILT0, T_TILT1 = 0.45, 1.55
T_LIFT0, T_LIFT1 = 1.62, 4.55
T_TICK = 1.66


def hand_pose(t):
    """Return (rotation deg (screen clockwise), pivot target x, y) of the lid/hand layer."""
    r = 16.0
    px, py = LID_REST
    k = sstep5((t - T_TILT0) / (T_TILT1 - T_TILT0))
    r -= 6.5 * k
    px -= 4 * k; py -= 3 * k
    u = sstep5((t - T_LIFT0) / (T_LIFT1 - T_LIFT0))
    # ease-in lift: slow release then away
    u2 = u ** 1.35
    r -= 9.0 * u2
    px -= 135 * u2
    py -= 700 * u2
    return r, px, py


def glass_theta(t):
    return -np.radians(80.0) * (1 - sstep5(t / 6.35))


def arc(t):
    return float(sstep5((t - 1.9) / 4.3))


def zoom(t):
    return 1.0 + 0.08 * float(sstep5(t / 7.4))


class Reveal:
    def __init__(self, S=S_FINAL):
        self.S = S
        self.W, self.H = int(round(CW * S)), int(round(CH * S))
        self.orig = load_region(OX, 0, OX + CW, CH, S)
        ys, xs = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        self.X = OX + (xs + 0.5) / S - 0.5 / S
        self.Y = (ys + 0.5) / S - 0.5 / S
        self.star = Star(S)
        self._masks()
        self._glass_plate()
        self._glass_maps()
        self._peel()
        self._hand()
        self._plates()
        self._balls()
        self._facets()
        self._glitter()
        self._smoke_sim()
        self._spots()
        self._statics()

    # --------------------------------------------------------------- helpers
    def px(self, u):
        return (np.asarray(u, np.float32) - OX) * self.S

    def py(self, v):
        return np.asarray(v, np.float32) * self.S

    # --------------------------------------------------------------- masks
    def _masks(self):
        S, X, Y = self.S, self.X, self.Y
        xc, a = lerp_prof(np.clip(Y, 563, BOT_LEVEL))
        body = (np.abs(X - xc) <= a) & (Y >= RIM_C[1]) & (Y <= BOT_LEVEL)
        rim_top = ((X - RIM_C[0]) / RIM_A) ** 2 + ((Y - RIM_C[1]) / RIM_B) ** 2 <= 1
        k = kratio(BOT_LEVEL); xb, ab = lerp_prof(BOT_LEVEL)
        bot = ((X - xb) / ab) ** 2 + ((Y - BOT_LEVEL) / (k * ab)) ** 2 <= 1
        self.glass = body | rim_top | bot
        # wooden stand
        top = (((X - 488) / 175) ** 2 + ((Y - 836) / 66) ** 2 <= 1) | (((X - 488) / 175) ** 2 + ((Y - 853) / 66) ** 2 <= 1) \
            | ((np.abs(X - 488) <= 175) & (Y >= 836) & (Y <= 853))
        ped = np.zeros(self.X.shape, np.uint8)
        poly = np.array([(447, 912), (530, 912), (552, 960), (572, 1010), (576, 1035), (561, 1052), (490, 1061),
                         (418, 1052), (402, 1035), (404, 1010), (425, 960)], np.float32)
        cv2.fillPoly(ped, [np.round(np.stack([self.px(poly[:, 0]), self.py(poly[:, 1])], 1) * 8).astype(np.int32)], 1,
                     lineType=cv2.LINE_AA, shift=3)
        self.stand = top | (ped > 0)
        self.GLm = cv2.GaussianBlur((self.glass | self.stand).astype(np.float32), (0, 0), 0.6 * S)
        # frame (foreground): right column + bottom bar + floor in front
        xin = 813.0 + (Y - 600) * (-0.004)
        col = sstep(xin - 0.8, xin + 0.8, X) * (Y <= 1217)
        bar = sstep(1057.2, 1058.8, Y)
        self.FRm = np.clip(np.maximum(col, bar), 0, 1).astype(np.float32)
        self.FRm[self.X > 1019] = self.FRm[self.X > 1019] * 0 + (self.Y[self.X > 1019] >= 1058)
        # balls
        bm = np.zeros_like(self.X)
        for (cx, cy, r) in BALLS + [BALL3]:
            bm = np.maximum(bm, np.clip((r + 0.6 - np.sqrt((X - cx) ** 2 + (Y - cy) ** 2)) * S / 1.2, 0, 1))
        self.BLm = bm.astype(np.float32)
        # peel colour mask etc (same recipe as the loop version)
        B, G, R = self.orig[..., 0], self.orig[..., 1], self.orig[..., 2]
        org = np.clip((G - B - 0.10) / 0.15, 0, 1) * np.clip((R - 0.5) / 0.2, 0, 1) * np.clip((G - 0.25) / 0.15, 0, 1)
        roi = (X > 360) & (X < 470) & (Y > 470) & (Y < 600)
        pa = (org * roi).astype(np.float32)
        n, lab, st, _ = cv2.connectedComponentsWithStats((pa > 0.3).astype(np.uint8))
        big = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
        main = cv2.dilate((lab == big).astype(np.uint8), np.ones((int(5 * S) | 1,) * 2, np.uint8))
        main = main * (Y < 592)
        self.peel_alpha = cv2.GaussianBlur(pa * main, (0, 0), 0.6 * S)
        wipe = (org * roi > 0.25).astype(np.uint8)
        wipe = cv2.dilate(wipe, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(9 * S) | 1,) * 2))
        haze = (((X - 441) / 16) ** 2 + ((Y - 588) / 12) ** 2) <= 1
        self.wipe = cv2.GaussianBlur(np.maximum(wipe, haze.astype(np.uint8)).astype(np.float32), (0, 0), 2.0 * S)
        roi2 = (X > 368) & (X < 518) & (Y > 588) & (Y < 652)
        warm = np.clip((G - B - 0.02) / 0.10, 0, 1) * np.clip((R - 0.42) / 0.2, 0, 1)
        w2 = (warm * roi2 > 0.2).astype(np.uint8)
        w2 = cv2.dilate(w2, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(11 * S) | 1,) * 2))
        self.wipe2 = cv2.GaussianBlur(w2.astype(np.float32) * roi2, (0, 0), 2.0 * S)

    def _glass_plate(self):
        S, img = self.S, self.orig
        mir = remap(img, self.px(2 * RIM_C[0] - self.X), self.py(self.Y), cv2.INTER_LINEAR)
        sh = remap(img, self.px(self.X - 92), self.py(self.Y + 4), cv2.INTER_LINEAR)
        gm = cv2.GaussianBlur(self.glass.astype(np.float32), (0, 0), 1.5 * S)[..., None]
        fill = mir * gm + sh * (1 - gm)
        w = self.wipe[..., None]
        plate = img * (1 - w) + fill * w
        rimb = np.clip((612 - self.Y) / 3 + 0.5, 0, 1)[..., None]
        sh2 = remap(plate, self.px(self.X), self.py(self.Y + 50), cv2.INTER_LINEAR)
        sh2 = mir * rimb + sh2 * (1 - rimb)
        w = self.wipe2[..., None]
        self.gplate = plate * (1 - w) + sh2 * w

    # --------------------------------------------------------------- glass rotation (local box)
    def _glass_maps(self):
        S = self.S
        ys, xs = np.where(self.glass)
        x0, y0, x1, y1 = xs.min() - 4, ys.min() - 4, xs.max() + 5, ys.max() + 5
        self.gsl = (slice(y0, y1), slice(x0, x1))
        X, Y = self.X[self.gsl], self.Y[self.gsl]
        lev = Y.copy()
        for _ in range(4):
            xc, a = lerp_prof(np.clip(lev, 548, 845))
            u = np.clip((X - xc) / a, -1, 1)
            lev = Y - kratio(lev) * a * np.sqrt(1 - u * u)
        xc, a = lerp_prof(np.clip(lev, 548, 845))
        u = (X - xc) / a
        valid = (np.abs(u) < 1.0) & (lev >= RIM_C[1] - 0.5) & (lev <= BOT_LEVEL) & self.glass[self.gsl]
        self.b_phi = np.arcsin(np.clip(u, -1, 1)).astype(np.float32)
        self.b_lev, self.b_xc, self.b_a = lev.astype(np.float32), xc.astype(np.float32), a.astype(np.float32)
        self.b_k = kratio(lev).astype(np.float32)
        e = np.clip((1 - np.abs(u)) * a / 2.5, 0, 1)
        self.m_body = (valid * e).astype(np.float32)
        inner = ((X - IN_C[0]) / IN_A) ** 2 + ((Y - IN_C[1]) / IN_B) ** 2
        liq_back = LIQ_C[1] - LIQ_B * np.sqrt(np.clip(1 - ((X - LIQ_C[0]) / LIQ_A) ** 2, 0, 1))
        ins = np.clip((1 - inner) * 14, 0, 1) * (lev < RIM_C[1] + 1)
        dl = Y - liq_back
        self.m_liq = (ins * np.clip(dl / 3 + 0.5, 0, 1)).astype(np.float32)
        self.m_back = (ins * np.clip(-dl / 3 + 0.5, 0, 1)).astype(np.float32)
        uo = np.clip((X - IN_C[0]) / IN_A, -1, 1)
        self.o_phi = np.arcsin(uo).astype(np.float32)
        self.o_lev = (Y + 0.33 * IN_A * np.sqrt(1 - uo * uo)).astype(np.float32)
        self.lu = ((X - LIQ_C[0]) / LIQ_A).astype(np.float32)
        self.lv = ((Y - LIQ_C[1]) / LIQ_B).astype(np.float32)
        # base band (thick cut-glass foot) in cylinder coordinates
        self.base_m = (self.m_body * sstep(782, 800, lev)).astype(np.float32)
        self.opening = np.clip((1.04 - ((X - RIM_C[0]) / RIM_A) ** 2 - ((Y - RIM_C[1]) / RIM_B) ** 2) * 8, 0, 1).astype(np.float32)

    def _wsample(self, tex, ph, fxy):
        pw = np.mod(ph + WIN / 2, WIN) - WIN / 2
        w2 = np.clip((np.abs(pw) - (WIN / 2 - BLEND)) / (2 * BLEND), 0, 0.5)[..., None]
        pp = pw - np.sign(pw) * WIN
        x1, y1 = fxy(pw); x2, y2 = fxy(pp)
        s1 = remap(tex, self.px(x1), self.py(y1)); s2 = remap(tex, self.px(x2), self.py(y2))
        return s1 * (1 - w2) + s2 * w2

    def glass_img(self, theta):
        """Glass+stand box with the glass turned by theta. Returns array for self.gsl."""
        S, sl, tex = self.S, self.gsl, self.gplate
        theta = float(theta)
        lev, a, k, xc = self.b_lev, self.b_a, self.b_k, self.b_xc
        body = self._wsample(tex, self.b_phi - theta, lambda p: (xc + a * np.sin(p), lev + k * a * np.cos(p)))
        lo_o = cv2.GaussianBlur(tex[sl], (0, 0), 5 * S)
        body = body + 0.6 * (lo_o - cv2.GaussianBlur(body, (0, 0), 5 * S))
        ol = self.o_lev
        back = self._wsample(tex, self.o_phi + theta, lambda p: (IN_C[0] + IN_A * np.sin(p), ol - 0.33 * IN_A * np.cos(p)))
        c, s_ = np.cos(theta), np.sin(theta)
        su = c * self.lu - s_ * self.lv
        sv = -np.abs(s_ * self.lu + c * self.lv)
        liq = remap(tex, self.px(LIQ_C[0] + LIQ_A * su), self.py(LIQ_C[1] + LIQ_B * sv))
        o = tex[sl].copy()
        mb, mk, ml = self.m_body[..., None], self.m_back[..., None], self.m_liq[..., None]
        o = o * (1 - mb) + body * mb
        o = o * (1 - mk) + back * mk
        o = o * (1 - ml) + liq * ml
        return o

    # --------------------------------------------------------------- peel (3D garnish)
    def _peel(self):
        S = self.S
        ss = np.linspace(0, 1, len(PEEL_S)); sd = np.linspace(-0.08, 1.08, 600)

        def ex(arr):
            f = np.interp(sd, ss, arr)
            lo, hi = sd < 0, sd > 1
            f[lo] = arr[0] + (arr[1] - arr[0]) / (ss[1] - ss[0]) * sd[lo]
            f[hi] = arr[-1] + (arr[-1] - arr[-2]) / (ss[1] - ss[0]) * (sd[hi] - 1)
            return f
        sx, sy, sz = ex(PEEL_S[:, 0]), ex(PEEL_S[:, 1]), ex(PEEL_Z)
        cX, cZ = sx - RIM_C[0], sz
        cY = (RIM_C[1] + SIN_E * cZ - sy) / COS_E
        wS = np.array([PEEL_W3[0], -COS_E * PEEL_W3[1] + SIN_E * PEEL_W3[2]])
        ys, xs = np.where(self.peel_alpha > 0.02)
        y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
        n = 3 if S < 2.5 else 2
        gy, gx = np.mgrid[y0:y1:1 / n, x0:x1:1 / n].astype(np.float32)
        gy, gx = gy.ravel(), gx.ravel()
        al = sample(self.peel_alpha, gx, gy)
        keep = al > 0.02
        gx, gy, al = gx[keep], gy[keep], al[keep]
        col = sample(self.orig, gx, gy)
        pxu, pyu = OX + gx / S, gy / S
        P3 = np.zeros((len(pxu), 3), np.float32); T3 = np.zeros((len(pxu), 3), np.float32); tt = np.zeros(len(pxu), np.float32)
        d = np.stack([np.gradient(cX), np.gradient(cY), np.gradient(cZ)], 1)
        for c0 in range(0, len(pxu), 20000):
            px, py = pxu[c0:c0 + 20000], pyu[c0:c0 + 20000]
            cross = (px[:, None] - sx[None, :]) * wS[1] - (py[:, None] - sy[None, :]) * wS[0]
            sg = np.sign(cross)
            chg = sg[:, :-1] != sg[:, 1:]
            ch = np.argmax(chg, axis=1)
            cc0 = cross[np.arange(len(px)), ch]; cc1 = cross[np.arange(len(px)), ch + 1]
            idx = ch + cc0 / (cc0 - cc1 + 1e-9)
            i0 = np.floor(idx).astype(int); fr = idx - i0; i1 = np.minimum(i0 + 1, len(sd) - 1)
            Cx = sx[i0] * (1 - fr) + sx[i1] * fr; Cy = sy[i0] * (1 - fr) + sy[i1] * fr
            t = ((px - Cx) * wS[0] + (py - Cy) * wS[1]) / (wS @ wS)
            tt[c0:c0 + 20000] = np.where(chg.any(1), t, 99)
            P3[c0:c0 + 20000] = np.stack([cX[i0] * (1 - fr) + cX[i1] * fr, cY[i0] * (1 - fr) + cY[i1] * fr,
                                          cZ[i0] * (1 - fr) + cZ[i1] * fr], 1) + t[:, None] * PEEL_W3[None]
            T3[c0:c0 + 20000] = d[i0]
        good = np.abs(tt) < 2.2
        N3 = np.cross(T3, np.broadcast_to(PEEL_W3, T3.shape))
        N3 /= np.linalg.norm(N3, axis=1, keepdims=True) + 1e-9
        self.peel = dict(P=P3[good], N=N3[good].astype(np.float32), col=col[good].astype(np.float32), a=al[good])
        # splat box (units)
        self.pbox = (int(self.px(280)), int(self.py(360)), int(self.px(720)), int(self.py(700)))

    def peel_layer(self, theta):
        S, p = self.S, self.peel
        theta = float(theta)
        P, N = p['P'], p['N']
        c, s_ = np.cos(theta), np.sin(theta)
        X = P[:, 0] * c + P[:, 2] * s_; Z = -P[:, 0] * s_ + P[:, 2] * c; Yv = P[:, 1]
        NX = N[:, 0] * c + N[:, 2] * s_; NZ = -N[:, 0] * s_ + N[:, 2] * c; NY = N[:, 1]
        bx0, by0, bx1, by1 = self.pbox
        sx = self.px(X + RIM_C[0]) - bx0
        sy = self.py(RIM_C[1] - COS_E * Yv + SIN_E * Z) - by0
        a = p['a'].copy(); col = p['col'].copy()
        inside = Yv < 0
        Ze = Z + (-Yv / SIN_E) * COS_E
        through_top = (X ** 2 + Ze ** 2) <= (IN_A - 2) ** 2
        sub = Yv < Y_LIQ
        behind = inside & ~through_top
        f = np.ones_like(a)
        f[behind] = 0.62; f[inside & through_top & sub] = 0.5; f[behind & sub] = 0.28
        a *= f
        tint = np.array([0.30, 0.25, 0.75], np.float32)
        mixw = np.where(behind | sub, 0.45, 0.0)[:, None]
        col = col * (1 - mixw) + col * tint * mixw * 1.6
        view = NZ * COS_E + NY * SIN_E
        flipped = np.sign(view) != np.sign(N[:, 2] * COS_E + N[:, 1] * SIN_E)
        L = np.array([-0.45, 0.55, 0.70]); L /= np.linalg.norm(L)
        shade = (0.55 + 0.45 * np.abs(NX * L[0] + NY * L[1] + NZ * L[2])) / (0.55 + 0.45 * np.abs(N @ L))
        col = col * shade[:, None]
        pith = np.array([0.45, 0.72, 1.0], np.float32)
        col = np.where(flipped[:, None], col * 0.72 + pith * 0.28 * shade[:, None], col)
        H, W = by1 - by0, bx1 - bx0
        x0 = np.floor(sx).astype(int); y0 = np.floor(sy).astype(int)
        fx, fy = sx - x0, sy - y0
        II, WW = [], []
        for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
            II.append(np.clip(y0 + dy, 0, H - 1) * W + np.clip(x0 + dx, 0, W - 1)); WW.append(w)
        II = np.concatenate(II); WW = np.concatenate(WW)
        A4 = np.tile(a, 4); C4 = np.tile(col, (4, 1)); n = H * W
        wac = np.bincount(II, WW, n).reshape(H, W).astype(np.float32)
        aac = np.bincount(II, WW * A4, n).reshape(H, W).astype(np.float32)
        acc = np.stack([np.bincount(II, WW * A4 * C4[:, ch], n) for ch in range(3)], -1).reshape(H, W, 3).astype(np.float32)
        nn = 3 if S < 2.5 else 2
        cov = np.clip(cv2.GaussianBlur(wac, (0, 0), 0.7) / (nn * nn * 0.45), 0, 1)
        alpha = np.where(wac > 1e-4, aac / np.maximum(wac, 1e-4), 0) * cov
        rgb = np.where(wac[..., None] > 1e-4, acc / np.maximum(aac[..., None], 1e-4), 0)
        alpha = cv2.GaussianBlur(alpha, (0, 0), 0.5 * S)
        return rgb.astype(np.float32), alpha.astype(np.float32)

    # --------------------------------------------------------------- hand + lid layer
    def _hand(self):
        S = self.S
        hx0, hy0, hx1, hy1 = -40.0, 90.0, 640.0, 500.0
        self.hbox = (hx0, hy0)
        img = load_region(hx0, hy0, hx1, hy1, S)
        H, W = img.shape[:2]
        ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
        X, Y = hx0 + xs / S, hy0 + ys / S
        B, G, R = img[..., 0], img[..., 1], img[..., 2]
        ratio = G / (R + 1e-3)
        cand = ((ratio > 0.19) & (R > 0.28)) | ((img.mean(2) < 0.22) & (ratio > 0.22))
        m = (cand & (Y < 470) & (X < 600) & (X > -1)).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(7 * S) | 1,) * 2))
        n, lab, st, _ = cv2.connectedComponentsWithStats(m)
        m = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
        inv = (1 - m).astype(np.uint8)
        n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv)
        for i in range(1, n2):
            x, y, w, h, a = st2[i]
            if not (x == 0 or y == 0 or x + w >= W or y + h >= H) and a < 20000 * S * S:
                m[lab2 == i] = 1
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(5 * S) | 1,) * 2))
        # extend the arm beyond the photo's left edge (it is always off-screen there)
        left = int(round((0 - hx0) * S)) + 2
        m[:, :left] = m[:, left:left + 1]
        img[:, :left] = img[:, left:left + 1]
        hand_full = m.copy()
        m = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(2.4 * S) | 1,) * 2))
        a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.7 * S)
        self.h_rgba = np.dstack([img * a[..., None], a]).astype(np.float32)
        # canvas-space mask of the original hand position (for the backdrop fill)
        Mh = np.array([[1, 0, self.px(hx0)], [0, 1, self.py(hy0)]], np.float32)
        self.hand_canvas = cv2.warpAffine(hand_full.astype(np.float32), Mh, (self.W, self.H)) > 0.02

    def hand_affine(self, t):
        """2x3 matrix mapping hand-layer pixels -> canvas pixels."""
        r, tx, ty = hand_pose(t)
        S = self.S
        th = np.radians(r)
        c, s = np.cos(th), np.sin(th)
        R = np.array([[c, -s], [s, c]])
        piv = np.array(LID_PIVOT)
        # layer px -> units: u = hbox + p/S ; units -> rotate about pivot -> translate to target
        A = R / S
        b = R @ (np.array(self.hbox) - piv) + np.array([tx, ty])
        # units -> canvas px
        A = A * S; b = np.array([(b[0] - OX) * S, b[1] * S])
        return np.hstack([A, b[:, None]]).astype(np.float32)

    def hand_layer(self, t):
        acc = None
        offs = np.linspace(-0.25, 0.25, 5) / FPS   # 180-degree shutter motion blur
        for d in offs:
            M = self.hand_affine(t + d)
            w = cv2.warpAffine(self.h_rgba, M, (self.W, self.H), flags=cv2.INTER_LINEAR)
            acc = w if acc is None else acc + w
        acc /= len(offs)
        return acc[..., :3], acc[..., 3]

    # --------------------------------------------------------------- backdrop / frame plates
    def _plates(self):
        S, X, Y = self.S, self.X, self.Y
        GL = self.glass | self.stand
        sh = int(60 * S)
        right_band = GL & ~np.pad(GL, ((0, 0), (0, sh)))[:, sh:]
        right_band = cv2.dilate(right_band.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(12 * S) | 1,) * 2)) > 0
        hand = cv2.dilate(self.hand_canvas.astype(np.uint8), np.ones((int(7 * S) | 1,) * 2, np.uint8)) > 0
        fill = (right_band | hand)
        avoid = GL | (self.FRm > 0.05) | hand | (self.BLm > 0.05)
        # donor offsets (units) - velvet near the same height
        donors = [(0, -230), (240, -80), (300, 0), (260, 60), (330, -40), (150, -260), (90, 120), (180, 30)]
        bg = highpass_fill(self.gplate, fill & (Y < 640), avoid, S, donors, seed=1, hsig=14, lsig=(14, 30), patch=80, step=32)
        donors2 = [(80, 0), (120, 0), (150, 20), (110, -30), (170, -10)]
        self.BGplate = highpass_fill(bg, fill & (Y >= 640), avoid, S, donors2, seed=2).astype(np.float32)
        # frame plate: content behind the balls copied from further left along the bar / floor
        shifted = remap(self.orig, self.px(X - 330), self.py(Y), cv2.INTER_LINEAR)
        bm = cv2.GaussianBlur(cv2.dilate((self.BLm > 0.02).astype(np.uint8), np.ones((int(5 * S) | 1,) * 2, np.uint8)).astype(np.float32), (0, 0), 1.5 * S)[..., None]
        self.FRplate = (self.orig * (1 - bm) + shifted * bm).astype(np.float32)
        # calmer velvet: pull the brightest glitter specks down (folds stay readable)
        def calm(im, m, amt):
            lum = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
            k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(6 * S) | 1,) * 2)
            th = np.clip(lum - cv2.morphologyEx(lum, cv2.MORPH_OPEN, k), 0, None)
            th = cv2.GaussianBlur(th, (0, 0), 0.5 * S)
            return im - (amt * th * m)[..., None] * im / (lum[..., None] + 0.04)
        velvet = ~(self.glass | self.stand)
        self.BGplate = calm(self.BGplate, velvet.astype(np.float32), 0.55).astype(np.float32)
        floor = (self.Y > 1217).astype(np.float32) * (1 - self.BLm)
        self.FRplate = calm(self.FRplate, floor, 0.55).astype(np.float32)
        # depth ramps for the parallax
        self.ramp_bg = sstep(1050, 640, Y).astype(np.float32)

    # --------------------------------------------------------------- disco balls
    def _balls(self):
        S, X, Y = self.S, self.X, self.Y
        self.balls = []
        for (cx, cy, r) in BALLS:
            u, v = (X - cx) / r, (Y - cy) / r
            m = np.clip((1 - np.sqrt(u * u + v * v)) * r * S / 1.5, 0, 1).astype(np.float32)
            ys, xs = np.where(m > 0)
            sl = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
            uu, vv = u[sl], v[sl]
            Z = np.sqrt(np.clip(1 - uu * uu - vv * vv, 0, 1))
            self.balls.append(dict(c=(cx, cy, r), sl=sl, m=m[sl], lat=np.arcsin(np.clip(-vv, -1, 1)), lon=np.arctan2(uu, Z)))
        bx, by, br = BALL3
        self.ball3 = np.clip((1 - np.sqrt(((X - bx) / br) ** 2 + ((Y - by) / br) ** 2)) * br / 4, 0, 1).astype(np.float32)
        self.bt = [dict(lon=rng.uniform(0, 2 * np.pi, 60), lat=np.arcsin(rng.uniform(-0.85, 0.85, 60)),
                        g=rng.uniform(0.4, 1.0, 60), tilt=rng.normal(0, 0.35, 60)) for _ in BALLS]

    def balls_img(self, rot):
        S, tex = self.S, self.orig
        win, bl = np.radians(90), np.radians(14)
        out = tex.copy()
        for b in self.balls:
            cx, cy, r = b['c']
            pw = np.mod(b['lon'] - rot + win / 2, win) - win / 2
            w2 = np.clip((np.abs(pw) - (win / 2 - bl)) / (2 * bl), 0, 0.5)[..., None]
            pp = pw - np.sign(pw) * win
            cl = np.cos(b['lat'])
            s1 = remap(tex, self.px(cx + r * cl * np.sin(pw)), self.py(cy - r * np.sin(b['lat'])))
            s2 = remap(tex, self.px(cx + r * cl * np.sin(pp)), self.py(cy - r * np.sin(b['lat'])))
            sm = s1 * (1 - w2) + s2 * w2
            lo_o = cv2.GaussianBlur(tex[b['sl']], (0, 0), 4 * S)
            sm = sm + 0.7 * (lo_o - cv2.GaussianBlur(sm, (0, 0), 4 * S))
            m = b['m'][..., None]
            out[b['sl']] = out[b['sl']] * (1 - m) + sm * m
        b3 = self.ball3[..., None]
        return out * (1 - b3) + tex * b3

    # --------------------------------------------------------------- facet glints
    def _facets(self):
        phi = np.radians(np.arange(-40, 40.01, 0.25)).astype(np.float32)
        lev = np.arange(566, 830, 1.0).astype(np.float32)
        P, L = np.meshgrid(phi, lev)
        xc, a = lerp_prof(L); k = kratio(L)
        U = remap(self.gplate, self.px(xc + a * np.sin(P)), self.py(L + k * a * np.cos(P)))
        g = cv2.cvtColor(U, cv2.COLOR_BGR2GRAY)
        hp = g - cv2.GaussianBlur(g, (0, 0), 4)
        mx = cv2.dilate(hp, np.ones((5, 9), np.uint8))
        pk = (hp >= mx) & (hp > 0.07) & (np.abs(P) <= np.radians(36))
        yy, xx = np.where(pk)
        F = np.array([(phi[xx[i]] + w * WIN, lev[yy[i]], hp[yy[i], xx[i]]) for i in range(len(yy)) for w in range(5)], np.float32)
        self.f_phi, self.f_lev, self.f_s = F[:, 0], F[:, 1], F[:, 2] / F[:, 2].max()
        n = len(F)
        self.f_tilt = rng.normal(0, np.radians(14), n).astype(np.float32)
        self.f_gain = rng.uniform(0.3, 1.0, n).astype(np.float32) * (0.3 + 0.7 * self.f_s)

    def facet_glints(self, buf, theta, boost):
        psi = np.mod(self.f_phi + theta + np.pi, 2 * np.pi) - np.pi
        vis = np.abs(psi) < np.radians(75)
        q = psi + self.f_tilt
        sig = np.radians(4.0)
        I = (np.exp(-((q - np.radians(-32)) / sig) ** 2) + 0.7 * np.exp(-((q - np.radians(38)) / sig) ** 2))
        I = I * self.f_gain * vis * np.cos(psi).clip(0.2, 1) ** 0.5
        xc, a = lerp_prof(self.f_lev); k = kratio(self.f_lev)
        x = xc + a * np.sin(psi); y = self.f_lev + k * a * np.cos(psi)
        I = I + boost(x, y, self.f_lev) * self.f_gain * vis
        for i in np.where(I > 0.12)[0]:
            Ii = min(I[i], 1.2)
            stamp(buf, self.star.get(1.6 + 4.0 * Ii, rays=0.22 if Ii > 0.75 else 0.0), self.px(x[i]), self.py(y[i]),
                  np.array([0.92, 0.96, 1.0]) * Ii * 0.85)

    # --------------------------------------------------------------- velvet shimmer (subtle)
    def _glitter(self):
        S = self.S
        lum = cv2.cvtColor(self.BGplate, cv2.COLOR_BGR2GRAY)
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(7 * S) | 1,) * 2)
        th = np.clip(lum - cv2.morphologyEx(lum, cv2.MORPH_OPEN, k) - 0.05, 0, None)
        th[(self.glass | self.stand)] = 0
        n, lab = cv2.connectedComponents((th > 0.03).astype(np.uint8))
        self.g_lab = lab.astype(np.int32)
        self.g_hp = (cv2.GaussianBlur(th, (0, 0), 0.6 * S)[..., None] * self.BGplate / (lum[..., None] + 0.05)).astype(np.float32)
        self.g_ph = rng.uniform(0, 2 * np.pi, n).astype(np.float32)
        self.g_fr = rng.uniform(0.15, 0.6, n).astype(np.float32)

    def glitter(self, t):
        f = 0.5 + 0.5 * np.sin(2 * np.pi * self.g_fr * t + self.g_ph)
        f = (f ** 4 * 0.9 - 0.25).astype(np.float32)
        f[0] = 0
        return self.BGplate + self.g_hp * f[self.g_lab][..., None] * 0.35

    # --------------------------------------------------------------- smoke
    def _smoke_sim(self):
        r = np.random.default_rng(5)
        nw = 9
        kk = r.uniform(2 * np.pi / 260, 2 * np.pi / 70, nw)
        ang = r.uniform(0, 2 * np.pi, nw)
        self.w_k = np.stack([kk * np.cos(ang), kk * np.sin(ang)], 1)
        self.w_om = r.uniform(0.3, 1.1, nw); self.w_ph = r.uniform(0, 2 * np.pi, nw)
        self.w_A = r.uniform(0.6, 1.0, nw) / kk * 7.0

        def curl(x, y, t):
            vx = np.zeros_like(x); vy = np.zeros_like(x)
            for j in range(nw):
                arg = self.w_k[j, 0] * x + self.w_k[j, 1] * y + self.w_om[j] * t + self.w_ph[j]
                c = self.w_A[j] * np.cos(arg)
                vx += c * self.w_k[j, 1]; vy -= c * self.w_k[j, 0]
            return vx, vy
        dt = 1 / 60.0
        steps = int(DUR / dt) + 2
        P = dict(x=[], y=[], vx=[], vy=[], born=[], kind=[], life=[], s0=[], a0=[])

        def gap_point(t):
            # right end of the lid disc, transformed by the hand pose
            rr, tx, ty = hand_pose(t)
            th = np.radians(rr); c, s = np.cos(th), np.sin(th)
            v = np.array([548.0, 362.0]) - np.array(LID_PIVOT)
            return np.array([c * v[0] - s * v[1] + tx, s * v[0] + c * v[1] + ty])
        frames = {}
        acc = {0: 0.0, 1: 0.0, 2: 0.0}
        for i in range(steps):
            t = i * dt
            # emitters: rate (particles/s)
            gap = sstep(T_TILT0 + 0.15, T_TILT1, t) * (1 - sstep(T_LIFT0 + 0.25, T_LIFT0 + 0.9, t))
            rates = {0: 110 * gap, 1: 220 * np.exp(-max(0, t - T_LIFT0) / 0.6) * (t > T_LIFT0 + 0.05),
                     2: 36 * sstep(2.8, 3.6, t) * (1 - sstep(6.9, 7.5, t))}
            for kind, rate in rates.items():
                acc[kind] += rate * dt
                while acc[kind] >= 1:
                    acc[kind] -= 1
                    if kind == 0:
                        # narrow ribbon squeezing out of the gap between lid and rim (right side)
                        g = gap_point(t)
                        P['x'].append(g[0] - 3 + r.normal(0, 0.4)); P['y'].append(g[1] + 0.32 * (RIM_C[1] - 2 - g[1]) + r.normal(0, 0.5))
                        P['vx'].append(r.normal(72, 3)); P['vy'].append(-5 + 6 * np.sin(2 * np.pi * 0.55 * t) + 4 * np.sin(2 * np.pi * 1.3 * t + 1) + r.normal(0, 1.2))
                        P['life'].append(r.uniform(2.4, 3.4)); P['s0'].append(r.uniform(0.9, 1.4)); P['a0'].append(r.uniform(0.09, 0.12))
                    elif kind == 1:
                        a_ = r.uniform(0, 2 * np.pi); rr_ = np.sqrt(r.uniform(0, 1)) * 0.95
                        P['x'].append(IN_C[0] + IN_A * rr_ * np.cos(a_)); P['y'].append(IN_C[1] + IN_B * rr_ * np.sin(a_) - 4)
                        P['vx'].append(30 * rr_ * np.cos(a_) + r.normal(-6, 10)); P['vy'].append(r.normal(-55, 18))
                        P['life'].append(r.uniform(1.6, 2.6)); P['s0'].append(r.uniform(4, 7)); P['a0'].append(r.uniform(0.018, 0.03))
                    else:
                        # thin late strands curling up from the drink into the key light
                        P['x'].append(470 + 26 * np.sin(0.7 * t) + r.normal(0, 0.6)); P['y'].append(r.normal(551, 0.6))
                        P['vx'].append(4 + 8 * np.sin(2 * np.pi * 0.45 * t) + r.normal(0, 1)); P['vy'].append(r.normal(-20, 1.5))
                        P['life'].append(r.uniform(3.2, 4.4)); P['s0'].append(r.uniform(0.8, 1.2)); P['a0'].append(r.uniform(0.035, 0.05))
                    P['born'].append(t); P['kind'].append(kind)
            if P['x']:
                x = np.array(P['x']); y = np.array(P['y'])
                vx = np.array(P['vx']); vy = np.array(P['vy'])
                kd = np.array(P['kind'])
                cx_, cy_ = curl(x, y, t)
                damp = np.exp(-dt / np.where(kd == 0, 1.4, np.where(kd == 1, 0.7, 0.6)))
                vx = vx * damp + (cx_ * 0.9) * (1 - damp)
                vy = vy * damp + (cy_ * 0.9 - 24) * (1 - damp)
                x = x + vx * dt; y = y + vy * dt
                P['x'], P['y'], P['vx'], P['vy'] = list(x), list(y), list(vx), list(vy)
            # record at frame times (dt = 1/60 -> every 2nd step)
            if i % 2 == 0 and i // 2 < NF:
                frames[i // 2] = (np.array(P['x']), np.array(P['y']), t - np.array(P['born']),
                                  np.array(P['kind']), np.array(P['life']), np.array(P['s0']), np.array(P['a0']))
        self.smoke_frames = frames
        # static fine noise to break the puffs into wisps
        nz = rng.normal(size=(256, 256)).astype(np.float32)
        nz = cv2.GaussianBlur(nz, (0, 0), 3) * 1.0 + cv2.GaussianBlur(nz, (0, 0), 1.2) * 0.5
        self.smk_noise = (nz - nz.min()) / (nz.max() - nz.min())
        h_, w_ = self.opening.shape
        fz = cv2.resize(self.smk_noise, (w_, h_), interpolation=cv2.INTER_CUBIC)
        self.fog_nz = cv2.GaussianBlur(fz, (0, 0), 2 * self.S).astype(np.float32)
        self.fog_nz = (self.fog_nz - self.fog_nz.mean()) / (self.fog_nz.std() + 1e-6) * 0.22 + 0.5

    def smoke_layer(self, fi, t):
        """Returns (alpha, colour) at canvas resolution."""
        q = 2
        H, W = self.H // q, self.W // q
        dens = np.zeros((H, W), np.float32)
        fil = np.zeros((H, W), np.float32)
        if fi not in self.smoke_frames:
            return None
        x, y, age, kind, life, s0, a0 = self.smoke_frames[fi]
        if len(x) == 0:
            return None
        alive = age < life
        for i in np.where(alive)[0]:
            g = age[i] / life[i]
            gr = ((2.0, 1.0), (4.5, 1.5), (0.8, 0.3))[kind[i]]
            sig = s0[i] + gr[0] * age[i] + gr[1] * age[i] ** 2
            amp = a0[i] * sstep(0, 0.08 if kind[i] == 1 else 0.012, g) * (1 - sstep(0.3 if kind[i] == 2 else 0.45, 1.0, g))
            if kind[i] != 1:
                amp *= (s0[i] / sig) ** 0.8      # a filament thins out as it spreads
            sp = sig * self.S / q
            if sp < 0.6 or amp <= 0:
                continue
            key = int(sp * 4)
            k = self._gk(key)
            stamp(dens if kind[i] == 1 else fil, k, self.px(x[i]) / q, self.py(y[i]) / q, amp * 2.2)
        # break the billow up into wisps; filaments stay continuous
        nz = cv2.resize(self.smk_noise, (W, H), interpolation=cv2.INTER_CUBIC)
        nz = np.roll(nz, -int(t * 18 * self.S / q), axis=0)
        dens = dens * (0.45 + 1.1 * nz) + fil * (0.8 + 0.4 * nz)
        dens = cv2.resize(dens, (self.W, self.H), interpolation=cv2.INTER_LINEAR)
        alpha = 1 - np.exp(-dens * 1.6)
        return alpha

    _gkc = {}

    def _gk(self, key):
        if key not in self._gkc:
            s = key / 4
            R = int(s * 3) + 1
            yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
            self._gkc[key] = np.exp(-(xx * xx + yy * yy) / (2 * s * s)).astype(np.float32)
        return self._gkc[key]

    # --------------------------------------------------------------- disco-ball reflections
    def _spots(self):
        r = np.random.default_rng(21)
        n = 22
        self.sp = []
        for i in range(n):
            t0 = r.uniform(-2, 7.0); life = r.uniform(2.2, 4.5)
            x0 = r.uniform(170, 900); y0 = r.uniform(80, 1150)
            ang = r.uniform(np.radians(160), np.radians(200))   # mostly leftward drift
            sp_ = r.uniform(18, 42)
            self.sp.append(dict(t0=t0, life=life, x0=x0, y0=y0, vx=sp_ * np.cos(ang), vy=sp_ * np.sin(ang) * 0.4 - 4,
                                s=r.uniform(4.5, 7.5), g=r.uniform(0.3, 0.6), sq=r.uniform(2.2, 3.2)))

    def spots(self, buf, t, sbg):
        for s in self.sp:
            g = (t - s['t0']) / s['life']
            if g <= 0 or g >= 1:
                continue
            amp = s['g'] * sstep(0, 0.2, g) * (1 - sstep(0.7, 1, g))
            x = s['x0'] + s['vx'] * (t - s['t0'])
            y = s['y0'] + s['vy'] * (t - s['t0'])
            depth = float(sstep(1050, 640, y)) if y < 1058 else -0.8
            x += sbg * depth
            sx = s['s'] * self.S * (1 + 0.15 * abs(s['vx']) / 40)
            stamp(buf, blob(sx, s['s'] * self.S, s['sq']), self.px(x), self.py(y), amp)

    # --------------------------------------------------------------- static helpers
    def _statics(self):
        S, X, Y = self.S, self.X, self.Y
        # contact shadow on the stand top around the glass foot (outside the glass)
        e1 = ((X - 488) / 152) ** 2 + ((Y - 842) / 66) ** 2
        cs = np.exp(-np.clip(e1 - 1, 0, None) * 9) * (e1 > 0.92)
        cs = cv2.GaussianBlur(cs.astype(np.float32), (0, 0), 3 * S) * self.stand * (~self.glass)
        e2 = ((X - 489) / 95) ** 2 + ((Y - 1056) / 12) ** 2
        cs2 = np.exp(-e2 * 1.5) * (1 - self.stand) * (Y < 1058.5)
        self.cshadow = np.clip(cs * 0.42 + cs2 * 0.35, 0, 0.6).astype(np.float32)[..., None]
        # vignette in window coordinates
        ow, oh = int(round(WW * S)), int(round(CH * S))
        yy, xx = np.mgrid[0:oh, 0:ow].astype(np.float32)
        vx, vy = (xx / ow - 0.5) * 2, (yy / oh - 0.5) * 2
        self.vign = (1 - 0.22 * sstep(0.6, 1.5, np.sqrt(vx * vx * 0.8 + vy * vy))).astype(np.float32)[..., None]
        # soft key light pool the smoke drifts through
        self.light = np.exp(-(((X - 560) / 170) ** 2 + ((Y - 430) / 150) ** 2)).astype(np.float32)

    # --------------------------------------------------------------- one frame
    def frame(self, fi):
        S = self.S
        t = fi / FPS
        th = glass_theta(t)
        a = arc(t)
        sbg, sfr, sbl = 36 * a, -28 * a, -44 * a
        X, Y = self.X, self.Y
        # backdrop with depth-dependent shift
        bgsrc = self.glitter(t)
        bg = remap(bgsrc, self.px(X - sbg * self.ramp_bg), self.py(Y), cv2.INTER_LINEAR)
        img = bg
        # glass + stand (pivot of the move)
        gsl = self.gsl
        gimg = self.gplate.copy()
        gl = self.glass_img(th)
        # base refraction: flipped, magnified backdrop moving against the camera
        xb = 488 - (X[gsl] - 488) * 0.55 + sbg * 0.9
        yb = 700 + (Y[gsl] - 840) * 0.6
        refr = remap(bg, self.px(xb), self.py(yb), cv2.INTER_LINEAR)
        bm = self.base_m[..., None]
        gl = gl * (1 - 0.16 * bm) + refr * 0.16 * bm + 0.05 * bm * refr
        # soft reflection travelling across the cut-glass foot
        tc = (t - 3.0) / 2.2
        if 0 < tc < 1:
            phc = np.radians(-75 + 150 * sstep5(tc))
            band = np.exp(-((self.b_phi - phc) / 0.16) ** 2) * self.base_m * np.sin(np.pi * tc) ** 0.7
            gl = screen(gl, band[..., None] * 0.22 * np.array([0.95, 0.97, 1.0], np.float32))
        else:
            phc = None
        gimg[gsl] = gl
        gimg = gimg * (1 - self.cshadow)
        # lid proximity shadow on the glass top
        rr, tx, ty = hand_pose(t)
        prox = float(np.exp(-max(0.0, (LID_REST[1] - ty)) / 45.0)) * (1 - sstep(4.0, 4.6, t))
        if prox > 0.01:
            sh = self.opening * prox * 0.5
            gimg[gsl] = gimg[gsl] * (1 - sh[..., None])
        m = self.GLm[..., None]
        img = img * (1 - m) + gimg * m
        # garnish
        rgb, al = self.peel_layer(th)
        bx0, by0, bx1, by1 = self.pbox
        o = img[by0:by1, bx0:bx1]
        o[:] = o * (1 - al[..., None]) + rgb * al[..., None]
        # mouth fog: trapped smoke clearing once the lid lifts
        fog = (1 - sstep(T_LIFT0, T_LIFT0 + 1.9, t)) * 0.55
        if fog > 0.005:
            o = img[gsl]
            h_, w_ = self.opening.shape
            cx_, cy_ = self.px(IN_C[0]) - self.gsl[1].start, self.py(IN_C[1]) - self.gsl[0].start
            # swirl in the plane of the opening (rotation squashed into the rim ellipse)
            kq, an = IN_B / IN_A, 0.35 * t
            L = np.array([[np.cos(an), -np.sin(an) / kq], [kq * np.sin(an), np.cos(an)]])
            Mr = np.hstack([L, (np.array([cx_, cy_]) - L @ np.array([cx_, cy_]))[:, None]]).astype(np.float32)
            nzf = cv2.warpAffine(self.fog_nz, Mr, (w_, h_), borderMode=cv2.BORDER_REFLECT)
            f = (self.opening * fog * np.clip(0.45 + 0.9 * nzf, 0, 1.2))[..., None]
            o[:] = o * (1 - f) + np.array([0.82, 0.80, 0.86], np.float32) * f
        # smoke (behind the hand for the ribbon's first instants is not needed)
        sm = self.smoke_layer(fi, t)
        # hand + lid
        hrgb, ha = self.hand_layer(t)
        img = img * (1 - ha[..., None]) + hrgb
        if sm is not None:
            lit = (0.62 + 0.42 * self.light)[..., None]
            col = np.array([0.86, 0.86, 0.92], np.float32) * lit
            img = img * (1 - sm[..., None]) + col * sm[..., None]
        # foreground frame (moves opposite to the backdrop)
        frs = sfr + (sbl - sfr) * sstep(1216, 1350, Y)
        fr = remap(self.FRplate, self.px(X - frs), self.py(Y), cv2.INTER_LINEAR)
        frm = remap(self.FRm, self.px(X - frs), self.py(Y), cv2.INTER_LINEAR)[..., None]
        img = img * (1 - frm) + fr * frm
        # disco balls (nearest)
        bimg = self.balls_img(np.radians(55) * t / DUR)
        bl = remap(bimg, self.px(X - sbl), self.py(Y), cv2.INTER_LINEAR)
        blm = remap(self.BLm, self.px(X - sbl), self.py(Y), cv2.INTER_LINEAR)[..., None]
        img = img * (1 - blm) + bl * blm
        # light: ball reflections, facet glints
        spot = np.zeros(img.shape[:2], np.float32)
        self.spots(spot, t, sbg)
        spot = (spot * (1 - 0.6 * self.GLm))[..., None]
        hpb = np.clip(bg - cv2.GaussianBlur(bg, (0, 0), 1.5 * S), 0, None)
        img = img * (1 + 0.9 * spot) + spot * (hpb * 1.5 + np.array([0.02, 0.02, 0.03], np.float32))
        lights = np.zeros_like(img)

        def boost(x, y, lev):
            if phc is None:
                return np.zeros_like(x)
            ph = np.arcsin(np.clip((x - lerp_prof(lev)[0]) / lerp_prof(lev)[1], -1, 1))
            return np.exp(-((ph - phc) / 0.12) ** 2) * (lev > 785) * 0.9 * np.sin(np.pi * tc)
        self.facet_glints(lights, th, boost)
        for (cx, cy, r), bt in zip(BALLS, self.bt):
            lon = bt['lon'] + np.radians(55) * t / DUR
            Z = np.cos(bt['lat']) * np.cos(lon)
            q = np.sin(lon) + bt['tilt']
            I = bt['g'] * (Z > 0.15) * (np.exp(-((q + 0.45) / 0.06) ** 2) + 0.8 * np.exp(-((q - 0.5) / 0.06) ** 2))
            for i in np.where(I > 0.15)[0]:
                x = cx + sbl + r * np.cos(bt['lat'][i]) * np.sin(lon[i]); y = cy - r * np.sin(bt['lat'][i])
                stamp(lights, self.star.get(1.8 + 3.5 * I[i], rays=0.25), self.px(x), self.py(y), np.array([1.0, 0.97, 0.95]) * I[i] * 0.9)
        img = screen(img, lights)
        # camera: crop the 9:16 window with a slow push
        z = zoom(t)
        cxu, cyu = 500.0, 720.0
        M = np.array([[z, 0, S * (cxu * (1 - z) + z * OX - WX0)], [0, z, S * (cyu * (1 - z))]], np.float32)
        ow, oh = int(round(WW * S)), int(round(CH * S))
        img = cv2.warpAffine(img, M, (ow, oh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        # bloom (highlights only)
        img = np.clip(img, 0, 1)
        lum = img.max(2)
        bp = img * sstep(0.86, 1.0, lum)[..., None]
        small = cv2.resize(bp, (ow // 4, oh // 4), interpolation=cv2.INTER_AREA)
        bloom = cv2.GaussianBlur(small, (0, 0), 2.0) * 0.35 + cv2.GaussianBlur(small, (0, 0), 7.0) * 0.25
        img = screen(img, cv2.resize(bloom, (ow, oh), interpolation=cv2.INTER_LINEAR))
        # grade: keep velvet folds readable (no lifted blacks), slight warmth, vignette
        img = np.clip(img, 0, 1)
        img = img * img * (3 - 2 * img) * 0.18 + img * 0.82
        img = img * self.vign
        grain = np.random.default_rng(fi).normal(0, 0.006, img.shape[:2]).astype(np.float32)[..., None]
        img = np.clip(img + grain, 0, 1)
        return (img * 255 + 0.5).astype(np.uint8)


if __name__ == '__main__':
    out = sys.argv[1]
    S = float(sys.argv[2]) if len(sys.argv) > 2 else S_FINAL
    os.makedirs(out, exist_ok=True)
    r = Reveal(S)
    frames = [int(v) for v in sys.argv[3:]] if len(sys.argv) > 3 else range(NF)
    for fi in frames:
        cv2.imwrite(os.path.join(out, f'f{fi:04d}.png'), r.frame(fi), [cv2.IMWRITE_PNG_COMPRESSION, 1])
