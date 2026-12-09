# Sheraton Saigon — Festive 3D Key Visual (Burgundy & Gold)

A real-time 3D build of the Sheraton Saigon towers, adapted from the hotel's gold line-art
illustration, styled after the dreamy "Christmas tree" mood reference:

- **Building in 3D**: main tower with the *SHERATON* crown sign (the official S roundel and
  wordmark, traced from the hotel's logo artwork so the S is exactly the brand's), corner piers,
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

## Film: *Gather Above Saigon* (9:16, 32 s, with music)

[`renders/gather-above-saigon-9x16.mp4`](renders/gather-above-saigon-9x16.mp4): 1080×1920, 30 fps,
H.264 + AAC, made for Reels, Stories and TikTok.

| Time | What happens |
|---|---|
| 0–2 s | Fade up on a starry burgundy sky; a harp glissando |
| 2–4 s | The camera tilts down to the Sheraton, whose windows light first, then the landmarks of Saigon one by one |
| 4–15 s | A slow orbit around the Sheraton at the centre of the city: Opera House, City Hall, Notre-Dame Cathedral, Central Post Office, Ben Thanh Market, Bitexco Financial Tower and Landmark 81, with streets of lamps and moving traffic |
| 15–23 s | Ribbons of gold light rise from every landmark and the streets, and *gather above* the Sheraton's crown |
| 23–28 s | **GATHER ABOVE SAIGON** appears as the camera settles on the towers and the Christmas tree |
| 27–32 s | The Sheraton Saigon Grand Opera Hotel logo lockup; the carol ends on "…a happy New Year" |

**Music**: an original arrangement of *We Wish You a Merry Christmas*, a traditional English
carol in the public domain. It is synthesised from scratch by `music/compose.py` (music box,
celesta, harp, strings, waltz bass, sleigh bells and hall reverb), so it uses no samples or
third-party recordings and is cleared for social use. The phrases are timed to the picture.

The landmarks are stylised low-poly impressions arranged in a ring around the hotel for the
story; distances and positions are not to scale.

## Files

```
keyvisual/
├── index.html        page shell (fonts, import map)
├── scene.js          the whole scene: building, tree, sky, lights, post-processing
├── landmarks.js      film only: Saigon landmarks, city blocks, street lamps, traffic
├── film.js           film only: camera path, lights-on cascade, gathering light, titles
├── render.js         headless renderer for the stills → renders/*.jpg (+ lossless .png masters)
├── render-film.js    headless renderer for the film → renders/*.mp4 (needs ffmpeg)
├── serve.js          tiny local server for the interactive viewer
├── music/            compose.py (the soundtrack synthesiser) and carol.mp3
├── renders/          final renders (JPG/MP4 committed; PNG masters are generated locally)
└── assets/           line art, mood reference, official logo and the masks cut from it
```

## Use it

```bash
cd keyvisual
npm install
npm run serve            # → http://localhost:5173/?interactive=1  (drag to orbit, lights twinkle)
                         # → http://localhost:5173/?film=1&play=1   (film preview with music: click to start)
```

Re-render the stills (needs Playwright with Chromium: `npm i -D playwright && npx playwright install chromium`):

```bash
node render.js                 # poster, feed and story at 2× (2400×3600, 2160×2700, 2160×3840)
node render.js poster          # one format
SCALE=1 node render.js poster  # quick 1× preview
SEED=7 node render.js          # re-shuffle lights, stars and lit windows
QUERY=layout=left node render.js poster   # tree on the left instead
```

Re-render the film (about 5 minutes on 4 CPU cores; also needs `ffmpeg` and Python 3 with numpy):

```bash
python3 music/compose.py              # writes music/carol.wav (the MP3 is a 192k copy of it)
node render-film.js                   # → renders/gather-above-saigon-9x16.mp4
W=540 H=960 node render-film.js       # quick half-size preview
FROM=20 TO=26 node render-film.js     # just one stretch of the timeline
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
| Film camera path & timing | `keys` in `film.js` (time → camera position, look-at) |
| Title & logo timing, wording | `TITLE_AT`, `LOGO_AT`, `drawLine('GATHER ABOVE', …)` in `film.js` |
| Landmark positions around the hotel | `place(name, obj, angle°, radius)` calls in `landmarks.js` |
| Music tempo, cues, mix | `BPM`, `START` and the gains in `music/compose.py` |
