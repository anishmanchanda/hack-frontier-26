"""Three sensitivity checks using the same survey sample. Writes public/assumptions.json.

1. The room. The app takes a flat distance drop plus a door loss. Here the same path (1 m from the
   source, through one closed door, into the next room) is worked out from textbook room acoustics:
     door        field-incidence mass law, 20 log10(m f) - 47 dB, in parallel with the open gap under it
     near room   level at 1 m against the reverberant level: Q/(4 pi r^2) + 4/A
     next room   level difference between rooms: door loss - 10 log10(door area / absorption)
     absorption  Sabine, A = 0.161 V / T60
2. The people. Hearing loss in the extract's 70+ group based on the per-frequency minimum threshold.
3. The hearing rules. Recounts with stricter and looser detection and masking rules.
"""
import csv, itertools, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_claim as cc

ROOT = cc.ROOT
MID = {"mass": 7.0, "gap_mm": 10.0, "volume": 40.0, "t60": 0.5}   # light door, ordinary furnished rooms
SPAN = {"mass": (6.0, 7.0, 10.0), "gap_mm": (5.0, 10.0, 20.0), "volume": (30.0, 40.0, 60.0), "t60": (0.3, 0.5, 0.7)}
DOOR_W, DOOR_H = 0.8, 2.0


def door_loss(f, mass, gap_mm):
    panel = np.maximum(0, 20 * np.log10(mass * f) - 47)
    open_part = gap_mm / 1000 / DOOR_H
    return -10 * np.log10((1 - open_part) * 10 ** (-panel / 10) + open_part)


def path_loss(f, mass, gap_mm, volume, t60):
    absorb = 0.161 * volume / t60
    near = 10 * np.log10((1 / (4 * np.pi) + 4 / absorb) / (4 / absorb))
    return near + door_loss(f, mass, gap_mm) + 10 * np.log10(absorb / (DOOR_W * DOOR_H))


RULES = [  # label, dB added to every threshold, dB a tone must exceed the noise by
    ("As used in the app", 0, 0),
    ("Every threshold 5 dB better", -5, 0),
    ("Every threshold 5 dB worse", 5, 0),
    ("Every threshold 10 dB worse", 10, 0),
    ("No masking by background noise", 0, None),
    ("Tone heard 4 dB below the noise", 0, -4),
    ("Tone must exceed the noise by 5 dB", 0, 5),
    ("Tone must exceed the noise by 10 dB", 0, 10),
]


def missed_known(t, wavs, sound, scene):
    return int((cc.margins(t, wavs / sound["file"], scene) < 0).sum())


def main():
    full = ROOT / "data" / "nhanes_full.csv"
    src = full if full.exists() else ROOT / "data" / "nhanes_extract.csv"
    t, g, w = cc.load_people(src)
    old = t[g == "70 and over"]
    app = json.loads((ROOT / "public" / "app-results.json").read_text())[0]
    s, wavs = app["scene"], ROOT / "public" / "samples"
    f = cc.DOOR_HZ
    model = s["perDoubling"] * np.log2(s["distance"]) + s["doors"] * np.array(s["doorLoss"], float)
    def missed(loss, file): return int((cc.margins(old, wavs / file, {**s, "distance": 1, "doors": 1, "doorLoss": loss}) < 0).sum())
    mid = path_loss(f, **MID)
    all_ = [path_loss(f, *c) for c in itertools.product(*SPAN.values())]
    now, fixed = [missed(l, app["file"]) for l in all_], [missed(l, app["fix"]["file"]) for l in all_]
    pta = old[:, [0, 1, 2, 4]].mean(axis=1)
    out = {
        "hz": f.tolist(), "model": model.round(1).tolist(), "calculated": mid.round(1).tolist(),
        "low": np.min(all_, axis=0).round(1).tolist(), "high": np.max(all_, axis=0).round(1).tolist(), "rooms": len(all_),
        "doorModel": s["doorLoss"], "doorCalculated": door_loss(f, MID["mass"], MID["gap_mm"]).round(1).tolist(),
        "fixedModel": app["fix"]["groups"]["70 and over"]["missed"], "n": len(old), "missedModel": app["groups"]["70 and over"]["missed"], "missedCalculated": missed(mid, app["file"]),
        "missedRange": [min(now), max(now)], "fixedCalculated": missed(mid, app["fix"]["file"]), "fixedRange": [min(fixed), max(fixed)],
        "hearingLoss": {"n": len(old), "over25": int((pta > 25).sum()), "share": float((pta > 25).mean())},
    }
    out["variants"] = [{"label": label, **{name: int((cc.margins(old, wavs / x["file"], s, hearing, masking) < 0).sum())
                        for name, x in (("timer", app), ("reference", app["reference"]), ("fix", app["fix"]))}} for label, hearing, masking in RULES]
    if src != full:
        rows = [r for r in csv.DictReader(open(src))]
        ok = []
        for r in rows:  # rows that load_people kept, in the same order
            import build_people
            if build_people.better_ear(r): ok.append(r)
        known = np.array([r["cycle"] == "2017-2018" and r["group"] == "70 and over" and bool(r["known_age"]) for r in ok])
        out["knownAge"] = {"n": int(known.sum()), "missed": missed_known(t[known], wavs, app, s),
                           "fixed": missed_known(t[known], wavs, app["fix"], s)}
    (ROOT / "public" / "assumptions.json").write_text(json.dumps(out, indent=1))
    for k, v in out.items(): print(f"{k:17}", v)


if __name__ == "__main__":
    main()
