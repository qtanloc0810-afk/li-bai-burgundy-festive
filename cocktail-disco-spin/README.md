# Cocktail Disco Spin — 360° slow-mo loop

An animated version of the burgundy festive cocktail photo. The crystal glass turns a full
360° like a disco ball and throws light around the set.

- `cocktail-disco-spin.mp4` is 1080×1350 (4:5), 30 fps and 16 s long. It loops with no visible seam.
- `source.jpg` is the original still (JPEG q95).

## What moves
- **Glass spin:** the cut-crystal pattern is unwrapped from the photo as a cylinder and tiled
  by its own 24° diamond period. The glass therefore turns a full 360° with no seams.
  The glass outline and studio highlights stay fixed, as they would on a real turntable.
- **Orange peel:** it is lifted into 3D and orbits with the glass. It goes behind the rim,
  shows through the crystal and comes back round.
- **Liquid and rose ice:** they turn slowly in the opening.
- **Disco light:** the crystal facets flash when they pass the light. Reflection spots sweep
  across the velvet backdrop and floor. You can see light beams and soft god rays in the haze.
- **Ambient effects:**
  - glitter shimmer on the velvet
  - sparkle dust orbiting the glass
  - drifting bokeh
  - slow smoke from the barrel smoker lid
  - glints on the gold frame
  - spinning mini disco balls
  - bloom and a gentle camera push

## Re-render
```bash
pip install opencv-python-headless numpy scipy
cd src
python3 run.py ../frames 2          # 480 frames; 2 = 2x supersampling
ffmpeg -framerate 30 -i ../frames/f%04d.png -c:v libx264 -crf 16 -preset slow \
       -pix_fmt yuv420p -movflags +faststart ../cocktail-disco-spin.mp4
```
To change the speed or length, edit `DUR` in `src/render.py`. One full turn takes `DUR`
seconds.

---

# Hai Bar reveal — 8 s lid lift, 9:16

A recut of the same scene as a single reveal. The smoker lid lifts off and the cocktail turns
into its hero angle.

- `hai-bar-reveal-9x16-2160x3840.mp4` is the master: 2160×3840, 30 fps, 8 s, H.264 with AAC audio.
- `hai-bar-reveal-9x16-1080x1920.mp4` is a lighter copy for social delivery.
- `hai-bar-reveal-poster.jpg` is the last frame.

## Timing
| Time | What happens |
|---|---|
| 0:00–0:02 | The wooden lid rests on the rim. The fingers tilt it. A thin ribbon of smoke slips out of the gap on the right. The lid releases at 1.66 s with a quiet wood-on-glass tick. |
| 0:02–0:06 | The hand lifts the lid out of frame and the camera arcs slightly. The burgundy backdrop slides one way and the gold frame and mini disco balls slide the other, which gives the shot depth. The glass turns about 80° and brings the orange peel garnish round from the back. One soft reflection crosses the cut-glass base. |
| 0:06–0:08 | The glass settles at the hero angle with the garnish at the front left. The last smoke strands drift up through the key light. The camera holds and pushes in slightly. |

## How it is built
The source is one photograph, so the shot is a layered 2.5D move:
- The backdrop is a plate with the hand and the glass removed.
- The glass and stand are the pivot of the move.
- The hand and lid are a cut-out layer, animated with motion blur.
- The gold frame and the disco balls are foreground layers.

The glass, the garnish and the liquid turn with the same cylinder warp as the loop.

Lighting notes:
- There are fewer starbursts, and they are smaller than in the loop.
- The glitter on the velvet is toned down so the folds still read in shadow.
- The disco reflections are soft light patches on the set.
- There is a contact shadow under the glass and the stand.
- The thick base shows a flipped, magnified view of the backdrop.

## Re-render
```bash
pip install opencv-python-headless numpy scipy
cd src
python3 run_reveal.py ../frames_reveal 2.8444444 3      # 240 frames at 2160x3840, 3 workers
python3 tick_audio.py ../tick.wav 1.66 8.0
ffmpeg -framerate 30 -i ../frames_reveal/f%04d.png -i ../tick.wav \
       -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -crf 16 -preset slow \
       -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
       -c:a aac -b:a 192k -shortest -movflags +faststart ../hai-bar-reveal-9x16-2160x3840.mp4
```
For a quick half-resolution preview, use `python3 run_reveal.py ../preview 1.4222 4`.
