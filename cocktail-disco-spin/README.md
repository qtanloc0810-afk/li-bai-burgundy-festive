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
