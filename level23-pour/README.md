# Golden-hour pour reel + "23" logo outro

Vertical 1080×1920 reel (13.0 s). The 8.1 s pour clip runs into an outro that grows out of the shot itself: the camera pushes into the glowing glass, the light blooms into warm bokeh, and the logo resolves at the spot where the glass was, on the music's downbeat.

| File | What it is |
|---|---|
| `out/pour-reel_23-outro_PLACEHOLDER-LOGO.mp4` | Full reel: H.264 + AAC 320k at −14 LUFS, ready for Reels/TikTok. **The "23" is a typographic stand-in.** |
| `out/liquid-gold_score.wav` | The music on its own (48 kHz stereo, −14 LUFS, −1 dBTP) |
| `make_music.py` | Composes the score (fully synthesized and original, so there's no licence to clear) |
| `make_video.py` | Builds the reel and outro from the source clip and the score |

## Timing map (music ↔ picture)

90 BPM in D major, with bar lines placed on the picture cues:

| Time | Picture | Music |
|---|---|---|
| 0.0 s | shaker tilts | pad swells in, three rising harp notes |
| 1.0 s | first drop / pour starts | bar 1 (Dmaj9): flowing celesta arpeggio starts |
| 3.67 s | full stream | bar 2 (Bm9), bell top-line |
| 6.33 s | pour ends, shaker exits | bar 3 (Gmaj9♯11 → A sus), riser begins |
| 6.4 s | slow push into the glass starts | |
| 7.4 s | golden dust rises from the drink | sparkles |
| 9.0 s | flash, logo forms out of the glow | **downbeat (Dmaj9): sub bloom, bell chord, harp roll** |
| 10.0 s | light sweep across the logo | music-box cascade |
| 12.4–13.0 s | fade to black | ring-out |

## Swap in the real logo

Use a transparent PNG, ideally at least 1500 px wide. If the file has no transparency, the script treats it as a light logo on a dark background. Any colour scheme comes out gold: darker parts of a multi-colour logo become a slightly deeper gold, so the logo keeps its internal contrast.

```bash
python3 make_music.py /tmp/score_raw.wav     # only if you change the music
python3 make_video.py SOURCE.mov out/liquid-gold_score.wav out/pour-reel_23-outro.mp4 \
    --logo path/to/23-logo.png               # re-coloured in the outro's gold (default)
#   --logo-tint keep                         # or keep the logo's own colours
```

Preview single frames without encoding: `--preview 8.6,9.0,9.6,10.4`, which writes PNGs to `OUT_<time>.png`.

Needs `ffmpeg`, Python 3, `numpy` and `Pillow`. The placeholder font (Cormorant Garamond, SIL Open Font License) is in `assets/`.
