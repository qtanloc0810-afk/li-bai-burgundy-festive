// Sheraton Saigon Tết 2027 (Đinh Mùi) motion poster. 1440x2560, seamless loop.
const W = 1440, H = 2560, T = 10, TAU = Math.PI * 2;
const cv = document.getElementById('c'), g = cv.getContext('2d');

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = (a, b) => a + rnd() * (b - a);
const wave = (t, cycles, phase = 0) => Math.sin(TAU * cycles * t / T + phase);
const offscreen = (w = W, h = H) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function path(c, d, fill, stroke, lw) {
  const p = new Path2D(d);
  if (fill) { c.fillStyle = fill; c.fill(p); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(p); }
}
function circle(c, x, y, r, fill) { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function goldGrad(c, x0, y0, x1, y1) {
  const G = c.createLinearGradient(x0, y0, x1, y1);
  [[0, '#8a5a0c'], [.25, '#f7d774'], [.45, '#fff4c2'], [.65, '#e0a92e'], [1, '#a56f12']].forEach(s => G.addColorStop(...s));
  return G;
}
function text(c, s, x, y, size, fill, family = 'Dancing', weight = 700) {
  c.font = `${weight} ${size}px ${family}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = fill; c.fillText(s, x, y);
}

/* ---------- background ---------- */
function cloudBand(c, x, y, len, h, color) {
  c.fillStyle = color;
  c.beginPath(); c.roundRect(x, y, len, h, h / 2); c.fill();
  c.beginPath(); c.roundRect(x + len * .18, y - h * .8, len * .42, h, h / 2); c.fill();
  c.beginPath(); c.arc(x + len * .6, y - h * .25, h * .75, 0, TAU); c.fill();
}
const bg = offscreen();
(() => {
  const c = bg.getContext('2d');
  const G = c.createLinearGradient(0, 0, 0, H);
  [[0, '#e8563f'], [.3, '#d92b2b'], [.62, '#c20f1d'], [1, '#8f0713']].forEach(s => G.addColorStop(...s));
  c.fillStyle = G; c.fillRect(0, 0, W, H);
  for (const [x, y, r] of [[0, 120, 620], [1440, 1350, 560], [720, 900, 700]]) {
    const q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, 'rgba(255,196,90,.5)'); q.addColorStop(1, 'rgba(255,196,90,0)');
    c.fillStyle = q; c.fillRect(0, 0, W, H);
  }
})();
const clouds = Array.from({ length: 15 }, (_, i) => ({
  x: R(-200, 1200), y: 160 + i * 165 + R(-35, 35), len: R(420, 820), h: R(26, 46),
  a: R(.14, .3), amp: R(30, 75), ph: R(0, TAU)
}));
const dots = Array.from({ length: 260 }, () => ({ x: R(0, W), y: R(0, H), r: R(2, 6), ph: R(0, TAU), k: 1 + Math.floor(R(0, 3)) }));

/* ---------- mai blossom sprites ---------- */
function makeMai(r, open) {
  const s = offscreen(r * 2.4, r * 2.4), c = s.getContext('2d');
  c.translate(r * 1.2, r * 1.2);
  for (let i = 0; i < 5; i++) {
    c.save(); c.rotate(i * TAU / 5);
    const G = c.createRadialGradient(0, 0, 0, 0, 0, r);
    G.addColorStop(0, '#f08a00'); G.addColorStop(.45, '#ffc61a'); G.addColorStop(1, '#ffe94d');
    path(c, `M0 0 C${-r * .72} ${-r * .28} ${-r * .66} ${-r * 1.04} ${-r * .14} ${-r}
      Q0 ${-r * .86} ${r * .14} ${-r} C${r * .66} ${-r * 1.04} ${r * .72} ${-r * .28} 0 0Z`, G, '#d98c00', Math.max(2, r * .035));
    c.strokeStyle = 'rgba(214,130,0,.55)'; c.lineWidth = Math.max(1.5, r * .025);
    for (const dx of [-.14, 0, .14]) { c.beginPath(); c.moveTo(0, -r * .2); c.lineTo(dx * r, -r * .64); c.stroke(); }
    c.restore();
  }
  for (let i = 0; i < 11; i++) {
    const a = i * TAU / 11 + .2, l = r * (.3 + (i % 3) * .07) * open;
    c.strokeStyle = '#a8440a'; c.lineWidth = Math.max(1.5, r * .03);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * l, Math.sin(a) * l); c.stroke();
    circle(c, Math.cos(a) * l, Math.sin(a) * l, r * .055, i % 2 ? '#c4380c' : '#ff9a0a');
  }
  circle(c, 0, 0, r * .12, '#8fae2a');
  return s;
}
const mai = [makeMai(64, 1), makeMai(52, 1), makeMai(40, .9)];

/* ---------- tree: limbs as cubic beziers ---------- */
const BASE = [720, 1980];
const limbs = [
  // [p0, p1, p2, p3, width, phase]
  [[705, 1900], [650, 1560], [330, 1600], [60, 1420], 44, 0],
  [[735, 1900], [800, 1570], [1110, 1610], [1390, 1400], 44, 1.3],
  [[710, 1800], [640, 1350], [330, 1180], [150, 760], 50, 2.1],
  [[730, 1800], [800, 1340], [1100, 1220], [1280, 740], 50, 3.4],
  [[715, 1750], [690, 1200], [500, 800], [420, 250], 46, 4.2],
  [[725, 1750], [750, 1200], [960, 760], [1010, 210], 46, 5.0],
  [[720, 1700], [740, 1100], [690, 700], [730, 170], 38, .8],
];
const bez = (l, u) => {
  const v = 1 - u, f = i => v * v * v * l[0][i] + 3 * v * v * u * l[1][i] + 3 * v * u * u * l[2][i] + u * u * u * l[3][i];
  return [f(0), f(1)];
};
const twigs = [], blooms = [];
limbs.forEach((l, li) => {
  [.36, .52, .68, .82, .94].forEach((u, k) => {
    const p = bez(l, u), q = bez(l, u + .02), dir = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const a = dir + (k % 2 ? 1 : -1) * R(.55, 1.05), len = R(110, 230);
    const end = [p[0] + Math.cos(a) * len, p[1] + Math.sin(a) * len - 30];
    const mid = [(p[0] + end[0]) / 2 + R(-30, 30), (p[1] + end[1]) / 2 + R(-30, 30)];
    twigs.push({ li, p, mid, end, w: l[4] * (1 - u) * .5 + 7 });
    blooms.push({ li, p: end, s: Math.floor(R(0, 3)), rot: R(0, TAU), ph: R(0, TAU), bud: rnd() < .15 });
    blooms.push({ li, p: [mid[0] + R(-35, 35), mid[1] + R(-35, 35)], s: 2, rot: R(0, TAU), ph: R(0, TAU), bud: rnd() < .45 });
  });
  blooms.push({ li, p: l[3], s: 1, rot: R(0, TAU), ph: R(0, TAU) });
  [.45, .6, .76].forEach(u => blooms.push({ li, p: bez(l, u), s: Math.floor(R(0, 2)), rot: R(0, TAU), ph: R(0, TAU) }));
});
const limbAngle = (li, t) => .011 * wave(t, 2, limbs[li][5]) + .004 * wave(t, 5, limbs[li][5] * 2);
function sway(p, li, t) {
  const a = limbAngle(li, t), x = p[0] - BASE[0], y = p[1] - BASE[1];
  return [BASE[0] + x * Math.cos(a) - y * Math.sin(a), BASE[1] + x * Math.sin(a) + y * Math.cos(a)];
}
function drawBranches(t) {
  g.lineCap = 'round';
  limbs.forEach((l, li) => {
    g.save(); g.translate(...BASE); g.rotate(limbAngle(li, t)); g.translate(-BASE[0], -BASE[1]);
    let prev = l[0];
    for (let i = 1; i <= 26; i++) {
      const p = bez(l, i / 26);
      g.strokeStyle = '#3b1c0e'; g.lineWidth = l[4] * (1 - i / 29);
      g.beginPath(); g.moveTo(...prev); g.lineTo(...p); g.stroke();
      g.strokeStyle = 'rgba(190,120,55,.55)'; g.lineWidth *= .22;
      g.beginPath(); g.moveTo(prev[0] - 4, prev[1]); g.lineTo(p[0] - 4, p[1]); g.stroke();
      prev = p;
    }
    for (const w of twigs.filter(w => w.li === li)) {
      g.strokeStyle = '#3b1c0e'; g.lineWidth = w.w;
      g.beginPath(); g.moveTo(...w.p); g.quadraticCurveTo(...w.mid, ...w.end); g.stroke();
    }
    g.restore();
  });
}
function drawBlooms(t) {
  for (const b of blooms) {
    const [x, y] = sway(b.p, b.li, t);
    g.save(); g.translate(x, y); g.rotate(b.rot + .07 * wave(t, 3, b.ph));
    if (b.bud) {
      circle(g, 0, 0, 19, '#c99a12'); circle(g, -4, -5, 14, '#ffd21f'); circle(g, 14, 15, 9, '#6f8f1e');
    } else {
      // young leaves tucked behind some blossoms
      if (b.s === 1) for (const [a, col] of [[.6, '#6f9a24'], [2.7, '#a8501c']]) {
        g.save(); g.rotate(a); path(g, 'M20 0 Q62 -30 108 0 Q62 30 20 0Z', col); g.restore();
      }
      const s = mai[b.s], k = 1 + .035 * wave(t, 4, b.ph);
      g.scale(k, k); g.drawImage(s, -s.width / 2, -s.height / 2);
    }
    g.restore();
  }
}

/* ---------- hanging decorations (origin = top of body) ---------- */
function tassel(c, x, y, len, t, ph) {
  c.save(); c.translate(x, y); c.rotate(.12 * wave(t, 6, ph));
  c.strokeStyle = '#ffcf3f'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 30); c.stroke();
  circle(c, 0, 36, 13, '#ffd95a');
  c.lineWidth = 3;
  for (let i = -5; i <= 5; i++) { c.beginPath(); c.moveTo(i, 44); c.lineTo(i * 3.4, 44 + len); c.stroke(); }
  c.restore();
}
function medallion(c, t) { // golden S in laurel wreath
  const r = 158;
  c.translate(0, r);
  circle(c, 0, 0, r, goldGrad(c, -r, -r, r, r));
  circle(c, 0, 0, r - 17, '#8f0a16');
  c.strokeStyle = goldGrad(c, r, -r, -r, r); c.lineWidth = 5;
  c.beginPath(); c.arc(0, 0, r - 27, 0, TAU); c.stroke();
  const gold = goldGrad(c, -110, -110, 110, 110);
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const a = Math.PI / 2 + side * (.3 + i * .27);
    for (const [rr, tilt] of [[91, .55], [116, -.55]]) {
      c.save(); c.translate(Math.cos(a) * rr, Math.sin(a) * rr); c.rotate(a + side * Math.PI / 2 + side * tilt);
      path(c, 'M-19 0 Q0 -11 19 0 Q0 11 -19 0Z', gold); c.restore();
    }
  }
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowOffsetY = 5;
  text(c, 'S', 0, 4, 168, gold, 'Playfair');
  c.shadowColor = 'transparent';
  // travelling glint
  c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip();
  const x = -600 + ((t * 2 / T) % 1) * 1200;
  const G = c.createLinearGradient(x - 60, -60, x + 60, 60);
  G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(.5, 'rgba(255,255,240,.55)'); G.addColorStop(1, 'rgba(255,255,255,0)');
  c.globalCompositeOperation = 'screen'; c.fillStyle = G; c.fillRect(-r, -r, r * 2, r * 2); c.restore();
  tassel(c, 0, r - 4, 80, t, 1);
}
function goat(c, t) {
  c.translate(0, 8); c.scale(1.12, 1.12);
  const cream = '#fff0cc', line = '#b8741c', gold = goldGrad(c, -150, 0, 150, 250);
  const leg = (x, y, a) => {
    c.save(); c.translate(x, y); c.rotate(a);
    path(c, 'M-17 0 L-10 92 L13 92 L19 0Z', cream, line, 5);
    path(c, 'M-12 90 L-15 116 L17 116 L14 90Z', gold, line, 4); c.restore();
  };
  const k = .2 * wave(t, 4);
  leg(-70, 138, .25 + k); leg(78, 138, -.25 - k); leg(-32, 148, -.1 - k); leg(112, 130, -.6 + k);
  c.save(); c.translate(140, 80); c.rotate(.2 * wave(t, 7));
  path(c, 'M-6 8 Q30 -52 62 -38 Q42 -26 44 -10 Q28 14 -4 30Z', cream, line, 5); c.restore();
  path(c, 'M-105 92 C-80 40 60 44 128 66 C175 90 160 165 110 175 C40 196 -60 190 -95 160Z', cream, line, 6);
  // head
  path(c, 'M-104 112 C-128 70 -122 40 -112 18 L-60 62 C-62 92 -72 118 -80 138Z', cream, line, 5);
  path(c, 'M-106 20 C-92 -30 -40 -52 -2 -26 C14 -14 8 12 -12 2 C-30 -18 -66 -12 -76 26Z', gold, line, 5);
  path(c, 'M-112 -6 C-60 -22 -48 22 -56 48 C-62 76 -96 74 -118 66 L-164 80 C-190 82 -192 48 -172 38 C-150 10 -138 0 -112 -6Z', cream, line, 6);
  path(c, 'M-70 14 Q-24 6 -8 46 Q-44 56 -68 34Z', '#ffd99a', line, 5);
  path(c, 'M-132 72 Q-134 114 -156 130 Q-112 122 -108 70Z', '#fffaf0', line, 4);
  path(c, 'M-134 30 q13 -13 26 0', null, '#4a2108', 7);
  circle(c, -176, 54, 5, '#4a2108'); circle(c, -104, 46, 12, 'rgba(235,90,70,.45)');
  path(c, 'M-176 66 q14 8 28 0', null, '#4a2108', 4);
  // saddle cloth
  path(c, 'M-30 66 C0 54 55 56 80 66 L88 138 Q28 166 -34 138Z', '#c4121f', gold, 9);
  text(c, '福', 27, 103, 52, '#ffe38a', 'serif');
  for (const x of [-22, 4, 30, 56, 78]) circle(c, x, 160 - Math.abs(x - 28) * .28, 8, '#ffd23f');
  path(c, 'M-104 100 Q-78 122 -58 100', null, '#c4121f', 12);
  circle(c, -80, 124, 17, gold); circle(c, -80, 132, 4, '#6b3d06');
}
function lantern(c, t) {
  for (let i = 0; i < 3; i++) {
    const y = 48 + i * 92;
    const G = c.createRadialGradient(-12, y - 10, 4, 0, y, 68);
    G.addColorStop(0, '#ff8a4a'); G.addColorStop(.5, '#e3202a'); G.addColorStop(1, '#8d0612');
    c.fillStyle = G; c.beginPath(); c.ellipse(0, y, 62 - i * 5, 42 - i * 3, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,205,90,.75)'; c.lineWidth = 3;
    for (const rx of [18, 40]) { c.beginPath(); c.ellipse(0, y, rx, 40 - i * 3, 0, 0, TAU); c.stroke(); }
    for (const dy of [-44, 44]) { c.fillStyle = goldGrad(c, -26, y, 26, y); c.fillRect(-25, y + dy - i * -Math.sign(dy) * 3 - 6, 50, 12); }
  }
  tassel(c, 0, 278, 80, t, 2);
}
function lixi(c, t) {
  c.fillStyle = '#d0101f'; c.strokeStyle = '#ffd45a'; c.lineWidth = 7;
  c.beginPath(); c.roundRect(-70, 0, 140, 212, 16); c.fill(); c.stroke();
  path(c, 'M-66 4 Q0 78 66 4', null, '#ffd45a', 6);
  circle(c, 0, 52, 17, goldGrad(c, -17, 35, 17, 69));
  text(c, 'Lộc', 0, 128, 66, '#ffdf72');
  text(c, '2027', 0, 180, 30, '#ffdf72', 'Playfair');
}
function coin(c, t) {
  c.translate(0, 66); c.scale(.82 + .18 * Math.abs(wave(t, 1, .4)), 1);
  circle(c, 0, 0, 66, goldGrad(c, -66, -66, 66, 66));
  c.strokeStyle = '#9a6510'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 52, 0, TAU); c.stroke(); c.strokeRect(-17, -17, 34, 34);
  c.fillStyle = '#8f0a16'; c.fillRect(-13, -13, 26, 26);
  for (const [s, x, y] of [['大', 0, -34], ['吉', 0, 35], ['大', -35, 0], ['利', 35, 0]]) text(c, s, x, y, 24, '#7a4a05', 'serif');
  tassel(c, 0, 62, 60, t, 3);
}
// anchor on a limb (li, u), string length, painter, swing size, cycles
const hanging = [
  { at: [720, 130], li: 6, len: 60, draw: medallion, amp: .025, k: 2, col: '#ffd45a' },
  { at: [200, 250], li: 4, len: 190, draw: lantern, amp: .06, k: 3, col: '#ffd45a' },
  { at: [1190, 600], li: 5, len: 130, draw: goat, amp: .06, k: 3, col: '#ffd45a' },
  { at: [330, 910], li: 2, len: 160, draw: lixi, amp: .085, k: 4, col: '#ffd45a' },
  { at: [1085, 1180], li: 3, len: 180, draw: coin, amp: .1, k: 4, col: '#ffd45a' },
];
function drawHanging(t) {
  hanging.forEach((h, i) => {
    const [x, y] = sway(h.at, h.li, t);
    g.save(); g.translate(x, y); g.rotate(h.amp * wave(t, h.k, i * 1.7));
    g.strokeStyle = h.col; g.lineWidth = 6;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, h.len + 14); g.stroke();
    circle(g, 0, 0, 10, '#ffd45a'); circle(g, 0, h.len * .6, 12, '#2f9e5b');
    g.translate(0, h.len);
    g.shadowColor = 'rgba(70,0,0,.3)'; g.shadowBlur = 18; g.shadowOffsetY = 10;
    g.save(); h.draw(g, t); g.restore();
    g.restore();
  });
}

/* ---------- centre greeting + liễng ---------- */
function diamond(t) {
  const [x, y] = sway([720, 945], 6, t);
  g.save(); g.translate(x, y); g.rotate(.03 * wave(t, 2, 2));
  g.strokeStyle = '#ffd45a'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, -350); g.lineTo(0, -270); g.stroke();
  tassel(g, 0, 278, 110, t, 4);
  g.shadowColor = 'rgba(60,0,0,.4)'; g.shadowBlur = 28; g.shadowOffsetY = 14;
  g.save(); g.rotate(Math.PI / 4);
  g.fillStyle = goldGrad(g, -200, -200, 200, 200); g.beginPath(); g.roundRect(-205, -205, 410, 410, 22); g.fill();
  g.shadowColor = 'transparent';
  g.fillStyle = '#c20d1c'; g.fillRect(-183, -183, 366, 366);
  g.strokeStyle = '#ffd45a'; g.lineWidth = 4; g.strokeRect(-166, -166, 332, 332);
  g.restore();
  text(g, 'Chúc Mừng', 0, -82, 90, '#ffe79a');
  text(g, 'Năm Mới', 0, 22, 100, '#ffe79a');
  text(g, 'ĐINH MÙI · 2027', 0, 112, 32, '#fff3cc', 'Playfair');
  g.restore();
}
function lieng(x, top, words, t, ph) {
  const step = 96, w = 156, h = words.length * step + 90;
  g.save(); g.translate(x, top); g.rotate(.022 * wave(t, 2, ph));
  g.strokeStyle = '#ffd45a'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(-60, 0); g.lineTo(0, -90); g.lineTo(60, 0); g.stroke();
  g.shadowColor = 'rgba(60,0,0,.4)'; g.shadowBlur = 24; g.shadowOffsetY = 12;
  g.fillStyle = '#b80a18'; g.fillRect(-w / 2, 0, w, h);
  g.shadowColor = 'transparent';
  g.strokeStyle = '#ffd45a'; g.lineWidth = 7; g.strokeRect(-w / 2 + 11, 11, w - 22, h - 22);
  g.lineWidth = 2; g.strokeRect(-w / 2 + 23, 23, w - 46, h - 46);
  words.forEach((s, i) => text(g, s, 0, 93 + i * step, 68, '#ffe27d'));
  for (const y of [-6, h - 14]) {
    g.fillStyle = goldGrad(g, -w / 2, y, w / 2, y + 20); g.beginPath(); g.roundRect(-w / 2 - 16, y, w + 32, 22, 11); g.fill();
  }
  for (const dx of [-60, 60]) tassel(g, dx, h + 6, 62, t, ph + dx);
  g.restore();
}

/* ---------- vase ---------- */
const vase = offscreen();
(() => {
  const c = vase.getContext('2d'), blue = '#14508c';
  const G = c.createLinearGradient(450, 0, 990, 0);
  [[0, '#cdbf9f'], [.22, '#fff7e4'], [.75, '#f7ebd0'], [1, '#bfae8a']].forEach(s => G.addColorStop(...s));
  path(c, 'M450 1930 L560 1868 L880 1868 L990 1930 L955 2520 L880 2580 L560 2580 L485 2520Z', G, blue, 10);
  path(c, 'M450 1930 L560 1868 L880 1868 L990 1930 L880 1992 L560 1992Z', '#fff7e4', blue, 10);
  path(c, 'M495 1930 L575 1890 L865 1890 L945 1930 L865 1968 L575 1968Z', '#2a1208', blue, 6);
  path(c, 'M560 1992 L560 2560 M880 1992 L880 2560', null, blue, 7);
  c.strokeStyle = blue; c.lineWidth = 5;
  for (let x = 576; x < 860; x += 40) { c.beginPath(); c.moveTo(x, 2042); c.lineTo(x, 2014); c.lineTo(x + 28, 2014); c.lineTo(x + 28, 2034); c.lineTo(x + 14, 2034); c.lineTo(x + 14, 2024); c.stroke(); }
  // side-panel scrollwork
  for (const [cx, dir] of [[512, 1], [928, -1]]) for (let y = 2075; y < 2520; y += 105) {
    c.save(); c.translate(cx, y); c.scale(dir, 1);
    path(c, 'M-18 52 C50 30 40 -42 0 -30 C-28 -20 -12 18 12 4', null, blue, 8);
    path(c, 'M14 36 q30 4 28 30 q-28 0 -28 -30Z M-6 -34 q-4 -26 -30 -26 q4 26 30 26Z', blue); c.restore();
  }
  c.strokeRect(584, 2070, 272, 360); c.lineWidth = 2; c.strokeRect(598, 2084, 244, 332);
  text(c, 'SHERATON', 720, 2190, 42, blue, 'Playfair');
  text(c, 'SAIGON', 720, 2250, 42, blue, 'Playfair');
  text(c, 'Xuân 2027', 720, 2340, 50, blue);
})();

/* ---------- sparkles, petals, grain ---------- */
const sparks = Array.from({ length: 24 }, () => ({ x: R(60, W - 60), y: R(100, 1850), r: R(16, 38), ph: R(0, 1), k: 3 + Math.floor(R(0, 4)) }));
const petals = Array.from({ length: 16 }, () => ({ x: R(0, W), ph: R(0, 1), k: 1, size: R(13, 25), amp: R(40, 120), a: R(0, TAU) }));
const grain = offscreen(512, 512);
(() => {
  const c = grain.getContext('2d');
  for (let i = 0; i < 9000; i++) { c.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.09)' : 'rgba(60,0,0,.09)'; c.fillRect(R(0, 512), R(0, 512), 2.4, 2.4); }
})();

window.render = t => {
  g.drawImage(bg, 0, 0);
  for (const c of clouds) cloudBand(g, c.x + c.amp * wave(t, 1, c.ph), c.y, c.len, c.h, `rgba(255,214,160,${c.a})`);
  for (const d of dots) circle(g, d.x, d.y, d.r, `rgba(255,218,110,${.25 + .55 * (.5 + .5 * wave(t, d.k * 2, d.ph))})`);
  drawBranches(t);
  g.drawImage(vase, 0, 0);
  drawBlooms(t);
  lieng(150, 1270, ['Xuân', 'nhật', 'vinh', 'hoa', 'phú', 'quý', 'lai'], t, 3);
  lieng(1290, 1270, ['Tân', 'niên', 'hạnh', 'phúc', 'bình', 'an', 'tiến'], t, .5);
  drawHanging(t);
  diamond(t);
  for (const p of petals) {
    const u = (p.ph + p.k * t / T) % 1, y = -80 + u * (H + 160), x = p.x + p.amp * Math.sin(TAU * 2 * u + p.a);
    g.save(); g.translate(x, y); g.rotate(p.a + TAU * 2 * u); g.scale(1, .35 + .65 * Math.abs(Math.cos(TAU * 3 * u)));
    path(g, `M0 ${p.size} C${-p.size * 1.3} 0 ${-p.size * .6} ${-p.size} 0 ${-p.size * .6} C${p.size * .6} ${-p.size} ${p.size * 1.3} 0 0 ${p.size}Z`, '#ffd92e', '#e39b00', 2);
    g.restore();
  }
  for (const s of sparks) {
    const v = Math.max(0, Math.sin(TAU * (s.k * t / T + s.ph))), r = s.r * v * v;
    if (r > 1) path(g, `M${s.x} ${s.y - r} Q${s.x} ${s.y} ${s.x + r} ${s.y} Q${s.x} ${s.y} ${s.x} ${s.y + r} Q${s.x} ${s.y} ${s.x - r} ${s.y} Q${s.x} ${s.y} ${s.x} ${s.y - r}Z`, '#fffbe0');
  }
  g.fillStyle = g.createPattern(grain, 'repeat'); g.fillRect(0, 0, W, H);
};
