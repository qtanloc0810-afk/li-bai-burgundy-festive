// Sheraton Saigon — festive 3D key visual
// Burgundy → gold gradient tower, star-covered Christmas tree, dreamy soft-focus film look.
//
// URL params
//   ?interactive=1          orbit camera + twinkling lights (for exploring angles)
//   ?w=2400&h=3600          fixed render size (used by render.js)
//   ?layout=left            put the Christmas tree on the left (default: right, under the guiding star)
//   ?frame=5.5              horizontal framing in world units (smaller = closer crop)
//   ?seed=7                 re-shuffle the lights, stars and lit windows
//   ?raw=1                  skip the dreamy post-processing (debug)
//   ?film=1&play=1          play the 'GATHER ABOVE SAIGON' film in the browser (click to start, with music)
//   ?film=1                 film mode for render-film.js (frames via window.__renderFrame(t))

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const params = new URLSearchParams(location.search);
const INTERACTIVE = params.get('interactive') === '1';
const FIXED_W = Number(params.get('w')) || 0;
const FIXED_H = Number(params.get('h')) || 0;
const SEED = Number(params.get('seed')) || 2026;
const RAW = params.get('raw') === '1'; // skip post-processing (debug)
const LAYOUT = params.get('layout') || 'right'; // where the Christmas tree stands: 'left' | 'right'
const HALF_WIDTH = Number(params.get('frame')) || 6.4; // world units visible either side of the target
const FILM = params.get('film') === '1'; // the 'GATHER ABOVE SAIGON' animation (film.js)
const PLAY = params.get('play') === '1'; // with film=1: play it in real time in the browser

// The signage is painted into textures, so the official logo art and fonts must be ready first.
const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img); img.onerror = reject; img.src = src;
});
const [LOGO_ROUNDEL, LOGO_WORDMARK, LOGO_LOCKUP] = await Promise.all([
  loadImage('./assets/logo-roundel.png'),
  loadImage('./assets/logo-wordmark.png'),
  loadImage('./assets/logo-lockup.png'),
  document.fonts.load('300 100px Montserrat'),
  document.fonts.load('500 100px Montserrat'),
  document.fonts.load('600 100px Montserrat'),
]);
const LOGO = { roundel: LOGO_ROUNDEL, wordmark: LOGO_WORDMARK, lockup: LOGO_LOCKUP };

// ─── Palette ────────────────────────────────────────────────────────────────
const P = {
  night: '#1c040a',
  burgundyDeep: '#3a0915',
  burgundy: '#5e1024',
  wine: '#84213a',
  garnet: '#a8283f',
  rose: '#d4677a',
  blush: '#f2b0a0',
  copper: '#c27a52',
  goldDeep: '#b9802f',
  gold: '#e3b25c',
  champagne: '#f6d99a',
  cream: '#fff3d6',
  pine: '#173123',
};

// Facade gradient by world height: burgundy at street level → gold at the crown.
const WALL_STOPS = [
  [0.0, '#33070f'],
  [1.8, '#520d1f'],
  [3.4, '#761a31'],
  [4.8, '#9a3040'],
  [6.0, '#c0634f'],
  [7.0, '#dc9a5e'],
  [7.9, '#ecbe73'],
  [8.8, '#f8da98'],
];

// ─── Utilities ──────────────────────────────────────────────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(SEED);
const rand = (a = 0, b = 1) => a + (b - a) * rng();
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
function pickWeighted(entries) {
  const total = entries.reduce((s, e) => s + e[1], 0);
  let r = rng() * total;
  for (const [v, w] of entries) { if ((r -= w) <= 0) return v; }
  return entries[entries.length - 1][0];
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function stretch3(stops, h) { const top = stops[stops.length - 1][0]; return stops.map(([y, c]) => [y * h / top, c]); }
function colorAtStops(stops, y) {
  if (y <= stops[0][0]) return mixHex(stops[0][1], stops[0][1], 0);
  for (let i = 1; i < stops.length; i++) {
    if (y <= stops[i][0]) {
      const [y0, c0] = stops[i - 1], [y1, c1] = stops[i];
      return mixHex(c0, c1, (y - y0) / (y1 - y0));
    }
  }
  const last = stops[stops.length - 1][1];
  return mixHex(last, last, 0);
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

let maxAniso = 8;
function canvasTexture(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

// ─── Facade painter ─────────────────────────────────────────────────────────
// Paints two canvases per face: an albedo map (wall gradient, frames, glass) and an
// emissive map (lit windows, glowing trims, signage). Coordinates are in world units
// from the face's bottom-left corner.
class Face {
  constructor(width, height, worldY0, ppu = 300) {
    this.w = width; this.h = height; this.y0 = worldY0; this.ppu = ppu;
    this.cw = Math.max(8, Math.round(width * ppu));
    this.ch = Math.max(8, Math.round(height * ppu));
    this.base = makeCanvas(this.cw, this.ch);
    this.glow = makeCanvas(this.cw, this.ch);
    this.b = this.base.getContext('2d');
    this.g = this.glow.getContext('2d');
    this.g.fillStyle = '#000';
    this.g.fillRect(0, 0, this.cw, this.ch);
  }
  X(u) { return u * this.ppu; }
  Y(v) { return this.ch - v * this.ppu; }
  S(s) { return s * this.ppu; }

  wallGradient(stops = WALL_STOPS) {
    const grad = this.b.createLinearGradient(0, this.ch, 0, 0);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      grad.addColorStop(t, colorAtStops(stops, this.y0 + this.h * t));
    }
    this.b.fillStyle = grad;
    this.b.fillRect(0, 0, this.cw, this.ch);
    // subtle vertical sheen so flat faces read as a material, not a flat fill
    const sheen = this.b.createLinearGradient(0, 0, this.cw, 0);
    sheen.addColorStop(0, 'rgba(255,230,190,0.07)');
    sheen.addColorStop(0.5, 'rgba(255,230,190,0)');
    sheen.addColorStop(1, 'rgba(40,0,10,0.10)');
    this.b.fillStyle = sheen;
    this.b.fillRect(0, 0, this.cw, this.ch);
    return this;
  }
  fill(color, glowColor = null) {
    this.b.fillStyle = color; this.b.fillRect(0, 0, this.cw, this.ch);
    if (glowColor) { this.g.fillStyle = glowColor; this.g.fillRect(0, 0, this.cw, this.ch); }
    return this;
  }
  rect(u, v, w, h, color, glowColor = null) {
    if (color) { this.b.fillStyle = color; this.b.fillRect(this.X(u), this.Y(v + h), this.S(w), this.S(h)); }
    if (glowColor) { this.g.fillStyle = glowColor; this.g.fillRect(this.X(u), this.Y(v + h), this.S(w), this.S(h)); }
  }
  // Horizontal trim line (floor slab / cornice)
  hline(v, u0 = 0, u1 = this.w, width = 0.018, color = 'rgba(246,217,154,0.75)', glow = 'rgba(120,70,20,0.55)') {
    this.rect(u0, v - width / 2, u1 - u0, width, color, glow);
  }
  vline(u, v0 = 0, v1 = this.h, width = 0.018, color = 'rgba(246,217,154,0.75)', glow = 'rgba(120,70,20,0.55)') {
    this.rect(u - width / 2, v0, width, v1 - v0, color, glow);
  }
  path(ctx, u, v, w, h, arch) {
    const x = this.X(u), y = this.Y(v + h), W = this.S(w), H = this.S(h);
    ctx.beginPath();
    if (arch) {
      const r = W / 2;
      ctx.moveTo(x, y + H);
      ctx.lineTo(x, y + r);
      ctx.arc(x + r, y + r, r, Math.PI, 0);
      ctx.lineTo(x + W, y + H);
      ctx.closePath();
    } else {
      ctx.rect(x, y, W, H);
    }
  }
  // A window: dark glass in albedo, warm interior light in emissive, gold frame in both.
  window(u, v, w, h, { arch = false, lit = null, frame = 0.012, mullions = 0 } = {}) {
    const light = lit ?? litWindowColor();
    // glass
    this.b.fillStyle = '#2a0710';
    this.path(this.b, u, v, w, h, arch); this.b.fill();
    // interior light (brighter near the sill, like lamps inside rooms)
    if (light) {
      const grad = this.g.createLinearGradient(0, this.Y(v), 0, this.Y(v + h));
      grad.addColorStop(0, light.color);
      grad.addColorStop(1, light.top);
      this.g.globalAlpha = light.k;
      this.g.fillStyle = grad;
      this.path(this.g, u, v, w, h, arch); this.g.fill();
      this.g.globalAlpha = 1;
      this.b.fillStyle = light.albedo;
      this.b.globalAlpha = 0.55;
      this.path(this.b, u, v, w, h, arch); this.b.fill();
      this.b.globalAlpha = 1;
    }
    // mullions
    for (let i = 1; i <= mullions; i++) {
      const mu = u + (w * i) / (mullions + 1);
      this.vline(mu, v, v + h * (arch ? 0.8 : 1), frame * 0.9, 'rgba(246,217,154,0.9)', 'rgba(150,95,30,0.6)');
    }
    // frame
    this.b.lineWidth = this.S(frame);
    this.b.strokeStyle = 'rgba(248,222,165,0.95)';
    this.path(this.b, u, v, w, h, arch); this.b.stroke();
    this.g.lineWidth = this.S(frame);
    this.g.strokeStyle = 'rgba(170,110,40,0.75)';
    this.path(this.g, u, v, w, h, arch); this.g.stroke();
  }
  // Two arched windows side by side — the signature bay from the line art.
  pair(cu, v, { w = 0.075, gap = 0.024, h = 0.22, arch = true } = {}) {
    const lit = litWindowColor();
    this.window(cu - gap / 2 - w, v, w, h, { arch, lit });
    this.window(cu + gap / 2, v, w, h, { arch, lit });
  }
  textures() {
    const map = canvasTexture(this.base);
    const emissiveMap = canvasTexture(this.glow);
    return { map, emissiveMap };
  }
}

function litWindowColor() {
  if (rng() < 0.12) return { color: '#3a120c', top: '#1a0606', k: 1, albedo: '#3a0a12' }; // unlit room
  const c = pickWeighted([
    [['#ffd890', '#ffb45e'], 5],
    [['#ffe7b8', '#ffc982'], 3],
    [['#ffbb66', '#f08a45'], 2],
    [['#ffcf9e', '#ff9a7a'], 1.2], // rosy lamp
  ]);
  return { color: c[0], top: c[1], k: rand(0.55, 1.0), albedo: '#6e3a1e' };
}

function faceMaterial(face, { emissiveIntensity = 1.5, roughness = 0.62, metalness = 0.18 } = {}) {
  const { map, emissiveMap } = face.textures();
  return new THREE.MeshStandardMaterial({
    map, emissiveMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity, roughness, metalness,
  });
}

function plainMaterial(color, { roughness = 0.6, metalness = 0.2, emissive = '#000000', emissiveIntensity = 1 } = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
}

// Box from world-space bounds with per-face materials
// BoxGeometry face order: +x, -x, +y, -y, +z, -z
function box(x0, x1, y0, y1, z0, z1, mats) {
  const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  const mesh = new THREE.Mesh(geo, mats);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return mesh;
}

// ─── Sprite textures (bokeh, sparkles) ─────────────────────────────────────
function bokehTexture() {
  // R = hot core mask, A = disc mask (soft-edged, slightly brighter rim like lens bokeh)
  const s = 256, c = makeCanvas(s, s), g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (x + 0.5) / s * 2 - 1, dy = (y + 0.5) / s * 2 - 1;
    const r = Math.hypot(dx, dy);
    const disc = 1 - smooth(0.62, 0.98, r);
    const rim = Math.exp(-Math.pow((r - 0.7) / 0.12, 2)) * 0.18;
    const halo = Math.exp(-r * r * 3.2) * 0.35;
    const a = Math.min(1, disc * 0.72 + rim * disc + halo);
    const core = Math.exp(-r * r / 0.035);
    const i = (y * s + x) * 4;
    img.data[i] = core * 255; img.data[i + 1] = 0; img.data[i + 2] = 0; img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}
function glowTexture() {
  const s = 256, c = makeCanvas(s, s), g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (x + 0.5) / s * 2 - 1, dy = (y + 0.5) / s * 2 - 1;
    const r2 = dx * dx + dy * dy;
    const a = Math.exp(-r2 * 5.5) * (1 - smooth(0.8, 1.0, Math.sqrt(r2)));
    const i = (y * s + x) * 4;
    img.data[i] = Math.exp(-r2 * 40) * 255; img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}
function smooth(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

function sparkleTexture(rays = 4, { thin = 0.035, length = 1.0, coreSize = 0.09, secondary = 0.55 } = {}) {
  const s = 512, c = makeCanvas(s, s), g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (x + 0.5) / s * 2 - 1, dy = (y + 0.5) / s * 2 - 1;
    const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let ray = 0;
    for (let k = 0; k < rays; k++) {
      const ang = (k / rays) * Math.PI * 2;
      const len = (k % 2 === 1 && rays > 4) ? length * secondary : length;
      const d = Math.abs(Math.sin(a - ang)) * r; // distance from ray axis
      const along = Math.cos(a - ang) * r;
      if (along > 0) ray = Math.max(ray, Math.exp(-Math.pow(d / (thin * (1 - along / len + 0.05)), 2)) * Math.max(0, 1 - along / len));
    }
    const core = Math.exp(-r * r / (coreSize * coreSize));
    const halo = Math.exp(-r * r * 7) * 0.45;
    const v = Math.min(1, ray + core + halo);
    const i = (y * s + x) * 4;
    img.data[i] = core * 255; img.data[i + 1] = 0; img.data[i + 2] = 0; img.data[i + 3] = v * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

// Screen-aligned glowing points with per-point colour, size (world units), alpha and twinkle.
function glowPoints(list, map, { intensity = 1, depthTest = true, twinkle = 0, solid = false, sortFrom = null } = {}) {
  if (sortFrom) { // back-to-front so solid (non-additive) lights layer correctly
    list = [...list].sort((a, b) => sortFrom.distanceToSquared(b) - sortFrom.distanceToSquared(a));
  }
  const n = list.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const size = new Float32Array(n), alpha = new Float32Array(n), phase = new Float32Array(n);
  const tmp = new THREE.Color();
  list.forEach((p, i) => {
    pos.set([p.x, p.y, p.z], i * 3);
    tmp.set(p.color).multiplyScalar((p.intensity ?? 1) * intensity);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
    size[i] = p.size; alpha[i] = p.alpha ?? 1; phase[i] = rand(0, Math.PI * 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uScale: pointScale, uTime: timeUniform, uTwinkle: { value: twinkle } },
    vertexShader: /* glsl */`
      attribute float size; attribute float alpha; attribute float phase; attribute vec3 color;
      uniform float uScale; uniform float uTime; uniform float uTwinkle;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (1.3 + fract(phase * 7.0) * 2.2) + phase));
        gl_PointSize = size * uScale / -mv.z * mix(1.0, tw, 0.35);
        vColor = color; vAlpha = alpha * tw;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; varying vec3 vColor; varying float vAlpha;
      void main() {
        vec4 t = texture2D(map, gl_PointCoord);
        vec3 c = vColor * (t.a + t.r * 1.6);
        #ifdef SOLID
          float a = smoothstep(0.08, 0.5, t.a) * vAlpha;
          gl_FragColor = vec4(c, a);
        #else
          gl_FragColor = vec4(c * t.a * vAlpha, 1.0);
        #endif
      }`,
    defines: solid ? { SOLID: '' } : {},
    transparent: true,
    depthWrite: false,
    depthTest,
    blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
const pointScale = { value: 1000 };
const timeUniform = { value: 0 };

// ─── Renderer / scene / camera ──────────────────────────────────────────────
const W = FIXED_W || window.innerWidth;
const H = FIXED_H || window.innerHeight;
if (FIXED_W) document.body.classList.add('fixed');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(FIXED_W ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.setSize(W, H);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.9;
document.body.appendChild(renderer.domElement);
maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 400);
const CAM_POS = new THREE.Vector3(-7.2, 1.25, 19.0);
const CAM_TARGET = new THREE.Vector3(0.0, 4.95, 0);

function frameCamera(aspect) {
  camera.aspect = aspect;
  // Same horizontal framing in every format; taller formats simply show more sky and plaza.
  const halfWidth = HALF_WIDTH;
  const dist = CAM_POS.distanceTo(CAM_TARGET);
  camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(halfWidth / dist / aspect)), 30, 60);
  camera.position.copy(CAM_POS);
  camera.lookAt(CAM_TARGET);
  camera.updateProjectionMatrix();
}
frameCamera(W / H);

// Sky gradient (screen-space)
function skyTexture() {
  const c = makeCanvas(8, 1024), g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0.0, '#16030a');
  grad.addColorStop(0.22, '#2a0612');
  grad.addColorStop(0.45, '#4a0d1e');
  grad.addColorStop(0.62, '#6c1a2b');
  grad.addColorStop(0.74, '#94343a');
  grad.addColorStop(0.82, '#b75a48');
  grad.addColorStop(0.9, '#8a2c34');
  grad.addColorStop(1.0, '#3a0a15');
  g.fillStyle = grad; g.fillRect(0, 0, 8, 1024);
  return canvasTexture(c);
}
scene.background = skyTexture();
scene.fog = new THREE.Fog('#64172a', 26, 85);

// ─── Lights ─────────────────────────────────────────────────────────────────
scene.add(new THREE.HemisphereLight('#ffcf9a', '#3a0a16', 0.55));
const key = new THREE.DirectionalLight('#ffd29a', 2.3);
key.position.set(9, 12, 12);
scene.add(key);
const fill = new THREE.DirectionalLight('#d8485a', 0.6);
fill.position.set(-12, 5, 6);
scene.add(fill);
const rim = new THREE.DirectionalLight('#ffb36b', 1.1);
rim.position.set(-5, 10, -14);
scene.add(rim);

// Christmas tree placement (shared by the street-tree layout and the tree itself)
const TREE = LAYOUT === 'left'
  ? { x: -4.2, z: 5.85, base: 0.45, height: 3.2, radius: 1.38 }
  : { x: -0.55, z: 7.35, base: 0.45, height: 3.15, radius: 1.36 };

// ─── Building: Sheraton Saigon ─────────────────────────────────────────────
const building = new THREE.Group();
scene.add(building);

const TRIM = plainMaterial(P.champagne, { roughness: 0.32, metalness: 0.75, emissive: '#8a5a1c', emissiveIntensity: 0.55 });
const ROOF = plainMaterial('#4a1020', { roughness: 0.8, metalness: 0.1 });
const CAP = [TRIM, TRIM, ROOF, ROOF, TRIM, TRIM]; // roof-level cornices: gold edges, dark top (seen from the air in the film)

// Two towers, as in the hotel's own artwork: the Grand Opera Tower (left: rounded front corner,
// oculus crown, roof terrace) and the taller Main Tower (right: stepped left edge, SHERATON crown),
// joined by a lower podium with five round windows, a palm terrace and a glass entrance canopy.
const FLOOR = 0.365;
const LT = { x0: -3.55, x1: -1.05, z0: -2.5, z1: 0, floors: 20, r: 0.48 };
LT.top = LT.floors * FLOOR;                       // 7.3
const RT = { x0: 0.6, x1: 2.95, z0: -2.6, z1: 0, floors: 22 };
RT.top = RT.floors * FLOOR;                       // 8.03
const PD = { x0: -1.05, x1: 1.0, z0: -2.4, z1: 0.35, h: 3.05 };
const HOTEL_CENTER = new THREE.Vector3(-0.3, 0, -1.3);   // between the towers (used by the film)

// One storey per FLOOR: a bright floor band, then a row of windows (taller glazing on the lowest floors).
function towerFloors(face, floors, cols, { w = 0.17, h = 0.215, base = 2, bands = true } = {}) {
  for (let i = 0; i < floors; i++) {
    const v = i * FLOOR;
    if (bands) face.hline(v, 0, face.w, 0.03);
    const big = i < base;
    for (const cu of cols) {
      const ww = big ? w * 1.35 : w;
      face.window(cu - ww / 2, v + (big ? 0.05 : 0.085), ww, big ? FLOOR - 0.09 : h, { mullions: big ? 1 : 0 });
    }
  }
  if (bands) face.hline(floors * FLOOR - 0.015, 0, face.w, 0.04);
}
const colsFor = (width, n, margin = 0.28) => Array.from({ length: n }, (_, i) => margin + (i * (width - 2 * margin)) / (n - 1));

// --- Grand Opera Tower (left) ---
{
  const { x0, x1, z0, z1, top, floors, r } = LT;
  const W = x1 - x0 - r, D = z1 - z0;
  const front = new Face(W, top, 0).wallGradient();
  towerFloors(front, floors, [0.27, 0.86, 1.31, 1.76]);
  front.vline(0.56, 0, top, 0.04);                       // pilaster between the rounded bay and the main bay
  const side = new Face(D - r, top, 0).wallGradient();
  towerFloors(side, floors, colsFor(D - r, 4, 0.3));
  const arc = r * Math.PI / 2;
  const corner = new Face(arc, top, 0, 260).wallGradient();
  towerFloors(corner, floors, [arc / 2], { w: 0.22 });
  const inner = new Face(D, top, 0, FILM ? 220 : 90).wallGradient();
  towerFloors(inner, floors, FILM ? colsFor(D, 4, 0.35) : [], { base: FILM ? 2 : 0 });
  const back = FILM ? new Face(x1 - x0, top, 0, 200).wallGradient() : null;
  if (back) towerFloors(back, floors, colsFor(x1 - x0, 5, 0.3));
  const mF = faceMaterial(front), mS = faceMaterial(side), mC = faceMaterial(corner), mI = faceMaterial(inner);
  const mB = back ? faceMaterial(back) : mI;
  building.add(box(x0 + r, x1, 0, top, z0, z1, [mI, mS, ROOF, ROOF, mF, mB]));
  building.add(box(x0, x0 + r, 0, top, z0, z1 - r, [mS, mS, ROOF, ROOF, mS, mB]));
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, top, 24, 1, true, -Math.PI / 2, Math.PI / 2), mC);
  cyl.position.set(x0 + r, top / 2, z1 - r);
  building.add(cyl);

  // cornice following the rounded footprint
  const cornice = (y, t, grow) => {
    building.add(box(x0 + r, x1 + grow, y, y + t, z0 - grow, z1 + grow, CAP));
    building.add(box(x0 - grow, x0 + r, y, y + t, z0 - grow, z1 - r, CAP));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r + grow, r + grow, t, 24, 1, false, -Math.PI / 2, Math.PI / 2), TRIM);
    c.position.set(x0 + r, y + t / 2, z1 - r);
    building.add(c);
  };
  cornice(top - 0.02, 0.07, 0.05);

  // Drum crown over the rounded bay, with the round oculus window
  const dy0 = top + 0.05, dy1 = top + 0.78, dh = dy1 - dy0, bay = 0.56;
  const df = new Face(bay, dh, dy0, 500).wallGradient();
  {
    const cx = df.X(bay / 2), cy = df.Y(dh * 0.5), R = df.S(0.165);
    df.b.fillStyle = '#2a0710'; df.b.beginPath(); df.b.arc(cx, cy, R, 0, Math.PI * 2); df.b.fill();
    const grad = df.g.createRadialGradient(cx, cy + R * 0.3, R * 0.1, cx, cy, R);
    grad.addColorStop(0, '#ffe2a6'); grad.addColorStop(1, '#ff9e55');
    df.g.fillStyle = grad; df.g.beginPath(); df.g.arc(cx, cy, R, 0, Math.PI * 2); df.g.fill();
    for (const [ctx2, col] of [[df.b, '#f8dea5'], [df.g, '#a06a24']]) {
      ctx2.lineWidth = df.S(0.03); ctx2.strokeStyle = col;
      ctx2.beginPath(); ctx2.arc(cx, cy, R, 0, Math.PI * 2); ctx2.stroke();
      ctx2.lineWidth = df.S(0.014);
      ctx2.beginPath(); ctx2.arc(cx, cy, R * 1.35, Math.PI, 0); ctx2.stroke();      // arched hood over the oculus
    }
  }
  const dc = new Face(arc, dh, dy0, 300).wallGradient();
  dc.window(arc / 2 - 0.09, 0.18, 0.18, 0.4, { arch: true });
  const ds = new Face(D - r, dh, dy0, 200).wallGradient();
  ds.window(0.5, 0.18, 0.16, 0.4, { arch: true }); ds.window(1.2, 0.18, 0.16, 0.4, { arch: true });
  const mDF = faceMaterial(df, { emissiveIntensity: 1.8 }), mDC = faceMaterial(dc), mDS = faceMaterial(ds);
  building.add(box(x0 + r, x0 + r + bay, dy0, dy1, z0, z1, [mDS, mDS, ROOF, ROOF, mDF, mDS]));
  building.add(box(x0, x0 + r, dy0, dy1, z0, z1 - r, [mDS, mDS, ROOF, ROOF, mDS, mDS]));
  const dcyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dh, 24, 1, true, -Math.PI / 2, Math.PI / 2), mDC);
  dcyl.position.set(x0 + r, dy0 + dh / 2, z1 - r);
  building.add(dcyl);
  cornice(dy1, 0.06, 0.05);
  // rounded parapet cap on the drum (the soft curve in the artwork)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.9, 24, 12, Math.PI, Math.PI / 2, 0, Math.PI / 2), TRIM);
  cap.scale.set(1, 0.45, 1);
  cap.position.set(x0 + r, dy1 + 0.06, z1 - r);
  building.add(cap);

  // Roof terrace: glazed pavilion set back behind a railing
  const tx0 = x0 + r + bay + 0.12;
  const tf = new Face(x1 - 0.12 - tx0, 0.36, top + 0.05, 300).fill('#3b0a17');
  tf.window(0.05, 0.04, x1 - 0.22 - tx0, 0.27, { mullions: 4 });
  building.add(box(tx0, x1 - 0.12, top + 0.05, top + 0.41, z0 + 0.3, z1 - 0.32, [ROOF, ROOF, ROOF, ROOF, faceMaterial(tf, { emissiveIntensity: 1.6 }), ROOF]));
  building.add(box(tx0 - 0.05, x1 + 0.02, top + 0.41, top + 0.45, z0 + 0.25, z1 - 0.27, CAP));
  building.add(box(x0 + r + bay, x1, top + 0.18, top + 0.21, z1 - 0.03, z1, TRIM));       // railing
}

// --- Main Tower (right) ---
{
  const { x0, x1, z0, z1, top, floors } = RT;
  const W = x1 - x0, D = z1 - z0;
  const front = new Face(W, top, 0).wallGradient();
  towerFloors(front, floors, colsFor(W, 5, 0.26));
  const rightF = new Face(D, top, 0, FILM ? 260 : 120).wallGradient();
  towerFloors(rightF, floors, colsFor(D, 5, 0.3));
  const leftF = new Face(D, top, 0, 200).wallGradient();
  towerFloors(leftF, floors, colsFor(D, 5, 0.3));
  const back = FILM ? new Face(W, top, 0, 200).wallGradient() : null;
  if (back) towerFloors(back, floors, colsFor(W, 5, 0.26));
  const mF = faceMaterial(front), mR = faceMaterial(rightF), mL = faceMaterial(leftF), mB = back ? faceMaterial(back) : mR;
  building.add(box(x0, x1, 0, top, z0, z1, [mR, mL, ROOF, ROOF, mF, mB]));
  building.add(box(x0 - 0.05, x1 + 0.05, top - 0.02, top + 0.05, z0 - 0.05, z1 + 0.05, CAP));

  // Stepped left edge: two narrow slabs, each a little lower and further back
  for (const s of [{ x0: 0.3, x1: 0.6, zf: -0.2, top: top - 0.3 }, { x0: 0.0, x1: 0.3, zf: -0.45, top: top - 0.62 }]) {
    const n = Math.round(s.top / FLOOR);
    const fF = new Face(s.x1 - s.x0, s.top, 0, 300).wallGradient();
    towerFloors(fF, n, [0.15], { w: 0.12 });
    const fS = new Face(s.zf - z0, s.top, 0, 220).wallGradient();
    towerFloors(fS, n, colsFor(s.zf - z0, 4, 0.3), { w: 0.14 });
    const mFF = faceMaterial(fF), mFS = faceMaterial(fS);
    building.add(box(s.x0, s.x1, 0, s.top, z0, s.zf, [mFS, mFS, ROOF, ROOF, mFF, mFS]));
    building.add(box(s.x0 - 0.03, s.x1 + 0.03, s.top, s.top + 0.05, z0 - 0.03, s.zf + 0.04, CAP));
  }

  // Crown band with the SHERATON sign
  const CR = { y0: top + 0.05, y1: top + 0.78 };
  const ch = CR.y1 - CR.y0;
  const crown = new Face(W + 0.04, ch, CR.y0, 600).wallGradient();
  crown.rect(0.07, 0.09, W - 0.1, ch - 0.18, '#3b0a17', '#000');
  crown.hline(0.09, 0.07, W - 0.03, 0.02); crown.hline(ch - 0.09, 0.07, W - 0.03, 0.02);
  crown.vline(0.07, 0.09, ch - 0.09, 0.02); crown.vline(W - 0.03, 0.09, ch - 0.09, 0.02);
  drawSheratonSign(crown, W + 0.04, ch);
  const crownSide = new Face(D + 0.04, ch, CR.y0, 300).wallGradient();
  crownSide.rect(0.1, 0.09, D - 0.16, ch - 0.18, '#4a0f1c');
  crownSide.hline(0.09, 0.1, D - 0.06, 0.02); crownSide.hline(ch - 0.09, 0.1, D - 0.06, 0.02);
  const mCS = faceMaterial(crownSide, { emissiveIntensity: 1.8 });
  building.add(box(x0 - 0.02, x1 + 0.02, CR.y0, CR.y1, z0 - 0.02, z1 + 0.02, [mCS, mCS, ROOF, ROOF, faceMaterial(crown, { emissiveIntensity: 2.2 }), mCS]));
  building.add(box(x0 - 0.07, x1 + 0.07, CR.y1, CR.y1 + 0.07, z0 - 0.07, z1 + 0.07, CAP));

  // Corner pier on the right edge, rising just above the crown
  const pierTop = CR.y1 + 0.3;
  const pf = new Face(0.3, pierTop, 0, 300).wallGradient();
  for (let i = 0; i < floors; i++) pf.hline(i * FLOOR, 0, 0.3, 0.03);
  pf.rect(0.06, top + 0.15, 0.18, pierTop - top - 0.3, 'rgba(59,10,23,0.85)', 'rgba(90,50,10,0.3)');
  const mP = faceMaterial(pf);
  building.add(box(x1 - 0.02, x1 + 0.28, 0, pierTop, z1 - 0.34, z1 + 0.08, [mP, mP, ROOF, ROOF, mP, mP]));
  building.add(box(x1 - 0.06, x1 + 0.32, pierTop, pierTop + 0.06, z1 - 0.38, z1 + 0.12, CAP));
  building.add(box(x1 + 0.27, x1 + 0.31, 0, pierTop, z1 + 0.06, z1 + 0.1, TRIM));
}

// Official Sheraton marks (from assets/sheraton-saigon-logo.png), recoloured to glowing gold.
function tintedMask(img, color, w, h) {
  const c = makeCanvas(Math.round(w), Math.round(h)), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}
function drawSheratonSign(face, w, h) {
  const { b, g } = face;
  const cy = face.Y(h / 2);
  // S roundel — exact artwork, horizontal lock-up as on the tower crown
  const rH = face.S(h * 0.7), rW = rH * (LOGO.roundel.width / LOGO.roundel.height);
  const rx = face.X(0.2), ry = cy - rH / 2;
  b.drawImage(tintedMask(LOGO.roundel, '#f8dea5', rW, rH), rx, ry);
  g.drawImage(tintedMask(LOGO.roundel, '#ffd88c', rW, rH), rx, ry);
  // SHERATON wordmark — fitted between the roundel and the right edge
  const x0 = rx + rW + face.S(0.12), x1 = face.X(w - 0.18);
  const wW = x1 - x0, wH = wW * (LOGO.wordmark.height / LOGO.wordmark.width);
  b.drawImage(tintedMask(LOGO.wordmark, '#f8dea5', wW, wH), x0, cy - wH / 2);
  g.drawImage(tintedMask(LOGO.wordmark, '#ffdc96', wW, wH), x0, cy - wH / 2);
}

// --- Podium between the towers: five round windows, palm terrace, glass canopy ---
const PODIUM_STOPS = [[0, '#7a2a33'], [0.7, '#b06a50'], [1.4, '#d9a46a'], [2.0, '#e8c387']];
{
  const { x0, x1, z0, z1, h } = PD;
  const W = x1 - x0;
  const f = new Face(W, h, 0, 320).wallGradient(stretch3(PODIUM_STOPS, h));
  f.window(0.12, 0.05, W - 0.24, 0.92, { mullions: 7 });                      // lobby glass
  for (const v of [1.22, 1.82]) for (const cu of colsFor(W, 4, 0.32)) f.window(cu - 0.17, v, 0.34, 0.42, { mullions: 1 });
  for (const v of [1.1, 1.72, 2.36, h - 0.05]) f.hline(v, 0, W, 0.035);
  for (const cu of colsFor(W, 5, 0.3)) {                                       // the five portholes
    const cx = f.X(cu), cy = f.Y(2.7), R = f.S(0.105);
    f.b.fillStyle = '#2a0710'; f.b.beginPath(); f.b.arc(cx, cy, R, 0, Math.PI * 2); f.b.fill();
    const gr = f.g.createRadialGradient(cx, cy, 0, cx, cy, R);
    gr.addColorStop(0, '#ffe8b8'); gr.addColorStop(1, '#ffae5e');
    f.g.fillStyle = gr; f.g.beginPath(); f.g.arc(cx, cy, R, 0, Math.PI * 2); f.g.fill();
    for (const [ctx2, col] of [[f.b, '#f8dea5'], [f.g, '#a06a24']]) { ctx2.lineWidth = f.S(0.025); ctx2.strokeStyle = col; ctx2.beginPath(); ctx2.arc(cx, cy, R, 0, Math.PI * 2); ctx2.stroke(); }
  }
  const side = faceMaterial(new Face(z1 - z0, h, 0, 120).wallGradient(stretch3(PODIUM_STOPS, h)));
  building.add(box(x0, x1, 0, h, z0, z1, [side, side, ROOF, ROOF, faceMaterial(f, { emissiveIntensity: 1.9 }), side]));
  building.add(box(x0 - 0.02, x1 + 0.02, h, h + 0.1, z1 - 0.07, z1 + 0.03, TRIM));      // terrace parapet

  // glass entrance canopy on slim posts
  const glass = new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb86a', emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.75 });
  building.add(box(x0 - 0.3, x1 + 0.3, 1.0, 1.06, z1, z1 + 1.05, glass));
  for (const [a, bb, c, d] of [[x0 - 0.32, x1 + 0.32, z1 + 1.03, z1 + 1.08], [x0 - 0.32, x0 - 0.27, z1, z1 + 1.08], [x1 + 0.27, x1 + 0.32, z1, z1 + 1.08]]) {
    building.add(box(a, bb, 0.98, 1.1, c, d, TRIM));
  }
  for (const k of [0.25, 0.5, 0.75]) building.add(box(x0 - 0.3 + k * (W + 0.6) - 0.01, x0 - 0.3 + k * (W + 0.6) + 0.01, 1.06, 1.08, z1, z1 + 1.05, TRIM));
  for (const px of [x0 - 0.28, x1 + 0.28]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.0, 8), TRIM);
    post.position.set(px, 0.5, z1 + 1.0);
    building.add(post);
  }

  // palms on the terrace
  const trunkMat = plainMaterial('#3a1a12', { roughness: 0.9 });
  const frondMat = plainMaterial('#1d3a26', { roughness: 0.8, metalness: 0.05, emissive: '#3a2a08', emissiveIntensity: 0.25 });
  const frondGeo = new THREE.SphereGeometry(1, 10, 6);
  for (const [k, px] of colsFor(W, 5, 0.22).entries()) {
    const ph = 0.5 + (k % 2) * 0.12, pz = -0.55 - (k % 2) * 0.35;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, ph, 6), trunkMat);
    trunk.position.set(x0 + px, h + ph / 2, pz);
    building.add(trunk);
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2 + k;
      const fr = new THREE.Mesh(frondGeo, frondMat);
      fr.scale.set(0.2, 0.018, 0.045);
      fr.position.set(x0 + px + Math.cos(a) * 0.15, h + ph - 0.04, pz + Math.sin(a) * 0.15);
      fr.rotation.set(0, -a, -0.45);
      building.add(fr);
    }
  }
}

// Neighbouring low buildings either side
{
  const p3 = { x0: 3.45, x1: 5.7, z0: -0.8, z1: 1.2, h: 1.85 };
  const f3 = new Face(p3.x1 - p3.x0, p3.h, 0, 300).wallGradient(PODIUM_STOPS);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) f3.window(0.14 + c * 0.31, 0.1 + r * 0.43, 0.2, 0.28, { mullions: 1 });
  for (let r = 1; r < 4; r++) f3.hline(r * 0.43 + 0.04, 0, p3.x1 - p3.x0, 0.02);
  const side3 = faceMaterial(new Face(p3.z1 - p3.z0, p3.h, 0, 120).wallGradient(PODIUM_STOPS));
  building.add(box(p3.x0, p3.x1, 0, p3.h, p3.z0, p3.z1, [side3, side3, ROOF, ROOF, faceMaterial(f3, { emissiveIntensity: 2.0 }), side3]));
  building.add(box(p3.x0 - 0.04, p3.x1 + 0.04, p3.h, p3.h + 0.06, p3.z0 - 0.04, p3.z1 + 0.04, CAP));
  const p4 = { x0: -6.6, x1: -4.3, z0: -0.6, z1: 1.0, h: 1.3 };
  const f4 = new Face(p4.x1 - p4.x0, p4.h, 0, 300).wallGradient(PODIUM_STOPS);
  for (let c = 0; c < 6; c++) for (let r = 0; r < 2; r++) f4.window(0.12 + c * 0.36, 0.12 + r * 0.55, 0.2, 0.36, { mullions: 1 });
  building.add(box(p4.x0, p4.x1, 0, p4.h, p4.z0, p4.z1, [side3, side3, ROOF, ROOF, faceMaterial(f4, { emissiveIntensity: 2.0 }), side3]));
  building.add(box(p4.x0 - 0.04, p4.x1 + 0.04, p4.h, p4.h + 0.06, p4.z0 - 0.04, p4.z1 + 0.04, CAP));
  // Street curb line
  building.add(box(-7.5, 7.5, 0, 0.07, 3.2, 3.45, TRIM));
}

// --- Street trees wrapped in fairy lights (Đồng Khởi at Christmas) ---
const BOKEH = bokehTexture();
const GLOW = glowTexture();
const SPARK4 = sparkleTexture(4, { thin: 0.03, coreSize: 0.07 });
const SPARK8 = sparkleTexture(8, { thin: 0.028, coreSize: 0.08, secondary: 0.5 });
{
  const branchMat = plainMaterial('#1a0509', { roughness: 1, metalness: 0 });
  const fairy = [], halos = [];
  let x = -7.2;
  while (x < 7.4) {
    if (Math.abs(x - TREE.x) < 1.7 && TREE.z < 6.5) { x += 1.2; continue; }
    const z = rand(3.7, 4.3), h = rand(0.95, 1.3), s = rand(0.9, 1.2);
    // slim trunk + a few dark branches
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, h + 0.3, 8), branchMat);
    trunk.position.set(x, (h + 0.3) / 2, z);
    building.add(trunk);
    // canopy = soft cloud of fairy lights
    const rx = 0.62 * s, ry = 0.5 * s, cy = h + 0.4 * s;
    for (let k = 0; k < 120; k++) {
      const u = rng() * Math.PI * 2, v = Math.acos(rand(-1, 1)), rr = Math.pow(rng(), 0.25);
      fairy.push({
        x: x + Math.sin(v) * Math.cos(u) * rx * rr, y: cy + Math.cos(v) * ry * rr, z: z + Math.sin(v) * Math.sin(u) * 0.45 * rr,
        size: rand(0.06, 0.1), color: pickWeighted([[P.cream, 4], [P.champagne, 3], ['#ffc06a', 2]]), intensity: rand(0.8, 1.25),
      });
    }
    halos.push({ x, y: cy, z: z + 0.2, size: 2.1 * s, color: '#ff9a5a', intensity: 0.22 });
    // lights wrapped up the trunk
    for (let k = 0; k < 18; k++) {
      const t = k / 18, a = t * 14;
      fairy.push({ x: x + Math.cos(a) * 0.06, y: 0.1 + t * h, z: z + Math.sin(a) * 0.06, size: 0.045, color: P.champagne, intensity: 0.7 });
    }
    x += rand(1.05, 1.45);
  }
  building.add(glowPoints(halos, GLOW));
  building.add(glowPoints(fairy, BOKEH, { twinkle: 0.5 }));
}

// ─── Christmas tree with lots of stars ─────────────────────────────────────
const tree = new THREE.Group();
tree.position.set(TREE.x, 0, TREE.z);
scene.add(tree);

function treeRadiusAt(t) { // t: 0 bottom → 1 top
  return TREE.radius * Math.pow(1 - t, 1.05) * (0.92 + 0.08 * Math.sin(t * 40));
}
function treeSurfacePoint(t, a, push = 0) {
  const r = treeRadiusAt(t) + push;
  return new THREE.Vector3(Math.cos(a) * r, TREE.base + t * TREE.height, Math.sin(a) * r);
}
{
  // body: stacked tiers with a fluffy fringe
  const pineMat = plainMaterial(P.pine, { roughness: 0.85, metalness: 0.05 });
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers * 0.86, t1 = Math.min(1, t0 + 0.3);
    const r = treeRadiusAt(t0) * 1.02;
    const h = (t1 - t0) * TREE.height;
    const geo = new THREE.ConeGeometry(r, h, 48, 4, true);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      if (y < -h / 2 + 0.001) { // ragged hem
        const a = Math.atan2(pos.getZ(k), pos.getX(k));
        const n = 0.12 * Math.sin(a * 13 + i) + 0.07 * Math.sin(a * 29 + i * 3);
        pos.setY(k, y - Math.abs(n) * 1.4);
        pos.setX(k, pos.getX(k) * (1 + n * 0.25)); pos.setZ(k, pos.getZ(k) * (1 + n * 0.25));
      }
    }
    geo.computeVertexNormals();
    const cone = new THREE.Mesh(geo, pineMat);
    cone.position.y = TREE.base + t0 * TREE.height + h / 2;
    tree.add(cone);
  }
  // needle tufts for texture
  const tuftGeo = new THREE.ConeGeometry(0.07, 0.34, 5);
  tuftGeo.rotateX(Math.PI / 2);
  const tufts = new THREE.InstancedMesh(tuftGeo, plainMaterial('#ffffff', { roughness: 0.9, metalness: 0 }), 1600);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < tufts.count; i++) {
    const t = Math.pow(rng(), 0.8) * 0.96, a = rand(0, Math.PI * 2);
    const p = treeSurfacePoint(t, a, -0.02);
    const out = new THREE.Vector3(Math.cos(a), -0.55, Math.sin(a)).normalize();
    q.setFromUnitVectors(up, out);
    s.setScalar(rand(0.8, 1.4));
    m.compose(p.add(out.clone().multiplyScalar(0.08)), q, s);
    tufts.setMatrixAt(i, m);
    tufts.setColorAt(i, new THREE.Color(pick(['#16301f', '#1c3a26', '#12281a', '#24402a', '#2a1a1c'])));
  }
  tree.add(tufts);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.8, 16), plainMaterial('#3b1a12', { roughness: 0.9 }));
  trunk.position.y = 0.4;
  tree.add(trunk);

  // gold ribbon garland spiralling up
  const pts = [];
  const turns = 4.2;
  for (let i = 0; i <= 260; i++) {
    const t = 0.05 + (i / 260) * 0.86;
    pts.push(treeSurfacePoint(t, t * turns * Math.PI * 2 + 0.6, 0.07));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const beads = curve.getSpacedPoints(420).map((p) => ({ x: p.x, y: p.y, z: p.z, size: 0.07, color: '#ffd27a', intensity: 1.0 }));
  tree.add(glowPoints(beads, GLOW, { twinkle: 0.25 }));

  // bokeh bulbs — gold, champagne, garnet, rose, warm white
  const bulbs = [];
  for (let i = 0; i < 300; i++) {
    const t = Math.pow(rng(), 0.85) * 0.97, a = rand(0, Math.PI * 2);
    const p = treeSurfacePoint(t, a, 0.24);
    const [color, k] = pickWeighted([
      [['#ffc65c', 0.75], 4], [[P.champagne, 0.7], 2], [['#fff1d8', 0.7], 1.2], [['#e8203f', 0.9], 3.2],
      [['#a8102e', 1.0], 2.2], [['#ff6f86', 0.75], 1.6], [['#ff9a3c', 0.7], 1.0],
    ]);
    bulbs.push({ x: p.x, y: p.y, z: p.z, size: rand(0.17, 0.3) * (1 - t * 0.35), color, intensity: k * rand(0.75, 1.05) });
  }
  tree.add(glowPoints(bulbs, BOKEH, { twinkle: 0.2, solid: true, sortFrom: CAM_POS.clone().sub(tree.position) }));

  // star ornaments — lots of them
  const starGeo = puffyStarGeometry(0.5, 0.22, 0.18);
  const starMat = plainMaterial('#eeb44c', { roughness: 0.32, metalness: 0.8, emissive: '#9a5a16', emissiveIntensity: 0.3 });
  const stars = new THREE.InstancedMesh(starGeo, starMat, 120);
  const look = new THREE.Object3D();
  const camAngle = Math.atan2(CAM_POS.z - tree.position.z, CAM_POS.x - tree.position.x);
  for (let i = 0; i < stars.count; i++) {
    const t = Math.pow(rng(), 0.9) * 0.88 + 0.03, a = camAngle + rand(-1.45, 1.45); // the side facing camera
    const p = treeSurfacePoint(t, a, 0.16);
    look.position.copy(p);
    look.lookAt(camera.position.clone().sub(tree.position).add(new THREE.Vector3(rand(-6, 6), rand(-3, 3), 0)));
    look.rotateZ(rand(-0.6, 0.6));
    look.scale.setScalar(rand(0.2, 0.38) * (1 - t * 0.35));
    look.updateMatrix();
    stars.setMatrixAt(i, look.matrix);
    stars.setColorAt(i, new THREE.Color(pickWeighted([['#f4c560', 5], ['#ffdc94', 2], ['#e0a04a', 2.5]])));
  }
  tree.add(stars);
  // little four-point glints twinkling across the branches
  const glints = [];
  for (let i = 0; i < 26; i++) {   // just a few: a light touch of sparkle
    const t = rand(0.05, 0.92), a = camAngle + rand(-1.4, 1.4);
    const p = treeSurfacePoint(t, a, 0.3);
    glints.push({ x: p.x, y: p.y, z: p.z, size: rand(0.2, 0.36), color: pick([P.cream, '#ffe2a8', '#ffd27a']), intensity: rand(0.45, 0.8) });
  }
  tree.add(glowPoints(glints, SPARK4, { twinkle: 0.7 }));

  // burgundy & gold baubles
  const baubleGeo = new THREE.SphereGeometry(1, 24, 16);
  const baubles = new THREE.InstancedMesh(baubleGeo,
    plainMaterial('#ffffff', { roughness: 0.42, metalness: 0.45, emissive: '#2a0408', emissiveIntensity: 0.3 }), 46);
  for (let i = 0; i < baubles.count; i++) {
    const t = rand(0.03, 0.85), a = rand(0, Math.PI * 2);
    const p = treeSurfacePoint(t, a, 0.06);
    m.compose(p, new THREE.Quaternion(), new THREE.Vector3().setScalar(rand(0.07, 0.12)));
    baubles.setMatrixAt(i, m);
    baubles.setColorAt(i, new THREE.Color(pickWeighted([['#8e1630', 5], ['#b02a3e', 2], ['#c8923e', 2]])));
  }
  tree.add(baubles);

  // topper star
  const topY = TREE.base + TREE.height + 0.32;
  const topper = new THREE.Mesh(puffyStarGeometry(0.4, 0.17, 0.17),
    plainMaterial('#ffd58a', { roughness: 0.3, metalness: 0.6, emissive: '#ffb956', emissiveIntensity: 1.5 }));
  topper.position.set(0, topY, 0);
  topper.lookAt(camera.position.clone().sub(tree.position).setY(topY + 1));
  tree.add(topper);
  tree.add(glowPoints([{ x: 0, y: topY, z: 0.25, size: 1.8, color: '#ffb44f', intensity: 0.35 }], GLOW, { depthTest: false }));
  tree.add(glowPoints([{ x: 0, y: topY, z: 0.3, size: 1.8, color: '#ffe1a0', intensity: 0.6 }], SPARK4, { depthTest: false, twinkle: 0.2 }));
}

function puffyStarGeometry(outer, inner, depth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? shape.lineTo(x, y) : shape.moveTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: depth * 0.7, bevelSize: inner * 0.35, bevelSegments: 4, curveSegments: 1,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

// Gifts under the tree
{
  const gifts = [
    { x: -1.25, z: 1.05, w: 0.7, h: 0.55, d: 0.6, c: '#7c1229', r: '#f3cf86', ry: 0.3 },
    { x: -0.2, z: 1.55, w: 0.55, h: 0.42, d: 0.55, c: '#e9c27c', r: '#8e1630', ry: -0.2 },
    { x: 0.75, z: 1.35, w: 0.62, h: 0.62, d: 0.55, c: '#f4e2c0', r: '#b8283e', ry: 0.5 },
    { x: 1.6, z: 0.75, w: 0.5, h: 0.36, d: 0.5, c: '#a8283f', r: '#f3cf86', ry: -0.4 },
    { x: -1.95, z: 0.25, w: 0.48, h: 0.4, d: 0.48, c: '#d9a55a', r: '#5e1024', ry: 0.15 },
    { x: 0.2, z: 2.25, w: 0.36, h: 0.28, d: 0.36, c: '#8e1630', r: '#ffe2a8', ry: 0.7 },
    { x: 1.25, z: 2.05, w: 0.3, h: 0.5, d: 0.3, c: '#f0c37a', r: '#7c1229', ry: 0.1 },
  ];
  for (const g of gifts) {
    const grp = new THREE.Group();
    const bodyMat = plainMaterial(g.c, { roughness: 0.45, metalness: 0.25 });
    const ribMat = plainMaterial(g.r, { roughness: 0.3, metalness: 0.7, emissive: g.r, emissiveIntensity: 0.25 });
    const bodyGeo = new THREE.BoxGeometry(g.w, g.h, g.d);
    grp.add(new THREE.Mesh(bodyGeo, bodyMat).translateY(g.h / 2));
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.01, g.h + 0.01, 0.07), ribMat).translateY(g.h / 2));
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, g.h + 0.01, g.d + 0.01), ribMat).translateY(g.h / 2));
    for (const s of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.03, 10, 24), ribMat);
      bow.position.set(s * 0.08, g.h + 0.06, 0);
      bow.rotation.set(0, s * 0.4, s * 0.7);
      bow.scale.set(1, 0.7, 1);
      grp.add(bow);
    }
    grp.position.set(g.x, 0, g.z);
    grp.rotation.y = g.ry;
    tree.add(grp);
  }
}

// ─── Saigon landmarks around the Sheraton (film only) ─────────────────────
let cityInfo = null;
if (FILM) {
  const { buildCity } = await import('./landmarks.js');
  cityInfo = buildCity({
    THREE, Face, faceMaterial, plainMaterial, glowPoints, rand, pick, P, TRIM, ROOF, GLOW, BOKEH, makeCanvas, canvasTexture,
    timeUniform, pointScale, center: HOTEL_CENTER,
  });
  scene.add(cityInfo.city);
  window.__cityDebug = () => cityInfo.spots.map((sp) => ({ name: sp.name, ry: sp.obj.rotation.y, at: [sp.obj.position.x, sp.obj.position.z].map((v) => +v.toFixed(1)), box: [sp.box.min.x, sp.box.max.x, sp.box.min.z, sp.box.max.z, sp.box.max.y].map((v) => +v.toFixed(1)) }));
}

// ─── Ground: polished plaza with a soft mirrored reflection ────────────────
let GROUND = null;
{
  const ground = GROUND = new THREE.Mesh(new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: '#2e0711', roughness: 0.6, metalness: 0.1, transparent: true, opacity: 0.87 }));
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -1;
  scene.add(ground);
  for (const src of [building, tree, ...(cityInfo ? [cityInfo.city] : [])]) {
    const mirror = src.clone();
    mirror.scale.y = -1;
    mirror.position.y = -src.position.y;
    mirror.traverse((o) => { if (o.isPoints) o.renderOrder = -2; });
    scene.add(mirror);
  }

  // warm pools of light on the ground (tree + podium)
  const pool = (x, z, sx, sz, color, opacity) => {
    const c = makeCanvas(256, 256), g = c.getContext('2d');
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.4, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), color: new THREE.Color(color).multiplyScalar(opacity),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.01, z);
    scene.add(mesh);
  };
  pool(TREE.x, TREE.z, 6, 5, '#ff9a5a', 0.55);
  pool(-0.5, 4.4, 16, 3.5, '#ff7a62', 0.3);

  const treeLight = new THREE.PointLight('#ffb35c', 9, 10, 1.4);
  treeLight.position.set(TREE.x - 1.0, 1.6, TREE.z + 3.6);
  scene.add(treeLight);
  const streetLight = new THREE.PointLight('#ffc27a', 10, 9, 1.6);
  streetLight.position.set(0.4, 2.4, 6.0);
  scene.add(streetLight);
}

// ─── Starry sky, kept to a light touch (the film builds its own all-round sky) ─
if (!FILM) {
  const sky = [];
  for (let i = 0; i < 130; i++) {
    const big = rng() < 0.05;
    sky.push({
      x: rand(-42, 42), y: rand(6, 46), z: rand(-48, -36),
      size: big ? rand(1.0, 1.6) : rand(0.3, 0.8),
      color: pickWeighted([[P.cream, 4], [P.champagne, 4], ['#ffc46a', 2], [P.blush, 1.5]]),
      intensity: big ? rand(0.9, 1.3) : rand(0.4, 0.9),
      alpha: big ? 1 : rand(0.5, 1),
    });
  }
  scene.add(glowPoints(sky, SPARK4, { twinkle: 0.3 }));
  // tiny distant dust stars
  const dust = [];
  for (let i = 0; i < 260; i++) {
    dust.push({ x: rand(-60, 60), y: rand(4, 60), z: rand(-60, -45), size: rand(0.12, 0.26), color: pick([P.cream, P.champagne, P.blush]), intensity: rand(0.3, 0.7) });
  }
  scene.add(glowPoints(dust, BOKEH, { twinkle: 0.4 }));

  // The guiding star from the line art, top-right of the tower
  scene.add(glowPoints([{ x: 6.4, y: 11.2, z: -3, size: 2.8, color: '#ffe6b0', intensity: 1.1 }], SPARK8, { depthTest: false, twinkle: 0.1 }));
  scene.add(glowPoints([{ x: 6.4, y: 11.2, z: -3, size: 2.4, color: '#ffb35c', intensity: 0.25 }], GLOW, { depthTest: false }));
}

// Floating out-of-focus bokeh + gold dust in the foreground air
if (!FILM) {
  const orbs = [];
  for (let i = 0; i < 12; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    orbs.push({
      x: side < 0 ? rand(-13, -8) : rand(3, 7), y: rand(0.3, 9), z: rand(9, 13),
      size: rand(0.35, 0.9), color: pickWeighted([['#ffc46a', 3], [P.rose, 1.5], [P.champagne, 2], ['#ff5a6a', 1]]),
      intensity: rand(0.25, 0.55), alpha: rand(0.2, 0.5),
    });
  }
  scene.add(glowPoints(orbs, BOKEH, { twinkle: 0.2 }));
}

// ─── Post-processing: bloom + dreamy soft-focus film pass ──────────────────
class DreamPass extends Pass {
  constructor(width, height) {
    super();
    this.width = width; this.height = height;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    const bw = Math.max(2, Math.round(width / 2)), bh = Math.max(2, Math.round(height / 2));
    this.rtA = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.rtB = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tInput: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tInput; uniform vec2 uDir; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tInput, vUv).rgb * 0.2270;
          c += (texture2D(tInput, vUv + uDir * 1.0).rgb + texture2D(tInput, vUv - uDir * 1.0).rgb) * 0.1946;
          c += (texture2D(tInput, vUv + uDir * 2.0).rgb + texture2D(tInput, vUv - uDir * 2.0).rgb) * 0.1216;
          c += (texture2D(tInput, vUv + uDir * 3.0).rgb + texture2D(tInput, vUv - uDir * 3.0).rgb) * 0.0541;
          c += (texture2D(tInput, vUv + uDir * 4.0).rgb + texture2D(tInput, vUv - uDir * 4.0).rgb) * 0.0162;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tSharp: { value: null }, tBlur: { value: null },
        uRes: { value: new THREE.Vector2(width, height) },
        uSoft: { value: 0.2 }, uHalation: { value: 0.12 }, uFocus: { value: new THREE.Vector2(0.56, 0.6) }, uGrain: { value: 0.075 },
        uVignette: { value: 0.38 }, uCA: { value: 0.0035 }, uSeed: { value: SEED % 97 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tSharp, tBlur; uniform vec2 uRes;
        uniform float uSoft, uHalation, uGrain, uVignette, uCA, uSeed; uniform vec2 uFocus;
        varying vec2 vUv;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        void main() {
          vec2 c = vUv - 0.5;
          vec2 off = c * uCA;
          vec3 sharp = vec3(texture2D(tSharp, vUv + off).r, texture2D(tSharp, vUv).g, texture2D(tSharp, vUv - off).b);
          vec3 blur = vec3(texture2D(tBlur, vUv + off * 1.5).r, texture2D(tBlur, vUv).g, texture2D(tBlur, vUv - off * 1.5).b);
          // soft focus — a touch stronger toward the frame edges, like a vintage lens
          vec2 fd = (vUv - uFocus) * vec2(uRes.x / uRes.y, 1.0);
          float edge = smoothstep(0.12, 0.62, length(fd));
          vec3 col = mix(sharp, blur, clamp(uSoft + edge * 0.45, 0.0, 1.0));
          // halation: highlights bleed a warm rose glow
          float lum = dot(blur, vec3(0.299, 0.587, 0.114));
          col += uHalation * blur * vec3(1.0, 0.7, 0.4) * smoothstep(0.25, 0.95, lum);
          // film grade: lifted burgundy blacks, creamy highlights
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 1.2);                                   // richer wine & gold
          col = mix(vec3(0.085, 0.012, 0.035), vec3(1.0, 0.955, 0.9), clamp(col, 0.0, 1.2));
          col = pow(col, vec3(0.97, 1.03, 1.02));
          // vignette
          float v = smoothstep(0.95, 0.3, length(c * vec2(1.0, 0.92)));
          col *= mix(1.0 - uVignette, 1.0, v);
          // film grain (coarser at higher resolutions so it survives downscaling)
          float gs = max(1.0, uRes.x / 1100.0);
          vec2 gp = floor(gl_FragCoord.xy / gs);
          float n = hash(gp) + hash(gp + 17.3) - 1.0;
          float lumC = dot(col, vec3(0.333));
          col += n * uGrain * (0.55 + 0.6 * (1.0 - abs(lumC - 0.5) * 2.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(null);
  }
  setSize(width, height) {
    this.width = width; this.height = height;
    this.rtA.setSize(Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)));
    this.rtB.setSize(Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)));
    this.compMat.uniforms.uRes.value.set(width, height);
  }
  render(renderer, writeBuffer, readBuffer) {
    // separable gaussian, 3 widening iterations → wide, smooth diffusion (resolution independent)
    const px = 1.6 / 1200; // blur step as a fraction of frame width (tuned at 1200px)
    const aspect = this.width / this.height;
    let src = readBuffer.texture;
    this.quad.material = this.blurMat;
    for (const k of [1, 2, 3.2]) {
      this.blurMat.uniforms.tInput.value = src;
      this.blurMat.uniforms.uDir.value.set(px * k, 0);
      renderer.setRenderTarget(this.rtA); this.quad.render(renderer);
      this.blurMat.uniforms.tInput.value = this.rtA.texture;
      this.blurMat.uniforms.uDir.value.set(0, px * k * aspect);
      renderer.setRenderTarget(this.rtB); this.quad.render(renderer);
      src = this.rtB.texture;
    }
    this.quad.material = this.compMat;
    this.compMat.uniforms.tSharp.value = readBuffer.texture;
    this.compMat.uniforms.tBlur.value = this.rtB.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.36, 0.35, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const dream = new DreamPass(W * renderer.getPixelRatio(), H * renderer.getPixelRatio());
composer.addPass(dream);

function updatePointScale() {
  const hPx = renderer.domElement.height;
  pointScale.value = hPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
updatePointScale();

// ─── Run ────────────────────────────────────────────────────────────────────
window.__capture = (type = 'image/png', quality) => renderer.domElement.toDataURL(type, quality);

if (FILM) {
  const { setupFilm, FILM_DURATION } = await import('./film.js');
  const film = setupFilm({
    THREE, scene, camera, renderer, composer, dream, timeUniform, updatePointScale, pointScale,
    W, H, building, tree, cityInfo, LOGO, glowPoints, GLOW, BOKEH, SPARK4, SPARK8, P, rand, pick, ground: GROUND, makeCanvas,
  });
  if (PLAY) {
    // Real-time preview with the soundtrack: click to start, click again to restart.
    renderer.domElement.style.display = 'none';
    const view = film.out;
    view.style.cssText = 'height:100vh;width:auto;max-width:100vw;object-fit:contain;display:block;margin:0 auto;cursor:pointer';
    document.body.appendChild(view);
    const audio = new Audio('./music/carol.mp3');
    let start = null;
    view.addEventListener('click', () => { start = performance.now(); audio.currentTime = 0; audio.play().catch(() => {}); });
    renderer.setAnimationLoop(() => {
      const t = start === null ? 0 : Math.min(FILM_DURATION, (performance.now() - start) / 1000);
      film.update(t); composer.render(); film.overlay(start === null ? 3.0 : t);
    });
  }
  window.__done = true;
} else if (INTERACTIVE) {
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(CAM_TARGET);
  controls.enableDamping = true;
  controls.update();
  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h); composer.setSize(w, h);
    dream.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    camera.aspect = w / h; camera.updateProjectionMatrix();
    updatePointScale();
  });
  const t0 = performance.now();
  renderer.setAnimationLoop(() => {
    timeUniform.value = (performance.now() - t0) / 1000;
    controls.update();
    composer.render();
  });
  window.__done = true;
} else {
  if (RAW) { renderer.render(scene, camera); } else { composer.render(); }
  window.__done = true;
}
