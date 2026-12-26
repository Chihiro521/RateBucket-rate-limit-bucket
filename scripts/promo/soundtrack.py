"""Spot the music, effects and short reactions against the film's frame numbers.

Reads the local 48 kHz WAV masters. Cue in/out times are in the
source files. Positions in the cut come from timing.json.
"""
import json
import math
from pathlib import Path
import subprocess
import wave
import numpy as np

HERE = Path(__file__).resolve().parent
WORK = HERE.parents[1] / "output" / "playwright" / "pv"
AUDIO = WORK / "audio"
CUES = json.loads((HERE / "timing.json").read_text("utf-8"))
RATE = 48000
FPS = CUES["fps"]
LENGTH = RATE * CUES["frames"] // FPS
assert RATE % FPS == 0


def at(key):
    return CUES[key] / FPS


def read(name):
    with wave.open(str(AUDIO / (name + ".wav")), "rb") as src:
        assert src.getframerate() == RATE and src.getsampwidth() == 2
        x = np.frombuffer(src.readframes(src.getnframes()), "<i2").astype(np.float64)
        return x.reshape((-1, src.getnchannels())) / 32768.0


def amp(db):
    return np.power(10, np.asarray(db) / 20)


def db(a):
    return 20 * np.log10(np.maximum(a, 1e-9))


def fade(x, head=0.006, tail=0.026):
    for block, n in [(x, int(head * RATE)), (x[::-1], int(tail * RATE))]:
        block[:n] *= np.sin(np.linspace(0, math.pi / 2, n))[:, None] ** 2
    return x


def write(name, mix):
    with wave.open(str(AUDIO / (name + ".wav")), "wb") as f:
        f.setparams((2, 2, RATE, len(mix), "NONE", ""))
        f.writeframes(np.rint(32766 * np.clip(mix, -1, 1)).astype("<i2").tobytes())


music, fx, palm = map(read, ("score", "fx", "palm"))
assert len(music) == LENGTH
# The winding box is very soft on the original, before the sustained
# synth entrance. Ride this separately so the opening is audible on phones.
ride = [(0, 34), (1.2, 36), (2.1, 33), (3.3, 32), (4.72, 30.5),
        (4.98, 0), (5, -1), (6, 0), (11.5, 0), (14.92, -2.3),
        (15, -2.7), (26, -3), (30, -3), (37, -3.4), (39.28, -1.5),
        (40.74, 0), (41.61, -3.5), (41.68, -6), (42.8, -4),
        (43.35, -2.6), (45.3, -2.9), (47.45, 0.4), (48.5, -1), (50, -1)]
time = np.arange(LENGTH) / RATE
gain = np.interp(time, *zip(*ride))
inserts = np.zeros_like(music)


def duck(t, hold, depth=4, lead=0.08, release=0.22):
    start, stop = max(0, round((t-lead)*RATE)), min(LENGTH, round((t+hold+release)*RATE))
    x = time[start:stop]
    k = np.interp(x, (t-lead, t, t+hold, t+hold+release), (0, 1, 1, 0))
    gain[start:stop] -= depth * (k*k*(3-2*k))


def insert(src, cue, anchor, start, end, peak, pan=0, speed=1, echo=0):
    lo, hi = round(start*RATE), round(end*RATE)
    x = src[lo:hi].mean(axis=1)
    if speed != 1:
        x = np.interp(np.arange(0, len(x), speed), np.arange(len(x)), x)
    x = x - np.mean(x)
    v = np.column_stack([x*math.sqrt(1-pan), x*math.sqrt(1+pan)])
    v *= amp(peak) / np.max(np.abs(v))
    fade(v, tail=0.19/speed if anchor == 4.147 else 0.026)
    p = round((cue - (anchor - start)/speed) * RATE)
    def lay(p, y):
        if p < LENGTH and p + len(y) > 0:
            inserts[max(p, 0):min(p+len(y), LENGTH)] += y[max(-p, 0):min(len(y), LENGTH-p)]
    lay(p, v)
    if echo:
        # Short stereo early reflections for the character and the chimes.
        for seconds, amount, side in [(0.027, 0.48, 0), (0.044, 0.35, 1),
                                      (0.071, 0.25, 1), (0.102, 0.17, 0), (0.163, 0.13, 1)]:
            delayed = v[:, ::-1].copy() * echo * amount
            delayed[:, side] *= 0.22
            lay(p + round(seconds*RATE), delayed)


sounds = {
    "tick": (0.583, 0.51, 0.84), "pop": (2.11, 2.025, 2.39),
    "paper": (4.147, 3.61, 4.39), "chime": (5.71, 5.49, 7.42),
    "shut": (7.88, 7.74, 8.32), "sweep": (10.0, 9.44, 10.54),
    "dust": (13.31, 12.94, 14.84)
}


def spot(name, t, peak, pan=0, speed=1):
    insert(fx, t, *sounds[name], peak, pan, speed,
           0.45 if name in ("chime", "dust") else 0.16)


def reaction(name, cue, onset, peak, pan):
    # Align the first audible syllable, retaining the full take at its original speed.
    src = read("reactions/" + name)
    insert(src, cue, onset, 0, len(src) / RATE, peak, pan, echo=0.21)


# Both language cuts use the same four supplied recordings.
blink, hit = at("blink"), at("hit")
reaction("05-wake-up-en", blink + 0.12, 0.055, -14.6, 0.19)
spot("dust", blink + 0.68, -21, 0.19, 1.14)
spot("sweep", at("reveal") - 0.11, -18, -0.08, 0.92)
spot("pop", at("hover") + 0.07, -12.5, -0.13, 1.16)
spot("paper", at("hover") + 0.03, -21.4, -0.21, 1.24)
for i, key in enumerate(["open", "pin", "fold", "touch", "gear", "play", "invite"]):
    t = at(key)
    spot("tick", t, [-8, -9, -10, -16, -10, -9, -9][i],
         [0.26, -0.35, 0.33, -0.08, 0.12, 0.13, -0.18][i], [1, 1.1, 0.92, 1.2, 1.06, 1.05, 1.04][i])
    duck(t, 0.10, 2.2, 0.045, 0.14)
spot("paper", at("open") + 0.19, -18, 0.15, 0.91)
spot("pop", 11.36, -16, -0.2, 1.18)
spot("pop", 12.24, -13.5, -0.2, 1.48)
spot("sweep", 14.92, -14, 0.1, 1.33)
spot("chime", at("pin") + 0.15, -12, -0.12, 1.02)
spot("sweep", at("pin") + 0.29, -17, -0.25, 1.36)
spot("shut", at("fold") + 0.195, -10.5, 0.15, 0.93)
spot("sweep", 26.19, -14, -0.12, 0.97)
spot("pop", at("touch") + 0.07, -14.5, -0.03, 1.03)

# Start the laugh as her eyes narrow, 26 frames after the touch.
laugh = at("touch") + 26 / FPS
duck(laugh, 0.52, 4.25, 0.17, 0.32)
reaction("06-shy-laugh-en", laugh, 0.055, -9.2, -0.08)

for i, frame in enumerate(CUES["portraits"]):
    spot("pop", frame/FPS, -14.4, (i-1)*0.33, [0.86, 1.08, 1.33][i])
spot("sweep", 32.84, -17, 0.06, 1.06)
spot("paper", at("gear") + 0.07, -19, 0.18, 1.28)
spot("paper", at("play") + 0.04, -18.4, 0.1, 1)
spot("chime", at("invite") + 0.075, -12.5, -0.11, 1.18)
reaction("07-expecting-highfive-en", 40.07, 0.195, -13.7, -0.07)

# One muted palm plus the lighter sound of the fingers, a few milliseconds apart.
duck(hit, 0.092, 4.8, 0.024, 0.14)
insert(palm, hit, 2.8872, 2.861, 3.008, -6.3, -0.07, 0.82, 0.12)
insert(palm, hit + 0.006, 0.5576, 0.525, 0.689, -12.3, -0.06, 0.77, 0.12)
insert(palm, hit + 0.009, 5.2087, 5.18, 5.31, -14.5, -0.03, 1.0, 0.1)
spot("dust", hit + 0.018, -16.6, 0, 1.095)
spot("chime", hit + 0.048, -14.2, 0.09, 1.20)
# Leave the first quarter-second for the hand contact and the flecks of light.
answer = hit + 15 / FPS
duck(answer, 0.88, 3.5, 0.12, 0.34)
reaction("08-highfive-success-en", answer, 0.05, -10.7, 0.04)
spot("sweep", 44.73, -16, 0.04, 0.78)

out = (music * amp(gain)[:, None] + inserts) * amp(0.75)
# Keep headroom for AAC reconstruction.
ceiling = amp(-1.65)
knee = amp(-3.6)
z = np.maximum(0, np.abs(out) - knee)
out = np.sign(out) * (np.minimum(np.abs(out), knee) + (ceiling-knee)*np.tanh(z/(ceiling-knee)))
write("mix", fade(out, 0.012, 0.17))
result = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(AUDIO / "mix.wav"),
                         "-af", "ebur128=peak=true", "-f", "null", "-"], stderr=subprocess.PIPE, check=True)
print(result.stderr.decode("utf-8", "replace").split("Summary:")[-1])
