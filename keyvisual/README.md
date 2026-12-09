# Sheraton Saigon — Festive 3D Key Visual (Burgundy & Gold)

A real-time 3D build of the Sheraton Saigon towers, modelled on the hotel's own campaign artwork
(the front of the hotel as seen from Đồng Khởi), styled after the dreamy "Christmas tree" mood
reference:

- **Both towers in 3D, clearly separate**, as the campaign artwork shows them:
  - **Grand Opera Tower** (left): a bay of wide windows on its left; a curved two-storey crown
    with the round oculus in an arched niche between round-capped pilasters; a glass-railed roof
    terrace and a slim corner pier.
  - **Main Tower** (right, a little taller): rounded bays stepping down its left flank; a recessed
    window strip; a base block a little wider than the shaft; the S roundel at the top of its
    front. The *SHERATON* sign with the official S roundel and wordmark is on its river side, as
    in the hotel's line art. The marks are traced from the hotel's logo artwork, so the S is
    exactly the brand's.
  - **Podium** between them: five round windows over five small ones, three rows of ballroom
    windows, a sloped diamond-lattice glass canopy over the lobby, and palms on the roof terrace.

  Every window is modelled and lit, with the cream floor bands of the real facades.
- **Burgundy → gold gradient**: facades run from deep burgundy at street level to gold at the
  crown, under a burgundy night sky.
- **Christmas tree with lots of stars**: about 120 puffy gold star ornaments, a glowing star
  topper, bokeh bulbs in gold, garnet, rose and champagne, a bead garland and gifts. Sparkle
  elsewhere is kept to a light touch: a guiding 8-point star (from the line art), a few soft
  stars and a handful of glints.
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
| 2–4 s | From over Thủ Thiêm, the camera tilts down across the Saigon River to the Sheraton, whose windows light first, then the landmarks of Saigon one by one |
| 4–22 s | A slow orbit around the Sheraton at the centre of the city, in true geography: across the river with Bitexco Financial Tower to the south; north past the Ba Son Bridge and Landmark 81; west past Notre-Dame Cathedral, the Central Post Office, City Hall and the Opera House; then over Bến Thành Market. Streets of lamps, moving traffic and boats on the river |
| 15–27 s | Fine threads of gold light drift from every landmark and *gather above* the Sheraton, between its two towers |
| 23–28 s | **GATHER ABOVE SAIGON** appears as the camera comes down to eye level on Đồng Khởi, with Landmark 81 and the Ba Son Bridge on the skyline |
| 28–32 s | End frame: the hotel's front, square-on as in its campaign artwork, with the Christmas tree to the right. Landmark 81 is hidden right behind the Grand Opera crown, as it is from that spot, and the Ba Son Bridge pylon shows in the gap between the towers |
| 27–32 s | The Sheraton Saigon Grand Opera Hotel logo lockup; the carol ends on "…a happy New Year" |

The campaign artwork's skyline (Bitexco on the left, Landmark 81 on the right) is artistic licence.
From the hotel's front, Landmark 81 and the Ba Son Bridge are behind the hotel and Bitexco is
behind the viewer, so the film keeps them where they really are.

**Music**: an original arrangement of *We Wish You a Merry Christmas*, a traditional English
carol in the public domain. It is synthesised from scratch by `music/compose.py` (music box,
celesta, harp, strings, waltz bass, sleigh bells and hall reverb), so it uses no samples or
third-party recordings and is cleared for social use. The phrases are timed to the picture.

### Geography and accuracy

The landmarks are stylised (burgundy-to-gold lighting, simplified detail), but their placement,
orientation, proportions and defining features follow the real buildings:

- **True directions**: each landmark stands on its real compass bearing from the Sheraton
  (88 Đồng Khởi), from map coordinates (`MAP` in `landmarks.js`). The scene's axes follow
  District 1's street grid (Đồng Khởi and Nguyễn Huệ run one way, Lê Lợi the other).
- **Compressed distances**: distances are compressed on a log scale (`compress`) so District 1
  fits around the hotel; the near-to-far order is kept. Landmark 81, 3 km away, stands out on the
  skyline on its true bearing, as it is seen from Đồng Khởi.
- **True proportions**: buildings share one scale (≈ 10.7 m per unit). Bitexco (262 m) and
  Landmark 81 (461 m) are shown at 0.6× so the Sheraton stays the hero; their height ratio is
  kept, and Landmark 81 is still the tallest.
- **Real front faces**: the Opera House faces south-west down Lê Lợi. City Hall faces
  south-east down Nguyễn Huệ, and Notre-Dame faces south-east down Đồng Khởi. The Central Post
  Office stands on the north-east side of the cathedral square, facing it. Bến Thành's
  clock-tower gate faces the Quách Thị Trang roundabout, and Bitexco's helipad is on its south
  side.
- **Defining features**:

  | Landmark | Modelled features |
  |---|---|
  | Opera House | Ivory facade; the great arch over three entrance arches; two statues flanking the arch; lyre crest; auditorium roof behind |
  | City Hall | Yellow two-storey palace; mansard-roofed end pavilions; clock tower with its curved square dome, lantern and flagpole |
  | Notre-Dame | Red brick; twin bell towers with slate spires and crosses; rose window and three portals; Latin-cross nave with transept and apse; the Our Lady statue in front |
  | Post Office | Yellow facade with white trim; clock over three arched entrances under an arched pediment; end pavilions; vaulted hall roof |
  | Bến Thành | Ochre gate with a big arch; square clock tower with clocks on three faces; low market halls behind |
  | Bitexco | Lotus-bud tower on an elliptical plan, with a slanted pointed crown and the helipad cantilevered at three-quarter height |
  | Landmark 81 | A bundle of square tubes stepping up to the tallest at the centre, with lit corner lines and crown |
  | River and bridge | The Saigon River follows its real course along District 1, with Thủ Thiêm across it still mostly open land. The Ba Son Bridge crosses where it really does: a cable-stayed bridge with its single curved pylon on the Thủ Thiêm bank |

## Files

```
keyvisual/
├── index.html        page shell (fonts, import map)
├── scene.js          the whole scene: building, tree, sky, lights, post-processing
├── landmarks.js      film only: Saigon landmarks on true bearings, Saigon River, Ba Son Bridge, streets, traffic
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
| Tree size & position | `TREE` (the film has its own placement, to the right of the entrance) |
| Tower heights and shapes | `FLOOR`, `LT`, `RT`, `PD` (Grand Opera Tower, Main Tower, podium) |
| Dreamy look (softness, halation, grain, vignette) | `DreamPass` uniforms `uSoft`, `uHalation`, `uGrain`, `uVignette` |
| Glow amount | `UnrealBloomPass(…, strength, radius, threshold)` |
| Film camera path & timing | `shotKeys` in `film.js` (time → compass bearing, distance, height, look-at); the last two keys are the end frame |
| Title & logo timing, wording | `TITLE_AT`, `LOGO_AT`, `drawLine('GATHER ABOVE', …)` in `film.js` |
| Landmark positions (metres north / east of the hotel) | `MAP` in `landmarks.js` |
| How much District 1 is compressed | `compress` in `landmarks.js` |
| Which way each landmark faces (compass bearing) | `place(name, obj, position, bearing)` calls in `landmarks.js` |
| Amount of sparkle (stars, glints, light threads) | sky and glints in `scene.js`; stars, guiding star and `comets` in `film.js` |
| Music tempo, cues, mix | `BPM`, `START` and the gains in `music/compose.py` |
