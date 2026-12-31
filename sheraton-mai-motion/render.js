// Usage: node render.js out.mp4        (full loop)
//        node render.js still.png 2.5  (single frame at t seconds)
// Needs: playwright, ffmpeg, and `npm install` in this folder for the fonts.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright');

const font = (family, pkg, weight) => ['latin', 'latin-ext', 'vietnamese'].map(sub => {
  const file = path.join(__dirname, 'node_modules/@fontsource', pkg, 'files', `${pkg}-${sub}-${weight}-normal.woff2`);
  return [family, fs.readFileSync(file).toString('base64'), {
    latin: 'U+0000-00FF,U+2000-206F',
    'latin-ext': 'U+0100-02AF,U+1E00-1E9F',
    vietnamese: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0309,U+0323,U+1EA0-1EF9',
  }[sub]];
});

(async () => {
  const [out = 'out.mp4', at] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 2560 } });
  await page.setContent('<body style="margin:0"><canvas id="c" width="1440" height="2560"></canvas></body>');
  await page.evaluate(async faces => {
    await Promise.all(faces.map(([family, data, unicodeRange]) => {
      const f = new FontFace(family, `url(data:font/woff2;base64,${data})`, { weight: '700', unicodeRange });
      document.fonts.add(f);
      return f.load();
    }));
  }, [...font('Dancing', 'dancing-script', 700), ...font('Playfair', 'playfair-display', 700)]);
  await page.addScriptTag({ path: path.join(__dirname, 'scene.js') });
  const frame = (t, type) => page.evaluate(([t, type]) => {
    window.render(t);
    return document.getElementById('c').toDataURL(type, .95).split(',')[1];
  }, [t, type]).then(b => Buffer.from(b, 'base64'));

  if (at !== undefined) {
    fs.writeFileSync(out, await frame(Number(at), 'image/png'));
  } else {
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '30', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
      { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < 300; i++) {
      if (!ff.stdin.write(await frame(i / 30, 'image/jpeg'))) await new Promise(r => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await new Promise((res, rej) => ff.on('close', code => code ? rej(new Error('ffmpeg ' + code)) : res()));
  }
  await browser.close();
})();
