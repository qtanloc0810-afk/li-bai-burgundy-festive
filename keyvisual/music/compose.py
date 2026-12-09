"""
Soundtrack for "Gather Above Saigon": an original arrangement of the traditional
(public-domain) carol "We Wish You a Merry Christmas", synthesised from scratch
so the film carries no third-party recording or sample.

    python3 music/compose.py            -> music/carol.wav (48 kHz stereo, 32 s)

Only numpy is required. The cues follow the film timeline in film.js:
  0.0-2.0 s  harp glissando + sparkles over the sky (fade in from black)
  2.25 s     chime as the Sheraton lights up
  2.0 s      verse on a music box, with harp arpeggios and a warm string pad
  15.3 s     chorus: waltz bass, celesta doubling and sleigh bells as the light gathers
  ~28 s      "...and a happy New Year" lands on the logo; bells ring out to 32 s
"""
import os
import wave
import numpy as np

SR = 48000
DURATION = 32.0
BPM = 108.0
BEAT = 60.0 / BPM
START = 2.0                       # time of the pick-up note ("We ...")
rng = np.random.default_rng(2026)

N = int(DURATION * SR)
L = np.zeros(N + SR * 4)          # headroom for tails; trimmed at the end
R = np.zeros_like(L)


def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


# --- tempo map: steady waltz, gentle ritardando into the last line ------------------
_grid = np.linspace(-2, 60, 6201)
_stretch = 1 + 0.26 * np.clip((_grid - 38.5) / 7.0, 0, 1) ** 2
_time = START + BEAT + np.concatenate([[0], np.cumsum(_stretch[:-1] * np.diff(_grid))]) * BEAT
_time -= np.interp(0.0, _grid, _time) - (START + BEAT)


def at(beat):
    """Beat index (bar 1 downbeat = 0) -> seconds."""
    return float(np.interp(beat, _grid, _time))


def add(sig, t0, pan=0.0, gain=1.0):
    """Mix a mono signal at time t0 with constant-power panning (-1 left .. 1 right)."""
    i = int(round(t0 * SR))
    if i >= len(L):
        return
    sig = sig[: len(L) - i] * gain
    a = (pan + 1) * np.pi / 4
    L[i:i + len(sig)] += sig * np.cos(a)
    R[i:i + len(sig)] += sig * np.sin(a)


def tvec(seconds):
    return np.arange(int(seconds * SR)) / SR


def attack(t, a=0.003):
    return np.clip(t / a, 0, 1)


# --- instruments -------------------------------------------------------------------
def music_box(f, vel=1.0, length=3.0):
    t = tvec(length)
    parts = [(1.0, 1.0, 1.35), (2.0, 0.24, 0.5), (3.0, 0.08, 0.28), (4.01, 0.035, 0.18), (6.27, 0.11, 0.06)]
    s = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * r * t + rng.uniform(0, 6.28)) for r, a, d in parts if f * r < 18000)
    click = rng.normal(0, 1, len(t)) * np.exp(-t / 0.0015) * 0.05
    return (s + click) * attack(t, 0.002) * vel


def celesta(f, vel=1.0, length=3.0):
    t = tvec(length)
    parts = [(1.0, 1.0, 1.7), (2.0, 0.28, 0.45), (3.0, 0.06, 0.25), (4.0, 0.07, 0.14)]
    s = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * r * t) for r, a, d in parts if f * r < 18000)
    return s * attack(t, 0.004) * vel


def harp(f, vel=1.0, length=3.5):
    t = tvec(length)
    s = np.zeros_like(t)
    p = 0.18                                  # pluck position: shapes the spectrum
    for k in range(1, 11):
        fk = k * f * np.sqrt(1 + 0.00015 * k * k)
        if fk > 16000:
            break
        a = abs(np.sin(k * np.pi * p)) / k ** 1.5
        s += a * np.exp(-t * (0.55 + 0.45 * k)) * np.sin(2 * np.pi * fk * t)
    return s * attack(t, 0.002) * vel


def bass(f, vel=1.0, length=2.2, decay=1.3):
    t = tvec(length)
    s = np.sin(2 * np.pi * f * t) + 0.22 * np.sin(4 * np.pi * f * t) + 0.06 * np.sin(6 * np.pi * f * t)
    rel = np.clip((length - t) / 0.12, 0, 1)
    return s * np.exp(-t / decay) * attack(t, 0.012) * rel * vel


def chime(f, vel=1.0, length=4.0):
    t = tvec(length)
    parts = [(1.0, 1.0, 1.9), (2.76, 0.34, 0.6), (5.40, 0.12, 0.25), (8.93, 0.05, 0.1)]
    s = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * r * t + rng.uniform(0, 6.28)) for r, a, d in parts if f * r < 19000)
    return s * attack(t, 0.0015) * vel


def sleigh(vel=1.0, length=0.35):
    t = tvec(length)
    n = rng.normal(0, 1, len(t))
    n = np.diff(np.diff(n, prepend=0), prepend=0)                   # tilt toward the highs
    shimmer = sum(np.sin(2 * np.pi * rng.uniform(5200, 9800) * t + rng.uniform(0, 6.28)) * np.exp(-t / rng.uniform(0.04, 0.11))
                  for _ in range(9))
    env = np.exp(-t / 0.055) * attack(t, 0.004)
    return (n * 0.16 * env + shimmer * 0.11) * vel


def pad(chord, t0, t1, level, attack_s=0.45, release_s=0.7):
    """Warm detuned string pad from additive saws, with slow chorus drift."""
    t = tvec(t1 - t0 + release_s)
    env = np.clip(t / attack_s, 0, 1) ** 1.5 * np.clip((t1 - t0 + release_s - t) / release_s, 0, 1)
    for m in chord:
        f = midi_hz(m)
        for side, cents in ((-1, -7), (1, 6)):
            fd = f * 2 ** (cents / 1200)
            ph = 2 * np.pi * fd * (t - 0.0016 * np.cos(2 * np.pi * 0.23 * t + side) / (2 * np.pi * 0.23))
            s = sum(np.sin(k * ph + k * side) / k * np.exp(-(k - 1) / 2.6) for k in range(1, 9) if k * fd < 9000)
            add(s * env, t0, pan=0.55 * side, gain=level / len(chord))


# --- the tune (traditional; G major, 3/4) ------------------------------------------
D4, E4, Fs4, G4, A4, B4, C5, D5 = 62, 64, 66, 67, 69, 71, 72, 74
# (beat, duration-in-beats, midi): bar 1 downbeat is beat 0
VERSE = [(-1, 1, D4),
         (0, 1, G4), (1, .5, G4), (1.5, .5, A4), (2, .5, G4), (2.5, .5, Fs4),
         (3, 1, E4), (4, 1, E4), (5, 1, E4),
         (6, 1, A4), (7, .5, A4), (7.5, .5, B4), (8, .5, A4), (8.5, .5, G4),
         (9, 1, Fs4), (10, 1, D4), (11, 1, D4),
         (12, 1, B4), (13, .5, B4), (13.5, .5, C5), (14, .5, B4), (14.5, .5, A4),
         (15, 1, G4), (16, 1, E4), (17, .5, D4), (17.5, .5, D4),
         (18, 1, E4), (19, 1, A4), (20, 1, Fs4),
         (21, 2, G4), (23, 1, D4)]
CHORUS = [(24, 1, G4), (25, 1, G4), (26, 1, G4),
          (27, 2, Fs4), (29, 1, Fs4),
          (30, 1, G4), (31, 1, Fs4), (32, 1, E4),
          (33, 2, D4), (35, 1, A4),
          (36, 1, B4), (37, 1, A4), (38, 1, G4),
          (39, 1, D5), (40, 1, D4), (41, .5, D4), (41.5, .5, D4),
          (42, 1, E4), (43, 1, A4), (44, 1, Fs4),
          (45, 3, G4)]

# chords: (beat, midi notes of the pad voicing, bass root)
G, C, A7, D, B7, Em, D7, Em7 = ([55, 59, 62, 67], 43), ([55, 60, 64, 67], 48), ([57, 61, 64, 67], 45), ([57, 62, 66, 69], 50), \
    ([57, 59, 63, 66], 47), ([55, 59, 64, 67], 40), ([57, 60, 62, 66], 50), ([55, 59, 62, 64], 40)
HARMONY = [(0, G), (3, C), (6, A7), (9, D), (12, B7), (15, Em), (18, C), (19, D7), (21, G),
           (24, G), (27, D), (30, A7), (33, D), (36, G), (39, Em7), (42, C), (43, D7), (45, G)]

# --- intro: soft pad swell, harp glissando, sparkles --------------------------------
pad([55, 62, 66, 69, 74], 0.0, at(0) + 0.1, 0.10, attack_s=1.6, release_s=0.9)
SCALE = [55, 57, 59, 62, 64, 66, 67, 69, 71, 74, 76, 78, 79, 81, 83, 86, 88, 90, 91]
for i, m in enumerate(SCALE):
    u = i / (len(SCALE) - 1)
    add(harp(midi_hz(m), 0.9 - 0.3 * u), 0.3 + 1.45 * u ** 0.72, pan=-0.6 + 1.0 * u, gain=0.11)
for k in range(10):
    tt = 0.15 + k * 0.17 + rng.uniform(-0.04, 0.04)
    add(chime(midi_hz(rng.choice([86, 88, 91, 93, 95, 98])), 0.5), tt, pan=rng.uniform(-0.8, 0.8), gain=0.022)
for m, dt in ((91, 0.0), (95, 0.06), (98, 0.12)):              # the Sheraton lights up
    add(chime(midi_hz(m)), 2.25 + dt, pan=0.15, gain=0.05)

# --- melody ---------------------------------------------------------------------------
for b, dur, m in VERSE + CHORUS:
    t0 = at(b)
    accent = 1.0 if b == int(b) and int(b) % 3 == 0 else 0.82
    last = b == 45
    add(music_box(midi_hz(m + 12), accent, 4.5 if last else 3.0), t0, pan=0.08, gain=0.20)
    if b >= 23:                                                   # chorus: celesta doubles an octave down
        add(celesta(midi_hz(m), accent, 4.5 if last else 2.6), t0 + 0.004, pan=-0.12, gain=0.15)

# --- accompaniment -------------------------------------------------------------------
for i, (b, (voicing, root)) in enumerate(HARMONY):
    b1 = HARMONY[i + 1][0] if i + 1 < len(HARMONY) else 51
    final = b == 45
    t0, t1 = at(b), (DURATION if final else at(b1))
    chorus = b >= 24
    pad(voicing, t0 - 0.12, t1, (0.16 if chorus else 0.11) * (1.15 if final else 1.0),
        attack_s=0.4, release_s=(1.0 if final else 0.6))
    if final:                                                     # rolled harp chord on "year"
        for k, m in enumerate([43, 50, 55, 59, 62, 67, 71, 74, 79]):
            add(harp(midi_hz(m), 1.0, 5.0), t0 + k * 0.045, pan=-0.5 + k * 0.12, gain=0.12)
        add(bass(midi_hz(root), 1.0, 4.5, 2.4), t0, gain=0.25)
        continue
    nb = int(round(b1 - b))
    for j in range(nb):                                           # per beat
        bt = b + j
        if chorus:                                                # waltz: bass on 1, harp chord on 2 & 3
            if bt % 3 == 0:
                add(bass(midi_hz(root), 1.0, at(bt + 3) - at(bt) + 0.05), at(bt), gain=0.23)
            else:
                for k, m in enumerate(voicing[1:]):
                    add(harp(midi_hz(m + 12), 0.55), at(bt) + k * 0.012, pan=-0.35, gain=0.07)
        else:                                                     # verse: flowing eighth-note arpeggio
            pattern = [voicing[0], voicing[1], voicing[2], voicing[3], voicing[1] + 12, voicing[2]]
            if bt % 3 == 0:
                add(bass(midi_hz(root), 0.6, at(bt + 3) - at(bt) + 0.05, 1.0), at(bt), gain=0.22)
            for h in (0, 1):
                m = pattern[2 * (bt % 3) + h]
                add(harp(midi_hz(m), 0.75 if h == 0 else 0.6), at(bt + h * 0.5), pan=-0.4, gain=0.085)

# --- sleigh bells through the chorus, then a long shake out ---------------------------
for bt in range(24, 45):
    if bt % 3:
        add(sleigh(1.0), at(bt), pan=0.45, gain=0.55)
        add(sleigh(0.5), at(bt + 0.5), pan=0.45, gain=0.55)
    else:
        add(sleigh(0.45), at(bt + 0.5), pan=0.45, gain=0.55)
t = at(45)
for k in range(26):
    add(sleigh(np.exp(-k / 8) * rng.uniform(0.6, 1.0)), t + k * 0.075 + rng.uniform(-0.01, 0.01), pan=0.45, gain=0.5)

# --- sparkles while the light gathers, and a bell cascade over the logo ------------------
for k in range(16):
    tt = rng.uniform(15.0, 26.5)
    add(chime(midi_hz(rng.choice([86, 91, 93, 95, 98])), 0.6), tt, pan=rng.uniform(-0.9, 0.9), gain=0.016)
t = at(45) + 0.9
for k, m in enumerate([98, 95, 91, 86, 83, 79, 74]):
    add(chime(midi_hz(m), 0.9), t + k * 0.16, pan=0.7 - k * 0.22, gain=0.05)
add(chime(midi_hz(91), 0.8, 5.0), t + 2.1, pan=0.0, gain=0.045)
add(chime(midi_hz(98), 0.6, 5.0), t + 2.16, pan=0.2, gain=0.03)

# --- hall reverb (FFT convolution with a synthetic, decorrelated stereo tail) ----------
def impulse(seconds=3.4, tau=0.52, seed=0):
    r = np.random.default_rng(seed)
    t = tvec(seconds)
    ir = r.normal(0, 1, len(t)) * np.exp(-t / tau)
    spec = np.fft.rfft(ir)
    fr = np.fft.rfftfreq(len(ir), 1 / SR)
    spec *= 1 / np.sqrt(1 + (fr / 5200) ** 2) * (1 - np.exp(-fr / 180))   # darken, trim mud
    ir = np.fft.irfft(spec, len(ir))
    ir = np.concatenate([np.zeros(int(0.022 * SR)), ir])
    return ir / np.sqrt(np.sum(ir ** 2))


def convolve(x, h):
    n = 1 << int(np.ceil(np.log2(len(x) + len(h))))
    return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(h, n), n)[: len(x)]


wetL, wetR = convolve(L, impulse(seed=1)), convolve(R, impulse(seed=2))
mixL, mixR = L + 0.42 * wetL, R + 0.42 * wetR

# --- master: gentle saturation, fades, normalise ----------------------------------------
out = np.stack([mixL, mixR])[:, :N]
tt = np.arange(N) / SR
out *= np.clip(tt / 0.25, 0, 1) * np.clip((DURATION - tt) / 1.4, 0, 1) ** 1.3
out /= np.max(np.abs(out))
out = np.tanh(out * 1.35) / np.tanh(1.35)
out *= 0.89 / np.max(np.abs(out))                                  # -1 dBFS peak

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'carol.wav')
with wave.open(path, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((out.T * 32767).astype('<i2').tobytes())
print(f'wrote {path}  ({DURATION:.0f} s, "year" lands at {at(45):.2f} s, rms {20 * np.log10(np.sqrt(np.mean(out ** 2))):.1f} dBFS)')
