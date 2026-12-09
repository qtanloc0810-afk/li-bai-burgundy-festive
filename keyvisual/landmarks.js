// Iconic Saigon landmarks, stylised in the same burgundy → gold language as the Sheraton.
// Each builder returns a group whose front faces +z; buildCity() places them in a ring
// around the Sheraton (the centre piece) and fills the gaps with lit city blocks.
//
// All helpers come from scene.js through `ctx`, so the look stays identical.

export function buildCity(ctx) {
  const { THREE, Face, faceMaterial, plainMaterial, glowPoints, rand, pick, P, TRIM, ROOF, GLOW, BOKEH, makeCanvas, canvasTexture } = ctx;

  // ─── Colour stops by world height ────────────────────────────────────────
  const CREAM = [[0, '#6e2430'], [0.9, '#b0684e'], [2.0, '#d9a96c'], [3.2, '#efcf94'], [5, '#f8e2b0']];
  const MUSTARD = [[0, '#6e2a26'], [1.0, '#c0813f'], [2.2, '#e3ae58'], [3.4, '#f3d07f']];
  const BRICK = [[0, '#430a16'], [2, '#6e1626'], [4, '#982c36'], [6, '#b84c42'], [8.5, '#d98a56']];
  const stretch = (stops, h) => stops.map(([y, c]) => [y * h / 8.8, c]); // WALL gradient over any height
  const TOWER = [[0, '#33070f'], [1.8, '#520d1f'], [3.4, '#761a31'], [4.8, '#9a3040'], [6.0, '#c0634f'], [7.0, '#dc9a5e'], [7.9, '#ecbe73'], [8.8, '#f8da98']];

  const DARK_ROOF = plainMaterial('#3a0c18', { roughness: 0.7, metalness: 0.2 });
  const GOLD = plainMaterial(P.champagne, { roughness: 0.3, metalness: 0.8, emissive: '#a8701f', emissiveIntensity: 0.7 });
  const BRIGHT = plainMaterial('#ffe2a8', { roughness: 0.4, metalness: 0.3, emissive: '#ffc86e', emissiveIntensity: 1.6 });

  const glows = []; // soft facade up-light halos, collected for one Points object

  // Box with painted faces. Painters receive a Face (width = that face's width).
  function painted(w, h, d, { y0 = 0, stops, front, side, back, ppu = 220, emissive = 1.4, roof = DARK_ROOF }) {
    const mk = (fw, painter) => {
      const f = new Face(fw, h, y0, ppu).wallGradient(stops);
      if (painter) painter(f);
      return faceMaterial(f, { emissiveIntensity: emissive });
    };
    const mFront = mk(w, front);
    const mBack = back === null ? mk(w, null) : mk(w, back || front);
    const mSide = mk(d, side || null);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [mSide, mSide, roof, roof, mFront, mBack]);
    mesh.position.y = y0 + h / 2;
    return mesh;
  }
  // Rows × cols window grid
  function grid(f, { cols, rows, u0 = 0.15, u1 = f.w - 0.15, v0 = 0.12, rowH = 0.5, w = 0.16, h = 0.3, arch = false, mullions = 0, skip = null }) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cu = u0 + (cols === 1 ? (u1 - u0) / 2 : (c * (u1 - u0)) / (cols - 1));
        if (skip && skip(cu, r)) continue;
        f.window(cu - w / 2, v0 + r * rowH, w, h, { arch, mullions });
      }
      if (r > 0) f.hline(v0 + r * rowH - 0.06, 0, f.w, 0.02);
    }
  }
  function clock(f, u, v, r) {
    const cx = f.X(u), cy = f.Y(v), R = f.S(r);
    f.b.fillStyle = '#fff1d0'; f.b.beginPath(); f.b.arc(cx, cy, R, 0, Math.PI * 2); f.b.fill();
    const grad = f.g.createRadialGradient(cx, cy, 0, cx, cy, R);
    grad.addColorStop(0, '#fff6e0'); grad.addColorStop(1, '#ffc46a');
    f.g.fillStyle = grad; f.g.beginPath(); f.g.arc(cx, cy, R, 0, Math.PI * 2); f.g.fill();
    for (const [ctx2, col] of [[f.b, '#7a4a1a'], [f.g, '#5a2a08']]) {
      ctx2.strokeStyle = col; ctx2.lineWidth = R * 0.12;
      ctx2.beginPath(); ctx2.arc(cx, cy, R * 0.95, 0, Math.PI * 2); ctx2.stroke();
      ctx2.lineWidth = R * 0.1;
      ctx2.beginPath(); ctx2.moveTo(cx, cy); ctx2.lineTo(cx, cy - R * 0.62); ctx2.moveTo(cx, cy); ctx2.lineTo(cx + R * 0.45, cy + R * 0.1); ctx2.stroke();
    }
  }
  function halfDome(r, len, mat) { // half cylinder lying along z, dome up
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32, 1, false, Math.PI / 2, Math.PI), mat);
    m.rotation.x = Math.PI / 2;
    return m;
  }
  function pyramid(base, height, mat) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(base * Math.SQRT1_2, height, 4, 1), mat);
    m.rotation.y = Math.PI / 4;
    return m;
  }
  function prism(w, h, len, mat) { // gable roof along z
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    return new THREE.Mesh(g, mat);
  }
  function addGlow(group, x, y, z, size, color = '#ff9a5a', intensity = 0.3) {
    const v = new THREE.Vector3(x, y, z);
    glows.push({ group, v, size, color, intensity });
  }

  // ─── Saigon Opera House (Nhà hát Thành phố) ──────────────────────────────
  function operaHouse() {
    const g = new THREE.Group();
    const W = 5.4, D = 3.6;
    g.add(painted(W, 2.0, D, {
      stops: CREAM,
      front: (f) => grid(f, { cols: 9, rows: 2, rowH: 0.85, h: 0.5, w: 0.22, arch: true, mullions: 1, skip: (u) => u > 1.55 && u < 3.85 }),
      side: (f) => grid(f, { cols: 5, rows: 2, rowH: 0.85, h: 0.5, w: 0.2, arch: true }),
    }));
    const pav = painted(2.4, 2.95, 0.7, {
      stops: CREAM, emissive: 1.7,
      front: (f) => {
        f.window(0.62, 0.55, 1.16, 1.75, { arch: true, mullions: 3, frame: 0.03 });
        f.window(0.2, 0.25, 0.2, 0.55, { arch: true });
        f.window(2.0, 0.25, 0.2, 0.55, { arch: true });
        f.hline(0.42, 0, f.w, 0.04);
      },
    });
    pav.position.z = D / 2 + 0.35;
    g.add(pav);
    const ped = halfDome(1.2, 0.72, GOLD); ped.position.set(0, 2.95, D / 2 + 0.35); ped.scale.set(1, 1, 0.55); g.add(ped);
    for (const sx of [-1, 1]) {
      // flanking statues and paired columns
      const st = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.5, 10), BRIGHT); body.position.y = 0.25; st.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), BRIGHT); head.position.y = 0.58; st.add(head);
      st.position.set(sx * 1.02, 2.95, D / 2 + 0.55); g.add(st);
      for (const k of [0.78, 1.0]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.3, 12), GOLD);
        col.position.set(sx * k, 1.15 + 0.3, D / 2 + 0.78); g.add(col);
      }
    }
    const stair = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.3, 0.6), GOLD); stair.position.set(0, 0.15, D / 2 + 0.95); g.add(stair);
    for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, D - 0.4), DARK_ROOF); r.position.set(sx * 1.9, 2.17, 0); g.add(r); }
    addGlow(g, 0, 1.3, D / 2 + 1.2, 3.6, '#ffb070', 0.32);
    return g;
  }

  // ─── City Hall (UBND Thành phố) with its clock tower ─────────────────────
  function cityHall() {
    const g = new THREE.Group();
    const W = 7.4, D = 2.6;
    g.add(painted(W, 2.2, D, {
      stops: MUSTARD,
      front: (f) => grid(f, { cols: 13, rows: 2, rowH: 0.95, h: 0.55, w: 0.2, arch: true, mullions: 1, skip: (u) => Math.abs(u - W / 2) < 1.0 }),
      side: (f) => grid(f, { cols: 4, rows: 2, rowH: 0.95, h: 0.55, w: 0.2, arch: true }),
    }));
    const pav = painted(2.0, 2.9, 0.5, { stops: MUSTARD, front: (f) => { f.window(0.55, 0.2, 0.9, 1.1, { arch: true, mullions: 2 }); f.window(0.6, 1.55, 0.8, 0.8, { arch: true, mullions: 2 }); } });
    pav.position.z = D / 2 + 0.25; g.add(pav);
    const tower = painted(0.95, 1.7, 0.95, { y0: 2.9, stops: MUSTARD, emissive: 1.8, front: (f) => clock(f, f.w / 2, 1.1, 0.3), side: (f) => clock(f, f.w / 2, 1.1, 0.3) });
    tower.position.z = 0.6; g.add(tower);
    const cap = pyramid(1.15, 0.9, DARK_ROOF); cap.position.set(0, 4.6 + 0.45, 0.6); g.add(cap);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.8, 6), GOLD); spire.position.set(0, 5.45, 0.6); g.add(spire);
    for (const sx of [-1, 1]) {
      const end = painted(1.3, 2.6, 0.4, { stops: MUSTARD, front: (f) => grid(f, { cols: 2, rows: 2, rowH: 1.0, h: 0.6, w: 0.22, arch: true }) });
      end.position.set(sx * (W / 2 - 0.65), 0, D / 2 + 0.2); g.add(end);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, D), DARK_ROOF); m.position.set(sx * (W / 2 - 0.65), 2.85, 0); g.add(m);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.3, D - 0.4), DARK_ROOF); roof.position.y = 2.35; g.add(roof);
    addGlow(g, 0, 4.0, 1.4, 2.2, '#ffc46a', 0.4);
    addGlow(g, 0, 1.2, D / 2 + 1.0, 4.5, '#ffa060', 0.25);
    return g;
  }

  // ─── Notre-Dame Cathedral Basilica of Saigon ─────────────────────────────
  function cathedral() {
    const g = new THREE.Group();
    const nave = painted(2.2, 3.1, 5.6, {
      stops: BRICK,
      front: (f) => {
        f.window(0.55, 0.15, 1.1, 1.1, { arch: true, mullions: 2 });
        // rose window
        const cx = f.X(f.w / 2), cy = f.Y(2.15), R = f.S(0.48);
        f.b.fillStyle = '#2a0710'; f.b.beginPath(); f.b.arc(cx, cy, R, 0, 7); f.b.fill();
        const gr = f.g.createRadialGradient(cx, cy, 0, cx, cy, R);
        gr.addColorStop(0, '#fff1c8'); gr.addColorStop(0.6, '#ffb45a'); gr.addColorStop(1, '#e0503a');
        f.g.fillStyle = gr; f.g.beginPath(); f.g.arc(cx, cy, R, 0, 7); f.g.fill();
        for (const [c2, col] of [[f.b, '#f8dea5'], [f.g, '#7a3a10']]) {
          c2.strokeStyle = col; c2.lineWidth = R * 0.08;
          c2.beginPath(); c2.arc(cx, cy, R, 0, 7); c2.stroke();
          for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c2.beginPath(); c2.moveTo(cx, cy); c2.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c2.stroke(); }
        }
      },
      side: (f) => grid(f, { cols: 7, rows: 1, v0: 0.6, h: 1.4, w: 0.3, arch: true, mullions: 1 }),
    });
    nave.position.z = -2.2; g.add(nave);
    const roof = prism(2.4, 1.15, 5.6, DARK_ROOF); roof.position.set(0, 3.1, -2.2); g.add(roof);
    for (const sx of [-1, 1]) {
      const t = painted(1.2, 5.4, 1.2, {
        stops: BRICK, emissive: 1.6,
        front: (f) => { grid(f, { cols: 1, rows: 3, v0: 0.5, rowH: 1.55, h: 1.0, w: 0.34, arch: true, mullions: 1 }); f.hline(5.2, 0, f.w, 0.05); },
        side: (f) => grid(f, { cols: 1, rows: 3, v0: 0.5, rowH: 1.55, h: 1.0, w: 0.3, arch: true }),
      });
      t.position.set(sx * 1.6, 0, 0.05); g.add(t);
      const spire = pyramid(1.0, 2.9, plainMaterial('#3a1420', { roughness: 0.5, metalness: 0.5, emissive: '#2a0808', emissiveIntensity: 0.5 }));
      spire.position.set(sx * 1.6, 5.4 + 1.45, 0.05); g.add(spire);
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), BRIGHT); cv.position.set(sx * 1.6, 8.75, 0.05); g.add(cv);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), BRIGHT); ch.position.set(sx * 1.6, 8.85, 0.05); g.add(ch);
      const ring = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.3), GOLD); ring.position.set(sx * 1.6, 5.42, 0.05); g.add(ring);
      addGlow(g, sx * 1.6, 8.8, 0.1, 0.9, '#ffd890', 0.6);
    }
    addGlow(g, 0, 2.1, 0.4, 2.0, '#ff9a5a', 0.45);
    addGlow(g, 0, 1.2, 1.6, 5.0, '#ff7a5a', 0.22);
    return g;
  }

  // ─── Saigon Central Post Office ───────────────────────────────────────────
  function postOffice() {
    const g = new THREE.Group();
    const W = 7.2, D = 2.4;
    g.add(painted(W, 2.3, D, {
      stops: MUSTARD,
      front: (f) => grid(f, { cols: 12, rows: 2, rowH: 1.0, h: 0.6, w: 0.24, arch: true, mullions: 1, skip: (u) => Math.abs(u - W / 2) < 1.25 }),
      side: (f) => grid(f, { cols: 4, rows: 2, rowH: 1.0, h: 0.6, w: 0.24, arch: true }),
    }));
    const pav = painted(2.5, 3.3, 0.45, {
      stops: MUSTARD, emissive: 1.7,
      front: (f) => { f.window(0.45, 0.2, 1.6, 1.9, { arch: true, mullions: 4, frame: 0.03 }); clock(f, f.w / 2, 2.75, 0.27); },
    });
    pav.position.z = D / 2 + 0.22; g.add(pav);
    const ped = halfDome(1.25, 0.5, GOLD); ped.position.set(0, 3.3, D / 2 + 0.22); ped.scale.set(1, 1, 0.42); g.add(ped);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.45, D - 0.3), DARK_ROOF); roof.position.y = 2.5; g.add(roof);
    addGlow(g, 0, 1.6, D / 2 + 0.9, 4.0, '#ffb064', 0.3);
    return g;
  }

  // ─── Ben Thanh Market and its clock tower ────────────────────────────────
  function benThanh() {
    const g = new THREE.Group();
    g.add(painted(6.4, 1.6, 4.2, {
      stops: CREAM,
      front: (f) => grid(f, { cols: 10, rows: 1, v0: 0.25, h: 0.8, w: 0.3, arch: true, mullions: 1, skip: (u) => Math.abs(u - 3.2) < 0.9 }),
      side: (f) => grid(f, { cols: 6, rows: 1, v0: 0.25, h: 0.8, w: 0.3, arch: true }),
    }));
    const roof = prism(4.4, 0.8, 6.6, DARK_ROOF); roof.rotation.y = Math.PI / 2; roof.position.y = 1.6; g.add(roof);
    const tower = painted(1.3, 4.0, 1.3, {
      stops: CREAM, emissive: 1.8,
      front: (f) => { f.window(0.3, 0.1, 0.7, 1.2, { arch: true }); grid(f, { cols: 1, rows: 1, v0: 1.6, h: 0.9, w: 0.3, arch: true, mullions: 1 }); clock(f, f.w / 2, 3.35, 0.34); },
      side: (f) => { grid(f, { cols: 1, rows: 1, v0: 1.6, h: 0.9, w: 0.3, arch: true }); clock(f, f.w / 2, 3.35, 0.34); },
    });
    tower.position.z = 2.0; g.add(tower);
    const cap = pyramid(1.45, 0.6, GOLD); cap.position.set(0, 4.3, 2.0); g.add(cap);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.9, 6), GOLD); pole.position.set(0, 5.0, 2.0); g.add(pole);
    addGlow(g, 0, 3.3, 2.7, 1.8, '#ffd27a', 0.5);
    addGlow(g, 0, 0.8, 2.8, 5.0, '#ff9a5a', 0.25);
    return g;
  }

  // ─── Bitexco Financial Tower (lotus bud + helipad) ───────────────────────
  function bitexco() {
    const g = new THREE.Group();
    const H = 14.5;
    const r = (yn) => (1.3 + 1.1 * yn - 2.2 * yn * yn) * (yn > 0.9 ? 1 - (yn - 0.9) * 6.5 : 1);
    const pts = [];
    for (let i = 0; i <= 40; i++) { const yn = i / 40; pts.push(new THREE.Vector2(Math.max(0.05, r(yn)), yn * H)); }
    const geo = new THREE.LatheGeometry(pts, 48);
    geo.scale(1, 1, 0.72);
    const f = new Face(8, H, 0, 90).wallGradient(stretch(TOWER, H));
    for (let i = 0; i < 48; i++) f.vline((i / 48) * 8, 0, H, 0.03, 'rgba(246,217,154,0.6)', 'rgba(170,110,40,0.55)');
    for (let k = 0; k < 68; k++) {
      const v = k * (H / 68);
      f.hline(v, 0, 8, 0.02, 'rgba(246,217,154,0.35)', 'rgba(90,50,12,0.5)');
      for (let i = 0; i < 48; i++) if (rand() < 0.42) f.rect((i / 48) * 8 + 0.03, v + 0.04, 8 / 48 - 0.06, H / 68 - 0.08, null, pick(['#c98a3a', '#e8a850', '#ffd08a', '#a8602a']));
    }
    const mat = faceMaterial(f, { emissiveIntensity: 1.1, metalness: 0.45, roughness: 0.35 });
    g.add(new THREE.Mesh(geo, mat));
    // helipad
    const hy = H * 0.62, rx = r(0.62);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.95, 0.16, 40), GOLD); pad.position.set(rx + 0.55, hy, 0); g.add(pad);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.035, 8, 48), BRIGHT); rim.rotation.x = Math.PI / 2; rim.position.set(rx + 0.55, hy + 0.08, 0); g.add(rim);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8), GOLD); strut.rotation.z = 0.9; strut.position.set(rx + 0.1, hy - 0.45, 0); g.add(strut);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.05, 1.4, 6), BRIGHT); needle.position.y = H + 0.6; g.add(needle);
    addGlow(g, rx + 0.55, hy + 0.1, 0, 2.6, '#ffd890', 0.45);
    addGlow(g, 0, H + 1.2, 0, 1.0, '#fff0c0', 0.8);
    return g;
  }

  // ─── Landmark 81 (bundle of shafts) ──────────────────────────────────────
  function landmark81() {
    const g = new THREE.Group();
    const H = 19, s = 1.15;
    const heights = [[0.74, 0.86, 0.7], [0.9, 1.0, 0.84], [0.78, 0.92, 0.72]];
    const cache = new Map();
    const shaftMat = (h) => {
      const key = h.toFixed(2);
      if (!cache.has(key)) {
        const f = new Face(s, h, 0, 110).wallGradient(stretch(TOWER, H));
        const floors = Math.round(h / 0.26);
        for (let k = 0; k < floors; k++) {
          const v = k * (h / floors);
          f.hline(v, 0, s, 0.015, 'rgba(246,217,154,0.3)', 'rgba(80,40,10,0.45)');
          for (let i = 0; i < 4; i++) if (rand() < 0.5) f.rect(0.05 + i * 0.27, v + 0.04, 0.22, h / floors - 0.08, null, pick(['#c98a3a', '#e8a850', '#ffd08a', '#8a4a20']));
        }
        f.vline(0.02, 0, h, 0.035, 'rgba(255,226,168,0.95)', 'rgba(255,200,120,0.95)'); // LED corner lines
        f.vline(s - 0.02, 0, h, 0.035, 'rgba(255,226,168,0.95)', 'rgba(255,200,120,0.95)');
        cache.set(key, faceMaterial(f, { emissiveIntensity: 1.1, metalness: 0.45, roughness: 0.35 }));
      }
      return cache.get(key);
    };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const h = heights[i][j] * H, m = shaftMat(h);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, h, s), [m, m, DARK_ROOF, DARK_ROOF, m, m]);
      mesh.position.set((i - 1) * s, h / 2, (j - 1) * s);
      g.add(mesh);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(s * 0.9, 0.08, s * 0.9), GOLD); cap.position.set((i - 1) * s, h + 0.04, (j - 1) * s); g.add(cap);
    }
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.22, 2.6, 8), BRIGHT); spire.position.y = H + 1.3; g.add(spire);
    addGlow(g, 0, H + 2.4, 0, 1.4, '#fff0c0', 0.9);
    addGlow(g, 0, H * 0.98, 0, 3.4, '#ffb064', 0.35);
    return g;
  }

  // ─── Placement around the Sheraton ───────────────────────────────────────
  const CENTER = new THREE.Vector3(0.8, 0, -1.6);
  const C0 = CENTER;
  const city = new THREE.Group();
  const spots = [];
  const place = (name, obj, angleDeg, radius, { scale = 1, yaw = 0 } = {}) => {
    const a = THREE.MathUtils.degToRad(angleDeg);
    obj.position.set(CENTER.x + Math.sin(a) * radius, 0, CENTER.z + Math.cos(a) * radius);
    obj.lookAt(CENTER.x, 0, CENTER.z); // front (+z) faces the Sheraton
    obj.rotateY(THREE.MathUtils.degToRad(yaw));
    obj.scale.setScalar(scale);
    obj.updateMatrixWorld(true);
    city.add(obj);
    spots.push({ name, obj, angle: angleDeg, radius, top: new THREE.Box3().setFromObject(obj).max.y });
  };
  // angle 0 = in front of the Sheraton (+z), 90 = right (+x)
  place('Opera House', operaHouse(), -62, 13, { yaw: 0 });
  place('City Hall', cityHall(), -108, 17);
  place('Notre-Dame Cathedral', cathedral(), -150, 19);
  place('Central Post Office', postOffice(), 172, 19.5, { yaw: 8 });
  place('Ben Thanh Market', benThanh(), 72, 15);
  place('Bitexco Financial Tower', bitexco(), 128, 34);
  place('Landmark 81', landmark81(), -168, 38);

  // halos: world-space points (they are added per landmark so the mirror copy follows)
  const pts = glows.map(({ group, v, size, color, intensity }) => {
    const w = v.clone().applyMatrix4(group.matrixWorld);
    return { x: w.x, y: w.y, z: w.z, size: size * group.scale.x, color, intensity };
  });
  city.add(glowPoints(pts, GLOW));

  // ─── City fabric: lit low-rise blocks between the landmarks ──────────────
  {
    const tex = makeCanvas(256, 256), t = tex.getContext('2d');
    const em = makeCanvas(256, 256), e = em.getContext('2d');
    t.fillStyle = '#3a0c18'; t.fillRect(0, 0, 256, 256);
    e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) {
      const x = 14 + c * 40, y = 12 + r * 31;
      t.fillStyle = '#2a0710'; t.fillRect(x, y, 24, 18);
      if (rand() < 0.62) { e.fillStyle = pick(['#ffc56e', '#ffd99a', '#f0a050', '#ffb47a']); e.globalAlpha = rand(0.45, 1); e.fillRect(x, y, 24, 18); e.globalAlpha = 1; }
    }
    t.fillStyle = '#2a0810'; t.fillRect(0, 0, 8, 8); e.fillStyle = '#000'; e.fillRect(0, 0, 8, 8); // roof texel
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const uv = geo.attributes.uv;
    for (let i = 8; i < 16; i++) uv.setXY(i, 0.01, 0.99); // +y / -y faces → dark roof texel
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
      map: canvasTexture(tex), emissiveMap: canvasTexture(em), emissive: '#ffffff', emissiveIntensity: 1.1, roughness: 0.7, metalness: 0.1,
    });
    const avoid = spots.map((s) => ({ p: s.obj.position, r: s.name === 'Landmark 81' ? 4 : 5.2 }));
    const GRID = THREE.MathUtils.degToRad(22), STEP = 4.2, ca = Math.cos(GRID), sa = Math.sin(GRID);
    const toWorld = (gx, gz) => [C0.x + gx * ca - gz * sa, C0.z + gx * sa + gz * ca];
    const clear = (x, z, pad = 0) => {
      const rad = Math.hypot(x - C0.x, z - C0.z);
      if (rad < 8.5) return false;
      if (z > 1.2 && Math.abs(x) < 9 + Math.max(0, z - 2) * 0.4) return false; // plaza / camera corridor
      return !avoid.some(({ p, r }) => Math.hypot(p.x - x, p.z - z) < r + pad);
    };
    const blocks = [];
    for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) {
      const [x, z] = toWorld((i + 0.5) * STEP, (j + 0.5) * STEP);
      const rad = Math.hypot(x - C0.x, z - C0.z);
      if (rad > 62 || !clear(x, z, 0.6) || rand() < 0.12) continue;
      const tall = rad < 18 ? rand(0.8, 2.4) : rand(1.0, rad < 35 ? 4.2 : 3.2);
      // one or two buildings per city block
      const n = rand() < 0.45 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const ox = n === 2 ? (k ? 0.9 : -0.9) : 0;
        const [bx, bz] = toWorld((i + 0.5) * STEP + ox, (j + 0.5) * STEP + rand(-0.3, 0.3));
        blocks.push({ x: bx, z: bz, w: n === 2 ? rand(1.2, 1.6) : rand(1.8, 2.8), d: rand(1.8, 2.8), h: tall * rand(0.7, 1.15), rot: -GRID });
      }
    }
    const inst = new THREE.InstancedMesh(geo, mat, blocks.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    blocks.forEach((b, i) => {
      q.setFromAxisAngle(up, b.rot);
      m4.compose(new THREE.Vector3(b.x, 0, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, new THREE.Color(pick(['#ffffff', '#e8c8b8', '#d8a898', '#f0d0b0'])));
    });
    city.add(inst);

    // street lamps along every road of the grid (the city-lights carpet seen from above)
    const lamps = [], lanes = [];
    for (let line = -16; line <= 16; line++) {
      for (const dir of [0, 1]) {
        let run = null;
        for (let k = -260; k <= 260; k++) {
          const along = k * 0.5, across = line * STEP;
          const [x, z] = dir ? toWorld(across, along) : toWorld(along, across);
          const rad = Math.hypot(x - C0.x, z - C0.z);
          const ok = rad < 70 && clear(x, z, -1.5);
          if (ok && k % 3 === 0) {
            for (const side of [-0.45, 0.45]) {
              const [lx, lz] = dir ? toWorld(across + side, along) : toWorld(along, across + side);
              lamps.push({ x: lx, y: 0.12, z: lz, size: rand(0.08, 0.12), color: pick(['#ffd08a', '#ffc070', '#ffe2b0', '#ffb060']), intensity: rand(0.7, 1.05) * (1 - rad / 95) });
            }
          }
          // collect straight runs of road for traffic
          if (ok && run === null) run = [x, z];
          if ((!ok || k === 260) && run !== null) {
            const len = Math.hypot(x - run[0], z - run[1]);
            if (len > 6) lanes.push({ a: run, b: [x, z], len });
            run = null;
          }
        }
      }
    }
    city.add(glowPoints(lamps, BOKEH, { twinkle: 0.15 }));

    // traffic: warm headlights one way, red tail-lights the other
    const n = 1800;
    const aA = new Float32Array(n * 3), aB = new Float32Array(n * 3), aS = new Float32Array(n * 2), aCol = new Float32Array(n * 3);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const L = lanes[Math.floor(rand() * lanes.length)];
      const fwd = rand() < 0.5, off = fwd ? 0.18 : -0.18;
      const dx = (L.b[0] - L.a[0]) / L.len, dz = (L.b[1] - L.a[1]) / L.len;
      const A = [L.a[0] - dz * off, 0.1, L.a[1] + dx * off], B = [L.b[0] - dz * off, 0.1, L.b[1] + dx * off];
      aA.set(fwd ? A : B, i * 3); aB.set(fwd ? B : A, i * 3);
      aS.set([rand(), rand(0.6, 1.4) / L.len], i * 2);
      col.set(fwd ? pick(['#fff2d8', '#ffe0a8']) : pick(['#ff3a3a', '#ff5a40'])).multiplyScalar(fwd ? 1.3 : 1.1);
      aCol.set([col.r, col.g, col.b], i * 3);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(aA, 3));
    tg.setAttribute('aB', new THREE.BufferAttribute(aB, 3));
    tg.setAttribute('aS', new THREE.BufferAttribute(aS, 2));
    tg.setAttribute('aCol', new THREE.BufferAttribute(aCol, 3));
    const traffic = new THREE.Points(tg, new THREE.ShaderMaterial({
      uniforms: { map: { value: BOKEH }, uTime: ctx.timeUniform, uScale: ctx.pointScale },
      vertexShader: `attribute vec3 aB; attribute vec2 aS; attribute vec3 aCol; uniform float uTime, uScale; varying vec3 vC;
        void main() { float s = fract(aS.x + uTime * aS.y); vec4 mv = modelViewMatrix * vec4(mix(position, aB, s), 1.0);
          gl_Position = projectionMatrix * mv; gl_PointSize = 0.11 * uScale / -mv.z; vC = aCol * smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.95, 1.0, s)); }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * (t.a + t.r) * t.a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    traffic.frustumCulled = false;
    city.add(traffic);
  }

  return { city, spots, center: CENTER };
}
