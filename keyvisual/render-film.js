// Renders the "Gather Above Saigon" film to an MP4 with its soundtrack.
//
//   node render-film.js                      -> renders/gather-above-saigon-9x16.mp4 (1080x1920, 30 fps)
//   W=540 H=960 node render-film.js          -> quick low-res preview
//   FROM=20 TO=24 node render-film.js        -> render only part of the timeline (frames kept in out/frames)
//
// Every frame is a pure function of time (window.__renderFrame(t) in film.js), so frames are
// split across WORKERS headless browsers. Needs ffmpeg on the PATH; the soundtrack comes from
// music/carol.wav (python3 music/compose.py) or, if that is missing, music/carol.mp3.
import { createRequire } from 'node:module';
import { mkdir, rm, writeFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = dirname(fileURLToPath(import.meta.url));

const W = +(process.env.W || 1080), H = +(process.env.H || 1920), FPS = +(process.env.FPS || 30);
const DURATION = 32;                                  // keep in step with FILM_DURATION in film.js
const FROM = +(process.env.FROM || 0), TO = +(process.env.TO || DURATION);
const WORKERS = +(process.env.WORKERS || Math.max(1, Math.min(4, cpus().length - 1)));
const OUT = process.env.OUT || join(root, 'renders', `gather-above-saigon-${W > H ? '16x9' : '9x16'}.mp4`);
const framesDir = join(root, 'out', 'frames');

const first = Math.round(FROM * FPS), last = Math.round(TO * FPS);    // [first, last)
const frames = Array.from({ length: last - first }, (_, i) => first + i);
await rm(framesDir, { recursive: true, force: true });
await mkdir(framesDir, { recursive: true });

const server = await startServer(0);
const url = `http://localhost:${server.address().port}/?film=1&w=${W}&h=${H}`;
const t0 = Date.now();
let done = 0;

async function worker(id) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: Math.min(W, 1280), height: Math.min(H, 1280) } });
  page.on('pageerror', (e) => console.error(`[worker ${id}]`, e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__done === true, null, { timeout: 600000 });
  for (let i = id; i < frames.length; i += WORKERS) {
    const f = frames[i];
    const data = await page.evaluate((t) => window.__renderFrame(t, 0.95), f / FPS);
    await writeFile(join(framesDir, `f_${String(f - first).padStart(5, '0')}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
    if (++done % 30 === 0 || done === frames.length) {
      const el = (Date.now() - t0) / 1000;
      process.stdout.write(`  ${done}/${frames.length} frames  ${el.toFixed(0)} s elapsed, ~${(el / done * (frames.length - done)).toFixed(0)} s left\n`);
    }
  }
  await browser.close();
}

console.log(`Rendering ${frames.length} frames at ${W}x${H} with ${WORKERS} workers...`);
await Promise.all(Array.from({ length: WORKERS }, (_, i) => worker(i)));
server.close();

const wav = join(root, 'music', 'carol.wav'), mp3 = join(root, 'music', 'carol.mp3');
const audio = await access(wav).then(() => wav, () => mp3);
const args = ['-hide_banner', '-loglevel', 'error', '-y',
  '-framerate', String(FPS), '-i', join(framesDir, 'f_%05d.jpg'),
  '-ss', String(FROM), '-t', String(TO - FROM), '-i', audio,
  '-map', '0:v', '-map', '1:a',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-maxrate', '14M', '-bufsize', '28M', '-tune', 'grain', '-pix_fmt', 'yuv420p',
  '-profile:v', 'high', '-level', '4.2', '-r', String(FPS), '-g', String(FPS * 2),
  '-c:a', 'aac', '-b:a', '256k', '-ar', '48000',
  '-shortest', '-movflags', '+faststart', OUT];
await mkdir(dirname(OUT), { recursive: true });
const enc = spawnSync('ffmpeg', args, { stdio: 'inherit' });
if (enc.status !== 0) { console.error('ffmpeg failed'); process.exit(1); }
console.log(`Wrote ${OUT} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
