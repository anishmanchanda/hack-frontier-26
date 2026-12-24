"""Recompute the app's figures without using any of its code.

Reads the audiogram table and the WAV files, follows SPEC.md with numpy, and compares every
count with public/app-results.json. Also asks whether the fix survives on people it was not
chosen on. Exits non-zero on any mismatch. Writes public/check.json for the page.
"""
import csv, itertools, json, sys, wave
from functools import lru_cache
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
HZ = np.array([500, 1000, 2000, 3000, 4000, 6000, 8000.0])
ISO_F = np.array([400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000.0])
ISO_DB = np.array([6.2, 4.4, 3.0, 2.2, 2.4, 3.5, 1.7, -1.3, -4.2, -6.0, -5.4, -1.5, 6.0, 12.6])
DOOR_HZ = np.array([500, 1000, 2000, 4000, 8000.0])


def loginterp(f, xs, ys): return np.interp(np.log(f), np.log(xs), ys)
def cam(f): return 21.4 * np.log10(0.00437 * np.asarray(f) + 1)


def a_gain(f):
    f = np.asarray(f, float); s = f**2
    r = 12194**2 * s**2 / ((s + 20.6**2) * np.sqrt((s + 107.7**2) * (s + 737.9**2)) * (s + 12194**2))
    return r**2 * 10**0.2


def load_people(path):
    rows = list(csv.DictReader(open(path)))
    if any(r["cycle"] == "2017-2020" for r in rows) or len({r["seqn"] for r in rows}) != len(rows):
        raise ValueError("Overlapping survey release or repeated survey ID")
    def col(name): return np.array([float(r[name]) if r[name] else np.nan for r in rows])
    best = []
    for hz in HZ.astype(int):
        ears = []
        for e in "RL":
            v = col(f"{e}{hz}"); v[v == 888] = np.nan
            if hz == 1000:
                again = col(f"{e}1001"); again[again == 888] = np.nan
                v = np.where(np.isnan(v), again, v)
            v[v == 666] = 120
            ears.append(v)
        best.append(np.fmin(*ears))
    t = np.array(best).T
    ok = ~np.isnan(t).any(axis=1)
    g = np.array([r["group"] for r in rows])[ok]
    w = np.array([float(r.get("weight") or 1) for r in rows])[ok]
    return t[ok], g, np.round(w, 2)


@lru_cache(None)
def spectrum(path):
    with wave.open(str(path)) as f:
        fs = f.getframerate(); x = np.frombuffer(f.readframes(f.getnframes()), "<i2") / 32768
    n = 2 ** int(np.ceil(np.log2(0.15 * fs)))
    if len(x) < n: x = np.pad(x, (0, n - len(x)))
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n)
    frames = np.stack([x[i:i + n] * win for i in range(0, len(x) - n + 1, n // 2)])
    p = np.abs(np.fft.rfft(frames, axis=1)[:, :n // 2])**2; p[:, 0] = 0
    e = p.sum(axis=1)
    p = p[e >= e.max() / 10].sum(axis=0)
    f = np.arange(n // 2) * fs / n
    keep = (f >= 20) & (f <= 20000)
    total = (p[keep] * a_gain(f[keep])).sum()
    if not total > 0:
        raise ValueError("No usable audio")
    p = p / total
    inside = (f >= 500) & (f <= 8000)
    for edge in (500, 8000):
        mid = round(edge * n / fs)
        for k in range(max(1, mid - 3), min(len(p) - 1, mid + 4)):
            if p[k - 1] < p[k] >= p[k + 1]:
                a, b = np.log(np.maximum(p[[k - 1, k + 1]] / p[k], 1e-30))
                peak = (k + (a - b) / (2 * (a + b))) * fs / n
                if not 499.8 <= peak <= 8000.2:
                    inside[max(0, k - 3):k + 4] = False
    if (p[inside] * a_gain(f[inside])).sum() < 0.005:
        raise ValueError("Too little usable energy between 500 and 8000 Hz")
    fc, lv = [], []
    for c in np.arange(cam(500), cam(8000) + 1e-9, 0.25):
        i = inside & (np.abs(cam(f) - c) <= 0.5)
        if p[i].sum() > 1e-4:
            fc.append((p[i] * f[i]).sum() / p[i].sum()); lv.append(10 * np.log10(p[i].sum()))
    if not fc: raise ValueError("No usable bands")
    return np.array(fc), np.array(lv)


@lru_cache(None)
def pink_a():
    lf = np.linspace(np.log(20), np.log(20000), 20001)
    return np.trapezoid(a_gain(np.exp(lf)), lf)


def margins(t, wav, s, hearing=0, masking=0):
    """hearing: dB added to every threshold. masking: dB a band must exceed the noise by (None = ignore noise)."""
    f, lv = spectrum(wav)
    at_ear = lv + s["level"] - s["perDoubling"] * np.log2(s["distance"]) - s["doors"] * loginterp(f, DOOR_HZ, s["doorLoss"])
    noise = s["noise"] - 10 * np.log10(pink_a()) + 10 * np.log10(24.7 * (0.00437 * f + 1) / f)
    limit = np.array([loginterp(f, HZ, row) for row in t]) + loginterp(f, ISO_F, ISO_DB)
    return (at_ear - np.maximum(limit + hearing, -np.inf if masking is None else noise + masking)).max(axis=1)


def rooms(s):
    """SPEC.md section 9: every mix of three loudness, noise, distance-drop and door values."""
    door, seen = np.array(s["doorLoss"], float), set()
    for l, q, d, o in itertools.product((-5, 0, 5), (-10, 0, 10), (3, s["perDoubling"], 6), (-5, 0, 5)):
        loss = np.maximum(0, door + o)
        if (l, q, float(d), *loss) in seen: continue  # each distinct room counts once
        seen.add((l, q, float(d), *loss))
        yield {**s, "level": s["level"] + l, "noise": s["noise"] + q, "perDoubling": d, "doorLoss": loss}


def splits(old, rounds):
    """Group identical better-ear profiles before splitting, even for distinct IDs."""
    profiles, membership = np.unique(old, axis=0, return_inverse=True)
    rng = np.random.default_rng(1)
    for _ in range(rounds):
        train = np.isin(membership, rng.permutation(len(profiles))[:len(profiles) // 2])
        yield train, ~train


def holdout(t, g, s, base, reference, candidates, rounds=200):
    old = t[g == "70 and over"]
    miss = np.array([margins(old, c, s) < 0 for c in candidates])
    before, standard = (margins(old, c, s) < 0 for c in (base, reference))
    gain, optimism, vs_standard = [], [], []
    for a, b in splits(old, rounds):
        k = miss[:, a].mean(axis=1).argmin()
        gain.append(before[b].mean() - miss[k, b].mean())
        optimism.append(miss[k, b].mean() - miss[k, a].mean())
        vs_standard.append(standard[b].mean() - miss[k, b].mean())
    return dict(gain=float(np.mean(gain)), worst=float(np.min(gain)), optimism=float(np.mean(optimism)),
                vs520=float(np.mean(vs_standard)), splits=rounds, profiles=len(np.unique(old, axis=0)))


PULSES = {"timer": [(0, .2), (.4, .2), (.8, .2), (2, .2), (2.4, .2), (2.8, .2)], "alarm": [(0, .5), (1, .5), (2, .5)], "washer": [(0, 1), (2, 1)]}
RHYTHM = {"timer": "timer", "pump": "timer", "alarm": "alarm", "square": "alarm", "washer": "washer"}


def make_tones(folder, rhythm):
    """An independent tone maker: every candidate as a finished four-second file in one rhythm."""
    folder.mkdir(parents=True, exist_ok=True); fs = 44100; out = {}
    for kind in ("sine", "square", "pair"):
        for start in (500, 2000, 520):
            if start == 520 and kind != "square": continue  # the published low-frequency reference
            for f in np.round(start * 2 ** (np.arange(0, {500: 19, 2000: 7, 520: 1}[start]) / 6) / 10) * 10:
                p = folder / f"{rhythm}-{kind}-{int(f)}.wav"
                if p in out: continue
                parts = {"sine": [(1, 1)], "pair": [(1, .5), (1.5, .5)], "square": [(h, 1 / h) for h in range(1, 40, 2) if h * f < 16000]}[kind]
                x = np.zeros(4 * fs)
                for at, secs in PULSES[rhythm]:
                    n = round(secs * fs); i = np.arange(n)
                    x[round(at * fs):round(at * fs) + n] = np.minimum(1, np.minimum(i, n - i) / 220) * sum(a * np.sin(2 * np.pi * h * f * i / fs) for h, a in parts)
                with wave.open(str(p), "wb") as w:
                    w.setparams((1, 2, fs, 0, "NONE", "")); w.writeframes(np.round(x * 16000).astype("<i2").tobytes())
                out[p] = (kind, int(f))
    return out


def fewest(old, tones, scene, small):
    """Score every finished candidate; return how many there are and the fewest misses any of them gets."""
    use = [p for p, (_, f) in tones.items() if f >= 2000 or not small]
    return len(use), min(int((margins(old, p, scene) < 0).sum()) for p in use)


def main():
    full = ROOT / "data" / "nhanes_full.csv"
    t, g, w = load_people(full if full.exists() else ROOT / "data" / "nhanes_extract.csv")
    app = json.loads((ROOT / "public" / "app-results.json").read_text())
    rows, bad = [], 0
    for r in app:
        for label, wav, theirs in [(r["name"], r["file"], r["groups"]), (r["name"] + ", 520 Hz square", r["reference"]["file"], r["reference"]["groups"]), (r["name"] + ", replaced", r["fix"]["file"], r["fix"]["groups"]),
                                   (r["name"] + ", replaced (small buzzer)", r["smallFix"]["file"], r["smallFix"]["groups"])]:
            m = margins(t, ROOT / "public" / "samples" / wav, r["scene"])
            for grp, a in theirs.items():
                i = g == grp; mine = int((m[i] < 0).sum()); share = float(w[i][m[i] < 0].sum() / w[i].sum()) if i.any() else 0
                same = mine == a["missed"] and int(i.sum()) == a["n"] and abs(share - a["share"]) < 1e-6
                bad += not same
                rows.append({"sound": label, "group": grp, "n": int(i.sum()), "app": a["missed"], "python": mine, "same": same})
                if grp == "70 and over" or not same:
                    print(f"{'ok ' if same else 'BAD'} {label:42} {grp}: app {a['missed']}/{a['n']}, python {mine}/{int(i.sum())}")
    old, swings = t[g == "70 and over"], 0
    for r in app:
        for fix in (r["fix"], r["smallFix"]):
            a, b = (np.array([(margins(old, ROOT / "public" / "samples" / f, c) < 0).sum() for c in rooms(r["scene"])]) for f in (r["file"], fix["file"]))
            mine = [len(a), [a.min(), a.max()], [b.min(), b.max()], (b < a).sum(), (b > a).sum()]
            theirs = [fix["swing"][k] for k in ("rooms", "now", "fixed", "better", "worse")]
            swings += 1
            if mine != theirs: bad += 1; print("BAD room range", r["name"], fix["name"], mine, theirs)
    print(f"{swings} room-range results checked over {len(a)} rooms each")
    timer = app[0]
    samples = ROOT / "public" / "samples"
    tones = {k: make_tones(ROOT / ".cache" / "tones", k) for k in PULSES}
    cases = [(r["name"], r["scene"], tones[RHYTHM[r["id"]]], small, None, r[key]["groups"]["70 and over"]["missed"])
             for r in app for small, key in ((False, "fix"), (True, "smallFix"))]
    cases += [(f"timer at {q['level']} dBA", {**timer["scene"], "level": q["level"]}, tones["timer"], q["small"], q["tried"], q["missed"])
              for q in json.loads((ROOT / "public" / "search-check.json").read_text())]
    best = 0
    for name, scene, bank, small, tried, theirs in cases:
        n, mine = fewest(old, bank, scene, small)
        if mine == theirs and tried in (None, n): best += 1
        else: bad += 1; print("BAD search", name, "small" if small else "", "app", theirs, "best of all", mine, "tried", tried, n)
    print(f"{best} of {len(cases)} searches: no finished candidate beats the app's pick")
    result = holdout(t, g, timer["scene"], samples / timer["file"], samples / timer["reference"]["file"], [p for p, t in tones["timer"].items() if t != ("square", 520)])
    print(f"{sum(r['same'] for r in rows)} of {len(rows)} figures match")
    print("70+ timer holdout", result)
    (ROOT / "public" / "check.json").write_text(json.dumps({"rows": rows, "roomRanges": swings, "searches": {"n": len(cases), "same": best}, "holdout": {"sound": timer["name"], **result}}, indent=1))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
