// "GATHER ABOVE SAIGON" — animated film built on the key-visual scene.
// Timeline is locked to the soundtrack (music/carol.wav, 108 bpm, 3/4):
//   0.0 – 2.0   intro shimmer: starry burgundy sky
//   2.0 – 15.9  verse: tilt down, the city lights up, orbit begins around the Sheraton
//  15.9 – 29.2  chorus: golden light streams gather from every landmark to the Sheraton crown;
//               camera rises to the crown, title reveal, logo lock-up
//  29.2 – 32.0  final chord rings out
export const FILM_DURATION = 32;

export function setupFilm(ctx) {
  const {
    THREE, scene, camera, renderer, composer, dream, timeUniform, updatePointScale,
    W, H, building, tree, cityInfo, LOGO, glowPoints, GLOW, BOKEH, SPARK4, SPARK8, P, rand, pick,
  } = ctx;
  const { city, spots, center: C } = cityInfo;
  if (ctx.ground) { ctx.ground.material.color.set('#1e040a'); ctx.ground.material.envMap = scene.environment; ctx.ground.material.envMapIntensity = 0.1; ctx.ground.material.needsUpdate = true; }
  const CROWN = new THREE.Vector3(1.2, 8.9, -1.2);

  // ─── Sky dome (consistent from every orbit angle) ────────────────────────
  scene.background = null;
  scene.fog = new THREE.Fog('#5e1526', 55, 170);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(320, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
        void main() {
          float e = vDir.y;
          vec3 c = lin(vec3(0.369, 0.082, 0.149));                        // = fog colour at the horizon
          c = mix(c, lin(vec3(0.46, 0.13, 0.17)), smoothstep(-0.05, 0.06, e) * (1.0 - smoothstep(0.06, 0.32, e)) * 0.8);
          c = mix(c, lin(vec3(0.22, 0.04, 0.09)), smoothstep(0.12, 0.42, e));
          c = mix(c, lin(vec3(0.085, 0.012, 0.04)), smoothstep(0.4, 0.95, e));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  dome.renderOrder = -10;
  scene.add(dome);

  // ─── Stars all around ────────────────────────────────────────────────────
  {
    const sparks = [], dust = [];
    const onDome = (r, eMin, eMax) => {
      const a = rand(0, Math.PI * 2), e = Math.asin(rand(Math.sin(eMin), Math.sin(eMax)));
      return [Math.cos(e) * Math.sin(a) * r, Math.sin(e) * r, Math.cos(e) * Math.cos(a) * r];
    };
    for (let i = 0; i < 900; i++) {
      const [x, y, z] = onDome(150, 0.08, 1.45), big = rand() < 0.12;
      sparks.push({ x, y, z, size: big ? rand(4.5, 8.5) : rand(1.3, 3.2),
        color: pick([P.cream, P.champagne, '#ffc46a', P.blush, P.cream]), intensity: big ? rand(1.2, 2.0) : rand(0.6, 1.3) });
    }
    for (let i = 0; i < 1600; i++) {
      const [x, y, z] = onDome(160, 0.04, 1.5);
      dust.push({ x, y, z, size: rand(0.5, 1.1), color: pick([P.cream, P.champagne, P.blush]), intensity: rand(0.4, 1.0) });
    }
    scene.add(glowPoints(sparks, SPARK4, { twinkle: 0.6 }));
    scene.add(glowPoints(dust, BOKEH, { twinkle: 0.8 }));
  }
  // The guiding star, above and to the right of the Sheraton crown
  const guide = new THREE.Group();
  guide.add(glowPoints([
    { x: 0, y: 0, z: 0, size: 5.5, color: '#ffe6b0', intensity: 1.8 },
    { x: 1.1, y: -1.2, z: 0, size: 1.5, color: '#ffd88c', intensity: 1.3 },
  ], SPARK8, { twinkle: 0.15 }));
  guide.add(glowPoints([{ x: 0, y: 0, z: 0, size: 4.2, color: '#ffb35c', intensity: 0.45 }], GLOW));
  guide.position.set(7.2, 14.2, -5.5);
  scene.add(guide);

  // ─── "Gather" streams: golden light rising from every landmark to the crown ─
  const gather = { value: 0 };
  {
    const sources = spots.map((s) => {
      const p = s.obj.position.clone(); p.y = s.top * 0.85; return p;
    });
    for (let i = 0; i < 14; i++) { // and from the streets in between
      const a = rand(0, Math.PI * 2), r = rand(9, 30);
      sources.push(new THREE.Vector3(C.x + Math.sin(a) * r, rand(0.5, 2.5), C.z + Math.cos(a) * r));
    }
    const comets = 12, trail = 9, per = comets * trail, n = sources.length * per;
    const aStart = new Float32Array(n * 3), aCtrl = new Float32Array(n * 3), aSeed = new Float32Array(n * 4), aColor = new Float32Array(n * 3);
    const col = new THREE.Color();
    let k = 0;
    for (const s of sources) {
      const mid = s.clone().lerp(CROWN, 0.5);
      mid.y = Math.max(s.y, CROWN.y) + s.distanceTo(CROWN) * 0.22;
      for (let c = 0; c < comets; c++) {
        const phase = rand(), speed = rand(0.075, 0.11), wob = rand();
        const sx = rand(-0.35, 0.35), sy = rand(-0.25, 0.25), sz = rand(-0.35, 0.35);
        const cx = rand(-0.8, 0.8), cy = rand(-0.6, 0.6), cz = rand(-0.8, 0.8);
        const hue = pick(['#ffd88a', '#ffe9c0', '#ffc25e', '#ffb08a', '#fff3dc']);
        for (let i = 0; i < trail; i++, k++) {   // head + fading tail on the same path
          aStart.set([s.x + sx, s.y + sy, s.z + sz], k * 3);
          aCtrl.set([mid.x + cx, mid.y + cy, mid.z + cz], k * 3);
          const f = i / trail;
          aSeed.set([phase - i * 0.011, speed, (0.2 - f * 0.15), wob], k * 4); // phase, speed, size, wobble
          col.set(hue).multiplyScalar((i === 0 ? 2.0 : 1.2) * (1 - f * 0.85));
          aColor.set([col.r, col.g, col.b], k * 3);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(aStart, 3));
    geo.setAttribute('aCtrl', new THREE.BufferAttribute(aCtrl, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: BOKEH }, uTime: timeUniform, uGather: gather, uScale: ctx.pointScale, uEnd: { value: CROWN } },
      vertexShader: /* glsl */`
        attribute vec3 aCtrl; attribute vec4 aSeed; attribute vec3 aColor;
        uniform float uTime, uGather, uScale; uniform vec3 uEnd;
        varying vec3 vColor; varying float vA;
        void main() {
          float s = fract(uTime * aSeed.y + aSeed.x);
          vec3 a = position, b = aCtrl, c = uEnd;
          vec3 p = mix(mix(a, b, s), mix(b, c, s), s);                      // quadratic bezier
          p += vec3(sin(s * 9.0 + aSeed.w * 40.0), cos(s * 7.0 + aSeed.w * 30.0), sin(s * 8.0 + aSeed.w * 20.0)) * 0.35 * s * (1.0 - s);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSeed.z * uScale / -mv.z * (0.7 + 0.6 * sin(3.14159 * s));
          vColor = aColor;
          vA = uGather * smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.85, 1.0, s));
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; varying vec3 vColor; varying float vA;
        void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vColor * (t.a + t.r * 1.6) * t.a * vA, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const streams = new THREE.Points(geo, mat);
    streams.frustumCulled = false;
    scene.add(streams);
  }
  // Crown halo that swells as the light gathers
  const haloTex = (() => {
    const c = ctx.makeCanvas(256, 256), g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: '#ffbf6a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.position.copy(CROWN).add(new THREE.Vector3(0, 0.3, 0.4));
  scene.add(halo);

  // ─── Lights-on cascade ───────────────────────────────────────────────────
  const lightGroups = [];
  const collect = (obj, at) => {
    const mats = new Set();
    obj.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.emissiveIntensity !== undefined && m.emissiveMap) mats.add(m); }); });
    lightGroups.push({ at, mats: [...mats].map((m) => ({ m, base: m.emissiveIntensity })) });
  };
  collect(building, 2.25); // Sheraton first, on the first downbeat
  [...spots].sort((a, b) => a.angle - b.angle).forEach((s, i) => collect(s.obj, 3.1 + i * 0.42));
  const blocks = city.children.find((o) => o.isInstancedMesh);
  if (blocks) lightGroups.push({ at: 2.7, mats: [{ m: blocks.material, base: blocks.material.emissiveIntensity }] });
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ─── Camera path ─────────────────────────────────────────────────────────
  const polar = (deg, r, y) => {
    const a = THREE.MathUtils.degToRad(deg), v = new THREE.Vector3(C.x + Math.sin(a) * r, y, C.z + Math.cos(a) * r);
    v.polar = [deg, r, y];
    return v;
  };
  const T = (x, y, z) => new THREE.Vector3(x, y, z);
  const shotKeys = [
    { t: 0.0, p: polar(8, 48, 31), q: T(C.x + 6, 62, C.z - 40) },
    { t: 3.6, p: polar(0, 42, 25), q: T(C.x, 5, C.z) },
    { t: 7.2, p: polar(-38, 33, 17), q: T(C.x, 4.6, C.z) },
    { t: 11.0, p: polar(-92, 27, 12.5), q: T(C.x, 4.6, C.z) },
    { t: 14.8, p: polar(-150, 27, 11.5), q: T(C.x, 5.0, C.z) },
    { t: 18.6, p: polar(-212, 26, 10.5), q: T(C.x, 5.2, C.z) },
    { t: 22.4, p: polar(-285, 22, 9.5), q: T(C.x, 6.0, C.z) },
    { t: 26.2, p: polar(-338, 24, 7.6), q: T(CROWN.x, 6.4, CROWN.z) },
    { t: 29.2, p: T(-2.6, 5.0, 23.0), q: T(0.5, 6.0, -1.0) },
    { t: 32.0, p: T(-2.3, 5.1, 22.0), q: T(0.5, 6.05, -1.0) },
  ];
  // Between two orbit keys, add in-betweens every <= 20 degrees on the true arc: a spline through
  // keys far apart cuts the chord inside the ring and can fly the camera through a landmark.
  const keys = [];
  shotKeys.forEach((a, i) => {
    keys.push(a);
    const b = shotKeys[i + 1];
    if (!b || !a.p.polar || !b.p.polar) return;
    const steps = Math.ceil(Math.abs(b.p.polar[0] - a.p.polar[0]) / 20);
    for (let k = 1; k < steps; k++) {
      const f = k / steps, L = THREE.MathUtils.lerp;
      keys.push({ t: L(a.t, b.t, f), p: polar(L(a.p.polar[0], b.p.polar[0], f), L(a.p.polar[1], b.p.polar[1], f), L(a.p.polar[2], b.p.polar[2], f)), q: a.q.clone().lerp(b.q, f) });
    }
  });
  const pCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.p), false, 'centripetal');
  const qCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.q), false, 'centripetal');
  const uAt = (t) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const f = Math.min(1, Math.max(0, (t - keys[i].t) / (keys[i + 1].t - keys[i].t)));
    const e = i === 0 ? f * f * (3 - 2 * f) * 0.5 + f * 0.5 : (i === keys.length - 2 ? 1 - (1 - f) * (1 - f) : f); // ease in at start, out at end
    return (i + e) / (keys.length - 1);
  };
  const aspect = W / H;
  camera.fov = aspect < 1 ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17.5)) / aspect)), 38, 60) : 40;
  camera.updateProjectionMatrix();
  updatePointScale();
  dream.compMat.uniforms.uFocus.value.set(0.5, 0.55);
  dream.compMat.uniforms.uGrain.value = 0.055;   // a touch lighter: grain is costly for video codecs

  // ─── Titles (2D overlay composited over the WebGL frame) ─────────────────
  const out = document.createElement('canvas');
  out.width = renderer.domElement.width; out.height = renderer.domElement.height;
  const o = out.getContext('2d');
  const S = out.width / 1080; // layout unit: designed at 1080 px wide
  const goldGrad = (y0, y1, shift) => {
    const g = o.createLinearGradient(0, y0, out.width, y1);
    const s = (shift % 1 + 1) % 1;
    g.addColorStop(0, '#d9a455');
    g.addColorStop(Math.max(0, s - 0.12), '#f3cf86');
    g.addColorStop(s, '#fff4d8');
    g.addColorStop(Math.min(1, s + 0.12), '#f3cf86');
    g.addColorStop(1, '#c98f45');
    return g;
  };
  function drawLine(text, cx, cy, size, t0, t, tracking) {
    o.save();
    o.font = `300 ${size}px Montserrat`;
    o.textBaseline = 'middle';
    const letters = [...text];
    const spacing = size * tracking;
    const widths = letters.map((c) => o.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (letters.length - 1);
    let x = cx - total / 2;
    letters.forEach((ch, i) => {
      const lt = smooth(t0 + i * 0.07, t0 + i * 0.07 + 0.9, t);
      if (lt > 0 && ch !== ' ') {
        o.globalAlpha = lt;
        o.shadowColor = 'rgba(255, 196, 110, 0.85)';
        o.shadowBlur = (8 + (1 - lt) * 30) * S;
        o.fillStyle = goldGrad(cy - size, cy + size, (t - t0) * 0.22 - 0.2);
        o.fillText(ch, x, cy + (1 - lt) * 18 * S);
      }
      x += widths[i] + spacing;
    });
    o.restore();
  }
  function sparkle(x, y, r, a) {
    o.save();
    o.globalAlpha = a; o.translate(x, y);
    o.fillStyle = '#ffe6b0'; o.shadowColor = 'rgba(255,200,120,0.9)'; o.shadowBlur = 14 * S;
    o.beginPath();
    for (let i = 0; i < 8; i++) { const ang = (i / 8) * Math.PI * 2, rr = i % 2 ? r * 0.18 : r; o.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr); }
    o.closePath(); o.fill(); o.restore();
  }
  function tinted(img, color, w) {
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(w * img.height / img.width);
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  const lockup = tinted(LOGO.lockup, '#f6e3bf', 400 * S);
  const TITLE_AT = 22.9, LOGO_AT = 27.2;

  function overlay(t) {
    o.globalAlpha = 1;
    o.drawImage(renderer.domElement, 0, 0);
    const cx = out.width / 2;
    // soft scrims behind the type (top and bottom)
    const tt = smooth(TITLE_AT - 0.5, TITLE_AT + 1.5, t);
    if (tt > 0) {
      const g = o.createLinearGradient(0, 0, 0, out.height * 0.32);
      g.addColorStop(0, `rgba(22,3,10,${0.55 * tt})`); g.addColorStop(1, 'rgba(22,3,10,0)');
      o.fillStyle = g; o.fillRect(0, 0, out.width, out.height * 0.32);
    }
    const lt = smooth(LOGO_AT - 0.3, LOGO_AT + 1.6, t);
    if (lt > 0) {
      const g = o.createLinearGradient(0, out.height * 0.66, 0, out.height);
      g.addColorStop(0, 'rgba(22,3,10,0)'); g.addColorStop(1, `rgba(22,3,10,${0.78 * lt})`);
      o.fillStyle = g; o.fillRect(0, out.height * 0.66, out.width, out.height * 0.34);
    }
    // GATHER ABOVE / SAIGON
    if (t > TITLE_AT - 0.1) {
      const track = 0.32 + (1 - smooth(TITLE_AT, TITLE_AT + 3.5, t)) * 0.18;
      drawLine('GATHER ABOVE', cx, out.height * 0.115, 74 * S, TITLE_AT, t, track);
      drawLine('SAIGON', cx, out.height * 0.175, 74 * S, TITLE_AT + 0.75, t, track);
      const st = smooth(TITLE_AT + 1.4, TITLE_AT + 2.4, t);
      if (st > 0) {
        const w = 120 * S * st;
        o.save(); o.globalAlpha = st * 0.9; o.strokeStyle = '#f3cf86'; o.lineWidth = 1.5 * S;
        o.beginPath(); o.moveTo(cx - 30 * S - w, out.height * 0.218); o.lineTo(cx - 30 * S, out.height * 0.218);
        o.moveTo(cx + 30 * S, out.height * 0.218); o.lineTo(cx + 30 * S + w, out.height * 0.218); o.stroke(); o.restore();
        sparkle(cx, out.height * 0.218, 16 * S * (0.9 + 0.1 * Math.sin(t * 5)), st);
      }
    }
    if (lt > 0) {
      o.save();
      o.globalAlpha = lt;
      o.shadowColor = 'rgba(255,200,130,0.55)'; o.shadowBlur = 18 * S;
      o.drawImage(lockup, cx - lockup.width / 2, out.height * 0.835 - lockup.height / 2 + (1 - lt) * 14 * S);
      o.restore();
    }
    // gentle fade in / out
    const fade = Math.max(1 - smooth(0, 1.2, t), smooth(FILM_DURATION - 0.6, FILM_DURATION, t) * 0.85);
    if (fade > 0) { o.fillStyle = `rgba(16,2,7,${fade})`; o.fillRect(0, 0, out.width, out.height); }
  }

  // ─── Per-frame update ────────────────────────────────────────────────────
  const tmp = new THREE.Vector3();
  function update(t) {
    timeUniform.value = t;
    dream.compMat.uniforms.uSeed.value = (Math.floor(t * 24) * 7.31) % 97;   // grain moves at 24 fps, like film
    const u = uAt(t);
    camera.position.copy(pCurve.getPoint(u));
    camera.lookAt(qCurve.getPoint(u, tmp));
    for (const g of lightGroups) {
      const k = 0.12 + 0.88 * smooth(g.at, g.at + 0.9, t);
      for (const { m, base } of g.mats) m.emissiveIntensity = base * k;
    }
    gather.value = smooth(14.6, 17.5, t) * (1 - 0.72 * smooth(23.5, 27.5, t));
    const h = 0.3 + 2.2 * gather.value * (0.9 + 0.1 * Math.sin(t * 3));
    halo.scale.setScalar(2.2 + 3.2 * gather.value);
    halo.material.opacity = Math.min(1, h * 0.35);
  }

  window.__film = { duration: FILM_DURATION };
  window.__renderFrame = (t, quality = 0.92) => {
    update(t);
    composer.render();
    overlay(t);
    return out.toDataURL('image/jpeg', quality);
  };
  return { update, overlay, out };
}
