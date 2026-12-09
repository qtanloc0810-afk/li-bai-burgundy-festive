# Sheraton Saigon — Festive 3D Key Visual (Burgundy & Gold)

A real-time 3D build of the Sheraton Saigon towers, adapted from the hotel's gold line-art
illustration, styled after the dreamy "Christmas tree" mood reference:

- **Building in 3D**: main tower with the *SHERATON* crown sign and laurel roundel, corner piers,
  the rear tower with its round oculus crown, and the colonial colonnade / arcade podium. Every
  window is modelled and lit.
- **Burgundy → gold gradient**: facades run from deep burgundy at street level to gold at the
  crown, under a burgundy night sky.
- **Christmas tree with lots of stars**: about 120 puffy gold star ornaments, a glowing star
  topper, bokeh bulbs in gold, garnet, rose and champagne, a bead garland, twinkling glints and
  gifts. A guiding 8-point star (from the line art) sits above it in a sky full of stars.
- **Mood-reference look**: soft-focus lens diffusion, bloom and halation, film grain, lifted
  burgundy blacks, vignette, and a wet-plaza reflection.

| Poster 2:3 | Feed 4:5 | Story 9:16 |
|---|---|---|
| ![poster](renders/sheraton-saigon-festive-poster.jpg) | ![feed](renders/sheraton-saigon-festive-feed.jpg) | ![story](renders/sheraton-saigon-festive-story.jpg) |

The top ~30% of each frame is open starry sky, left free for the campaign headline.

## Files

```
keyvisual/
├── index.html        page shell (fonts, import map)
├── scene.js          the whole scene: building, tree, sky, lights, post-processing
├── render.js         headless renderer → renders/*.jpg (+ lossless .png masters)
├── serve.js          tiny local server for the interactive viewer
├── renders/          final renders (JPG committed; PNG masters are generated locally)
└── assets/           the source line art and the mood reference
```

## Use it

```bash
cd keyvisual
npm install
npm run serve            # → http://localhost:5173/?interactive=1  (drag to orbit, lights twinkle)
```

Re-render the stills (needs Playwright with Chromium: `npm i -D playwright && npx playwright install chromium`):

```bash
node render.js                 # poster, feed and story at 2× (2400×3600, 2160×2700, 2160×3840)
node render.js poster          # one format
SCALE=1 node render.js poster  # quick 1× preview
SEED=7 node render.js          # re-shuffle lights, stars and lit windows
QUERY=layout=left node render.js poster   # tree on the left instead
```

## Tweak points (in `scene.js`)

| What | Where |
|---|---|
| Brand palette | `P` |
| Facade burgundy → gold gradient | `WALL_STOPS` (world height → colour) |
| Camera angle / framing | `CAM_POS`, `CAM_TARGET`, `?frame=` |
| Tree size & position | `TREE` |
| Dreamy look (softness, halation, grain, vignette) | `DreamPass` uniforms `uSoft`, `uHalation`, `uGrain`, `uVignette` |
| Glow amount | `UnrealBloomPass(…, strength, radius, threshold)` |
