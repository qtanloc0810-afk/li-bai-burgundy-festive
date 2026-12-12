"""Quiet wood-on-glass tick for the lid release.  python3 tick_audio.py OUT.wav [t_tick] [dur]"""
import sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile

SR = 48000
out = sys.argv[1]
T = float(sys.argv[2]) if len(sys.argv) > 2 else 1.66
DUR = float(sys.argv[3]) if len(sys.argv) > 3 else 8.0
rng = np.random.default_rng(7)

n = int(0.6 * SR)
t = np.arange(n) / SR
# glass: a few inharmonic rim modes, lightly struck and damped by the wood
modes = [(1840, 1.00, 0.16), (3160, 0.55, 0.11), (4870, 0.32, 0.07), (6950, 0.18, 0.045), (9120, 0.08, 0.03)]
glass = np.zeros(n)
for f, a, tau in modes:
    f = f * (1 + rng.normal(0, 0.002))
    beat = 1 + 0.08 * np.sin(2 * np.pi * rng.uniform(3, 7) * t)   # slight mode splitting
    glass += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi)) * beat
glass *= 1 - np.exp(-t / 0.0004)
# wood: short band-passed noise click + a soft low knock
click = rng.normal(size=n) * np.exp(-t / 0.0025)
click = sosfilt(butter(2, [900, 5200], 'bandpass', fs=SR, output='sos'), click)
knock = np.sin(2 * np.pi * 235 * t) * np.exp(-t / 0.022) * (1 - np.exp(-t / 0.001))
dry = 0.55 * glass / np.abs(glass).max() + 0.7 * click / np.abs(click).max() + 0.35 * knock
# small room: decaying noise impulse response, slightly different per channel
L = int(0.45 * SR)
tt = np.arange(L) / SR
ir = []
for ch in range(2):
    r = rng.normal(size=L) * np.exp(-tt * 6.9 / 0.38)
    r = sosfilt(butter(1, 6000, 'lowpass', fs=SR, output='sos'), r)
    r[: int(0.006 * SR)] = 0           # pre-delay
    ir.append(r / np.sqrt((r ** 2).sum()))
wet = [fftconvolve(dry, ir[ch])[:n] for ch in range(2)]
st = np.stack([dry * 0.92 + wet[0] * 0.20, dry * 1.0 + wet[1] * 0.20], 1)   # lid lifts towards camera-left
track = np.zeros((int(DUR * SR), 2))
i0 = int(T * SR)
m = min(n, len(track) - i0)
track[i0:i0 + m] = st[:m]
peak_db = -18.0
track *= 10 ** (peak_db / 20) / np.abs(track).max()
fade = int(0.02 * SR)
track[-fade:] *= np.linspace(1, 0, fade)[:, None]
wavfile.write(out, SR, (track * 32767).astype(np.int16))
print('peak dBFS', 20 * np.log10(np.abs(track).max()), 'samples', len(track))
