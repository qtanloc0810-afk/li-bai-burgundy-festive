#!/usr/bin/env python3
"""Original score for the golden-hour pour reel ("Liquid Gold").

Fully synthesized (no samples, no third-party music), so it is royalty-free.

90 BPM, 4/4, key of D major. Bar lines are placed on the picture cues:
  0.000  pickup (1.5 beats): pad + rising harp-like notes
  1.000  bar 1  Dmaj9    - pour starts, celesta arpeggio begins to flow
  3.667  bar 2  Bm9      - stream in full flow
  6.333  bar 3  Gmaj9#11 -> A sus (beat 3) - pour ends, riser builds
  9.000  bar 4  Dmaj9    - logo reveal: warm sub bloom + bell chord + sparkle cascade
 13.000  end (ring-out tail)

Usage: python3 make_music.py out.wav [--seed N]
"""
import argparse
import wave

import numpy as np

SR = 48000
BPM = 90.0
BEAT = 60.0 / BPM            # 0.6667 s
BAR = 4 * BEAT               # 2.6667 s
T0 = 1.0                     # downbeat of bar 1 (pour starts)
HIT = T0 + 3 * BAR           # 9.0 s  logo reveal
DUR = 13.0


def bar(n, beat=0.0):
    """Time of bar n (1-based), beat offset in beats."""
    return T0 + (n - 1) * BAR + beat * BEAT


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)


N = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def note(name):
    """'F#5' -> midi"""
    p, o = name[:-1], int(name[-1])
    return 12 * (o + 1) + N[p]


rng = None


def buf():
    return np.zeros((2, int(SR * (DUR + 0.5))), dtype=np.float64)


def add(dst, sig, t, pan=0.0, gain=1.0):
    """Mix mono or stereo signal into dst at time t with equal-power pan."""
    i = int(round(t * SR))
    if i < 0:
        sig = sig[..., -i:]
        i = 0
    if sig.ndim == 1:
        a = (pan + 1) * np.pi / 4
        sig = np.vstack([np.cos(a) * sig, np.sin(a) * sig])
    n = min(sig.shape[1], dst.shape[1] - i)
    if n > 0:
        dst[:, i:i + n] += gain * sig[:, :n]


def fft_filter(x, lo=None, hi=None, order=2):
    """Zero-phase smooth band filter on a whole signal (mono or stereo)."""
    n = x.shape[-1]
    nfft = 1 << (n - 1).bit_length()
    X = np.fft.rfft(x, nfft)
    f = np.fft.rfftfreq(nfft, 1 / SR)
    H = np.ones_like(f)
    if hi:
        H *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    if lo:
        H *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    return np.fft.irfft(X * H, nfft)[..., :n]


# ---------------------------------------------------------------- instruments

def tail(s, frac=0.4):
    """Raised-cosine fade over the last part of a note so buffers never end in a click."""
    n = int(s.shape[-1] * frac)
    s[..., -n:] *= 0.5 * (1 + np.cos(np.linspace(0, np.pi, n)))
    return s


def celesta(freq, dur=3.5, vel=1.0):
    """Celesta / music-box: hammered metal bar, slightly inharmonic partials."""
    t = np.arange(int(dur * SR)) / SR
    parts = [(1.0, 1.0, 1.6), (2.0, 0.35, 0.7), (3.0, 0.12, 0.35), (4.07, 0.10, 0.22), (5.9, 0.04, 0.12)]
    s = np.zeros_like(t)
    for r, a, d in parts:
        f = freq * r
        if f > SR * 0.45:
            continue
        s += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi)) * np.exp(-t / d)
    click = rng.standard_normal(len(t)) * np.exp(-t / 0.003) * 0.05
    s += fft_filter(click, lo=3000)
    atk = np.minimum(1, t / 0.002)
    return tail(vel * s * atk)


def bell(freq, dur=6.0, vel=1.0, bright=1.0):
    """Tuned glass/bell: hum, prime, minor third, fifth, nominal + upper partials."""
    t = np.arange(int(dur * SR)) / SR
    parts = [(0.5, 0.35, 4.0), (1.0, 1.0, 3.2), (1.19, 0.25, 2.0), (1.5, 0.3, 2.2),
             (2.0, 0.45, 1.8), (2.51, 0.12 * bright, 0.9), (3.01, 0.15 * bright, 0.8),
             (4.17, 0.06 * bright, 0.4)]
    s = np.zeros_like(t)
    for r, a, d in parts:
        f = freq * r
        if f > SR * 0.45:
            continue
        beat = 1 + 0.002 * np.sin(2 * np.pi * rng.uniform(0.3, 1.2) * t)  # gentle shimmer
        s += a * np.sin(2 * np.pi * f * t * beat + rng.uniform(0, 2 * np.pi)) * np.exp(-t / d)
    atk = np.minimum(1, t / 0.004)
    return tail(vel * s * atk)


def harp(freq, dur=3.0, vel=1.0):
    """Plucked string (soft, round)."""
    t = np.arange(int(dur * SR)) / SR
    s = np.zeros_like(t)
    for h in range(1, 12):
        f = freq * h * (1 + 0.0004 * h * h)
        if f > SR * 0.45:
            break
        s += (1.0 / h ** 1.6) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t * (0.9 + 0.55 * h))
    atk = np.minimum(1, t / 0.003)
    return tail(vel * s * atk)


def pad_chord(midis, t_on, t_off, fade_in=0.8, fade_out=1.2, cutoff=1800.0, gain=1.0):
    """Warm analog-style pad: detuned band-limited saws, soft low-pass, stereo spread."""
    n0, n1 = int(t_on * SR), int((t_off + fade_out) * SR)
    t = np.arange(n1 - n0) / SR
    out = np.zeros((2, len(t)))
    for k, m in enumerate(midis):
        f0 = mtof(m)
        for v, det in enumerate((-7, 0, 7)):
            f = f0 * 2 ** (det / 1200)
            vib = 1 + 0.0015 * np.sin(2 * np.pi * (0.13 + 0.05 * v + 0.03 * k) * t + rng.uniform(0, 6.28))
            phase = 2 * np.pi * f * np.cumsum(vib) / SR
            s = np.zeros_like(t)
            h = 1
            while f * h < min(cutoff * 3, SR * 0.45):
                w = (1.0 / h) / np.sqrt(1 + (f * h / cutoff) ** 4)
                s += w * np.sin(h * phase + rng.uniform(0, 6.28))
                h += 1
            pan = (v - 1) * 0.6 + rng.uniform(-0.15, 0.15)
            a = (pan + 1) * np.pi / 4
            out[0] += np.cos(a) * s
            out[1] += np.sin(a) * s
    env = np.minimum(1, t / fade_in)
    rel = np.clip(1 - (t - (t_off - t_on)) / fade_out, 0, 1)
    env = env * rel
    env = env ** 1.5
    return gain * out * env / (3 * len(midis)), t_on


def sub(freq, dur, vel=1.0, drop=0.0):
    t = np.arange(int(dur * SR)) / SR
    f = freq * (1 + drop * np.exp(-t / 0.08))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) + 0.15 * np.sin(2 * ph)
    env = np.minimum(1, t / 0.01) * np.exp(-t / (dur * 0.35))
    return tail(vel * s * env)


def sparkle(dst, t, count, spread, lo=3500, hi=9000, vel=0.08, seed_shift=0.0):
    """Fairy-dust: tiny high glass pings scattered over [t, t+spread]."""
    for _ in range(count):
        tt = t + rng.uniform(0, spread)
        f = rng.uniform(lo, hi)
        d = rng.uniform(0.05, 0.25)
        n = np.arange(int(d * 4 * SR)) / SR
        s = np.sin(2 * np.pi * f * n) * np.exp(-n / d) * np.minimum(1, n / 0.001)
        s += 0.3 * np.sin(2 * np.pi * f * 2.76 * n) * np.exp(-n / (d * 0.4)) if f * 2.76 < SR * 0.45 else 0
        add(dst, s, tt, pan=rng.uniform(-0.9, 0.9), gain=vel * rng.uniform(0.3, 1.0))


def riser(t0, t1):
    """Filtered-noise swell whose band sweeps up into the hit (STFT-based)."""
    n = int((t1 - t0) * SR)
    x = rng.standard_normal((2, n))
    win, hop = 2048, 512
    w = np.hanning(win)
    out = np.zeros((2, n + win))
    f = np.fft.rfftfreq(win, 1 / SR)
    for i in range(0, n - win, hop):
        p = i / n
        fc = 300 * (6500 / 300) ** (p ** 1.6)
        bw = fc * 0.9
        H = np.exp(-0.5 * ((f - fc) / bw) ** 2)
        for c in range(2):
            seg = np.fft.irfft(np.fft.rfft(x[c, i:i + win] * w) * H)
            out[c, i:i + win] += seg * w
    out = out[:, :n]
    p = np.arange(n) / n
    env = p ** 2.6 * (1 - np.exp(-(1 - p) * 60))   # swells, then snaps off just before the hit
    out *= env
    return out / (np.abs(out).max() + 1e-9)


def reverb_ir(seconds=3.6, predelay=0.025):
    """Stereo plate-ish IR with frequency-dependent decay (highs die first)."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for c in range(2):
        noise = rng.standard_normal(n)
        lowb = fft_filter(noise, hi=900)
        midb = fft_filter(noise, lo=900, hi=4500)
        hib = fft_filter(noise, lo=4500)
        ir[c] = lowb * np.exp(-t / 1.05) + midb * np.exp(-t / 0.75) + 0.7 * hib * np.exp(-t / 0.35)
    ir *= np.minimum(1, t / 0.012)
    pd = int(predelay * SR)
    ir = np.concatenate([np.zeros((2, pd)), ir], axis=1)
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


def convolve(x, ir):
    n = x.shape[1] + ir.shape[1] - 1
    nfft = 1 << (n - 1).bit_length()
    X = np.fft.rfft(x, nfft)
    H = np.fft.rfft(ir, nfft)
    return np.fft.irfft(X * H, nfft)[:, :x.shape[1]]


# ---------------------------------------------------------------- score

def compose(seed=23):
    global rng
    rng = np.random.default_rng(seed)

    dry = buf()      # direct signal
    send = buf()     # goes to reverb (wet only)
    low = buf()      # sub / bass, kept dry

    # ---- pads (chord changes on the picture cues)
    chords = [
        (["D3", "A3", "F#4", "C#5", "E5"], 0.0, bar(2) + 0.15, 1.4, 0.0),            # Dmaj9 (fades in from 0)
        (["B2", "F#3", "D4", "A4", "C#5"], bar(2) - 0.1, bar(3) + 0.15, 0.35, 0.0),  # Bm9
        (["G2", "D3", "B3", "F#4", "C#5"], bar(3) - 0.1, bar(3, 2) + 0.1, 0.3, 0.0),  # Gmaj9#11
        (["A2", "E3", "G3", "B3", "D4", "E4"], bar(3, 2) - 0.1, HIT + 0.05, 0.3, 0.0),  # A9sus
        (["D3", "A3", "E4", "F#4", "A4", "C#5"], HIT - 0.02, DUR - 1.6, 0.05, 0.0),   # Dmaj9 bloom
    ]
    for names, on, off, fin, _ in chords:
        sig, t_on = pad_chord([note(x) for x in names], on, off, fade_in=fin, fade_out=1.4,
                              cutoff=1000 if on < HIT - 1 else 1700, gain=0.55)
        # pad swells with the story: quiet intro, fuller in the transition
        g = 0.16 if on < bar(3) - 0.5 else 0.22
        add(dry, sig, t_on, gain=g)
        add(send, sig, t_on, gain=g * 0.7)

    # ---- bass (soft sine roots on the downbeats)
    for root, t, d in [("D2", bar(1), BAR + 0.3), ("B1", bar(2), BAR + 0.3),
                       ("G1", bar(3), 2 * BEAT + 0.2), ("A1", bar(3, 2), 2 * BEAT + 0.1)]:
        add(low, sub(mtof(note(root)), d + 1.0, vel=0.07), t)

    # ---- pickup: three rising harp notes into the pour
    for i, nm in enumerate(["A4", "D5", "E5"]):
        add(dry, harp(mtof(note(nm)), vel=0.32), bar(1, -1.5 + 0.5 * i), pan=-0.3 + 0.3 * i)
        add(send, harp(mtof(note(nm)), vel=0.25), bar(1, -1.5 + 0.5 * i))
    add(dry, celesta(mtof(note("A6")), vel=0.12), 0.05, pan=0.4)
    add(send, celesta(mtof(note("A6")), vel=0.2), 0.05)

    # ---- flowing celesta arpeggio = the pour (8th notes, slight humanize)
    arps = {
        1: ["D5", "A5", "E6", "F#6", "C#6", "A5", "E6", "F#5"],
        2: ["B4", "F#5", "C#6", "D6", "A5", "F#5", "C#6", "D5"],
        3: ["G4", "D5", "F#5", "C#6", "E5", "A5", "B5", "D6"],
    }
    for b, seq in arps.items():
        for i, nm in enumerate(seq):
            t = bar(b, 0.5 * i) + rng.normal(0, 0.006)
            vel = (0.30 if i % 2 == 0 else 0.22) * (1.0 if i else 1.25)
            if b == 3 and i >= 4:
                vel *= 0.8
            pan = np.sin(i * 1.3 + b) * 0.55
            sig = celesta(mtof(note(nm)), vel=vel)
            add(dry, sig, t, pan=pan)
            add(send, sig, t, pan=-pan, gain=0.9)

    # ---- top-line bell melody (one note per half bar)
    mel = [(bar(1), "F#6", 0.20), (bar(1, 2.5), "E6", 0.12), (bar(2), "D6", 0.18),
           (bar(2, 2.5), "C#6", 0.12), (bar(3), "B5", 0.16), (bar(3, 2), "A5", 0.14)]
    for t, nm, v in mel:
        sig = bell(mtof(note(nm)), dur=6.0, vel=v, bright=0.6)
        add(dry, sig, t, pan=0.15)
        add(send, sig, t, gain=1.2)

    # ---- glass sparkle following the liquid
    sparkle(send, bar(1) + 0.15, 16, BAR * 2 - 0.3, vel=0.07)
    sparkle(dry, bar(1) + 0.15, 10, BAR * 2 - 0.3, vel=0.035)
    sparkle(send, bar(3), 12, BAR - 0.4, lo=5000, hi=11000, vel=0.07)

    # ---- transition: noise riser + reversed bell into the hit
    r = riser(bar(3, 1), HIT - 0.01)
    add(dry, r, bar(3, 1), gain=0.10)
    add(send, r, bar(3, 1), gain=0.18)
    rev = sum(bell(mtof(note(n)), dur=2.0, vel=0.3) for n in ["D5", "A5", "F#6"])
    rev = rev[::-1]
    add(send, rev, HIT - len(rev) / SR, gain=0.9)
    add(dry, rev, HIT - len(rev) / SR, gain=0.25)

    # ---- the reveal: sub bloom, bell chord, harp roll, sparkle cascade
    add(low, sub(mtof(note("D1")) * 2.0, 2.5, vel=0.30, drop=0.8), HIT)
    add(low, sub(mtof(note("D2")) * 2.0, 3.0, vel=0.08), HIT)
    for nm, v, pan in [("D4", 0.35, 0.0), ("A4", 0.28, -0.35), ("F#5", 0.26, 0.35),
                       ("C#6", 0.16, -0.5), ("E6", 0.14, 0.55)]:
        sig = bell(mtof(note(nm)), dur=5.5, vel=v)
        add(dry, sig, HIT, pan=pan)
        add(send, sig, HIT, pan=-pan, gain=1.1)
    for i, nm in enumerate(["D4", "A4", "D5", "F#5", "A5", "C#6", "E6", "F#6", "A6"]):   # quick upward roll
        sig = harp(mtof(note(nm)), vel=0.22)
        add(dry, sig, HIT + 0.035 * i, pan=-0.6 + 0.15 * i)
        add(send, sig, HIT + 0.035 * i)
    # descending celesta cascade over the logo shimmer (~1.0 s after hit)
    casc = ["A6", "F#6", "E6", "D6", "C#6", "A5", "F#5", "E5", "D5"]
    for i, nm in enumerate(casc):
        sig = celesta(mtof(note(nm)), vel=0.16 * (1 - 0.06 * i))
        t = HIT + 1.0 + i * BEAT / 4
        add(dry, sig, t, pan=0.6 - 0.15 * i)
        add(send, sig, t, gain=1.0)
    sparkle(send, HIT, 40, 1.4, vel=0.09)
    sparkle(dry, HIT, 24, 1.6, vel=0.05)
    sparkle(send, HIT + 1.4, 18, 2.2, lo=4000, hi=10000, vel=0.04)
    # final soft music-box note
    add(dry, celesta(mtof(note("D6")), vel=0.14), HIT + 2.67, pan=0.2)
    add(send, celesta(mtof(note("D6")), vel=0.2), HIT + 2.67)

    # ---- mix
    wet = convolve(send, reverb_ir())
    wet = fft_filter(wet, lo=180)
    low = fft_filter(low, hi=220)
    mix = 0.85 * dry + 0.75 * wet + low
    mix = fft_filter(mix, lo=28)

    # final fade (picture fades out in the last 0.6 s)
    n = mix.shape[1]
    t = np.arange(n) / SR
    fade = np.clip((DUR - t) / 1.2, 0, 1) ** 1.5
    mix *= fade
    mix = mix[:, :int(DUR * SR)]

    # gentle bus glue + soft clip
    mix /= np.abs(mix).max()
    mix = np.tanh(1.1 * mix) / np.tanh(1.1)
    mix *= 10 ** (-1.5 / 20)
    return mix


def write_wav(path, x):
    x = np.clip(x, -1, 1)
    pcm = (x.T * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--seed", type=int, default=23)
    a = ap.parse_args()
    write_wav(a.out, compose(a.seed))
    print("wrote", a.out)
