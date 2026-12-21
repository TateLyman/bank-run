#!/usr/bin/env python3
"""Rebuild every sound in web/public/sound from the original recordings.

    python3 tools/cut_sounds.py [--raw DIR] [name ...]

Downloads what is missing into --raw (never into the repo), cuts, layers and
levels it, writes the MP3s, web/src/sounds.json, and DIR/trims.json with the
trim points actually used. With names, only sounds whose name starts with one
of them are rebuilt. Needs ffmpeg, numpy and scipy. Nothing here generates
sound: every sample comes from a recording listed in SOURCES.
"""
import argparse
import json
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "web/public/sound"
MANIFEST = REPO / "web/src/sounds.json"

# key: (Internet Archive item, path inside the item). Every item page
# states CC0 1.0; the 1921 record is also public domain in the US by age.
TDC = "Designers-Choice-Collection-"
SOURCES = {
    # birds and animals
    "peacock": ("SSE_Library_BIRDS", "TROPICAL/BIRDTrop_Peacock calls_CS_USC.wav"),
    "raven": ("SSE_Library_BIRDS", "MISC/BIRDMisc_Raven scolding_CS_USC.wav"),
    "cockatoo": ("SSE_Library_BIRDS", "TROPICAL/BIRDTrop_Cockatoo screeches_CS_USC.wav"),
    "macaw": ("SSE_Library_BIRDS", "TROPICAL/BIRDTrop_McCaw parrot screams_CS_USC.wav"),
    "parrots": ("Red_Library_Animals_Birds", "R01-25-Squawking Gulls or Parrots.wav"),
    "ducks": ("Red_Library_Animals_Birds", "R30-32-Ducks Quack on Pond.wav"),
    "hens-shriek": ("Red_Library_Animals_Birds", "R01-57-Chickens Clucking and Shrieking.wav"),
    "hens-house": ("Red_Library_Animals_Birds", "R01-60-Agitated Chickens in Hen House.wav"),
    "hens-excited": ("Red_Library_Animals_Birds", "R01-09-Chickens Agitated and Excited.wav"),
    "hens-cluck": ("Red_Library_Animals_Birds", "R05-05-Chickens Clucking.wav"),
    "cats": ("GOLD_TAPE_12_Animals", "G12-36-Cat Meows.wav"),
    # crowds
    "crowd-calm": ("SSE_Library_CROWDS", "QUIET/CRWDQuiet_Courtroom pre trial murmuring_CS_USC.wav"),
    "crowd-worried": ("SSE_Library_CROWDS", "WALLA/CRWDWalla_Excited unhappy crowd walla_CS_USC.wav"),
    "crowd-panic": ("SSE_Library_CROWDS", "PANIC/CRWDPanic_Medium distance panic crowd screams as it_CS_USC.wav"),
    "murmur": ("GOLD_TAPE_28_29_30_Crowds", "G28-10-Indoor Crowd Murmur - Constant.wav"),
    # doors and wood
    "door-metal": ("Red_Library_Doors", "R09-01-Metal Door Slam.wav"),
    "door-castle": ("Red_Library_Doors", "R26-04-Castle Door or Gate.wav"),
    "knocks": ("Red_Library_Doors", "R09-39-Persistent Knocks.wav"),
    "door-creak": ("SSE_Library_DOORS", "WOOD/DOORWood_Large wooden door opens with extreme creak;_CHS_USC.wav"),
    "ram-castle": ("SSE_Library_WOOD", "IMPACT/WOODImpt_Battering ram hits castle door; big wooden_CS_USC.wav"),
    "metal-stone": ("SSE_Library_METAL", "CRASH & DEBRIS/METLCrsh_Heavy metal objets crashing on stone floor;_CS_USC.wav"),
    "door-wood": ("GOLD_TAPE_31_Doors", "G31-05-Wooden Door Slam.wav"),
    "thumps": ("Red_Library_Impacts", "R28-55-Thumps on Large Hollow Wooden Surface.wav"),
    "table": ("Red_Library_Foley_Props_2", "R19-09-Putting Objects onto Wooden Table.wav"),
    "padded": ("Red_Library_Fights", "R15-20-Padded Hits.wav"),
    "slaps": ("Red_Library_Fights", "R15-17-Series of Slaps.wav"),
    # clock, paper, coins
    "clock": ("Red_Library_Machines_2", "R20-16-Mechanical Clock Tick-Tocks.wav"),
    "newspaper": ("Red_Library_Foley_Props_1", "R15-04-Newspaper Being Opened.wav"),
    "paper-sheet": ("Red_Library_Foley_Props_2", "R19-10-Sheet of Paper Movement and Crumple.wav"),
    "coins-old": ("Red_Library_Foley_Props_1", "R15-81-Metal Clanking Coins.wav"),
    "treasure": ("Red_Library_Foley_Props_5", "R27-31-Bag of Treasure Moves or Spills.wav"),
    # close modern layers
    "gavel": (TDC + "Objects", "OBJECTS/MISC/OBJMisc-Blue Snowball Microphone, CU_Gavel, Hits, Auction, Judge, Courtroom_Nicholas Judy_TDC.wav"),
    "stapler": (TDC + "Objects", "OBJECTS/OFFICE/OBJOffc-Blue Snowball Microphone, CU_Stapler, On Paper, No Staple_Nicholas Judy_TDC.wav"),
    "comic-drop": (TDC + "Objects", "OBJECTS/BOOK/OBJBook-Blue Snowball Microphone_Comic Book, Drop to Floor_Nicholas Judy_TDC.wav"),
    "bell": (TDC + "Bells", "BELLS/HANDBELL/BELLHand-Blue Snowball Microphone, CU_Ding_Nicholas Judy_TDC.wav"),
    "door-hall": (TDC + "Doors", "DOORS/WOOD/DOORWood-Samsung Galaxy Smartphone, CU_Close, Reverberant_Nicholas Judy_TDC.wav"),
    "glove": (TDC + "Cloth", "CLOTH/IMPACT/CLOTHImpt-Blue Snowball Microphone, CU_Glove Slap_Nicholas Judy_TDC.wav"),
    **{f"page-{n}": (TDC + "Objects", f"OBJECTS/BOOK/OBJBook-Blue Snowball Microphone_Book, Page, Turn {n:02}_Nicholas Judy_TDC.wav") for n in (1, 4, 5, 6)},
    **{f"quarter-{n}": (TDC + "Objects", f"OBJECTS/COIN/OBJCoin-Samsung Galaxy Smartphone, CU_Quarter, Drop, Spin {n:02}_Nicholas Judy_TDC.wav") for n in range(1, 12)},
    **{f"penny-{n}": (TDC + "Objects", f"OBJECTS/COIN/OBJCoin-Samsung Galaxy Smartphone, CU_Penny, Drop, Spin {n:02}_Nicholas Judy_TDC.wav") for n in range(1, 10)},
    **{f"dime-{n}": (TDC + "Objects", f"OBJECTS/COIN/OBJCoin-Samsung Galaxy Smartphone_Dime, Drop, Spin {n:02}_Nicholas Judy_TDC.wav") for n in range(1, 11)},
    **{f"nickel-{n}": (TDC + "Objects", f"OBJECTS/COIN/OBJCoin-Samsung Galaxy Smartphone, CU_Nickel, Drop, Spin {n:02}_Nicholas Judy_TDC.wav") for n in range(1, 5)},
    # music
    "carolina": ("JV-230-1921-QmXkoUs7tLhNTWr8orLGymit2Ht6Y3Jf677hsrgvNEoEVM.mp3", "JV-230-1921-QmXkoUs7tLhNTWr8orLGymit2Ht6Y3Jf677hsrgvNEoEVM.mp3"),
}

RAW = Path(tempfile.gettempdir()) / "bank-run-raw-sounds"
ONLY: list[str] = []
_cache: dict[str, np.ndarray] = {}
_used: list[dict] = []  # trims taken for the clip being built

db = lambda x: 20 * np.log10(np.maximum(np.abs(x), 1e-9))
amp = lambda d: 10 ** (d / 20)


# ---- reading ---------------------------------------------------------------

def source(key: str) -> np.ndarray:
    """The whole recording as mono floats at 44.1 kHz, downloaded once."""
    if key not in _cache:
        item, path = SOURCES[key]
        f = RAW / f"{item}__{path.split('/')[-1]}"
        if not f.exists():
            url = f"https://archive.org/download/{item}/{urllib.parse.quote(path)}"
            print("fetching", url)
            subprocess.run(["curl", "-fsSL", "--retry", "3", "-o", str(f), url], check=True)
        pcm = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(f), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
            capture_output=True, check=True).stdout
        _cache[key] = np.frombuffer(pcm, np.float32).astype(float)
    return _cache[key]


def level(x, ms=2.0):
    """Short-window RMS, same length as x."""
    w = max(1, int(ms / 1000 * SR))
    return np.sqrt(np.maximum(signal.fftconvolve(x * x, np.ones(w) / w, "same"), 0))


def snap(x, drop=22.0):
    """Index where the sound starts: first point within `drop` dB of its peak."""
    e = level(x)
    return int(max(0, np.argmax(e > e.max() * amp(-drop)) - 0.002 * SR))


def filt(x, hp=None, lp=None, order=2):
    if hp:
        x = signal.sosfilt(signal.butter(order, hp, "hp", fs=SR, output="sos"), x)
    if lp:
        x = signal.sosfilt(signal.butter(order, lp, "lp", fs=SR, output="sos"), x)
    return x


def fade(x, inn=0.001, out=0.03):
    x = x.copy()
    a, b = min(len(x), int(inn * SR)), min(len(x), int(out * SR))
    if a:
        x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b:
        x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


def cut(key, start, end, hp=None, lp=None, order=2, gain=0.0, out=0.03, drop=22.0, find=True, inn=0.001):
    """A trimmed, filtered piece of a source, normalised to 0 dB peak + gain."""
    pad = 0.05  # let the filters settle before the cut
    a = max(0, start - pad)
    x = filt(source(key)[int(a * SR):int(end * SR)], hp, lp, order)[int((start - a) * SR):]
    s = snap(x, drop) if find else 0
    _used.append({"source": key, "from": round(start + s / SR, 3), "to": round(end, 3)})
    x = fade(x[s:], inn, out)
    return x / np.abs(x).max() * amp(gain)


def source_part(key, start, end, hp):
    return filt(source(key)[int(start * SR):int(end * SR)], hp)


def mix(*layers):
    """layers: (offset seconds, samples)"""
    n = max(int(o * SR) + len(x) for o, x in layers)
    y = np.zeros(n)
    for o, x in layers:
        i = int(o * SR)
        y[i:i + len(x)] += x
    return y


def squash(x, drive_db):
    """Lift the quiet part of a sound under a soft ceiling, no gating."""
    y = x / np.abs(x).max() * amp(drive_db)
    return np.tanh(y) / np.tanh(amp(drive_db))


# ---- measuring and writing -------------------------------------------------

def lufs(x):
    """Integrated loudness (ITU-R BS.1770), ungated below 0.4 s."""
    b1, a1 = [1.53084, -2.65098, 1.16907], [1.0, -1.66364, 0.71260]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.98917, 0.98920]
    y = signal.lfilter(b2, a2, signal.lfilter(b1, a1, x))
    w, h = int(0.4 * SR), int(0.1 * SR)
    if len(y) <= w:
        return -0.691 + 10 * np.log10(np.mean(y * y) + 1e-12)
    p = np.array([np.mean(y[i:i + w] ** 2) for i in range(0, len(y) - w, h)])
    l = -0.691 + 10 * np.log10(p + 1e-12)
    l = l[l > -70] if (l > -70).any() else l
    r = -0.691 + 10 * np.log10(np.mean(10 ** ((l + 0.691) / 10))) - 10
    l = l[l > r]
    return -0.691 + 10 * np.log10(np.mean(10 ** ((l + 0.691) / 10)))


def write(name, x, kbps):
    OUT.mkdir(parents=True, exist_ok=True)
    f = OUT / f"{name}.mp3"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
         "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-map_metadata", "-1", "-id3v2_version", "0", str(f)],
        input=x.astype(np.float32).tobytes(), check=True)
    return f.name


def one_shot(name, x, peak=-3.0, kbps=112, lufs_to=None):
    """Level and write one clip. Encoding overshoots a little, hence the check."""
    x = x / np.abs(x).max() * amp(peak)
    if lufs_to is not None:
        x *= min(amp(lufs_to - lufs(x)), amp(peak) / np.abs(x).max())
    f = write(name, x, kbps)
    trims[name] = {"length": round(len(x) / SR, 3), "peak": round(float(db(np.abs(x).max())), 1),
                   "lufs": round(float(lufs(x)), 1), "parts": list(_used)}
    _used.clear()
    return f


trims: dict[str, dict] = {}
manifest: dict[str, dict] = {"voices": {}, "shots": {}, "loops": {}}
builders = []


def builds(*names):
    def wrap(fn):
        builders.append((names, fn))
        return fn
    return wrap


def shot(name, files, gain=1.0):
    manifest["shots"][name] = {"files": files, "gain": gain}


# ---- voices ----------------------------------------------------------------

# who: (high-pass, {word: [take, ...]}); a take is a list of calls, each
# (source, start, end, seconds after the first call, dB). "It's safe!" is two
# beats, "Run!" one. Chosen by measured pitch, loudness and length only: SAFE
# short and level, RUN loud and high or rising, TRAPPED quiet or falling.
VOICES = {
    "hoopoe": (250, {
        "safe": [
            [("peacock", 2.74, 3.02, 0, 0), ("peacock", 6.82, 7.15, 0.36, -1)],
            [("peacock", 6.82, 7.15, 0, -1), ("peacock", 12.15, 12.44, 0.38, 0)],
            [("peacock", 12.15, 12.44, 0, 0), ("peacock", 2.74, 3.02, 0.37, -1)],
        ],
        "run": [
            [("peacock", 4.25, 4.85, 0, 0)],
            [("peacock", 9.20, 9.98, 0, 0)],
            [("peacock", 1.29, 1.85, 0, 0)],
            [("peacock", 5.46, 6.03, 0, 0)],
        ],
        "trapped": [
            [("peacock", 11.40, 11.86, 0, 0)],
            [("peacock", 6.12, 6.66, 0, 0)],
            [("peacock", 12.15, 12.44, 0, 0), ("peacock", 11.55, 11.86, 0.44, -4)],
        ],
    }),
    "crow": (250, {
        "safe": [
            [("raven", 25.03, 25.30, 0, 0), ("raven", 25.45, 25.70, 0.41, 0)],
            [("raven", 17.04, 17.25, 0, 0), ("raven", 17.48, 17.72, 0.42, -1)],
            [("raven", 41.08, 41.35, 0, 0), ("raven", 41.58, 41.85, 0.40, -1)],
            [("raven", 16.53, 16.80, 0, 0), ("raven", 18.00, 18.28, 0.38, 0)],
        ],
        "run": [
            [("raven", 37.64, 37.96, 0, 0)],
            [("raven", 39.26, 39.72, 0, 0)],
            [("raven", 8.06, 8.44, 0, 0)],
            [("raven", 14.19, 14.50, 0, 0)],
        ],
        "trapped": [
            [("raven", 27.80, 28.18, 0, 0)],
            [("raven", 21.52, 21.90, 0, 0)],
            [("raven", 19.02, 19.25, 0, 0), ("raven", 19.48, 19.70, 0.46, -3)],
            [("raven", 43.92, 44.32, 0, 0)],
        ],
    }),
    "cockatoo": (250, {
        "safe": [
            [("parrots", 12.44, 12.86, 0, 0), ("parrots", 8.04, 8.32, 0.36, -1)],
            [("parrots", 10.40, 10.80, 0, 0), ("parrots", 12.44, 12.86, 0.36, 0)],
            [("parrots", 8.04, 8.32, 0, 0), ("parrots", 14.28, 14.70, 0.34, 0)],
        ],
        "run": [
            [("cockatoo", 4.88, 5.55, 0, 0)],
            [("macaw", 2.78, 3.62, 0, 0)],
            [("cockatoo", 1.58, 2.42, 0, 0)],
            [("cockatoo", 2.86, 3.72, 0, 0)],
        ],
        "trapped": [
            [("parrots", 9.40, 10.10, 0, 0)],
            [("parrots", 13.45, 13.90, 0, 0)],
            [("parrots", 7.55, 7.95, 0, 0), ("parrots", 13.55, 13.90, 0.48, -3)],
        ],
    }),
    "cat": (150, {
        "safe": [
            [("cats", 18.54, 18.80, 0, 0), ("cats", 20.04, 20.30, 0.35, 0)],
            [("cats", 20.04, 20.30, 0, 0), ("cats", 22.00, 22.38, 0.33, 0)],
            [("cats", 22.94, 23.26, 0, 0), ("cats", 18.54, 18.80, 0.38, -1)],
        ],
        "run": [
            [("cats", 24.76, 25.10, 0, 0)],
            [("cats", 20.80, 21.30, 0, 0)],
            [("cats", 3.86, 4.26, 0, 0)],
            [("cats", 2.92, 3.44, 0, 0)],
        ],
        "trapped": [
            [("cats", 10.21, 10.88, 0, 0)],
            [("cats", 16.88, 17.78, 0, 0)],
            [("cats", 7.70, 8.26, 0, 0)],
        ],
    }),
    "gossips": (250, {
        "safe": [
            [("ducks", 5.31, 5.63, 0, 0), ("ducks", 5.82, 6.08, 0.38, -1)],
            [("ducks", 8.58, 8.90, 0, 0), ("ducks", 8.02, 8.28, 0.36, 0)],
            [("ducks", 10.55, 10.76, 0, 0), ("ducks", 9.84, 10.10, 0.32, 0)],
        ],
        "run": [
            [("ducks", 9.20, 9.50, 0, 0)],
            [("ducks", 3.72, 4.02, 0, 0)],
            [("ducks", 8.58, 8.92, 0, 0)],
        ],
        "trapped": [
            [("ducks", 6.27, 6.50, 0, 0)],
            [("ducks", 6.90, 7.20, 0, 0)],
            [("ducks", 5.82, 6.08, 0, 0), ("ducks", 6.27, 6.50, 0.46, -2)],
        ],
    }),
    "hens": (120, {
        "safe": [
            [("hens-cluck", 16.36, 16.53, 0, 0), ("hens-cluck", 16.76, 16.93, 0.30, 0)],
            [("hens-cluck", 4.60, 4.77, 0, 0), ("hens-cluck", 5.04, 5.18, 0.32, 0)],
            [("hens-excited", 4.16, 4.30, 0, 0), ("hens-excited", 4.47, 4.68, 0.31, 0)],
            [("hens-cluck", 16.56, 16.73, 0, 0), ("hens-cluck", 4.79, 4.95, 0.29, 0)],
        ],
        "run": [
            [("hens-cluck", 3.44, 3.76, 0, 0)],
            [("hens-cluck", 12.745, 13.08, 0, 0)],
            [("hens-excited", 1.22, 1.78, 0, 0)],
            [("hens-shriek", 7.14, 7.62, 0, 0)],
        ],
        "trapped": [
            [("hens-cluck", 7.375, 7.72, 0, 0)],
            [("hens-cluck", 8.98, 9.34, 0, 0)],
            [("hens-cluck", 5.21, 5.33, 0, 0), ("hens-cluck", 8.98, 9.34, 0.28, 0)],
        ],
    }),
}
# loudness target and peak ceiling for each word
WORDS = {"safe": (-17, -4.0), "run": (-13, -2.5), "trapped": (-22, -8.0)}


@builds(*VOICES)
def voices():
    for who, (hp, words) in VOICES.items():
        if ONLY and not any(who.startswith(o) for o in ONLY):
            continue
        manifest["voices"][who] = {}
        for word, takes in words.items():
            out = []
            for i, take in enumerate(takes):
                # the pond is loud, so a duck starts nearer its own peak
                drop, soft = (8, 0.005) if who == "gossips" else (15, 0.003)
                parts = [(at, cut(k, a, b, hp=hp, gain=g, drop=drop, inn=soft, out=0.07 if at or len(take) == 1 else 0.05))
                         for k, a, b, at, g in take]
                # a call never runs into the next one
                for j in range(len(parts) - 1):
                    room = int((parts[j + 1][0] - parts[j][0] - 0.03) * SR)
                    if len(parts[j][1]) > room:
                        parts[j] = (parts[j][0], fade(parts[j][1][:room], 0, 0.06))
                beats = [round(at + float(np.argmax(level(x, 5) > level(x, 5).max() / 4)) / SR, 3) for at, x in parts]
                x = mix(*parts)
                loud, ceiling = WORDS[word]
                # short barks have tall peaks: soften those until the clip can
                # come within 2 dB of its loudness target under the ceiling
                for drive in (3, 6, 9):
                    if lufs(x / np.abs(x).max() * amp(ceiling)) >= loud - 2:
                        break
                    x = squash(mix(*parts), drive)
                name = f"{who}-{word}-{i + 1}"
                f = one_shot(name, x, peak=ceiling, lufs_to=loud, kbps=96)
                trims[name]["beats"] = beats
                out.append({"file": f, "beats": beats, "length": round(len(x) / SR, 3)})
            manifest["voices"][who][word] = out


# ---- one-shots -------------------------------------------------------------

@builds("slam")
def slam():
    """Attack, body, tail. The crack sits at 1 to 5 kHz so a phone can play it.
    The metal door's own latch, which comes before the impact on the tape, is
    moved after it: the doors hit on the instant, then the bolt drops."""
    x = mix(
        (0.000, cut("gavel", 0.0, 0.40, hp=900, gain=-3, out=0.2)),
        (0.000, cut("metal-stone", 2.10, 2.60, hp=900, lp=6000, gain=-1, out=0.35)),
        (0.001, cut("door-metal", 0.97, 3.20, gain=0, out=1.4)),
        (0.001, cut("ram-castle", 4.0, 5.15, hp=45, gain=-3, out=0.6)),
        (0.004, cut("door-castle", 21.30, 22.2, hp=60, gain=-9, out=0.4)),
        (0.000, cut("door-wood", 11.35, 13.6, hp=250, gain=-8, out=1.2)),
        (0.000, cut("door-hall", 0.05, 1.20, hp=200, gain=-8, out=0.5)),
        (0.560, cut("door-metal", 0.55, 0.95, hp=300, gain=-13, out=0.2)),
    )
    shot("slam", [one_shot("slam", fade(squash(filt(x, hp=40), 5), out=1.0), peak=-1.7, kbps=128)])


@builds("stamp")
def stamp():
    """Rubber on paper on a wooden desk, then the stamp lifting off."""
    x = mix(
        (0.000, cut("table", 3.95, 4.30, hp=90, gain=-2, out=0.15)),
        (0.000, cut("gavel", 1.40, 1.60, hp=350, lp=5000, gain=-1, out=0.12)),
        (0.000, cut("comic-drop", 0.0, 0.16, hp=500, gain=-4, out=0.1)),
        (0.115, cut("stapler", 4.61, 4.70, hp=700, gain=-13, out=0.05)),
    )
    shot("stamp", [one_shot("stamp", x, peak=-3)])


@builds("bell")
def bell():
    shot("bell", [one_shot("bell", cut("bell", 0.0, 0.86, hp=500, out=0.4), peak=-7)])


@builds("tick")
def tick():
    """Escapement beats of one mechanical clock."""
    at = [4.17, 5.68, 4.68, 6.19, 6.70]
    shot("tick", [one_shot(f"tick-{i + 1}", cut("clock", t, t + 0.17, hp=200, out=0.08, drop=10), peak=-12, kbps=96) for i, t in enumerate(at)])


@builds("thump")
def thump():
    at = [0.42, 2.62, 11.90]
    shot("thump", [one_shot(f"thump-{i + 1}", mix(
        (0, cut("thumps", t, t + 0.55, hp=60, out=0.3)),
        (0, cut("gavel", 3.1 + 1.7 * i, 3.4 + 1.7 * i, hp=450, lp=4000, gain=-6, out=0.2)),
    ), peak=-4) for i, t in enumerate(at)])


@builds("paper-slap")
def paper_slap():
    at = [1.70, 2.90, 5.15]
    shot("paper-slap", [one_shot(f"paper-slap-{i + 1}", mix(
        (0, cut("slaps", t, t + 0.12, hp=250, gain=-9, out=0.09)),
        (0, cut("newspaper", 0.95, 1.27, hp=400, gain=-3, out=0.15)),
        (0, cut("comic-drop", 0.0, 0.30, hp=120, gain=-1 - i, out=0.15)),
    ), peak=-4) for i, t in enumerate(at)])


@builds("flutter")
def flutter():
    pieces = [("page-1", 0.10, 0.86), ("page-4", 0.0, 1.0), ("page-5", 0.0, 1.0), ("paper-sheet", 3.3, 4.4), ("page-6", 0.0, 1.0)]
    shot("flutter", [one_shot(f"flutter-{i + 1}", cut(k, a, b, hp=250, out=0.25, drop=16), peak=-6, lufs_to=-24, kbps=96) for i, (k, a, b) in enumerate(pieces)])


@builds("felt")
def felt():
    """Padded hits with the top rolled off: a hat meeting a floor."""
    at = [2.95, 5.55, 9.40, 12.40]
    shot("felt", [one_shot(f"felt-{i + 1}", mix(
        (0, cut("padded", t, t + 0.45, hp=80, lp=650, out=0.25, drop=8, inn=0.003)),
        (0, cut("glove", 0.0, 0.25, hp=500, lp=2200, gain=-15, out=0.15, inn=0.003)),
    ), peak=-9, kbps=96) for i, t in enumerate(at)])


COINS = [f"quarter-{n}" for n in (5, 6, 9, 10, 8, 1)] + [f"dime-{n}" for n in (1, 5, 4, 9)] + [f"penny-{n}" for n in (2, 4, 8, 3)] + ["nickel-3", "nickel-1"]


def pour(length, seed, gap):
    """Single real coins dropped one after another, thinning out at the end."""
    rng = np.random.default_rng(seed)
    t, layers, last = 0.0, [], None
    while t < length:
        key = COINS[rng.integers(len(COINS))]
        if key == last:
            continue
        last = key
        layers.append((t, cut(key, 0.0, 0.30, hp=900, gain=-rng.uniform(2, 9), out=0.12)))
        t += rng.uniform(0.6, 1.4) * gap * (1 + 1.3 * (t / length) ** 2)
    return layers


@builds("coins")
def coins():
    sets = [
        [(0, "quarter-5", 0), (0.055, "dime-1", -5), (0.13, "penny-2", -6)],
        [(0, "quarter-9", 0), (0.07, "nickel-3", -4)],
        [(0, "dime-5", -1), (0.045, "quarter-6", -2), (0.15, "penny-4", -5)],
        [(0, "nickel-1", 0), (0.06, "quarter-10", -3), (0.11, "dime-4", -6)],
    ]
    shot("coins", [one_shot(f"coins-{i + 1}", fade(mix(*[(o, cut(k, 0.0, 0.45, hp=500, gain=g, out=0.2)) for o, k, g in s]), out=0.2), peak=-6)
                   for i, s in enumerate(sets)])


@builds("payout")
def payout():
    """A handful of coins poured on a table: two passes of the 1950s reel laid
    end to end, close modern coins on top, the bag emptying underneath."""
    def one():
        return cut("coins-old", 0.30, 1.95, hp=350, out=0.2)

    def two(at):
        return at, cut("coins-old", 2.50, 3.68, hp=350, out=0.15, find=False, inn=0.08)

    short = mix((0, cut("coins-old", 1.28, 1.95, hp=350, out=0.2)), *pour(0.55, 7, 0.10))
    medium = mix((0, one()), *pour(1.4, 11, 0.09))
    long = mix((0, one()), two(1.55), (2.55, cut("coins-old", 0.70, 1.95, hp=350, gain=-2, out=0.3, find=False, inn=0.08)),
               (0.1, cut("treasure", 1.55, 4.0, hp=2500, gain=-17, out=1.4, inn=0.3)), *pour(3.4, 23, 0.085))
    shot("payout", [one_shot(f"payout-{n}", fade(squash(x, 2), out=0.35), peak=-4) for n, x in (("short", short), ("medium", medium), ("long", long))])


def presence(x, gain):
    """Lift what a phone speaker can play."""
    return x + gain * signal.sosfilt(signal.butter(1, 1200, "hp", fs=SR, output="sos"), x)


@builds("creak")
def creak():
    pieces = [(16.40, 18.90), (2.75, 5.20)]
    shot("creak", [one_shot(f"creak-{i + 1}", squash(cut("door-creak", a, b, hp=150, out=0.5), 14 - 8 * i), peak=-6, lufs_to=-21, kbps=96) for i, (a, b) in enumerate(pieces)])


@builds("knocks")
def knocks():
    pieces = [(0.18, 2.42), (3.18, 5.40)]
    shot("knocks", [one_shot(f"knocks-{i + 1}", presence(cut("knocks", a, b, hp=80, out=0.15), 1.5), peak=-6, kbps=96) for i, (a, b) in enumerate(pieces)])


@builds("hall")
def hall():
    """Impulse for the mixer's reverb: a wooden door closing in a reverberant
    room. Not in the manifest; the mixer loads it by name. The door's own
    weight below 300 Hz is cut and the top lifted so it colours less."""
    x = presence(presence(source_part("door-hall", 0.05, 1.25, 300), 2.0), 0.8)
    start = int(np.argmax(np.abs(x)) - 0.0005 * SR)
    _used.append({"source": "door-hall", "from": round(0.05 + start / SR, 3), "to": 1.25})
    one_shot("hall", fade(x[start:], 0.0002, 0.45), peak=-1.5, kbps=128)


# ---- loops -----------------------------------------------------------------

PAD = 0.2  # seconds of the loop repeated on each side, so MP3 padding is harmless


def seamless(key, start, length, blend, hp, lp, treat=None):
    """Exactly `length` seconds whose end runs into its beginning: the first
    `blend` seconds fade from what follows the end into the start."""
    pad = 0.5
    raw = source(key)[int((start - pad) * SR):int((start + length + blend + pad) * SR)]
    if treat:
        raw = treat(raw)
    x = filt(raw, hp, lp, 4)[int(pad * SR):]
    n, b = round(length * SR), int(blend * SR)
    y = x[:n].copy()
    t = np.linspace(0, np.pi / 2, b)
    y[:b] = x[:b] * np.sin(t) + x[n:n + b] * np.cos(t)
    _used.append({"source": key, "from": start, "to": round(start + length + blend, 3)})
    return y


def thicken(x, gain, *shifts):
    """Lay the loop over itself, turned round by each part of its length in
    `shifts`, so its gaps never line up."""
    return x + sum(np.roll(x, int(len(x) * s)) for s in shifts) * amp(gain)


def loop(name, file, x, loudness, kbps):
    x = x * amp(loudness - lufs(np.tile(x, 2)))
    n = int(PAD * SR)
    f = write(file, np.concatenate([x[-n:], x, x[:n]]), kbps)
    trims[file] = {"length": round(len(x) / SR, 4), "peak": round(float(db(np.abs(x).max())), 1),
                   "lufs": round(float(lufs(np.tile(x, 2))), 1), "parts": list(_used)}
    _used.clear()
    manifest["loops"][name] = {"file": f, "loopStart": PAD / 2, "loopLength": round(len(x) / SR, 5), "gain": 1.0}


def declick(x, k=22):
    """Mend only the worst clicks of the disc: anything above 5 kHz standing
    `k` times over the local surface noise is bridged for about a millisecond."""
    h = np.abs(signal.sosfiltfilt(signal.butter(4, 5000, "hp", fs=SR, output="sos"), x))
    floor = np.repeat(np.array([np.median(b) for b in np.array_split(h, len(h) // 4410)]), 4411)[:len(h)]
    floor = np.pad(floor, (0, len(h) - len(floor)), "edge")
    bad = np.flatnonzero(h > k * floor)
    y, mended, last = x.copy(), 0, -1
    for i in bad:
        if i < last:
            continue
        a, b = max(1, i - 18), min(len(x) - 2, i + 36)
        y[a:b] = np.interp(np.arange(a, b), [a - 1, b], [x[a - 1], x[b]])
        mended, last = mended + 1, b
    print(f"  mended {mended} clicks in {len(x) / SR:.0f} s")
    return y


@builds("music")
def music():
    """Thirty-two bars from the last third of the side. Both ends of the loop
    fall just before the same beat of a passage Johnson repeats, so the seam
    joins matching music and the count never slips."""
    loop("music", "music", seamless("carolina", 119.150, 37.043, 0.035, 200, 4500, declick), -24, 64)


@builds("crowd-calm", "crowd-worried", "crowd-panic", "hens-under")
def crowds():
    court = np.tile(seamless("crowd-calm", 8.22, 7.11, 0.5, 120, 7000), 2)
    room = seamless("murmur", 6.0, 14.22, 0.6, 120, 7000)
    n = min(len(court), len(room))
    court, room = court[:n], room[:n]
    loop("crowd-calm", "crowd-calm", court / court.std() + 0.8 * room / room.std(), -26, 64)
    loop("crowd-worried", "crowd-worried", seamless("crowd-worried", 15.23, 14.49, 0.5, 120, 8000), -24, 64)
    # stops at 10 s: a shout just after that can be heard as a word
    loop("crowd-panic", "crowd-panic", thicken(seamless("crowd-panic", 1.86, 7.74, 0.4, 150, 8000), -1, 0.35, 0.5), -22, 64)
    loop("hens-under", "hens-under", thicken(seamless("hens-house", 8.54, 11.98, 0.3, 120, 8000), -3, 0.41), -27, 64)


# ---- main ------------------------------------------------------------------

def main():
    global RAW, ONLY
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--raw", type=Path, default=RAW)
    p.add_argument("only", nargs="*")
    a = p.parse_args()
    RAW, ONLY = a.raw, a.only
    RAW.mkdir(parents=True, exist_ok=True)
    log = RAW / "trims.json"
    if a.only and MANIFEST.exists():
        old = json.loads(MANIFEST.read_text())
        for k in manifest:
            manifest[k].update(old.get(k, {}))
        if log.exists():
            trims.update(json.loads(log.read_text()))
    for names, fn in builders:
        if not a.only or any(n.startswith(o) for n in names for o in a.only):
            print("building", ", ".join(names))
            _used.clear()
            fn()
    tmp = MANIFEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(manifest, indent=1) + "\n")
    tmp.replace(MANIFEST)
    log.write_text(json.dumps(trims, indent=1))
    total = sum(f.stat().st_size for f in OUT.glob("*.mp3"))
    print(f"{len(list(OUT.glob('*.mp3')))} files, {total / 1e6:.2f} MB")


if __name__ == "__main__":
    sys.exit(main())
