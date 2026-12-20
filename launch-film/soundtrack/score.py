"""One View. Original instrumental and sound design. 120 BPM, 24 bars, 48 kHz.
Run from the launch-film directory. Times are seconds, pitches are MIDI numbers.
No samples, remote calls or synthesizer plug-ins.
"""

from pathlib import Path
import numpy as np
from scipy import signal, ndimage
from scipy.io.wavfile import write

rate = 48000
length = 48 * rate
rng = np.random.default_rng(12840)
pi, sin, exp = np.pi, np.sin, np.exp
tone, low, drum, design, wet = [np.zeros((length, 2)) for _ in range(5)]


def clock(d):
    return np.arange(round(d * rate)) / rate


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def wave(m, t):
    return 2 * pi * hz(m) * t


def env(t, a, r):
    return (1 - exp(-t / a)) * np.minimum(1, np.maximum(0, (t[-1] - t) / r))


def filt(x, cut, mode="lowpass", n=2):
    return signal.sosfilt(
        signal.butter(n, cut, btype=mode, fs=rate, output="sos"), x, axis=0
    )


def air(t, lo, hi):
    a = filt(rng.normal(size=len(t)), [lo, hi], "bandpass")
    return a / (np.std(a) + 1e-8)


def put(bus, s, x, g, pan=0, send=0):
    i = round(rate * s)
    if i >= length:
        return
    q = x[: length - i, None] * g * np.sqrt(np.array([1 - pan, 1 + pan]))
    bus[i : i + len(q)] += q
    if send:
        wet[i : i + len(q)] += q * send


# Hammer against tines, pitch-dependent decay, paired detuned strings.
def key(s, m, g, pan=0, d=1.65, shimmer=1, send=0.32):
    t = clock(d)
    p = wave(m, t)
    body = (
        sin(p + (0.64 * shimmer * exp(-23 * t)) * sin(2 * p)) * 0.56
        + sin(p * 1.0019) * 0.44
    )
    body += 0.35 * sin(2.001 * p) * exp(-4 * t) + 0.18 * sin(3.008 * p) * exp(-6 * t)
    body += 0.135 * shimmer * sin(4.015 * p) * exp(-9 * t) + 0.09 * sin(
        6.038 * p
    ) * exp(-15 * t)
    body += air(t, 700, 3900) * exp(-145 * t) * 0.085
    put(tone, s, body * env(t, 0.002, 0.22 * d) * exp(-4.4 * t / d), g, pan, send)


# Wide moving strings. A quiet upper octave comes up with the filter.
def cloud(s, notes, d, g, bright=1):
    t = clock(d + 0.55)
    for j, m in enumerate(notes):
        for k in [-1, 1]:
            p = (
                wave(m + k * 0.069 + rng.normal() * 0.02, t)
                + rng.random() * 6
                + 0.13 * sin(t * 7 + j)
            )
            q = sin(p) + 0.41 * sin(2 * p) + 0.24 * sin(3 * p)
            q += (
                bright
                * (
                    0.21 * sin(4 * p)
                    + 0.14 * sin(5 * p)
                    + 0.09 * sin(7 * p)
                    + 0.06 * sin(9 * p)
                )
                * (0.5 + 0.49 * sin(2.7 * t + j))
            )
            put(
                tone,
                s,
                q * env(t, 0.25, 0.68) * (0.78 + 0.14 * sin(t * 2.7 + k + j)),
                g,
                k * 0.72,
                0.30,
            )


def bass(s, m, d, g):
    t = clock(d)
    p = wave(m, t) + 0.3 * (1 - exp(-80 * t))
    q = (
        sin(p)
        + 0.24 * sin(2 * p)
        + (0.19 + 0.25 * exp(-t * 16)) * sin(3 * p)
        + 0.1 * sin(4 * p)
    )
    put(
        low,
        s,
        np.tanh(1.47 * q) * env(t, 0.006, min(0.115, d * 0.4)) * exp(-0.79 * t),
        g,
    )


kicks = []


def kick(s, g):
    kicks.append(s)
    t = clock(0.54)
    p = 2 * pi * (45 * t + 2.94 * (1 - exp(-31 * t)) + 0.29 * (1 - exp(-580 * t)))
    q = np.tanh(1.52 * sin(p) + 0.25 * sin(2 * p)) * exp(-9.8 * t) + 0.18 * air(
        t, 1200, 6600
    ) * exp(-280 * t)
    put(drum, s, q * env(t, 0.00046, 0.05), g)


def clap(s, g):
    t = clock(0.35)
    shell = sin(2 * pi * (195 * t + 0.52 * (1 - exp(-90 * t)))) * exp(-21 * t)
    put(drum, s, shell * env(t, 0.0008, 0.06), g * 0.59)
    for k in (-1, 1):
        a = air(t, 1050, 9650)
        q = (
            exp(-19 * t)
            + 0.51 * exp(-55 * t)
            + sum(0.83 * exp(-(((t - d) / 0.002) ** 2)) for d in [0.009, 0.014, 0.026])
        )
        put(
            drum,
            s + k * 0.0015,
            a * q * env(t, 0.00075, 0.06),
            g * 0.225,
            k * 0.63,
            0.17,
        )


def hat(s, g, pan, d=0.085):
    t = clock(d)
    put(
        drum,
        s,
        air(t, 7100, 15100) * env(t, 0.0013, d / 3) * exp(-4.6 * t / d),
        g,
        pan,
        0.05,
    )


def tap(s, g, pan=0, pitch=1):
    t = clock(0.126)
    p = t * 2 * pi * pitch
    x = (
        0.52 * sin(p * 873) * exp(-82 * t)
        + 0.27 * sin(p * 2387) * exp(-102 * t)
        + 0.32 * sin(p * 347) * exp(-59 * t)
    )
    x += air(t, 1500, 7400) * 0.46 * exp(-165 * t)
    put(design, s, x * env(t, 0.00042, 0.03), g, pan, 0.13)


# Wind at the edges of the cards. The two channels have distinct trajectories.
def sweep(s, d, g, side=1, reverse=False, deep=False):
    t = clock(d)
    u = t / d
    x = 1 - u if reverse else u
    for k in [-1, 1]:
        a = air(t, 92 if deep else 180, 570 if deep else 2200)
        b = air(t, 2500, 9600)
        gain = (
            (0.1 + 0.9 * np.sin(pi * x**2) ** 2) * (x**1.5) * env(t, 0.09 * d, 0.17 * d)
        )
        put(
            design,
            s,
            (a + b * 0.19 * x) * gain * (0.99 + 0.65 * k * side * (u - 0.5) * 2),
            g * (0.71 if deep else 0.32),
            k * 0.8,
            0.35,
        )


def impact(s, g):
    t = clock(2.42)
    put(
        design,
        s,
        sin(2 * pi * (37 * t + 2 * (1 - exp(-26 * t))))
        * exp(-2.87 * t)
        * env(t, 0.003, 0.3),
        g,
    )
    for k in [-1, 1]:
        put(
            design,
            s,
            air(t, 70, 335) * exp(-4 * t) * env(t, 0.008, 0.28),
            g * 0.19,
            k * 0.64,
            0.21,
        )


# Intro, fragmented motif and accelerating mechanical card fan.
impact(0, 0.39)
cloud(0, [49, 56, 61, 64, 68], 4.7, 0.015)
for s, m, g, p in [
    (0, 73, 0.16, -0.25),
    (0.375, 76, 0.116, 0.17),
    (1, 80, 0.145, 0.22),
    (2, 78, 0.17, 0),
    (2.75, 76, 0.084, -0.37),
    (3.25, 71, 0.124, 0.23),
]:
    key(s, m, g, p, 2.4, 1.1, 0.51)
sweep(0.02, 1.17, 0.064, -1, False, True)
for j, s in enumerate([0.76, 1, 1.21, 1.38, 1.51, 1.61]):
    tap(s, 0.135, 0.58 - j * 0.15, 1 + 0.065 * j)
    sweep(s - 0.082, 0.14, 0.037, -1)
for s in (1, 2, 3):
    kick(s, 0.37)
bass(1, 30, 0.82, 0.22)
bass(2, 26, 1.3, 0.24)
sweep(3.15, 1.45, 0.108, 1, False, True)
for j in range(6):
    tap(3.85 + 0.085 * j, 0.13, 0.31 - j * 0.1, 1.42 - 0.097 * j)
sweep(4.21, 1.26, 0.105, -1)
t = clock(1.54)
put(
    design,
    3.8,
    sin(2 * pi * (54 * t + 63 * t**3)) * env(t, 1.35, 0.17),
    0.035,
    -0.1,
    0.35,
)
impact(5.5, 0.51)
sweep(5.48, 1.0, 0.092, 1, True, True)
key(5.5, 73, 0.155, 0.04, 2.25, 1.4, 0.52)
key(5.875, 76, 0.125, 0.24, 2.5, 1.2, 0.46)
key(6.5, 81, 0.136, -0.18, 2.3, 1, 0.62)
key(7.25, 80, 0.125, 0.05, 2, 0.8, 0.41)
cloud(5.5, [50, 57, 61, 64, 69], 3.9, 0.023)
bass(5.5, 26, 2.7, 0.24)
bass(8.5, 28, 0.75, 0.22)
sweep(6.7, 0.97, 0.055, 1)
sweep(8.54, 1.08, 0.085, 1)
# The three notes are the three accounts. The answer arrives an octave down.
for j in range(3):
    beat = 9.54 + 0.235 * j
    tap(beat, 0.123, 0.45 * j - 0.45, 1.13 + 0.16 * j)
    key(beat, [73, 76, 80][j], 0.128, j * 0.39 - 0.39, 1.81, 1.4, 0.51)
cloud(9.46, [49, 56, 61, 64, 69], 2.08, 0.019)
cloud(11.57, [52, 57, 61, 64, 71], 2.06, 0.02)
for beat, m in [(9.5, 30), (10, 30), (11, 30), (11.5, 33), (12, 33), (13, 28)]:
    bass(beat, m, 0.49, 0.198)
    kick(beat, 0.385)
for j in range(4):
    key(10.73 + j * 0.061, [61, 64, 68, 73][j], 0.075, 0.46, 0.54, 1.8, 0.4)
    hat(10.74 + j * 0.5, 0.035, 0.15 * (-1) ** j, 0.18)
sweep(10.98, 0.63, 0.066, -1, False, True)
key(11.52, 69, 0.136, -0.37, 1.64, 0.8, 0.42)
key(11.96, 76, 0.134, 0.37, 1.6, 1.1, 0.42)
for j in range(6):
    tap(13.4 + 0.064 * j, 0.084, j * 0.08 - 0.31, 1.55 - j * 0.091)


# 4-bar harmonic cycle. Sparse first pickup, then syncopated drum/bass variations.
changes = [
    (26, [50, 57, 61, 64, 69], [69, 73, 76, 81]),
    (28, [52, 56, 59, 66, 71], [71, 76, 78, 80]),
    (30, [49, 57, 61, 64, 68], [68, 73, 76, 81]),
    (33, [52, 57, 61, 64, 71], [69, 73, 76, 83]),
]
for bar, idx in enumerate([0, 1, 2, 3, 0, 1, 2, 2, 0, 1, 2, 3, 0, 1, 2]):
    start = 14 + 2 * bar
    root, ch, top = changes[idx]
    airbreak = bar in (9, 10, 11)
    power = 1.14 if bar in (4, 5, 6, 12, 13, 14) else 1
    cloud(start - 0.13, ch, 2.08, (0.013 if airbreak else 0.018) * power, power)
    if not airbreak:
        for i in [0, 0.5, 1, 1.5]:
            if (bar, i) in [
                (6, 1.5),
                (8, 1.5),
                (14, 1.5),
                (0, 0.5),
                (1, 1),
                (3, 1),
                (5, 1.5),
            ]:
                continue
            if (bar, i) in [(1, 0.5), (3, 0.5), (5, 1), (13, 1)]:
                kick(start + i + 0.353, 0.31)
            kick(start + i, 0.5 if i == 0 else 0.44)
        if bar not in (0, 7, 14):
            clap(start + 0.514, 0.21)
            clap(start + 1.51, 0.21 if bar % 2 == 0 else 0.233)
        for i in range(16):
            if i % 4 == 0:
                continue
            if i % 4 != 2 and (bar < 2 or bar in (7, 8)):
                continue
            hat(
                start + 0.125 * i + 0.012 * (i % 2),
                (0.054 if i % 4 == 2 else rng.uniform(0.009, 0.025)) * power,
                0.45 * sin(i * 1.66),
                0.23 if i % 4 == 2 else 0.077,
            )
        for i, d, p in [
            (0, 0.46, 0),
            (0.62, 0.27, 0),
            (0.89, 0.11, 12),
            (1, 0.42, 0),
            (1.49, 0.21, 0),
            (1.74, 0.215, 7 if bar % 2 else 12),
        ]:
            if bar in (8, 14) and i > 1:
                continue
            bass(start + i, root + p, d, 0.246 if p == 0 else 0.166)
        for j, k in enumerate(
            [0, 1, 2, 1, 3, 2, 1, 2] if bar % 2 == 0 else [0, 2, 1, 3, 2, 1, 0, 1]
        ):
            if bar in (8, 14) and j > 4:
                continue
            if bar in (0, 1, 7) and j % 2 == 1:
                continue
            at = start + 0.25 * j
            key(
                at,
                top[k] - 12,
                0.084 * power * (1 - 0.28 * (j % 2)),
                sin(j * 3.83) * 0.51,
                0.44,
                1.8,
                0.24,
            )
            if j % 2 == 0:
                key(at + 0.375, top[k] - 12, 0.033, -0.44, 0.48, 0.5, 0.26)
    else:
        bass(start, root, 1.83, 0.159)
        for j in [0, 2, 5]:
            key(start + j * 0.25, top[j % 4] - 12, 0.081, 0.21, 0.94, 0.33, 0.41)

# The upper part answers the pulse in groups of three, then opens into a long chord.
for s, m, g in [
    (10, 73, 1),
    (10.375, 76, 0.7),
    (11, 81, 0.97),
    (11.75, 78, 0.65),
    (12.5, 76, 0.8),
    (13.25, 71, 0.82),
    (14, 73, 1),
    (14.375, 76, 0.61),
    (15, 80, 0.93),
    (15.75, 76, 0.82),
    (16.5, 73, 0.94),
    (17, 71, 0.79),
    (17.75, 69, 0.7),
    (18, 81, 1),
    (18.375, 83, 0.77),
    (19, 85, 0.84),
    (20.25, 83, 0.81),
    (21, 80, 0.95),
    (21.75, 76, 0.54),
    (22, 78, 1),
    (22.75, 76, 0.6),
    (23, 73, 0.71),
    (24, 69, 0.94),
    (25, 73, 0.63),
    (25.5, 76, 0.75),
    (26, 81, 0.86),
    (27.5, 76, 0.61),
    (28.5, 71, 0.6),
    (30, 73, 0.91),
    (31, 76, 0.65),
    (32, 81, 0.93),
    (33.25, 83, 0.6),
    (34, 85, 0.96),
    (34.375, 81, 0.68),
    (35, 76, 0.84),
    (36, 80, 0.86),
    (36.75, 78, 0.6),
    (37.5, 76, 0.73),
    (38, 73, 1),
    (38.375, 76, 0.77),
    (39, 81, 0.81),
]:
    s += 4
    key(s, m, 0.112 * g, 0.17 * sin(5 * s), 1.8, 0.8, 0.38)
    key(s + 0.375, m, 0.032 * g, -0.46, 1.1, 0.4, 0.36)

# High string answer, with shifting stereo unison and breath.
for at, m, d in [
    (13.72, 76, 1.6),
    (15, 73, 1.4),
    (16.23, 71, 1.4),
    (17.65, 78, 2.4),
    (19.8, 80, 2.25),
    (21.72, 76, 1.35),
    (22.8, 73, 1.6),
    (32.6, 76, 1.35),
    (33.84, 78, 2.18),
    (35.7, 80, 1.43),
    (36.82, 83, 1.35),
    (37.9, 81, 1.74),
]:
    at += 4
    t = clock(d)
    for k in [-1, 1]:
        p = wave(m + k * 0.067, t) + 0.22 * sin(32 * t + k) * np.minimum(1, t)
        q = sum(sin(p * n) / n**1.25 for n in range(1, 9))
        put(tone, at, q * env(t, 0.31, 0.47), 0.024, k * 0.8, 0.47)
# Picture cues, from first overview to the final privacy click.
for at, d, g in [
    (10, 0.69, 0.078),
    (11.75, 0.95, 0.092),
    (14, 0.86, 0.084),
    (16, 0.67, 0.024),
    (18, 1.09, 0.109),
    (20.5, 0.62, 0.074),
    (22, 0.81, 0.062),
    (24, 0.88, 0.088),
    (28, 0.65, 0.064),
    (30, 0.81, 0.055),
    (31.64, 0.66, 0.05),
    (34, 1.09, 0.092),
    (38, 0.66, 0.046),
    (40, 1.08, 0.095),
]:
    sweep(
        at + 4 - 0.76 * d,
        d,
        g,
        -1 if at % 4 == 0 else 1,
        False,
        at in [11.75, 18, 24, 34, 40],
    )
for s in [10, 18, 24, 34]:
    impact(s + 4, 0.28)
for j in range(9):
    tap(14 + 0.061 * j, 0.072, 0.46 - j * 0.1, 1.2 + j * 0.061)
for j in range(5):
    tap(19 + j * 0.125, 0.079, -0.47 + j * 0.21, 1 + j * 0.21)
for j in range(3):
    tap(22 + j * 0.5, 0.135, 0.22, 1 + j * 0.21)
for j in range(3):
    tap(29 + j * 0.5, 0.17, j * 0.35 - 0.3, 1.14 + j * 0.13)
    key(29 + j * 0.5, [61, 64, 69][j], 0.087, 0, 0.68, 1.3)
for j in range(10):
    tap(33.81 + 0.09 * j, 0.057, rng.uniform(-0.29, 0.29), rng.uniform(1.05, 1.44))
tap(35, 0.16)
key(35.64, 76, 0.133, 0.13, 0.72, 1.4)
key(35.755, 81, 0.088, -0.18, 1.1)
tap(40.99, 0.23, 0, 0.72)
tap(41.054, 0.151, 0, 1.06)
# Resolve to A major ninth. Let the room ring out.
impact(44, 0.4)
cloud(43.89, [45, 52, 59, 61, 64, 69], 3.25, 0.019)
bass(44, 33, 2.16, 0.183)
for s, m, g in [(44, 73, 0.16), (44.375, 76, 0.16), (45, 81, 0.146)]:
    key(s, m, g * 0.82, 0.18 * sin(s * 4), 2.86, 0.8, 0.62)
    key(s, m - 12, g * 0.53, -0.25, 2.6, 0.41, 0.42)

# A stereo diffuse chamber, early wall reflections, and shared ducking.
for k in [0, 1]:
    t = clock(2.92)
    ir = air(t, 340, 7400) * env(t, 0.036, 0.2) * exp(-2.34 * t)
    ir /= np.linalg.norm(ir)
    for ms, g in [(29, 0.21), (62, 0.16), (112, 0.08)]:
        ir[int((ms + k * 7) * rate / 1000)] += g
    tone[:, k] += (
        signal.fftconvolve(wet[:, k] + 0.25 * wet[:, 1 - k], ir)[:length] * 0.78
    )
duck = np.ones(length)
for s in kicks:
    t = clock(0.33)
    i = round(s * rate)
    duck[i : i + len(t)] -= 0.68 * exp(-t * 12) * env(t, 0.0015, 0.08)
mix = drum + low * duck[:, None] + tone * (0.26 + 0.74 * duck[:, None]) + design
mix = filt(filt(mix, 30, "highpass"), 18300)
mix[-rate * 2 :] *= np.cos(np.linspace(0, pi / 2, rate * 2))[:, None] ** 1.65
# Lookahead peak control, then a soft knee on transients.
peak = ndimage.maximum_filter1d(np.max(abs(mix), axis=1), int(0.052 * rate))
ctrl = np.maximum(1, peak / 0.84)
ctrl = signal.sosfiltfilt(signal.butter(1, 36, fs=rate, output="sos"), ctrl)
mix = 0.94 * np.tanh(1.49 * mix / ctrl[:, None])
write(Path("public/one-view.wav"), rate, (32767 * mix).astype(np.int16))
