"""Scene geometry + glass/peel rotation for the disco cocktail animation.
All geometry is authored in 1080x1350 coordinates and scaled by SC."""
import os
import numpy as np, cv2

SRC = os.environ.get('COCKTAIL_SRC', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'source.jpg'))
W0, H0 = 1080, 1350
SIN_E, COS_E = 0.40, 0.9165          # camera elevation (rim ellipse b/a)

# ---- glass profile (screen row of silhouette edge -> left/right x) ----
PROF_Y = np.array([548, 563, 600, 650, 700, 750, 790, 810, 831, 845], np.float32)
PROF_L = np.array([374, 374, 371, 367, 362, 356, 352, 346, 343, 343], np.float32)
PROF_R = np.array([609, 609, 610, 612, 615, 621, 622, 628, 631, 631], np.float32)
RIM_C = (491.5, 563.0); RIM_A, RIM_B = 117.5, 47.0        # outer rim ellipse
IN_C = (491.5, 561.0);  IN_A, IN_B = 112.0, 37.0          # inner (opening)
LIQ_C = (492.0, 595.0); LIQ_A, LIQ_B = 108.0, 43.0        # liquid surface
BOT_LEVEL = 831.0
WIN = np.radians(72.0)     # 3 x 24deg pattern periods; 5 windows = 360deg
BLEND = np.radians(11.0)

# peel centreline (screen @ theta=0) and lifted 3D (X rel. axis, Y up from rim plane, Z to camera)
PEEL_S = np.array([[372, 480], [380, 486], [398, 498], [412, 510], [426, 528], [436, 546],
                   [442, 564], [445, 580], [447, 594], [448, 604]], np.float32)
PEEL_Z = np.array([-89, -90, -92, -93, -94.5, -85, -75, -68, -62, -58], np.float32)
PEEL_W3 = np.array([14.6, 10.4, -10.1], np.float32)       # half-width vector (3D)
Y_LIQ = (563 - 595) / COS_E

BALLS = [  # (cx, cy, r) disco balls, drawn in this order
    (624.0, 1268.0, 64.0),
    (768.0, 1250.0, 62.0),
]
BALL3 = (812.0, 1322.0, 52.0)   # blurry foreground ball (occludes ball 2)


def sample(img, x, y):
    """Bilinear sample img at float pixel coords (1D arrays)."""
    n = len(x); w = 1024; h = (n + w - 1) // w
    xx = np.zeros(h * w, np.float32); yy = np.zeros(h * w, np.float32)
    xx[:n] = x; yy[:n] = y
    r = cv2.remap(img, xx.reshape(h, w), yy.reshape(h, w), cv2.INTER_LINEAR)
    return r.reshape(h * w, -1)[:n].squeeze()


def remap(img, mx, my, interp=cv2.INTER_CUBIC):
    return cv2.remap(img, np.ascontiguousarray(mx, np.float32), np.ascontiguousarray(my, np.float32),
                     interp, borderMode=cv2.BORDER_REFLECT)


def lerp_prof(yc):
    L = np.interp(yc, PROF_Y, PROF_L); R = np.interp(yc, PROF_Y, PROF_R)
    return (L + R) / 2, (R - L) / 2


def kratio(yc):
    return np.interp(yc, [563, 831], [0.40, 0.44])


class Scene:
    def __init__(self, SC=1):
        self.SC = SC
        self.W, self.H = W0 * SC, H0 * SC
        src = cv2.imread(SRC, cv2.IMREAD_COLOR)
        self.img = cv2.resize(src, (self.W, self.H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        self.orig = self.img.copy()
        self._build_masks()
        self._build_plate()
        self._build_glass_maps()
        self._build_peel()
        self._build_balls()

    # ------------------------------------------------------------------
    def _grid(self):
        ys, xs = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        return xs / self.SC, ys / self.SC   # in 1080 units

    def _build_masks(self):
        S = self.SC
        X, Y = self._grid()
        self.X, self.Y = X, Y
        # glass silhouette
        xc, a = lerp_prof(np.clip(Y, 563, BOT_LEVEL))
        body = (np.abs(X - xc) <= a) & (Y >= RIM_C[1]) & (Y <= BOT_LEVEL)
        rim_top = ((X - RIM_C[0]) / RIM_A) ** 2 + ((Y - RIM_C[1]) / RIM_B) ** 2 <= 1
        k = kratio(BOT_LEVEL); xb, ab = lerp_prof(BOT_LEVEL)
        bot = ((X - xb) / ab) ** 2 + ((Y - BOT_LEVEL) / (k * ab)) ** 2 <= 1
        self.glass = body | rim_top | bot
        # orange (peel) colour score on the original
        B, G, R = self.orig[..., 0], self.orig[..., 1], self.orig[..., 2]
        org = np.clip((G - B - 0.10) / 0.15, 0, 1) * np.clip((R - 0.5) / 0.2, 0, 1) * np.clip((G - 0.25) / 0.15, 0, 1)
        roi = (X > 360) & (X < 470) & (Y > 470) & (Y < 600)
        pa = (org * roi).astype(np.float32)
        n, lab, st, _ = cv2.connectedComponentsWithStats((pa > 0.3).astype(np.uint8))
        big = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
        main = cv2.dilate((lab == big).astype(np.uint8), np.ones((int(5 * S) | 1,) * 2, np.uint8))
        main = main * (Y < 592)
        self.peel_alpha = cv2.GaussianBlur(pa * main, (0, 0), 0.6 * S)
        # area to wipe = peel (+ haze where it dips into the liquid)
        wipe = (org * roi > 0.25).astype(np.uint8)
        wipe = cv2.dilate(wipe, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(9 * S) | 1, int(9 * S) | 1)))
        haze = (((X - 441) / 16) ** 2 + ((Y - 588) / 12) ** 2) <= 1
        wipe = np.maximum(wipe, haze.astype(np.uint8))
        self.wipe = cv2.GaussianBlur(wipe.astype(np.float32), (0, 0), 2.0 * S)
        # its refraction streaks in the front rim / body
        roi2 = (X > 368) & (X < 518) & (Y > 588) & (Y < 652)
        warm = np.clip((G - B - 0.02) / 0.10, 0, 1) * np.clip((R - 0.42) / 0.2, 0, 1)
        w2 = (warm * roi2 > 0.2).astype(np.uint8)
        w2 = cv2.dilate(w2, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(11 * S) | 1, int(11 * S) | 1)))
        self.wipe2 = cv2.GaussianBlur(w2.astype(np.float32) * roi2, (0, 0), 2.0 * S)
        # lid + hand mask (drawn on top of everything)
        roi3 = (Y < 455) & (X < 575)
        lidc = np.clip((G / (R + 1e-4) - 0.30) / 0.12, 0, 1) * (R > 0.35)
        m = (lidc * roi3 > 0.5).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(13 * S) | 1,) * 2))
        n, lab, st, _ = cv2.connectedComponentsWithStats(m)
        keep = np.zeros_like(m)
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] > 4000 * S * S:
                keep[lab == i] = 1
        keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(15 * S) | 1,) * 2))
        self.lid = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.0 * S)

    def _build_plate(self):
        """Original image with the orange peel (and its refractions) removed."""
        S = self.SC
        img = self.orig
        # glass part: mirror across the axis
        mx = (2 * RIM_C[0] - self.X) * S
        mir = cv2.remap(img, mx.astype(np.float32), (self.Y * S).astype(np.float32), cv2.INTER_LINEAR)
        # velvet part: shifted copy of nearby velvet
        sh = cv2.remap(img, ((self.X - 92) * S).astype(np.float32), ((self.Y + 4) * S).astype(np.float32), cv2.INTER_LINEAR)
        gm = cv2.GaussianBlur(self.glass.astype(np.float32), (0, 0), 1.5 * S)[..., None]
        fill = mir * gm + sh * (1 - gm)
        w = self.wipe[..., None]
        plate = img * (1 - w) + fill * w
        # rim band: mirror across the axis; body below: one pattern period lower
        rimb = np.clip((612 - self.Y) / 3 + 0.5, 0, 1)[..., None]
        sh2 = cv2.remap(plate, ((self.X + 0) * S).astype(np.float32), ((self.Y + 50) * S).astype(np.float32), cv2.INTER_LINEAR)
        sh2 = mir * rimb + sh2 * (1 - rimb)
        w = self.wipe2[..., None]
        self.plate = plate * (1 - w) + sh2 * w

    # ------------------------------------------------------------------
    def _build_glass_maps(self):
        """Static per-pixel cylinder coordinates for the glass body and opening."""
        S = self.SC
        X, Y = self.X, self.Y
        # ---- front body: solve x = xc(l)+a(l) sin(phi), y = l + k a cos(phi)
        xc, a = lerp_prof(np.clip(Y, 563, BOT_LEVEL))
        lev = Y.copy()
        for _ in range(4):
            xc, a = lerp_prof(np.clip(lev, 548, 845))
            u = np.clip((X - xc) / a, -1, 1)
            c = np.sqrt(1 - u * u)
            lev = Y - kratio(lev) * a * c
        xc, a = lerp_prof(np.clip(lev, 548, 845))
        u = (X - xc) / a
        valid = (np.abs(u) < 1.0) & (lev >= RIM_C[1] - 0.5) & (lev <= BOT_LEVEL) & self.glass
        self.b_phi = np.arcsin(np.clip(u, -1, 1)).astype(np.float32)
        self.b_lev, self.b_xc, self.b_a = lev.astype(np.float32), xc.astype(np.float32), a.astype(np.float32)
        self.b_k = kratio(lev).astype(np.float32)
        # soft mask, eroded a bit so the static silhouette edge highlight stays
        e = np.clip((1 - np.abs(u)) * a / 2.5, 0, 1)
        self.m_body = (valid * e).astype(np.float32)
        # ---- opening: back wall band + liquid
        inner = ((X - IN_C[0]) / IN_A) ** 2 + ((Y - IN_C[1]) / IN_B) ** 2
        liq_back = LIQ_C[1] - LIQ_B * np.sqrt(np.clip(1 - ((X - LIQ_C[0]) / LIQ_A) ** 2, 0, 1))
        ins = np.clip((1 - inner) * 14, 0, 1)
        ins = ins * (lev < RIM_C[1] + 1)      # not the front rim band
        dl = (Y - liq_back)
        self.m_liq = (ins * np.clip(dl / 3 + 0.5, 0, 1)).astype(np.float32)
        self.m_back = (ins * np.clip(-dl / 3 + 0.5, 0, 1)).astype(np.float32)
        uo = np.clip((X - IN_C[0]) / IN_A, -1, 1)
        self.o_phi = np.arcsin(uo).astype(np.float32)
        self.o_lev = (Y + 0.33 * IN_A * np.sqrt(1 - uo * uo)).astype(np.float32)
        self.lu = ((X - LIQ_C[0]) / LIQ_A).astype(np.float32)
        self.lv = ((Y - LIQ_C[1]) / LIQ_B).astype(np.float32)
        # bounding box for the glass work
        ys, xs = np.where(self.glass)
        self.gbox = (xs.min() - 4, ys.min() - 4, xs.max() + 5, ys.max() + 5)

    def _wsample(self, tex, ph, fxy):
        S = self.SC
        pw = np.mod(ph + WIN / 2, WIN) - WIN / 2
        d = np.abs(pw) - (WIN / 2 - BLEND)
        w2 = np.clip(d / (2 * BLEND), 0, 0.5)
        w2 = (w2 * 2) ** 1.0 * 0.5
        pp = pw - np.sign(pw) * WIN
        x1, y1 = fxy(pw); x2, y2 = fxy(pp)
        s1 = remap(tex, x1 * S, y1 * S); s2 = remap(tex, x2 * S, y2 * S)
        w2 = w2[..., None]
        return s1 * (1 - w2) + s2 * w2

    def glass_frame(self, base, theta):
        """Return base with the glass rotated by theta (radians)."""
        theta = float(theta)
        S = self.SC
        x0, y0, x1, y1 = self.gbox
        sl = (slice(y0, y1), slice(x0, x1))
        tex = self.plate
        # body (windowed periodic texture -> seamless 360)
        ps = self.b_phi[sl] - theta
        lev, a, k, xc = self.b_lev[sl], self.b_a[sl], self.b_k[sl], self.b_xc[sl]
        body = self._wsample(tex, ps, lambda p: (xc + a * np.sin(p), lev + k * a * np.cos(p)))
        # keep the static low-frequency lighting of the original glass
        sig = 5 * S
        lo_o = cv2.GaussianBlur(tex[sl], (0, 0), sig)
        lo_r = cv2.GaussianBlur(body, (0, 0), sig)
        body = body + 0.6 * (lo_o - lo_r)
        # back wall (moves opposite)
        pb = self.o_phi[sl] + theta
        ol = self.o_lev[sl]
        back = self._wsample(tex, pb, lambda p: (IN_C[0] + IN_A * np.sin(p), ol - 0.33 * IN_A * np.cos(p)))
        # liquid: in-plane rotation with mirror for the hidden front half
        c, s_ = np.cos(theta), np.sin(theta)
        lu, lv = self.lu[sl], self.lv[sl]
        su = c * lu - s_ * lv
        sv = s_ * lu + c * lv
        sv = -np.abs(sv)  # reflect into the visible (back) half
        xl = LIQ_C[0] + LIQ_A * su
        yl = LIQ_C[1] + LIQ_B * sv
        liq = remap(tex, xl * S, yl * S)
        out = base.copy()
        o = out[sl]
        mb = self.m_body[sl][..., None]; mk = self.m_back[sl][..., None]; ml = self.m_liq[sl][..., None]
        o[:] = o * (1 - mb) + body * mb
        o[:] = o * (1 - mk) + back * mk
        o[:] = o * (1 - ml) + liq * ml
        return out

    # ------------------------------------------------------------------
    def _build_peel(self):
        S = self.SC
        # dense centreline (screen + 3D)
        ss = np.linspace(0, 1, len(PEEL_S))
        sd = np.linspace(-0.08, 1.08, 600)
        sx = np.interp(sd, ss, PEEL_S[:, 0], left=None)
        # linear extrapolation helpers
        def ex(arr):
            f = np.interp(sd, ss, arr)
            lo = sd < 0; hi = sd > 1
            f[lo] = arr[0] + (arr[1] - arr[0]) / (ss[1] - ss[0]) * sd[lo]
            f[hi] = arr[-1] + (arr[-1] - arr[-2]) / (ss[1] - ss[0]) * (sd[hi] - 1)
            return f
        sx, sy, sz = ex(PEEL_S[:, 0]), ex(PEEL_S[:, 1]), ex(PEEL_Z)
        cX = sx - RIM_C[0]
        cZ = sz
        cY = (RIM_C[1] + SIN_E * cZ - sy) / COS_E
        wS = np.array([PEEL_W3[0], -COS_E * PEEL_W3[1] + SIN_E * PEEL_W3[2]])
        # peel source pixels (supersampled)
        ys, xs = np.where(self.peel_alpha > 0.02)
        y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
        ss_n = 3
        gy, gx = np.mgrid[y0:y1:1 / ss_n, x0:x1:1 / ss_n].astype(np.float32)
        gy = gy.ravel(); gx = gx.ravel()
        al = sample(self.peel_alpha, gx, gy)
        keep = al > 0.02
        gx, gy, al = gx[keep], gy[keep], al[keep]
        col = sample(self.orig, gx, gy)
        # inverse param: find s where (p - C(s)) x wS == 0
        px, py = gx / S, gy / S
        cross = (px[:, None] - sx[None, :]) * wS[1] - (py[:, None] - sy[None, :]) * wS[0]
        sgn = np.sign(cross)
        chg = sgn[:, :-1] != sgn[:, 1:]
        okk = chg.any(1)
        px, py, cross, gx, gy, al, col = px[okk], py[okk], cross[okk], gx[okk], gy[okk], al[okk], col[okk]
        chg = chg[okk]
        self.peel_dropped = int((~okk).sum())
        ch = np.argmax(chg, axis=1)
        c0 = cross[np.arange(len(px)), ch]; c1 = cross[np.arange(len(px)), ch + 1]
        f = c0 / (c0 - c1 + 1e-9)
        idx = ch + f
        i0 = np.floor(idx).astype(int); fr = idx - i0
        i1 = np.minimum(i0 + 1, len(sd) - 1)
        Cx = sx[i0] * (1 - fr) + sx[i1] * fr; Cy = sy[i0] * (1 - fr) + sy[i1] * fr
        t = ((px - Cx) * wS[0] + (py - Cy) * wS[1]) / (wS @ wS)
        P3 = np.stack([cX[i0] * (1 - fr) + cX[i1] * fr,
                       cY[i0] * (1 - fr) + cY[i1] * fr,
                       cZ[i0] * (1 - fr) + cZ[i1] * fr], 1) + t[:, None] * PEEL_W3[None]
        # tangent for normals
        d = np.stack([np.gradient(cX), np.gradient(cY), np.gradient(cZ)], 1)
        T3 = d[i0]
        N3 = np.cross(T3, PEEL_W3[None].repeat(len(T3), 0))
        N3 /= np.linalg.norm(N3, axis=1, keepdims=True) + 1e-9
        good = np.abs(t) < 2.2
        P3, N3, col, al = P3[good], N3[good], col[good], al[good]
        self.peel_dropped += int((~good).sum())
        self.peel = dict(P=P3.astype(np.float32), N=N3.astype(np.float32), col=col.astype(np.float32),
                         a=al.astype(np.float32), n0=np.sign(N3[:, 2]))
        # sanity: reprojection error at theta=0
        rx = P3[:, 0] + RIM_C[0]; ry = RIM_C[1] - COS_E * P3[:, 1] + SIN_E * P3[:, 2]
        self.peel_err = float(np.abs(rx - px[good]).max() + np.abs(ry - py[good]).max())

    def peel_layer(self, theta):
        """Splat the rotated peel. Returns premultiplied rgb, alpha (full frame)."""
        theta = float(theta)
        S = self.SC
        p = self.peel
        P, N = p['P'], p['N']
        c, s_ = np.cos(theta), np.sin(theta)
        X = P[:, 0] * c + P[:, 2] * s_
        Z = -P[:, 0] * s_ + P[:, 2] * c
        Yv = P[:, 1]
        NX = N[:, 0] * c + N[:, 2] * s_
        NZ = -N[:, 0] * s_ + N[:, 2] * c
        NY = N[:, 1]
        sx = (X + RIM_C[0]) * S
        sy = (RIM_C[1] - COS_E * Yv + SIN_E * Z) * S
        # visibility
        a = p['a'].copy()
        col = p['col'].copy()
        inside = Yv < 0
        tz = -Yv / SIN_E
        Ze = Z + tz * COS_E
        through_top = (X ** 2 + Ze ** 2) <= (IN_A - 2) ** 2
        sub = Yv < Y_LIQ
        behind_wall = inside & ~through_top
        f = np.ones_like(a)
        f[behind_wall] = 0.62
        f[inside & through_top & sub] = 0.50
        f[behind_wall & sub] = 0.28
        a *= f
        tint = np.array([0.30, 0.25, 0.75], np.float32)  # BGR reddish
        mixw = np.where(behind_wall | sub, 0.45, 0.0)[:, None]
        col = col * (1 - mixw) + col * tint * mixw * 1.6
        # face / pith side + simple shading
        view = NZ * COS_E + NY * SIN_E
        flipped = np.sign(view) != np.sign(p['N'][:, 2] * COS_E + p['N'][:, 1] * SIN_E)
        L = np.array([-0.45, 0.55, 0.70]); L /= np.linalg.norm(L)
        lam = np.abs(NX * L[0] + NY * L[1] + NZ * L[2])
        lam0 = np.abs(p['N'] @ L)
        shade = (0.55 + 0.45 * lam) / (0.55 + 0.45 * lam0)
        col = col * shade[:, None]
        pith = np.array([0.45, 0.72, 1.0], np.float32)
        col = np.where(flipped[:, None], col * 0.72 + pith * 0.28 * shade[:, None], col)
        # bilinear splat
        H, W = self.H, self.W
        x0 = np.floor(sx).astype(int); y0 = np.floor(sy).astype(int)
        fx = sx - x0; fy = sy - y0
        II, WW = [], []
        for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
            xx = np.clip(x0 + dx, 0, W - 1); yy = np.clip(y0 + dy, 0, H - 1)
            II.append(yy * W + xx); WW.append(w)
        II = np.concatenate(II); WW = np.concatenate(WW)
        A4 = np.tile(a, 4); C4 = np.tile(col, (4, 1))
        n = H * W
        wac = np.bincount(II, WW, n).reshape(H, W).astype(np.float32)
        aac = np.bincount(II, WW * A4, n).reshape(H, W).astype(np.float32)
        acc = np.stack([np.bincount(II, WW * A4 * C4[:, ch], n) for ch in range(3)], -1).reshape(H, W, 3).astype(np.float32)
        # normalise by sample density (3x3 supersampling -> ~9 samples per pixel)
        dens = cv2.GaussianBlur(wac, (0, 0), 0.7)
        cov = np.clip(dens / 4.0, 0, 1)
        alpha = np.where(wac > 1e-4, aac / np.maximum(wac, 1e-4), 0) * cov
        rgb = np.where(wac[..., None] > 1e-4, acc / np.maximum(aac[..., None], 1e-4), 0)
        alpha = cv2.GaussianBlur(alpha, (0, 0), 0.5 * S)
        return rgb, alpha

    # ------------------------------------------------------------------
    def _build_balls(self):
        pass
