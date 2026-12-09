// Saigon around the Sheraton, for the film, in the same burgundy → gold language as the hotel.
//
// Accuracy rules (so every landmark reads as the real one, in the right place):
//  - Each landmark sits on its true compass bearing from the Sheraton (88 Đồng Khởi) and faces the
//    way it faces in reality. Distances are compressed (log scale, `compress`) so District 1 fits
//    around the hotel; the near-far order is kept.
//  - Building proportions are true at one common scale (1 unit ≈ 10.7 m, the hotel's own scale).
//    The two skyscrapers, Bitexco and Landmark 81, are shown at 0.6 of that scale so the Sheraton
//    stays the hero; they still out-top it, Landmark 81 the tallest.
//  - Scene axes follow District 1's street grid: +z = south-west (the hotel's front, onto Đồng
//    Khởi), +x = south-east (toward the Saigon River). So Đồng Khởi and Nguyễn Huệ run along x,
//    Lê Lợi and Đồng Du along z, as on the map.
//
// Each builder returns a group whose front faces local +z; `facing()` turns it to its real bearing.

export function buildCity(ctx) {
  const { THREE, Face, faceMaterial, plainMaterial, glowPoints, rand, pick, P, GLOW, BOKEH, makeCanvas, canvasTexture } = ctx;
  const C = ctx.center.clone();
  const DEG = THREE.MathUtils.DEG2RAD;

  // ─── Map → scene ─────────────────────────────────────────────────────────
  const compress = (m) => 14.5 * Math.log(1 + m / 220);          // metres from the hotel → scene units
  const dirOf = (bearing) => new THREE.Vector2(Math.sin((bearing - 45) * DEG), -Math.cos((bearing - 45) * DEG));
  const fromMap = ([n, e]) => {
    const d = Math.hypot(n, e), v = dirOf(Math.atan2(e, n) / DEG), r = compress(d);
    return new THREE.Vector3(C.x + v.x * r, 0, C.z + v.y * r);
  };
  const bearingOf = ([n, e]) => (Math.atan2(e, n) / DEG + 360) % 360;
  // metres north/east → scene offset at building scale (for neighbours that must keep their true spacing)
  const localOffset = ([dn, de]) => new THREE.Vector3(Math.SQRT1_2 * (de - dn), 0, -Math.SQRT1_2 * (de + dn)).divideScalar(10.7);
  const facing = (obj, bearing) => { const v = dirOf(bearing); obj.rotation.y = Math.atan2(v.x, v.y); };

  // Metres north / east of the Sheraton, from public map coordinates.
  const MAP = {
    opera: [225, -138],          // Saigon Opera House, facing SW down Lê Lợi
    cityHall: [195, -381],       // City Hall (People's Committee), facing SE down Nguyễn Huệ
    cathedral: [563, -580],      // Notre-Dame Cathedral, facing SE down Đồng Khởi
    postOffice: [584, -473],     // Central Post Office, beside the cathedral square, facing it (SW)
    benThanh: [-235, -685],      // Bến Thành Market, clock-tower gate facing SE onto the roundabout
    bitexco: [-327, 13],         // Bitexco Financial Tower, helipad on its south side
    landmark81: [2257, 1925],    // Landmark 81, on the river's west bank in Bình Thạnh
    baSon: [1130, 870],          // Ba Son Bridge over the Saigon River to Thủ Thiêm
  };
  // Saigon River centreline (north → south), metres north / east of the hotel
  const RIVER = [[3600, 2500], [2900, 2380], [2300, 2230], [1900, 1850], [1500, 1260], [1130, 880], [700, 660],
    [250, 560], [-150, 490], [-550, 440], [-900, 520], [-1180, 860], [-1280, 1500], [-1180, 2300], [-900, 3000]];

  // ─── Palette ─────────────────────────────────────────────────────────────
  const IVORY = [[0, '#6e2a32'], [0.6, '#a87258'], [1.4, '#d6b080'], [2.4, '#e8cc9c'], [3.2, '#f0dab0']];
  const MUSTARD = [[0, '#6e2a26'], [0.8, '#c0813f'], [1.8, '#e3ae58'], [3.0, '#f3d07f']];
  const BRICK = [[0, '#430a16'], [1.2, '#6e1626'], [2.4, '#982c36'], [3.6, '#b84c42'], [5.5, '#d98a56']];
  const TOWER = [[0, '#33070f'], [1.8, '#520d1f'], [3.4, '#761a31'], [4.8, '#9a3040'], [6.0, '#c0634f'], [7.0, '#dc9a5e'], [7.9, '#ecbe73'], [8.8, '#f8da98']];
  const stretch = (stops, h) => stops.map(([y, c]) => [y * h / 8.8, c]);
  const SKY_TOWER = TOWER.slice(0, 7).concat([[8.8, '#d6a060']]);   // skyscrapers stop at a warm gold, no blown-out tip

  const DARK_ROOF = plainMaterial('#3a0c18', { roughness: 0.7, metalness: 0.2 });
  const SLATE = plainMaterial('#2c1722', { roughness: 0.55, metalness: 0.45, emissive: '#1a0608', emissiveIntensity: 0.4 });
  const TILE = plainMaterial('#6a1e1e', { roughness: 0.75, metalness: 0.1, emissive: '#2a0606', emissiveIntensity: 0.3 });
  const GOLD = plainMaterial(P.champagne, { roughness: 0.3, metalness: 0.8, emissive: '#a8701f', emissiveIntensity: 0.45 });
  const STONE = plainMaterial('#e8cfa2', { roughness: 0.55, metalness: 0.15, emissive: '#6a4420', emissiveIntensity: 0.22 });
  const BRIGHT = plainMaterial('#ffe2a8', { roughness: 0.4, metalness: 0.3, emissive: '#ffc86e', emissiveIntensity: 0.9 });
  const CONCRETE = plainMaterial('#4a3438', { roughness: 0.85, metalness: 0.05, emissive: '#1a0808', emissiveIntensity: 0.3 });
  const OCHRE = [[0, '#6e2a26'], [0.6, '#a8683a'], [1.4, '#d8a058'], [2.4, '#ecc27a'], [3.2, '#f6d898']];

  const glows = []; // soft facade up-light halos, collected into one Points object

  // ─── Helpers ─────────────────────────────────────────────────────────────
  // Box (centred on x/z, standing on y0) with painted faces.
  function painted(w, h, d, { y0 = 0, stops, front, side, back, ppu = 220, emissive = 1.0, roof = DARK_ROOF }) {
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
  const add = (g, obj, x = 0, y = 0, z = 0) => { obj.position.set(x, obj.position.y + y, z); g.add(obj); return obj; };
  // Rows × cols window grid; `surround` paints coloured shutters/frames behind each window
  function grid(f, { cols, rows, u0 = 0.15, u1 = f.w - 0.15, v0 = 0.12, rowH = 0.5, w = 0.16, h = 0.3, arch = false, mullions = 0, skip = null, surround = null, bands = true }) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cu = u0 + (cols === 1 ? (u1 - u0) / 2 : (c * (u1 - u0)) / (cols - 1));
        if (skip && skip(cu, r)) continue;
        if (surround) f.rect(cu - w / 2 - 0.035, v0 + r * rowH - 0.02, w + 0.07, h + 0.04, surround);
        f.window(cu - w / 2, v0 + r * rowH, w, h, { arch, mullions });
      }
      if (bands && r > 0) f.hline(v0 + r * rowH - 0.06, 0, f.w, 0.02);
    }
  }
  function clock(f, u, v, r) {
    const cx = f.X(u), cy = f.Y(v), R = f.S(r);
    f.b.fillStyle = '#fff1d0'; f.b.beginPath(); f.b.arc(cx, cy, R, 0, Math.PI * 2); f.b.fill();
    const grad = f.g.createRadialGradient(cx, cy, 0, cx, cy, R);
    grad.addColorStop(0, '#fff6e0'); grad.addColorStop(1, '#ffc46a');
    f.g.fillStyle = grad; f.g.beginPath(); f.g.arc(cx, cy, R, 0, Math.PI * 2); f.g.fill();
    for (const [c2, col] of [[f.b, '#7a4a1a'], [f.g, '#5a2a08']]) {
      c2.strokeStyle = col; c2.lineWidth = R * 0.12;
      c2.beginPath(); c2.arc(cx, cy, R * 0.95, 0, Math.PI * 2); c2.stroke();
      c2.lineWidth = R * 0.1;
      c2.beginPath(); c2.moveTo(cx, cy); c2.lineTo(cx, cy - R * 0.62); c2.moveTo(cx, cy); c2.lineTo(cx + R * 0.45, cy + R * 0.1); c2.stroke();
    }
  }
  function rose(f, u, v, r) {
    const cx = f.X(u), cy = f.Y(v), R = f.S(r);
    f.b.fillStyle = '#2a0710'; f.b.beginPath(); f.b.arc(cx, cy, R, 0, 7); f.b.fill();
    const gr = f.g.createRadialGradient(cx, cy, 0, cx, cy, R);
    gr.addColorStop(0, '#fff1c8'); gr.addColorStop(0.6, '#ffb45a'); gr.addColorStop(1, '#e0503a');
    f.g.fillStyle = gr; f.g.beginPath(); f.g.arc(cx, cy, R, 0, 7); f.g.fill();
    for (const [c2, col] of [[f.b, '#f8dea5'], [f.g, '#7a3a10']]) {
      c2.strokeStyle = col; c2.lineWidth = R * 0.08;
      c2.beginPath(); c2.arc(cx, cy, R, 0, 7); c2.stroke();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c2.beginPath(); c2.moveTo(cx, cy); c2.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c2.stroke(); }
    }
  }
  function halfCyl(r, len, mat, axis = 'z') { // half cylinder, curved side up
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32, 1, false, Math.PI / 2, Math.PI), mat);
    if (axis === 'z') m.rotation.x = Math.PI / 2; else m.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    return m;
  }
  function prism(w, h, len, mat) { // gable roof running along z
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    return new THREE.Mesh(g, mat);
  }
  function mansard(side, h, mat) { // truncated square pyramid roof
    const m = new THREE.Mesh(new THREE.CylinderGeometry(side * 0.42, side * Math.SQRT1_2, h, 4, 1), mat);
    m.rotation.y = Math.PI / 4;
    m.position.y = h / 2;
    return m;
  }
  function cross(g, x, y, z, s = 1) {
    add(g, new THREE.Mesh(new THREE.BoxGeometry(0.035 * s, 0.34 * s, 0.035 * s), BRIGHT), x, y, z);
    add(g, new THREE.Mesh(new THREE.BoxGeometry(0.2 * s, 0.035 * s, 0.035 * s), BRIGHT), x, y + 0.06 * s, z);
  }
  function statue(g, x, y, z, s = 1) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * s, 0.085 * s, 0.32 * s, 10), STONE);
    add(g, body, x, y + 0.16 * s, z);
    add(g, new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 10, 8), STONE), x, y + 0.37 * s, z);
  }
  function addGlow(group, x, y, z, size, color = '#ff9a5a', intensity = 0.28) {   // kept soft: a little sparkle only
    glows.push({ group, v: new THREE.Vector3(x, y, z), size: size * 0.7, color, intensity: intensity * 0.55 });
  }

  // ─── Saigon Opera House (Nhà hát Thành phố, 1900) ────────────────────────
  // Cream Belle-Époque facade: a projecting centre with one great arched window over a three-arch
  // entrance, two statues on its corner piers, arcaded wings, the auditorium roof behind.
  function operaHouse() {
    const g = new THREE.Group();
    const W = 4.6, D = 5.6, H = 1.75;
    const body = painted(W, H, D, {
      stops: IVORY, emissive: 0.7,
      front: (f) => {
        const skip = (u) => Math.abs(u - W / 2) < 1.05;
        grid(f, { cols: 10, rows: 1, v0: 0.1, h: 0.55, w: 0.2, arch: true, mullions: 1, skip, bands: false });
        grid(f, { cols: 10, rows: 1, v0: 0.95, h: 0.5, w: 0.18, arch: true, skip, bands: false });
        f.hline(0.8, 0, f.w, 0.04); f.hline(H - 0.1, 0, f.w, 0.05);
        f.vline(0.08, 0, H, 0.06); f.vline(W - 0.08, 0, H, 0.06);
      },
      side: (f) => grid(f, { cols: 9, rows: 2, v0: 0.12, rowH: 0.82, h: 0.5, w: 0.18, arch: true }),
    });
    add(g, body, 0, 0, -D / 2);
    // projecting centre pavilion
    const pav = painted(2.1, 2.45, 0.6, {
      stops: IVORY, emissive: 0.8,
      front: (f) => {
        f.window(0.42, 0.68, 1.26, 1.5, { arch: true, mullions: 3, frame: 0.03 });     // the great arched window
        for (const u of [0.35, 0.9, 1.45]) f.window(u, 0.05, 0.3, 0.48, { arch: true });  // three entrance arches
        f.hline(0.6, 0, f.w, 0.035);
      },
    });
    add(g, pav, 0, 0, 0.3);
    const moulding = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 8, 40, Math.PI), STONE);
    add(g, moulding, 0, 0.68 + 1.5 - 0.63, 0.62);
    for (const sx of [-1, 1]) {
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.45, 0.12), STONE), sx * 0.98, 1.225, 0.62);   // paired-column pilasters
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.2), STONE), sx * 0.78, 0.66, 0.68);        // pedestal on the porch
      statue(g, sx * 0.78, 0.71, 0.68, 1.15);                                                           // the two statues flanking the arch
    }
    const crest = halfCyl(0.3, 0.1, STONE); crest.scale.set(1, 1, 0.75); add(g, crest, 0, 2.45, 0.56);   // lyre crest over the arch
    add(g, new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.06, 0.64), STONE), 0, 2.45, 0.3);
    // steps across the front
    add(g, new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.55), STONE), 0, 0.04, 0.95);
    add(g, new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.3), STONE), 0, 0.08, 0.72);
    // balustrade on the wings, auditorium roof behind
    add(g, new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.1, D + 0.06), STONE), 0, H + 0.05, -D / 2);
    const roof = halfCyl(1.45, 4.2, SLATE); roof.scale.set(1, 1, 0.55); add(g, roof, 0, H + 0.1, -D / 2 - 0.3);
    addGlow(g, 0, 1.4, 1.3, 3.0, '#ffb070', 0.22);
    return g;
  }

  // ─── City Hall (Hôtel de Ville, 1908) ────────────────────────────────────
  // Yellow two-storey palace with white trim: central pavilion and clock tower with a curved,
  // square dome and lantern; end pavilions under tall mansard roofs.
  function cityHall() {
    const g = new THREE.Group();
    const W = 7.0, D = 2.4, H = 1.55;
    const body = painted(W, H, D, {
      stops: MUSTARD,
      front: (f) => {
        grid(f, { cols: 15, rows: 2, v0: 0.1, rowH: 0.72, h: 0.45, w: 0.17, arch: true, skip: (u) => Math.abs(u - W / 2) < 0.95 || u < 0.8 || u > W - 0.8, surround: 'rgba(250,236,200,0.55)' });
        f.hline(0.66, 0, f.w, 0.035); f.hline(H - 0.08, 0, f.w, 0.05);
      },
      side: (f) => grid(f, { cols: 4, rows: 2, v0: 0.1, rowH: 0.72, h: 0.45, w: 0.17, arch: true }),
    });
    add(g, body, 0, 0, -D / 2);
    const roof = prism(D - 0.15, 0.5, W - 0.4, SLATE); roof.rotation.y = Math.PI / 2; add(g, roof, 0, H, -D / 2);
    // end pavilions with mansard roofs
    for (const sx of [-1, 1]) {
      const end = painted(1.15, 1.85, D + 0.3, {
        stops: MUSTARD, front: (f) => grid(f, { cols: 2, rows: 2, v0: 0.12, rowH: 0.85, h: 0.55, w: 0.2, arch: true, surround: 'rgba(250,236,200,0.55)' }),
      });
      add(g, end, sx * (W / 2 - 0.575), 0, -D / 2 + 0.15);
      const m = mansard(1.15, 0.6, SLATE); add(g, m, sx * (W / 2 - 0.575), 1.85, -D / 2 + 0.15);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, D + 0.36), STONE), sx * (W / 2 - 0.575), 1.85, -D / 2 + 0.15);
    }
    // central pavilion + curved pediment
    const pav = painted(1.8, 2.15, 0.5, {
      stops: MUSTARD, emissive: 1.15,
      front: (f) => {
        f.window(0.6, 0.06, 0.6, 0.78, { arch: true, mullions: 1 });
        f.window(0.62, 1.0, 0.56, 0.62, { arch: true, mullions: 1 });
        for (const u of [0.15, 1.45]) { f.window(u, 0.12, 0.2, 0.5, { arch: true }); f.window(u, 1.02, 0.2, 0.5, { arch: true }); }
        f.hline(0.92, 0, f.w, 0.035);
      },
    });
    add(g, pav, 0, 0, 0.25);
    const ped = halfCyl(0.72, 0.16, STONE); ped.scale.set(1, 1, 0.55); add(g, ped, 0, 2.15, 0.42);
    // clock tower with its square curved dome and lantern
    const tower = painted(0.72, 1.3, 0.72, {
      y0: 2.15, stops: MUSTARD, emissive: 1.15,
      front: (f) => { clock(f, f.w / 2, 0.85, 0.2); f.window(0.26, 0.12, 0.2, 0.4, { arch: true }); },
      side: (f) => { clock(f, f.w / 2, 0.85, 0.2); f.window(0.26, 0.12, 0.2, 0.4, { arch: true }); },
    });
    add(g, tower, 0, 0, -0.3);
    add(g, new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, 0.82), STONE), 0, 3.46, -0.3);
    const prof = [[0.52, 0], [0.5, 0.12], [0.42, 0.34], [0.28, 0.55], [0.14, 0.7], [0.07, 0.78]].map(([r, y]) => new THREE.Vector2(r, y));
    const dome = new THREE.Mesh(new THREE.LatheGeometry(prof, 4), SLATE); dome.rotation.y = Math.PI / 4; add(g, dome, 0, 3.49, -0.3);
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.22, 8), STONE), 0, 4.38, -0.3);
    add(g, new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8), SLATE), 0, 4.64, -0.3);
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.7, 6), GOLD), 0, 5.1, -0.3);   // flagpole
    addGlow(g, 0, 3.1, 0.6, 1.8, '#ffc46a', 0.32);
    addGlow(g, 0, 1.1, 1.0, 4.2, '#ffa060', 0.2);
    return g;
  }

  // ─── Notre-Dame Cathedral Basilica of Saigon (1880) ──────────────────────
  // Red-brick Latin cross; facade with three portals, rose window and gable between two square
  // bell towers with slender slate spires (57.6 m) and crosses. Statue of Our Lady in the square.
  function cathedral() {
    const g = new THREE.Group();
    const nave = painted(2.6, 2.1, 7.4, {
      stops: BRICK, back: null,
      side: (f) => grid(f, { cols: 9, rows: 2, v0: 0.2, rowH: 0.95, h: 0.6, w: 0.2, arch: true, mullions: 1 }),
    });
    add(g, nave, 0, 0, -0.6 - 3.7);
    add(g, prism(2.8, 1.0, 7.4, SLATE), 0, 2.1, -4.3);
    const tr = painted(5.2, 2.1, 1.6, { stops: BRICK, front: (f) => grid(f, { cols: 2, rows: 1, u0: 0.5, u1: 4.7, v0: 0.3, h: 1.25, w: 0.34, arch: true, mullions: 1 }) });
    add(g, tr, 0, 0, -5.6);
    const trRoof = prism(1.8, 0.9, 5.2, SLATE); trRoof.rotation.y = Math.PI / 2; add(g, trRoof, 0, 2.1, -5.6);
    const apse = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.1, 16, 1, false, Math.PI / 2, Math.PI), plainMaterial('#8a2a32', { roughness: 0.8 }));
    add(g, apse, 0, 1.05, -8.0);
    add(g, new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.9, 16, 1, false, Math.PI / 2, Math.PI), SLATE), 0, 2.55, -8.0);
    // facade centre: main portal, gallery, rose window, gable
    const gap = 1.5, TW = 1.05, TH = 3.4, tx = gap / 2 + TW / 2;
    const centre = painted(gap, 2.6, 0.9, {
      stops: BRICK, emissive: 1.15,
      front: (f) => {
        f.window(gap / 2 - 0.27, 0.05, 0.54, 0.9, { arch: true, mullions: 1 });
        for (let i = 0; i < 5; i++) f.window(0.2 + i * 0.25, 1.12, 0.1, 0.24, { arch: true });
        rose(f, gap / 2, 1.85, 0.36);
        f.hline(1.05, 0, f.w, 0.035); f.hline(2.5, 0, f.w, 0.035);
      },
    });
    add(g, centre, 0, 0, -0.45);
    const gable = prism(gap, 0.55, 0.3, plainMaterial('#a8443e', { roughness: 0.8, emissive: '#3a0a08', emissiveIntensity: 0.4 }));
    add(g, gable, 0, 2.6, -0.15);
    cross(g, 0, 3.3, -0.15, 0.8);
    // twin bell towers + spires
    for (const sx of [-1, 1]) {
      const t = painted(TW, TH, TW, {
        stops: BRICK, emissive: 1.1,
        front: (f) => {
          f.window(TW / 2 - 0.2, 0.05, 0.4, 0.78, { arch: true });                       // side portal
          f.window(TW / 2 - 0.16, 1.15, 0.12, 0.55, { arch: true }); f.window(TW / 2 + 0.04, 1.15, 0.12, 0.55, { arch: true });
          f.window(TW / 2 - 0.23, 2.2, 0.19, 0.9, { arch: true, mullions: 1 }); f.window(TW / 2 + 0.04, 2.2, 0.19, 0.9, { arch: true, mullions: 1 }); // belfry
          f.hline(1.0, 0, f.w, 0.035); f.hline(2.05, 0, f.w, 0.035);
        },
        side: (f) => {
          f.window(TW / 2 - 0.16, 1.15, 0.12, 0.55, { arch: true }); f.window(TW / 2 + 0.04, 1.15, 0.12, 0.55, { arch: true });
          f.window(TW / 2 - 0.23, 2.2, 0.19, 0.9, { arch: true, mullions: 1 }); f.window(TW / 2 + 0.04, 2.2, 0.19, 0.9, { arch: true, mullions: 1 });
          f.hline(1.0, 0, f.w, 0.035); f.hline(2.05, 0, f.w, 0.035);
        },
      });
      add(g, t, sx * tx, 0, -TW / 2 + 0.06);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(TW + 0.1, 0.1, TW + 0.1), STONE), sx * tx, TH + 0.05, -TW / 2 + 0.06);
      for (const [cx, cz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        add(g, new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 6), SLATE), sx * tx + cx * TW * 0.42, TH + 0.26, -TW / 2 + 0.06 + cz * TW * 0.42);
      }
      add(g, new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.0, 8), SLATE), sx * tx, TH + 0.1 + 1.0, -TW / 2 + 0.06);
      cross(g, sx * tx, TH + 2.22, -TW / 2 + 0.06, 0.9);
      addGlow(g, sx * tx, TH + 2.0, -0.4, 0.7, '#ffd890', 0.35);
    }
    // Our Lady of Peace in the square in front
    add(g, new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.34), STONE), 0, 0.18, 2.9);
    statue(g, 0, 0.36, 2.9, 1.25);
    addGlow(g, 0, 1.9, 0.5, 1.8, '#ff9a5a', 0.32);
    addGlow(g, 0, 1.2, 1.6, 4.6, '#ff7a5a', 0.18);
    return g;
  }

  // ─── Saigon Central Post Office (1891) ───────────────────────────────────
  // Long yellow facade with green shutters, a central pavilion with a great arched entrance and the
  // clock under an arched pediment, end pavilions, and the vaulted hall roof behind.
  function postOffice() {
    const g = new THREE.Group();
    const W = 8.0, D = 3.0, H = 1.75;
    const skip = (u) => Math.abs(u - W / 2) < 1.35 || u < 0.75 || u > W - 0.75;
    const body = painted(W, H, D, {
      stops: MUSTARD,
      front: (f) => {
        grid(f, { cols: 16, rows: 1, v0: 0.1, h: 0.55, w: 0.18, arch: true, skip, surround: 'rgba(250,236,205,0.6)', bands: false });
        grid(f, { cols: 16, rows: 1, v0: 0.92, h: 0.46, w: 0.18, mullions: 1, skip, surround: 'rgba(250,236,205,0.6)', bands: false });
        f.hline(0.8, 0, f.w, 0.035); f.hline(H - 0.1, 0, f.w, 0.06);
      },
      side: (f) => grid(f, { cols: 5, rows: 2, v0: 0.1, rowH: 0.82, h: 0.5, w: 0.18, arch: true, surround: 'rgba(250,236,205,0.6)' }),
    });
    add(g, body, 0, 0, -D / 2);
    const roof = prism(D - 0.2, 0.42, W - 0.6, TILE); roof.rotation.y = Math.PI / 2; add(g, roof, 0, H, -D / 2);
    const vault = halfCyl(1.0, 5.2, SLATE, 'x'); vault.scale.set(1, 1, 0.6); add(g, vault, 0, H + 0.05, -D / 2 - 0.1);
    for (const sx of [-1, 1]) {
      const end = painted(1.2, 2.0, D + 0.3, {
        stops: MUSTARD, front: (f) => { f.window(0.42, 0.12, 0.36, 0.62, { arch: true, mullions: 1 }); f.window(0.44, 0.95, 0.32, 0.6, { arch: true }); },
      });
      add(g, end, sx * (W / 2 - 0.6), 0, -D / 2 + 0.15);
      add(g, prism(1.25, 0.35, D + 0.3, TILE), sx * (W / 2 - 0.6), 2.0, -D / 2 + 0.15);
    }
    const pav = painted(2.6, 2.35, 0.5, {
      stops: MUSTARD, emissive: 1.15,
      front: (f) => {
        for (const u of [0.55, 1.1, 1.65]) f.window(u, 0.08, 0.4, 0.78, { arch: true, mullions: 1 });   // three arched entrances
        for (const u of [0.6, 1.15, 1.7]) f.window(u, 1.0, 0.3, 0.42, { arch: true });
        f.hline(0.92, 0, f.w, 0.035); f.hline(1.52, 0, f.w, 0.035);
        clock(f, 1.3, 1.9, 0.22);                                                                     // the clock over the entrance
      },
    });
    add(g, pav, 0, 0, 0.25);
    const ped = halfCyl(1.3, 0.5, STONE); ped.scale.set(1, 1, 0.42); add(g, ped, 0, 2.35, 0.25);
    addGlow(g, 0, 1.5, 1.0, 4.0, '#ffb064', 0.24);
    return g;
  }

  // ─── Bến Thành Market (1914) ─────────────────────────────────────────────
  // Low cream market halls under parallel roofs; the south gate with its square clock tower.
  function benThanh() {
    const g = new THREE.Group();
    const W = 7.0, D = 7.0, H = 1.0;
    const hall = painted(W, H, D, {
      stops: OCHRE,
      front: (f) => grid(f, { cols: 12, rows: 1, v0: 0.15, h: 0.6, w: 0.24, arch: true, skip: (u) => Math.abs(u - W / 2) < 1.45 }),
      side: (f) => grid(f, { cols: 12, rows: 1, v0: 0.15, h: 0.6, w: 0.24, arch: true }),
    });
    add(g, hall, 0, 0, -D / 2);
    add(g, prism(3.0, 1.0, D - 0.3, CONCRETE), 0, H, -D / 2);
    for (const sx of [-1, 1]) add(g, prism(2.0, 0.55, D - 0.3, CONCRETE), sx * 2.45, H, -D / 2);
    const gate = painted(2.6, 1.55, 0.8, {
      stops: OCHRE, emissive: 1.15,
      front: (f) => { f.window(0.9, 0.05, 0.8, 1.05, { arch: true, mullions: 1 }); f.window(0.28, 0.12, 0.26, 0.62, { arch: true }); f.window(2.06, 0.12, 0.26, 0.62, { arch: true }); f.hline(1.25, 0, f.w, 0.04); },
    });
    add(g, gate, 0, 0, 0.4);
    const tower = painted(1.0, 1.45, 1.0, {
      y0: 1.55, stops: OCHRE, emissive: 1.2,
      front: (f) => { clock(f, 0.5, 0.98, 0.28); f.window(0.36, 0.12, 0.28, 0.42, { arch: true }); },
      side: (f) => { clock(f, 0.5, 0.98, 0.28); f.window(0.36, 0.12, 0.28, 0.42, { arch: true }); },
    });
    add(g, tower, 0, 0, 0.3);
    add(g, new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.1, 1.14), STONE), 0, 3.05, 0.3);            // cornice
    add(g, new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.9), STONE), 0, 3.18, 0.3);              // stepped parapet
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.55, 6), GOLD), 0, 3.53, 0.3);     // flagpole
    addGlow(g, 0, 2.5, 1.0, 1.7, '#ffd27a', 0.34);
    addGlow(g, 0, 0.8, 1.4, 4.6, '#ff9a5a', 0.2);
    return g;
  }

  // ─── Bitexco Financial Tower (2010, 262 m) ───────────────────────────────
  // Lotus-bud tower on an elliptical plan, tapering to a point, with the helipad cantilevered
  // from the south side at about three-quarters of its height.
  function bitexco() {
    const g = new THREE.Group();
    const H = 14.7;
    // radius by height: swelling a little above the base like a bud, then closing to the crown
    const prof = [[0, 1.08], [0.15, 1.17], [0.3, 1.2], [0.45, 1.16], [0.6, 1.05], [0.73, 0.9], [0.85, 0.68], [0.93, 0.46], [0.98, 0.2], [1, 0.04]];
    const r = (yn) => {
      for (let i = 1; i < prof.length; i++) if (yn <= prof[i][0]) {
        const [y0, r0] = prof[i - 1], [y1, r1] = prof[i], f = (yn - y0) / (y1 - y0);
        return r0 + (r1 - r0) * f * f * (3 - 2 * f);
      }
      return 0.04;
    };
    const pts = [];
    for (let i = 0; i <= 60; i++) { const yn = i / 60; pts.push(new THREE.Vector2(Math.max(0.03, r(yn)), yn * H)); }
    const geo = new THREE.LatheGeometry(pts, 48);
    geo.scale(1, 1, 0.74);
    { // the crown leans to the north: a slanted, pointed top rather than a cone
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const yn = pa.getY(i) / H;
        if (yn > 0.8) pa.setZ(i, pa.getZ(i) - 0.55 * ((yn - 0.8) / 0.2) ** 1.6);
      }
      geo.computeVertexNormals();
    }
    const f = new Face(7, H, 0, 90).wallGradient(stretch(SKY_TOWER, H));
    for (let i = 0; i < 48; i++) f.vline((i / 48) * 7, 0, H, 0.03, 'rgba(246,217,154,0.55)', 'rgba(170,110,40,0.5)');
    for (let k = 0; k < 68; k++) {
      const v = k * (H / 68);
      f.hline(v, 0, 7, 0.02, 'rgba(246,217,154,0.3)', 'rgba(90,50,12,0.45)');
      for (let i = 0; i < 48; i++) if (rand() < 0.4) f.rect((i / 48) * 7 + 0.03, v + 0.04, 7 / 48 - 0.06, H / 68 - 0.08, null, pick(['#c98a3a', '#e8a850', '#ffd08a', '#a8602a']));
    }
    g.add(new THREE.Mesh(geo, faceMaterial(f, { emissiveIntensity: 0.85, metalness: 0.45, roughness: 0.35 })));
    // helipad cantilevered from the south face at about three-quarters height (floor 52)
    const hy = H * 0.73, rz = r(0.73) * 0.74, R = 0.62;
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.9, 0.12, 48), DARK_ROOF), 0, hy, rz + R - 0.15);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.025, 8, 48), BRIGHT); rim.rotation.x = Math.PI / 2; add(g, rim, 0, hy + 0.06, rz + R - 0.15);
    const under = new THREE.Mesh(new THREE.ConeGeometry(R * 0.85, 0.55, 32, 1, true), GOLD); under.rotation.x = Math.PI; add(g, under, 0, hy - 0.33, rz + R - 0.15);
    addGlow(g, 0, hy + 0.08, rz + R, 0.9, '#ffd890', 0.25);
    return g;
  }

  // ─── Landmark 81 (2018, 461 m) ───────────────────────────────────────────
  // A bundle of square glass tubes of different heights, stepping up to the tallest at the centre,
  // with lit corner lines and a crown.
  function landmark81() {
    const g = new THREE.Group();
    const H = 26, s = 1.3;
    const heights = [[0.58, 0.84, 0.64], [0.78, 1.0, 0.9], [0.62, 0.88, 0.7]];
    const cache = new Map();
    const shaftMat = (h) => {
      const key = h.toFixed(2);
      if (!cache.has(key)) {
        const f = new Face(s, h, 0, 100).wallGradient(stretch(SKY_TOWER, H));
        const floors = Math.round(h / 0.3);
        for (let k = 0; k < floors; k++) {
          const v = k * (h / floors);
          f.hline(v, 0, s, 0.015, 'rgba(246,217,154,0.28)', 'rgba(80,40,10,0.4)');
          for (let i = 0; i < 4; i++) if (rand() < 0.48) f.rect(0.05 + i * 0.31, v + 0.04, 0.26, h / floors - 0.08, null, pick(['#c98a3a', '#e8a850', '#ffd08a', '#8a4a20']));
        }
        f.vline(0.02, 0, h, 0.035, 'rgba(255,226,168,0.95)', 'rgba(255,200,120,0.9)');
        f.vline(s - 0.02, 0, h, 0.035, 'rgba(255,226,168,0.95)', 'rgba(255,200,120,0.9)');
        cache.set(key, faceMaterial(f, { emissiveIntensity: 0.62, metalness: 0.45, roughness: 0.35 }));
      }
      return cache.get(key);
    };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const h = heights[i][j] * H, m = shaftMat(h);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(s, h, s), [m, m, DARK_ROOF, DARK_ROOF, m, m]), (i - 1) * s, h / 2, (j - 1) * s);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(s * 0.92, 0.08, s * 0.92), GOLD), (i - 1) * s, h + 0.04, (j - 1) * s);
    }
    // crown: slimmer lit lantern on the central tube + short mast
    const crown = new THREE.Mesh(new THREE.BoxGeometry(s * 0.7, 1.2, s * 0.7), GOLD); add(g, crown, 0, H + 0.6, 0);
    add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.06, 1.0, 6), GOLD), 0, H + 1.7, 0);
    addGlow(g, 0, H + 0.7, 0, 1.6, '#ffcf8a', 0.18);
    // It stands far out on the skyline: out of the fog's reach, with its own soft haze instead.
    const seen = new Map();
    g.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => { if (!seen.has(m)) { const c = m.clone(); c.fog = false; if (c.emissiveIntensity !== undefined) c.emissiveIntensity *= 0.8; c.color?.multiplyScalar(0.7); seen.set(m, c); } return seen.get(m); };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    return g;
  }

  // ─── Ba Son Bridge (Thủ Thiêm 2, 2022) ──────────────────────────────────
  // Cable-stayed: one white pylon on the Thủ Thiêm bank, curving back toward Thủ Thiêm, with stay
  // cables fanning over the main span across the river and back-stays on the land side.
  // Local axes: deck along x, the main span toward -x (District 1), the pylon at x = 0.
  function baSonBridge(span) {
    const g = new THREE.Group();
    const deckY = 0.75, back = span * 0.58, Hp = 6.2;
    const x0 = -span - 2.5, x1 = back + 2.0;
    add(g, new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.12, 1.0), DARK_ROOF), (x0 + x1) / 2, deckY, 0);
    for (const x of [x0 + 0.8, -span, back, x1 - 0.8]) add(g, new THREE.Mesh(new THREE.BoxGeometry(0.16, deckY, 0.4), DARK_ROOF), x, deckY / 2, 0);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, Hp * 0.55, 0), new THREE.Vector3(Hp * 0.24, Hp, 0));
    const pylonMat = plainMaterial('#fff3dc', { roughness: 0.35, metalness: 0.2, emissive: '#ffe0b0', emissiveIntensity: 0.9 });
    const tube = new THREE.TubeGeometry(curve, 48, 1, 12, false);
    { // taper from a broad foot to a slender tip
      const pa = tube.attributes.position, c = new THREE.Vector3();
      for (let i = 0; i <= 48; i++) {
        curve.getPointAt(i / 48, c);
        const rad = 0.26 - 0.17 * (i / 48);
        for (let j = 0; j <= 12; j++) {
          const k = i * 13 + j;
          pa.setXYZ(k, c.x + (pa.getX(k) - c.x) * rad, c.y + (pa.getY(k) - c.y) * rad, c.z + (pa.getZ(k) - c.z) * rad);
        }
      }
      tube.computeVertexNormals();
    }
    g.add(new THREE.Mesh(tube, pylonMat));
    const cables = [];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const p = curve.getPoint(0.5 + 0.48 * (i / (n - 1)));
      cables.push(p.x, p.y, 0.02, -span * (0.12 + 0.86 * (i / (n - 1))), deckY + 0.06, 0.02);
    }
    for (let i = 0; i < 6; i++) {
      const p = curve.getPoint(0.55 + 0.42 * (i / 5));
      cables.push(p.x, p.y, 0.02, back * (0.25 + 0.72 * (i / 5)), deckY + 0.06, 0.02);
    }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cables, 3));
    g.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#ffe6bf', transparent: true, opacity: 0.8 })));
    const lights = [];
    for (let x = x0; x <= x1; x += 0.3) for (const z of [-0.5, 0.5]) lights.push({ x, y: deckY + 0.08, z, size: 0.1, color: pick(['#ffe2b0', '#ffd08a']), intensity: 0.7 });
    addGlow(g, Hp * 0.24, Hp, 0, 1.0, '#fff0d0', 0.3);
    g.userData.lights = lights;
    return g;
  }

  // ─── Place everything on its real bearing ────────────────────────────────
  const city = new THREE.Group();
  const spots = [];
  const place = (name, obj, pos, faceBearing, { scale = 1 } = {}) => {
    obj.position.copy(pos);
    facing(obj, faceBearing);
    obj.scale.setScalar(scale);
    obj.updateMatrixWorld(true);
    city.add(obj);
    const box3 = new THREE.Box3().setFromObject(obj);
    const spot = { name, obj, angle: 0, box: box3, top: box3.max.y };
    spot.angle = (Math.atan2(pos.x - C.x, pos.z - C.z) / DEG + 360) % 360;
    spots.push(spot);
    return spot;
  };
  const posOpera = fromMap(MAP.opera), posHall = fromMap(MAP.cityHall), posND = fromMap(MAP.cathedral);
  const posPO = posND.clone().add(localOffset([MAP.postOffice[0] - MAP.cathedral[0], MAP.postOffice[1] - MAP.cathedral[1]]));
  place('Saigon Opera House', operaHouse(), posOpera, 225);
  place('City Hall', cityHall(), posHall, 135);
  place('Notre-Dame Cathedral', cathedral(), posND, 135);
  place('Central Post Office', postOffice(), posPO, 225);
  place('Ben Thanh Market', benThanh(), fromMap(MAP.benThanh), 135);
  place('Bitexco Financial Tower', bitexco(), fromMap(MAP.bitexco), 180);
  // Landmark 81 is 3 km off: on its true bearing, but set far out on the skyline (as it is seen from
  // Đồng Khởi) rather than on the compressed ring, so it never crowds the Sheraton.
  const farPos = (mp, r) => { const v = dirOf(bearingOf(mp)); return new THREE.Vector3(C.x + v.x * r, 0, C.z + v.y * r); };
  place('Landmark 81', landmark81(), farPos(MAP.landmark81, 105), 225);

  // Saigon River: a dark ribbon with lit promenades, in scene space
  const riverPts = RIVER.map(fromMap);
  const riverHalf = 2.9;
  const riverCurve = new THREE.CatmullRomCurve3(riverPts, false, 'centripetal');
  const riverSamples = riverCurve.getSpacedPoints(240);
  const banks = [[], []];
  {
    const pos = [], idx = [];
    riverSamples.forEach((p, i) => {
      const a = riverSamples[Math.max(0, i - 1)], b = riverSamples[Math.min(riverSamples.length - 1, i + 1)];
      const t = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
      const nrm = new THREE.Vector3(-t.z, 0, t.x);
      const l = p.clone().addScaledVector(nrm, riverHalf), r = p.clone().addScaledVector(nrm, -riverHalf);
      pos.push(l.x, 0.02, l.z, r.x, 0.02, r.z);
      banks[0].push(l); banks[1].push(r);
      if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const water = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#060108', transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide }));
    water.renderOrder = -1;
    city.add(water);
  }
  const distToRiver = (x, z) => {
    let best = Infinity;
    for (const p of riverSamples) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    return Math.sqrt(best);
  };
  // which side of the river: District 1 / Bình Thạnh side (west bank) = -1, Thủ Thiêm side = +1
  const riverSide = (x, z) => {
    let bi = 0, best = Infinity;
    riverSamples.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bi = i; } });
    const a = riverSamples[Math.max(0, bi - 1)], b = riverSamples[Math.min(riverSamples.length - 1, bi + 1)];
    const cr = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    const hotelSide = Math.sign((b.x - a.x) * (C.z - a.z) - (b.z - a.z) * (C.x - a.x));
    return Math.sign(cr) === hotelSide ? -1 : 1;
  };

  // Ba Son Bridge: across the river at its real crossing, pylon on the Thủ Thiêm bank
  {
    const mid = fromMap(MAP.baSon);
    let bi = 0, best = Infinity;
    riverSamples.forEach((p, i) => { const d = p.distanceToSquared(mid); if (d < best) { best = d; bi = i; } });
    const p = riverSamples[bi], a = riverSamples[bi - 1], b = riverSamples[bi + 1];
    const t = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
    let across = new THREE.Vector3(-t.z, 0, t.x);
    const probe = p.clone().addScaledVector(across, riverHalf + 1);
    if (riverSide(probe.x, probe.z) < 0) across.negate();                 // point toward Thủ Thiêm
    const span = riverHalf * 2 + 1.2;
    const bridge = baSonBridge(span);
    bridge.position.copy(p).addScaledVector(across, riverHalf + 0.5);    // pylon just on the far bank
    bridge.rotation.y = Math.atan2(-across.z, across.x);                  // local +x → toward Thủ Thiêm
    bridge.updateMatrixWorld(true);
    city.add(bridge);
    const box3 = new THREE.Box3().setFromObject(bridge);
    spots.push({ name: 'Ba Son Bridge', obj: bridge, angle: (Math.atan2(bridge.position.x - C.x, bridge.position.z - C.z) / DEG + 360) % 360, box: box3, top: box3.max.y });
    const pts = bridge.userData.lights.map((l) => { const w = new THREE.Vector3(l.x, l.y, l.z).applyMatrix4(bridge.matrixWorld); return { ...l, x: w.x, y: w.y, z: w.z }; });
    city.add(glowPoints(pts, BOKEH, { twinkle: 0.1 }));
  }

  // halos: world-space points
  city.add(glowPoints(glows.map(({ group, v, size, color, intensity }) => {
    const w = v.clone().applyMatrix4(group.matrixWorld);
    return { x: w.x, y: w.y, z: w.z, size: size * group.scale.x, color, intensity };
  }), GLOW));

  // ─── Open squares and boulevards (kept free of blocks) ───────────────────
  const fwd = (spot, bearing, d) => { const v = dirOf(bearing); return spot.obj.position.clone().add(new THREE.Vector3(v.x * d, 0, v.y * d)); };
  const S = Object.fromEntries(spots.map((s) => [s.name, s]));
  const capsules = [
    [fwd(S['Notre-Dame Cathedral'], 135, 1.2), fwd(S['Central Post Office'], 225, 1.5), 2.4],          // Paris Square
    [fwd(S['City Hall'], 135, 1.4), fwd(S['City Hall'], 135, 7.0), 1.35],                             // Nguyễn Huệ walking street
    [fwd(S['Saigon Opera House'], 225, 1.5), fwd(S['Ben Thanh Market'], 135, 3.5), 1.0],               // Lê Lợi
    [fwd(S['Saigon Opera House'], 225, 1.2), fwd(S['Saigon Opera House'], 225, 3.2), 1.9],             // Lam Sơn Square
    [fwd(S['Ben Thanh Market'], 135, 2.2), fwd(S['Ben Thanh Market'], 135, 4.2), 1.6],                 // Quách Thị Trang roundabout
  ];
  const segDist = (x, z, a, b) => {
    const abx = b.x - a.x, abz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
    return Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
  };
  const inFootprint = (x, z, pad) => spots.some((s) => x > s.box.min.x - pad && x < s.box.max.x + pad && z > s.box.min.z - pad && z < s.box.max.z + pad && s.name !== 'Ba Son Bridge');
  const hotelZone = (x, z) => (Math.abs(x - C.x) < 7.2 && z > C.z - 4.5 && z < C.z + 21) || (x > C.x - 11 && x < C.x && z > C.z + 8 && z < C.z + 21);
  const clear = (x, z, pad = 0) => !hotelZone(x, z) && !inFootprint(x, z, 0.8 + pad) && !capsules.some(([a, b, r]) => segDist(x, z, a, b) < r + pad) && distToRiver(x, z) > riverHalf + 0.7 + pad;

  // ─── City fabric: lit blocks on District 1's grid ────────────────────────
  {
    const tex = makeCanvas(256, 256), t = tex.getContext('2d');
    const em = makeCanvas(256, 256), e = em.getContext('2d');
    t.fillStyle = '#3a0c18'; t.fillRect(0, 0, 256, 256);
    e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) {
      const x = 14 + c * 40, y = 12 + r * 31;
      t.fillStyle = '#2a0710'; t.fillRect(x, y, 24, 18);
      if (rand() < 0.6) { e.fillStyle = pick(['#ffc56e', '#ffd99a', '#f0a050', '#ffb47a']); e.globalAlpha = rand(0.45, 1); e.fillRect(x, y, 24, 18); e.globalAlpha = 1; }
    }
    t.fillStyle = '#2a0810'; t.fillRect(0, 0, 8, 8); e.fillStyle = '#000'; e.fillRect(0, 0, 8, 8);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const uv = geo.attributes.uv;
    for (let i = 8; i < 16; i++) uv.setXY(i, 0.01, 0.99);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
      map: canvasTexture(tex), emissiveMap: canvasTexture(em), emissive: '#ffffff', emissiveIntensity: 1.05, roughness: 0.7, metalness: 0.1,
    });
    const STEP = 3.6;
    const blocks = [];
    for (let i = -18; i <= 18; i++) for (let j = -18; j <= 18; j++) {
      const x = C.x + (i + 0.5) * STEP, z = C.z + (j + 0.5) * STEP;
      const rad = Math.hypot(x - C.x, z - C.z);
      if (rad > 60 || !clear(x, z, 0.5)) continue;
      const far = riverSide(x, z) > 0;                       // Thủ Thiêm: still mostly open land
      if (rand() < (far ? 0.8 : 0.1)) continue;
      const tall = far ? rand(0.6, 2.6) : (rand() < 0.14 ? rand(3.5, 6.0) : rand(0.8, rad < 18 ? 2.6 : 3.6));
      const n = rand() < 0.45 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const ox = n === 2 ? (k ? 0.8 : -0.8) : 0;
        blocks.push({ x: x + ox, z: z + rand(-0.25, 0.25), w: n === 2 ? rand(1.1, 1.4) : rand(1.7, 2.5), d: rand(1.7, 2.5), h: tall * rand(0.75, 1.1) });
      }
    }
    const inst = new THREE.InstancedMesh(geo, mat, blocks.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    blocks.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, 0, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, new THREE.Color(pick(['#ffffff', '#e8c8b8', '#d8a898', '#f0d0b0'])));
    });
    city.add(inst);

    // street lamps on every road of the grid, plus traffic lanes
    const lamps = [], lanes = [];
    const lampOk = (x, z) => !inFootprint(x, z, 0.3) && distToRiver(x, z) > riverHalf + 0.25 && !(Math.abs(x - C.x) < 4.6 && z < C.z + 2.4 && z > C.z - 3.5);
    for (let line = -18; line <= 18; line++) {
      for (const dir of [0, 1]) {
        let run = null;
        for (let k = -130; k <= 130; k++) {
          const along = k * 0.5, across = line * STEP;
          const x = C.x + (dir ? across : along), z = C.z + (dir ? along : across);
          const rad = Math.hypot(x - C.x, z - C.z);
          const ok = rad < 64 && lampOk(x, z) && (riverSide(x, z) < 0 || rand() < 0.5);
          if (ok && k % 3 === 0) {
            for (const side of [-0.42, 0.42]) {
              lamps.push({ x: x + (dir ? side : 0), y: 0.12, z: z + (dir ? 0 : side), size: rand(0.08, 0.12), color: pick(['#ffd08a', '#ffc070', '#ffe2b0', '#ffb060']), intensity: rand(0.7, 1.0) * (1 - rad / 90) });
            }
          }
          if (ok && run === null) run = [x, z];
          if ((!ok || k === 130) && run !== null) {
            const len = Math.hypot(x - run[0], z - run[1]);
            if (len > 5) lanes.push({ a: run, b: [x, z], len });
            run = null;
          }
        }
      }
    }
    // promenade lights along both river banks
    for (const bank of banks) bank.forEach((p, i) => { if (i % 2 === 0) lamps.push({ x: p.x, y: 0.14, z: p.z, size: 0.13, color: pick(['#ffe2b0', '#ffd08a', '#ffc070']), intensity: 0.95 }); });
    city.add(glowPoints(lamps, BOKEH, { twinkle: 0.12 }));

    // traffic: warm headlights one way, red tail-lights the other
    const n = 1500;
    const aA = new Float32Array(n * 3), aB = new Float32Array(n * 3), aS = new Float32Array(n * 2), aCol = new Float32Array(n * 3);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const L = lanes[Math.floor(rand() * lanes.length)];
      const fwdDir = rand() < 0.5, off = fwdDir ? 0.16 : -0.16;
      const dx = (L.b[0] - L.a[0]) / L.len, dz = (L.b[1] - L.a[1]) / L.len;
      const A = [L.a[0] - dz * off, 0.1, L.a[1] + dx * off], B = [L.b[0] - dz * off, 0.1, L.b[1] + dx * off];
      aA.set(fwdDir ? A : B, i * 3); aB.set(fwdDir ? B : A, i * 3);
      aS.set([rand(), rand(0.6, 1.4) / L.len], i * 2);
      col.set(fwdDir ? pick(['#fff2d8', '#ffe0a8']) : pick(['#ff3a3a', '#ff5a40'])).multiplyScalar(fwdDir ? 1.2 : 1.0);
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
          gl_Position = projectionMatrix * mv; gl_PointSize = 0.1 * uScale / -mv.z; vC = aCol * smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.95, 1.0, s)); }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * (t.a + t.r) * t.a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    traffic.frustumCulled = false;
    city.add(traffic);

    // river boats: slow clusters of deck lights gliding along the river
    const nb = 7, per = 16;
    const bA = new Float32Array(nb * per * 3), bB = new Float32Array(nb * per * 3), bO = new Float32Array(nb * per * 3), bS = new Float32Array(nb * per * 2), bC = new Float32Array(nb * per * 3);
    for (let i = 0; i < nb; i++) {
      const s0 = rand(0.12, 0.8), A = riverCurve.getPointAt(s0), B = riverCurve.getPointAt(Math.min(0.98, s0 + rand(0.05, 0.1)));
      const t = new THREE.Vector3().subVectors(B, A).normalize(), nrm = new THREE.Vector3(-t.z, 0, t.x);
      const lane = rand(-1.2, 1.2), phase = rand(0, 6.28), speed = rand(0.05, 0.09);
      for (let k = 0; k < per; k++) {
        const j = i * per + k, along = rand(-0.45, 0.45), side = rand(-0.12, 0.12);
        bA.set([A.x + nrm.x * lane, 0.12 + rand(0, 0.12), A.z + nrm.z * lane], j * 3);
        bB.set([B.x + nrm.x * lane, 0, B.z + nrm.z * lane], j * 3);
        bO.set([t.x * along + nrm.x * side, 0, t.z * along + nrm.z * side], j * 3);
        bS.set([phase, speed], j * 2);
        col.set(pick(['#ffe2b0', '#ffd08a', '#ffd08a', '#ff8aa0', '#8ab8ff'])).multiplyScalar(1.1);
        bC.set([col.r, col.g, col.b], j * 3);
      }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bA, 3));
    bg.setAttribute('aB', new THREE.BufferAttribute(bB, 3));
    bg.setAttribute('aO', new THREE.BufferAttribute(bO, 3));
    bg.setAttribute('aS', new THREE.BufferAttribute(bS, 2));
    bg.setAttribute('aCol', new THREE.BufferAttribute(bC, 3));
    const boats = new THREE.Points(bg, new THREE.ShaderMaterial({
      uniforms: { map: { value: BOKEH }, uTime: ctx.timeUniform, uScale: ctx.pointScale },
      vertexShader: `attribute vec3 aB, aO, aCol; attribute vec2 aS; uniform float uTime, uScale; varying vec3 vC;
        void main() { float s = 0.5 + 0.5 * sin(aS.x + uTime * aS.y); vec3 p = mix(position, vec3(aB.x, position.y, aB.z), s) + aO;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 0.09 * uScale / -mv.z; vC = aCol; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * (t.a + t.r) * t.a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    boats.frustumCulled = false;
    city.add(boats);
  }

  return { city, spots, center: C, river: riverSamples, bearingToScene: dirOf };
}
