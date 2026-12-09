// Renders the key visual to PNG + JPG in several formats with headless Chromium.
// Usage: node render.js [formatName ...]   (default: all formats)
//        SCALE=1 node render.js poster     (quick preview at 1x)
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.js';

// Playwright is resolved with require() so a globally installed copy also works.
const { chromium } = createRequire(import.meta.url)('playwright');

const FORMATS = {
  poster: { w: 1200, h: 1800 }, // 2:3 — same frame as the mood reference
  feed: { w: 1080, h: 1350 },   // 4:5 — Instagram / Facebook feed
  story: { w: 1080, h: 1920, query: 'frame=5.5' }, // 9:16 — stories, reels, LED screens
};

const scale = Number(process.env.SCALE || 2);
const seed = process.env.SEED || '';
const extra = process.env.QUERY ? `&${process.env.QUERY}` : '';
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FORMATS);
const outDir = fileURLToPath(new URL(process.env.OUT || './renders/', import.meta.url));
await mkdir(outDir, { recursive: true });

const server = await startServer(0);
const { port } = server.address();
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  for (const name of names) {
    const f = FORMATS[name];
    if (!f) throw new Error(`Unknown format "${name}". Choose from: ${Object.keys(FORMATS).join(', ')}`);
    const w = f.w * scale, h = f.h * scale;
    const page = await browser.newPage({ viewport: { width: Math.min(w, 1600), height: Math.min(h, 1600) } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const t0 = Date.now();
    await page.goto(`http://localhost:${port}/?w=${w}&h=${h}${seed ? `&seed=${seed}` : ''}${f.query ? `&${f.query}` : ''}${extra}`);
    await page.waitForFunction(() => window.__done === true, null, { timeout: 300_000 });
    if (errors.length) console.warn(`[${name}] page errors:\n  ${errors.join('\n  ')}`);
    const base = `${outDir}sheraton-saigon-festive-${name}${scale !== 2 ? `@${scale}x` : ''}`;
    // PNG = lossless master for print; JPG = light file for sharing / social
    for (const [ext, type, q] of [['png', 'image/png'], ['jpg', 'image/jpeg', 0.95]]) {
      const dataUrl = await page.evaluate(([t, qq]) => window.__capture(t, qq), [type, q]);
      const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
      await writeFile(`${base}.${ext}`, buf);
      console.log(`${name}: ${w}×${h} → ${base}.${ext} (${(buf.length / 1e6).toFixed(1)} MB)`);
    }
    console.log(`  rendered in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
