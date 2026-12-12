"""Disco-ball cocktail: 360 spin + disco lights.  python3 render.py OUTDIR [SC] [frames...]"""
import numpy as np, cv2, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import *

FPS = 30
DUR = 16.0
NF = int(FPS * DUR)
GC = (490.0, 700.0)  # glass centre (1080 units)

rng = np.random.default_rng(7)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def screen(base, add):
    return 1 - (1 - base) * (1 - np.clip(add, 0, None))


def periodic_noise(shape, beta, seed):
    """Noise periodic in every axis with ~1/f^beta spectrum, normalised to 0..1."""
    r = np.random.default_rng(seed)
    f = [np.fft.fftfreq(n) for n in shape]
    F = np.meshgrid(*f, indexing='ij')
    k = np.sqrt(sum(x * x for x in F))
    k[(0,) * len(shape)] = 1
    spec = (r.normal(size=shape) + 1j * r.normal(size=shape)) / k ** beta
    spec[(0,) * len(shape)] = 0
    n = np.real(np.fft.ifftn(spec))
    n = (n - n.mean()) / n.std()
    return (0.5 + 0.18 * n).astype(np.float32)


class Star:
    """Cache of 4-point star sprites."""

    def __init__(self, SC):
        self.SC = SC
        self.cache = {}

    def get(self, size):
        key = int(round(size * 4))
        if key in self.cache:
            return self.cache[key]
        s = key / 4 * self.SC
        R = int(s * 3.2) + 3
        y, x = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
        r = np.sqrt(x * x + y * y) + 1e-3
        core = np.exp(-(r / (0.16 * s + 0.6)) ** 2) * 1.0 + np.exp(-(r / (0.5 * s + 1)) ** 2) * 0.35
        w = 0.05 * s + 0.55
        ray = np.exp(-np.abs(x) / (0.9 * s)) * np.exp(-(y / w) ** 2) + np.exp(-np.abs(y) / (1.15 * s)) * np.exp(-(x / w) ** 2)
        u, v = (x + y) / 1.414, (x - y) / 1.414
        dia = (np.exp(-np.abs(u) / (0.32 * s)) * np.exp(-(v / w) ** 2) + np.exp(-np.abs(v) / (0.32 * s)) * np.exp(-(u / w) ** 2)) * 0.35
        k = core + 0.85 * ray + dia
        k *= smoothstep(R, R * 0.6, r)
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


def gauss_sprite(sx, sy):
    R = int(max(sx, sy) * 3) + 2
    y, x = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
    return np.exp(-(x / sx) ** 2 - (y / sy) ** 2) * 0.85 + np.exp(-(x / (2.6 * sx)) ** 2 - (y / (2.6 * sy)) ** 2) * 0.22


class Renderer:
    def __init__(self, SC=2):
        self.sc = Scene(SC)
        self.S = SC
        sc = self.sc
        self.star = Star(SC)
        X, Y = sc.X, sc.Y
        self.glassm = cv2.GaussianBlur(sc.glass.astype(np.float32), (0, 0), 1.5 * SC)
        self._glitter()
        self._facets()
        self._balls()
        self._spots()
        self._particles()
        self._smoke_init()
        self._frame_glints()
        # static radial maps
        self.rad = np.sqrt((X - GC[0]) ** 2 + ((Y - GC[1]) * 1.1) ** 2)
        q = 4
        yq, xq = np.mgrid[0:H0 // q, 0:W0 // q].astype(np.float32) * q
        self.ang_q = np.arctan2(yq - GC[1], xq - GC[0])
        self.rad_q = np.sqrt((xq - GC[0]) ** 2 + (yq - GC[1]) ** 2)
        nr = 9
        self.ray_b = rng.uniform(0, np.pi, nr); self.ray_w = rng.uniform(0.012, 0.05, nr)
        self.ray_g = rng.uniform(0.4, 1.0, nr); self.ray_k = rng.integers(1, 4, nr); self.ray_p = rng.uniform(0, 6.28, nr)
        vx, vy = (X - 540) / 540, (Y - 675) / 675
        self.vign = (1 - 0.32 * smoothstep(0.55, 1.45, np.sqrt(vx * vx + vy * vy))).astype(np.float32)[..., None]

    # ------------------------------------------------------------------ glitter
    def _glitter(self):
        sc, S = self.sc, self.S
        lum = cv2.cvtColor(sc.plate, cv2.COLOR_BGR2GRAY)
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(7 * S) | 1,) * 2)
        th = lum - cv2.morphologyEx(lum, cv2.MORPH_OPEN, k)
        excl = (sc.glass | (sc.lid > 0.1))
        th[excl] = 0
        th = np.clip(th - 0.04, 0, None)
        n, lab = cv2.connectedComponents((th > 0.03).astype(np.uint8))
        self.g_lab = lab
        self.g_hp = cv2.GaussianBlur(th, (0, 0), 0.6 * S)[..., None] * sc.plate / (lum[..., None] + 0.05)
        self.g_n = n
        self.g_phase = rng.uniform(0, 2 * np.pi, n).astype(np.float32)
        self.g_freq = rng.integers(2, 9, n).astype(np.float32)
        self.g_amp = rng.uniform(0.25, 1.7, n).astype(np.float32)
        # brightest specks become star glints
        ys, xs = np.where(th > 0.25)
        idx = rng.permutation(len(xs))[:400]
        self.g_star = [(xs[i] / S, ys[i] / S, rng.uniform(0, 1), rng.integers(1, 4), rng.uniform(1.5, 4.5)) for i in idx]

    def glitter(self, img, t):
        ph = 2 * np.pi * t / DUR
        f = 0.5 + 0.5 * np.sin(self.g_freq * ph + self.g_phase)
        f = f ** 3 * self.g_amp
        f[0] = 0
        m = f[self.g_lab][..., None]
        return img + self.g_hp * m * 0.55

    # ------------------------------------------------------------------ glass facets
    def _facets(self):
        sc = self.sc
        phi = np.radians(np.arange(-40, 40.01, 0.25)).astype(np.float32)
        lev = np.arange(566, 830, 1.0).astype(np.float32)
        P, L = np.meshgrid(phi, lev)
        xc, a = lerp_prof(L); k = kratio(L)
        U = remap(sc.plate, (xc + a * np.sin(P)) * self.S, (L + k * a * np.cos(P)) * self.S)
        g = cv2.cvtColor(U, cv2.COLOR_BGR2GRAY)
        hp = g - cv2.GaussianBlur(g, (0, 0), 4)
        mx = cv2.dilate(hp, np.ones((5, 9), np.uint8))
        pk = (hp >= mx) & (hp > 0.06) & (np.abs(P) <= np.radians(36))
        yy, xx = np.where(pk)
        F = []
        for i in range(len(yy)):
            for w in range(5):
                F.append((phi[xx[i]] + w * WIN, lev[yy[i]], hp[yy[i], xx[i]]))
        F = np.array(F, np.float32)
        self.f_phi, self.f_lev, self.f_s = F[:, 0], F[:, 1], F[:, 2] / F[:, 2].max()
        n = len(F)
        self.f_tilt = rng.normal(0, np.radians(14), n).astype(np.float32)
        self.f_gain = rng.uniform(0.4, 1.0, n).astype(np.float32) * (0.4 + 0.6 * self.f_s)
        self.f_col = np.array([[1.0, 0.95, 0.92], [0.85, 0.92, 1.0], [0.95, 0.85, 1.0], [0.8, 1.0, 1.0]], np.float32)[rng.integers(0, 4, n)]

    def facet_glints(self, buf, theta):
        psi = np.mod(self.f_phi + theta + np.pi, 2 * np.pi) - np.pi
        vis = np.abs(psi) < np.radians(78)
        q = psi + self.f_tilt
        sig = np.radians(4.5)
        I = (np.exp(-((q - np.radians(-32)) / sig) ** 2) + 0.8 * np.exp(-((q - np.radians(38)) / sig) ** 2)
             + 0.5 * np.exp(-((q - np.radians(5)) / (sig * 0.7)) ** 2))
        I = I * self.f_gain * vis * np.cos(psi).clip(0.2, 1) ** 0.5
        sel = np.where(I > 0.08)[0]
        xc, a = lerp_prof(self.f_lev); k = kratio(self.f_lev)
        x = xc + a * np.sin(psi); y = self.f_lev + k * a * np.cos(psi)
        for i in sel:
            size = 2.5 + 11.0 * I[i] ** 1.5
            stamp(buf, self.star.get(size), x[i] * self.S, y[i] * self.S, self.f_col[i] * min(I[i], 1.3) * 1.45)

    # ------------------------------------------------------------------ disco balls
    def _balls(self):
        sc, S = self.sc, self.S
        X, Y = sc.X, sc.Y
        self.balls = []
        for (cx, cy, r) in BALLS:
            u = (X - cx) / r; v = (Y - cy) / r
            rho2 = u * u + v * v
            m = np.clip((1 - np.sqrt(rho2)) * r / 1.5, 0, 1).astype(np.float32)
            ys, xs = np.where(m > 0)
            box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
            sl = (slice(box[1], box[3]), slice(box[0], box[2]))
            uu, vv = u[sl], v[sl]
            Z = np.sqrt(np.clip(1 - uu * uu - vv * vv, 0, 1))
            lat = np.arcsin(np.clip(-vv, -1, 1))
            lon = np.arctan2(uu, Z)
            self.balls.append(dict(c=(cx, cy, r), sl=sl, m=m[sl], lat=lat, lon=lon))
        bx, by, br = BALL3
        self.ball3 = np.clip((1 - np.sqrt(((X - bx) / br) ** 2 + ((Y - by) / br) ** 2)) * br / 4, 0, 1).astype(np.float32)
        # ball tile glints: random tiles on the sphere
        self.bt = []
        for bi in range(len(BALLS)):
            n = 70
            self.bt.append(dict(lon=rng.uniform(0, 2 * np.pi, n), lat=np.arcsin(rng.uniform(-0.85, 0.85, n)),
                                g=rng.uniform(0.4, 1.0, n), tilt=rng.normal(0, 0.35, n)))

    def balls_frame(self, img, theta):
        S = self.S
        tex = self.sc.plate
        win, bl = np.radians(90), np.radians(14)
        out = img.copy()
        for b in self.balls:
            cx, cy, r = b['c']
            ph = b['lon'] - theta
            pw = np.mod(ph + win / 2, win) - win / 2
            w2 = np.clip((np.abs(pw) - (win / 2 - bl)) / (2 * bl), 0, 0.5)[..., None]
            pp = pw - np.sign(pw) * win
            cl = np.cos(b['lat'])
            def xy(p):
                return (cx + r * cl * np.sin(p)) * S, (cy - r * np.sin(b['lat'])) * S
            s1 = remap(tex, *xy(pw)); s2 = remap(tex, *xy(pp))
            sm = s1 * (1 - w2) + s2 * w2
            # keep the original large-scale shading of the ball
            o = img[b['sl']]
            lo_o = cv2.GaussianBlur(tex[b['sl']], (0, 0), 4 * S)
            lo_r = cv2.GaussianBlur(sm, (0, 0), 4 * S)
            sm = sm + 0.7 * (lo_o - lo_r)
            m = b['m'][..., None]
            out[b['sl']] = o * (1 - m) + sm * m
        b3 = self.ball3[..., None]
        out = out * (1 - b3) + img * b3
        return out

    def ball_glints(self, buf, theta):
        S = self.S
        for (cx, cy, r), bt in zip(BALLS, self.bt):
            lon = bt['lon'] + theta
            Z = np.cos(bt['lat']) * np.cos(lon)
            vis = Z > 0.15
            q = np.sin(lon) + bt['tilt']
            I = bt['g'] * vis * (np.exp(-((q + 0.45) / 0.07) ** 2) + 0.8 * np.exp(-((q - 0.5) / 0.07) ** 2))
            for i in np.where(I > 0.15)[0]:
                x = cx + r * np.cos(bt['lat'][i]) * np.sin(lon[i]); y = cy - r * np.sin(bt['lat'][i])
                stamp(buf, self.star.get(2.5 + 8 * I[i]), x * S, y * S, np.array([1.0, 0.97, 0.95]) * I[i] * 1.2)
        # foreground blurry ball: soft twinkles
        bx, by, br = BALL3
        for j in range(6):
            ph = theta + j * 1.047
            I = max(0, np.sin(ph * 1.0 + j)) ** 6
            if I > 0.05:
                x = bx + 0.6 * br * np.sin(j * 2.1 + theta); y = by - br * (0.2 + 0.08 * j)
                stamp(buf, self.star.get(4 + 8 * I), x * S, y * S, np.array([1.0, 0.98, 0.98]) * I * 0.8)

    # ------------------------------------------------------------------ disco spots + beams
    def _spots(self):
        n = 160
        self.sp_a = rng.uniform(0, 2 * np.pi, n)
        self.sp_e = np.arcsin(rng.uniform(-0.55, 0.62, n))
        self.sp_s = rng.uniform(4.5, 10.5, n)
        self.sp_g = rng.uniform(0.35, 1.0, n)
        cols = np.array([[0.96, 0.97, 1.0], [0.78, 0.9, 1.0], [0.9, 0.82, 1.0], [0.98, 0.93, 0.95], [0.7, 0.86, 1.0]], np.float32)
        self.sp_c = cols[rng.integers(0, len(cols), n)]
        self.sp_beam = rng.uniform(0, 1, n) < 0.45
        self.sp_ff = rng.integers(2, 6, n); self.sp_fp = rng.uniform(0, 2 * np.pi, n)

    def spot_positions(self, theta, dt=0.0):
        a = np.mod(self.sp_a + theta + dt + np.pi, 2 * np.pi) - np.pi
        e = self.sp_e
        D = 520.0
        ca = np.cos(a)
        # back wall
        xb = GC[0] + D * np.tan(a) * 0.95
        yb = GC[1] - 60 - D * np.tan(e) / np.maximum(ca, 0.05)
        wb = smoothstep(0.22, 0.55, ca)
        # floor in front (moves the other way), only downward rays
        g = np.mod(a, 2 * np.pi) - np.pi
        cg = np.cos(g)
        Df = 380.0
        xf = GC[0] - Df * np.tan(g) * 1.1
        yf = 1040 + 320 * smoothstep(-0.05, -0.55, e) * 1.0 + 40 * np.sin(e * 3)
        wf = smoothstep(0.35, 0.65, cg) * smoothstep(-0.05, -0.25, e)
        return (xb, yb, wb, ca), (xf, yf, wf, cg)

    def spots(self, buf, beams, theta, t):
        S = self.S
        (xb, yb, wb, ca), (xf, yf, wf, cg) = self.spot_positions(theta)
        (xb2, _, _, _), (xf2, _, _, _) = self.spot_positions(theta, 2 * np.pi / NF)
        flick = 0.75 + 0.25 * np.sin(self.sp_ff * 2 * np.pi * t / DUR + self.sp_fp)
        for i in range(len(self.sp_a)):
            for (x, y, w, c, x2, floor) in ((xb[i], yb[i], wb[i], ca[i], xb2[i], False), (xf[i], yf[i], wf[i], cg[i], xf2[i], True)):
                if w < 0.02 or not (-80 < x < W0 + 80 and -80 < y < H0 + 80):
                    continue
                if floor and y < 1000:
                    continue
                s = self.sp_s[i] / max(abs(c), 0.35) ** 0.6
                vx = abs(x2 - x)
                sx = (s + 0.45 * vx) * S
                sy = s * (0.42 if floor else 1.0) * S
                g = self.sp_g[i] * w * flick[i]
                stamp(buf, gauss_sprite(sx, sy), x * S, y * S, self.sp_c[i] * g * 1.05)
                if self.sp_beam[i] and not floor and g > 0.2:
                    # beam from the glass to the spot
                    dx, dy = x - GC[0], y - GC[1]
                    L = np.hypot(dx, dy) + 1e-3
                    nx, ny = -dy / L, dx / L
                    r0 = 2.0; r1 = s * 1.2
                    p0 = (GC[0] + dx / L * 40, GC[1] + dy / L * 40)
                    poly = np.array([[p0[0] + nx * r0, p0[1] + ny * r0], [p0[0] - nx * r0, p0[1] - ny * r0],
                                     [x - nx * r1, y - ny * r1], [x + nx * r1, y + ny * r1]]) * S
                    cv2.fillConvexPoly(beams, np.round(poly * 4).astype(np.int32), float(g), lineType=cv2.LINE_AA, shift=2)

    # ------------------------------------------------------------------ orbiting sparkle dust + bokeh
    def _particles(self):
        n = 110
        self.p_a = rng.uniform(0, 2 * np.pi, n)
        self.p_r = rng.uniform(150, 300, n)
        self.p_y = rng.uniform(470, 930, n)
        self.p_s = rng.uniform(0.7, 2.2, n)
        self.p_tw = rng.integers(2, 7, n); self.p_ph = rng.uniform(0, 2 * np.pi, n)
        self.p_spd = rng.choice([1, 1, 2], n)
        self.p_c = np.array([[0.85, 0.95, 1.0], [0.7, 0.88, 1.0], [0.95, 0.9, 1.0]], np.float32)[rng.integers(0, 3, n)]
        m = 26
        self.bk_x = rng.uniform(0, W0, m); self.bk_y = rng.uniform(0, H0, m)
        self.bk_r = rng.uniform(5, 16, m); self.bk_g = rng.uniform(0.04, 0.12, m)
        self.bk_k = rng.choice([1, 1, 2], m); self.bk_ph = rng.uniform(0, 2 * np.pi, m)
        self.bk_c = np.array([[0.6, 0.8, 1.0], [0.75, 0.7, 1.0], [0.9, 0.9, 1.0]], np.float32)[rng.integers(0, 3, m)]
        self.disc = {}

    def orbit_particles(self, front, back, theta, t):
        S = self.S
        a = self.p_a + theta * self.p_spd
        x = GC[0] + self.p_r * np.sin(a)
        z = np.cos(a)
        y = self.p_y + 0.36 * self.p_r * z + 10 * np.sin(4 * np.pi * t / DUR + self.p_ph)
        tw = (0.5 + 0.5 * np.sin(self.p_tw * 2 * np.pi * t / DUR + self.p_ph)) ** 2
        for i in range(len(a)):
            dep = 0.55 + 0.45 * z[i]
            g = tw[i] * dep * 0.9
            if g < 0.03:
                continue
            buf = front if z[i] > 0 else back
            size = self.p_s[i] * (0.8 + 0.6 * dep)
            if tw[i] > 0.7 and self.p_s[i] > 1.5:
                stamp(buf, self.star.get(size * 2.2), x[i] * S, y[i] * S, self.p_c[i] * g)
            else:
                stamp(buf, gauss_sprite(size * 0.7 * S, size * 0.7 * S), x[i] * S, y[i] * S, self.p_c[i] * g)

    def bokeh(self, buf, t):
        S = self.S
        for i in range(len(self.bk_x)):
            y = np.mod(self.bk_y[i] - H0 * 1.15 * self.bk_k[i] * t / DUR, H0 * 1.15) - 0.07 * H0
            x = self.bk_x[i] + 25 * np.sin(2 * np.pi * t / DUR + self.bk_ph[i])
            key = int(self.bk_r[i])
            if key not in self.disc:
                R = int(key * S * 1.3) + 2
                yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
                rr = np.sqrt(xx * xx + yy * yy) / (key * S)
                self.disc[key] = (smoothstep(1.0, 0.8, rr) * (0.7 + 0.3 * rr ** 2)).astype(np.float32)
            g = self.bk_g[i] * (0.6 + 0.4 * np.sin(2 * np.pi * 3 * t / DUR + self.bk_ph[i]))
            stamp(buf, self.disc[key], x * S, y * S, self.bk_c[i] * g)

    # ------------------------------------------------------------------ smoke from the smoker lid
    def _smoke_init(self):
        self.nz = periodic_noise((64, 96, 96), 1.35, 3)
        self.nz2 = periodic_noise((64, 64, 64), 1.1, 5)
        sc = self.sc
        X, Y = sc.X, sc.Y
        self.sm_box = (330, 360, 660, 640)  # x0,y0,x1,y1 (1080 units)
        x0, y0, x1, y1 = self.sm_box
        S = self.S
        xx, yy = X[y0 * S:y1 * S, x0 * S:x1 * S], Y[y0 * S:y1 * S, x0 * S:x1 * S]
        lidb = np.interp(xx, [270, 340, 400, 500, 560, 620], [445, 440, 422, 395, 360, 340])
        d = yy - lidb  # distance below the lid
        width = 70 + 0.55 * np.clip(d, 0, None)
        cx = 470 + 0.25 * np.clip(d, 0, None)
        env = np.exp(-((xx - cx) / width) ** 2) * smoothstep(-6, 18, d) * (1 - smoothstep(110, 210, d))
        # extra pooling inside the glass opening
        op = np.exp(-(((xx - 492) / 105) ** 2 + ((yy - 560) / 32) ** 2) ** 1.5)
        self.sm_env = np.clip(env * 0.85 + op * 0.55, 0, 1).astype(np.float32)

    def smoke(self, img, t):
        S = self.S
        x0, y0, x1, y1 = self.sm_box
        h, w = (y1 - y0) * S, (x1 - x0) * S
        def slice_t(nz, t, drift, sx, sy):
            T = nz.shape[0]
            f = (t / DUR) * T
            i0 = int(np.floor(f)) % T; i1 = (i0 + 1) % T; fr = f - np.floor(f)
            sl = nz[i0] * (1 - fr) + nz[i1] * fr
            sl = np.roll(sl, int(round(drift * nz.shape[1] * t / DUR)), axis=0)
            sl = np.tile(sl, (2, 2))
            n = nz.shape[1]
            return cv2.resize(sl[:int(n * sy), :int(n * sx)], (w, h), interpolation=cv2.INTER_CUBIC)
        a = slice_t(self.nz, t, 1, 1.0, 1.0)
        b = slice_t(self.nz2, t, 2, 1.6, 1.4)
        # domain warp
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        a = remap(a.astype(np.float32), xx + (b - 0.5) * 60 * S, yy + (b - 0.5) * 30 * S, cv2.INTER_LINEAR)
        dens = np.clip((a - 0.42) * 3.2, 0, 1) ** 1.6 * self.sm_env
        dens = cv2.GaussianBlur(dens, (0, 0), 1.2 * S)
        alpha = (dens * 0.42)[..., None]
        col = np.array([0.93, 0.9, 0.98], np.float32)
        out = img.copy()
        o = out[y0 * S:y1 * S, x0 * S:x1 * S]
        o[:] = o * (1 - alpha) + col * alpha
        return out

    # ------------------------------------------------------------------ gold frame glints
    def _frame_glints(self):
        sc, S = self.sc, self.S
        X, Y = sc.X, sc.Y
        frame = ((X > 812) & (X < 1018) & (Y < 1216)) | ((Y > 1072) & (Y < 1216) & (X < 1018))
        lum = cv2.cvtColor(sc.orig, cv2.COLOR_BGR2GRAY)
        th = lum - cv2.GaussianBlur(lum, (0, 0), 3 * S)
        cand = (th > 0.12) & frame & (lum > 0.6)
        ys, xs = np.where(cand)
        idx = rng.permutation(len(xs))[:160]
        self.fr = [(xs[i] / S, ys[i] / S, rng.uniform(0, 2 * np.pi), rng.integers(1, 4)) for i in idx]

    def frame_glints(self, buf, t, spot_xy):
        S = self.S
        ph = 2 * np.pi * t / DUR
        for (x, y, p, k) in self.fr:
            I = max(0.0, np.sin(k * ph + p)) ** 14
            # light up when a disco spot passes nearby
            if spot_xy is not None and len(spot_xy[0]):
                d = np.min((spot_xy[0] - x) ** 2 + (spot_xy[1] - y) ** 2)
                I = max(I, np.exp(-d / 600.0))
            if I > 0.08:
                stamp(buf, self.star.get(3 + 9 * I), x * S, y * S, np.array([0.75, 0.92, 1.0]) * I)
        for (x, y, p, k, s) in self.g_star:
            I = max(0.0, np.sin(k * ph + p * 6.283)) ** 18
            if I > 0.1:
                stamp(buf, self.star.get(s * I + 1.5), x * S, y * S, np.array([0.85, 0.9, 1.0]) * I * 0.9)

    def god_rays(self, theta, t):
        acc = np.zeros_like(self.ang_q)
        for j in range(len(self.ray_b)):
            g = self.ray_g[j] * (0.55 + 0.45 * np.sin(self.ray_k[j] * 2 * np.pi * t / DUR + self.ray_p[j]))
            d = np.mod(self.ang_q - self.ray_b[j] - theta / 2 + np.pi / 2, np.pi) - np.pi / 2
            acc += g * np.exp(-(d / self.ray_w[j]) ** 2)
        acc *= np.exp(-self.rad_q / 420.0) * smoothstep(110, 200, self.rad_q)
        return cv2.resize(acc, (self.sc.W, self.sc.H), interpolation=cv2.INTER_CUBIC)

    # ------------------------------------------------------------------ frame
    def frame(self, fi):
        S = self.S
        sc = self.sc
        t = fi / FPS
        theta = 2 * np.pi * fi / NF
        H, W = sc.H, sc.W
        img = sc.plate.copy()
        # background: glitter shimmer + light halo + beams
        img = self.glitter(img, t)
        pulse = 0.85 + 0.15 * np.sin(2 * 2 * np.pi * t / DUR)
        halo = np.exp(-(self.rad / 300.0) ** 2) * 0.26 * pulse + np.exp(-(self.rad / 150.0) ** 2) * 0.16 * pulse
        img = screen(img, halo[..., None] * np.array([0.55, 0.62, 1.0], np.float32))
        beams = np.zeros((H, W), np.float32)
        spots = np.zeros((H, W, 3), np.float32)
        self.spots(spots, beams, theta, t)
        beams = cv2.GaussianBlur(beams, (0, 0), 2.5 * S)
        beams *= np.exp(-self.rad / 560.0) * 0.42
        img = screen(img, beams[..., None] * np.array([0.8, 0.88, 1.0], np.float32))
        rays = self.god_rays(theta, t) * 0.16
        img = screen(img, rays[..., None] * np.array([0.6, 0.75, 1.0], np.float32))
        # orbiting dust (back half)
        front = np.zeros((H, W, 3), np.float32); back = np.zeros((H, W, 3), np.float32)
        self.orbit_particles(front, back, theta, t)
        img = screen(img, back * (1 - 0.6 * self.glassm[..., None]))
        # glass + peel
        img = sc.glass_frame(img, theta)
        rgb, al = sc.peel_layer(theta)
        img = img * (1 - al[..., None]) + rgb * al[..., None]
        # disco balls
        img = self.balls_frame(img, theta)
        # smoke, then lid/hand on top
        img = self.smoke(img, t)
        lid = sc.lid[..., None]
        img = img * (1 - lid) + sc.orig * lid
        # spots on every surface except the glass itself
        img = screen(img, spots * (1 - self.glassm[..., None]))
        # glints & sparkles
        gl = np.zeros((H, W, 3), np.float32)
        self.facet_glints(gl, theta)
        self.ball_glints(gl, theta)
        (xb, yb, wb, _), _ = self.spot_positions(theta)
        vis = wb > 0.3
        self.frame_glints(gl, t, (xb[vis], yb[vis]))
        img = screen(img, front)
        self.bokeh(gl, t)
        img = screen(img, gl)
        # bloom
        lum = img.max(2)
        bp = img * smoothstep(0.80, 1.0, lum)[..., None]
        bloom = (cv2.GaussianBlur(bp, (0, 0), 3 * S) * 0.30 + cv2.GaussianBlur(bp, (0, 0), 10 * S) * 0.35
                 + cv2.GaussianBlur(bp, (0, 0), 28 * S) * 0.30)
        img = screen(img, bloom * np.array([0.92, 0.95, 1.0], np.float32))
        # grade: gentle contrast, warm highlights, vignette
        img = np.clip(img, 0, 1)
        img = img + 0.06 * (img - cv2.GaussianBlur(img, (0, 0), 20 * S))
        img = np.clip(img, 0, 1)
        img = img * img * (3 - 2 * img) * 0.25 + img * 0.75
        img = img * self.vign
        # slow camera push (loops)
        z = 1 + 0.035 * (1 - np.cos(2 * np.pi * t / DUR)) / 2
        cx, cy = GC[0] * S, (GC[1] - 40) * S
        M = np.array([[z, 0, cx * (1 - z)], [0, z, cy * (1 - z)]], np.float32)
        img = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        if S != 1:
            img = cv2.resize(img, (W0, H0), interpolation=cv2.INTER_AREA)
        grain = np.random.default_rng(fi).normal(0, 0.010, img.shape[:2]).astype(np.float32)[..., None]
        img = np.clip(img + grain, 0, 1)
        return (img * 255 + 0.5).astype(np.uint8)


if __name__ == '__main__':
    out = sys.argv[1]
    SC = int(sys.argv[2]) if len(sys.argv) > 2 else 2
    os.makedirs(out, exist_ok=True)
    r = Renderer(SC)
    if len(sys.argv) > 3:
        frames = [int(v) for v in sys.argv[3:]]
    else:
        frames = range(NF)
    for fi in frames:
        cv2.imwrite(os.path.join(out, f'f{fi:04d}.png'), r.frame(fi))
