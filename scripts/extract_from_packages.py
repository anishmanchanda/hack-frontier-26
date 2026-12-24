"""Rebuild data/nhanes_extract.csv from two public PyPI packages (no CDC site needed).

  nhanes-helpy 1.0.0  CC-BY-4.0  100 examination rows per survey cycle, copied from CDC files
  nhanes 0.5.1        MIT        full 2017-2018 demographics; supplies reported ages for 2017-2018

Use reported ages first. Where these are unavailable the group follows from the survey design:
audiometry was offered only to certain ages in each cycle, and some other exam parts were
offered only to certain ages too. DESIGN and MARKERS below hold those ranges, from the CDC
codebook text; the '70+' half of the two-range cycles is confirmed by the 50+ and 30+ markers.
Anyone whose group cannot be proved this way is dropped and counted.
"""
import csv, hashlib, io, sys, tarfile, urllib.request, zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "sources"
SOURCES = {
    "helpy": ("nhanes-helpy", "1.0.0", ".tar.gz"),
    "nhanes": ("nhanes", "0.5.1", ".whl"),
    # Used only by check_constants.py, which reads two tables and runs none of their code.
    "mosqito": ("mosqito", "1.2.1", ".whl"),
    "acoustic": ("acoustic-toolbox", "0.2.2", ".whl"),
}
SHA_FILE = ROOT / "data" / "sources.sha256"
FREQS = [("500", 500), ("1K1", 1000), ("1K2", 1001), ("2K", 2000), ("3K", 3000), ("4K", 4000), ("6K", 6000), ("8K", 8000)]

ADULT, TEEN, SPLIT = "20-69", "under 20", "under 20 or 70+"
# Never combine 2017-2018 with its 2017-2020 re-release (which changed IDs).
DESIGN = {  # who was offered audiometry in each cycle
    "1999-2000": ADULT, "2001-2002": ADULT, "2003-2004": ADULT, "2005-2006": SPLIT, "2007-2008": TEEN,
    "2009-2010": SPLIT, "2011-2012": ADULT, "2015-2016": ADULT, "2017-2018": SPLIT,
}
# (variable, minimum age or None, maximum age or None): presence of a value proves the bound
MARKERS = {
    "1999-2000": [("LEAARM", 40, None), ("OHX02SE", None, 34)],
    "2001-2002": [("LEAARM", 40, None), ("BAAEXSTS", 40, None), ("OHX02SE", None, 34)],
    "2003-2004": [("LEAARM", 40, None), ("BAAEXSTS", 40, None), ("OHX02SE", None, 34)],
    "2005-2006": [("VIXNC1", 50, None)],
    "2007-2008": [],
    "2009-2010": [("OHDPDSTS", 30, None)],
    "2011-2012": [("OHDPDSTS", 30, None)],
    "2015-2016": [("FCX06DI", None, 29), ("OHDPDSTS", 30, None)],
    "2017-2018": [("DXAFMRST", 50, None), ("BMDBMIC", None, 19)],
}


def group_for(cycle, row):
    """Return (group or None, evidence)."""
    lo, hi, why = 0, 200, []
    for var, mn, mx in MARKERS[cycle]:
        if row.get(var):
            lo, hi = max(lo, mn or 0), min(hi, mx or 200)
            why.append(var)
    why = "+".join(why) or "design"
    d = DESIGN[cycle]
    if lo > hi:
        return None, "conflict"
    if d == TEEN:
        return "Under 20", "design"
    if d == SPLIT:
        if lo >= 20: return "70 and over", why
        if hi <= 69: return "Under 20", why
        return None, why
    if lo >= 40: return "40-69", why
    if hi <= 39: return "20-39", why
    return None, why


def fetch(key):
    import json
    name, ver, ext = SOURCES[key]
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / f"{name}-{ver}{ext}"
    if not out.exists():
        meta = json.load(urllib.request.urlopen(f"https://pypi.org/pypi/{name}/{ver}/json"))
        url = next(u["url"] for u in meta["urls"] if u["filename"].endswith(ext))
        out.write_bytes(urllib.request.urlopen(url).read())
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    known = dict(reversed(l.split()) for l in SHA_FILE.read_text().splitlines()) if SHA_FILE.exists() else {}
    if known.get(out.name, digest) != digest:
        sys.exit(f"{out.name}: checksum differs from data/sources.sha256")
    return out, digest


def clean(v):
    if v in ("", None): return ""
    x = float(v)
    return "0" if abs(x) < 1e-6 else str(int(x))  # SAS transport files store zero as 5.4e-79


def main():
    csv.field_size_limit(10**9)
    helpy, h1 = fetch("helpy")
    nh, h2 = fetch("nhanes")
    ages = {}
    with zipfile.ZipFile(nh) as z:
        n = next(x for x in z.namelist() if x.endswith("NHANES_data_2017-2018.tsv"))
        for r in csv.DictReader(io.TextIOWrapper(z.open(n), "utf8"), delimiter="\t"):
            ages[int(float(r["SEQN"]))] = int(float(r["AgeInYearsAtScreening"]))
    out, seen, unresolved, right, wrong = [], set(), Counter(), 0, 0
    with tarfile.open(helpy) as t:
        members = {m.name.split("/")[-1]: m for m in t.getmembers() if "Examination_data/" in m.name}
        demos = {m.name.split("/")[-1]: m for m in t.getmembers() if "Demographics_data/" in m.name}
        for cycle in DESIGN:
            demo_file = io.TextIOWrapper(t.extractfile(demos[f"{cycle}_DEMO.csv"]), "utf8")
            reported = {int(float(d["SEQN"])): int(float(d["RIDAGEYR"])) for d in csv.DictReader(demo_file) if d["RIDAGEYR"]}
            if cycle == "2017-2018":
                reported.update(ages)
            f = io.TextIOWrapper(t.extractfile(members[f"{cycle}_EXAM.csv"]), "utf8", errors="replace")
            for r in csv.DictReader(f):
                th = {f"{e}{hz}": clean(r.get(f"AUXU{c}{e}")) for e in "RL" for c, hz in FREQS}
                seqn = int(float(r["SEQN"]))
                if not any(th.values()): continue
                if seqn in seen: raise ValueError("Repeated survey ID")
                seen.add(seqn)
                g, why = group_for(cycle, r)
                age = reported.get(seqn)
                if age is not None:
                    actual = "Under 20" if age < 20 else "20-39" if age < 40 else "40-69" if age < 70 else "70 and over"
                    if g is not None:
                        right += int(g == actual)
                        wrong += int(g != actual)
                    g, why = actual, "reported age"
                # Retain subsample weights for a separate, like-for-like sensitivity check.
                key = {"1999-2000": "WTSAU4YR", "2001-2002": "WTSAU4YR", "2003-2004": "WTSAU2YR"}.get(cycle)
                weight = ""
                if key:
                    if not r[key] or r[key] != r[key + "__Audiometry"] or not float(r[key]) > 0:
                        raise ValueError(f"{cycle}: inconsistent audiometry weight")
                    weight = float(r[key]) * (2 if key == "WTSAU4YR" else 1) / 3
                if g is None:
                    unresolved[cycle] += 1; continue
                out.append({"cycle": cycle, "seqn": seqn, "group": g, "evidence": why, "known_age": "" if age is None else age, "subsample_weight": weight, **th})
    out.sort(key=lambda r: r["seqn"])
    with open(ROOT / "data" / "nhanes_extract.csv", "w", newline="") as f:
        w = csv.DictWriter(f, out[0].keys(), lineterminator="\n"); w.writeheader(); w.writerows(out)
    SHA_FILE.write_text("".join(f"{digest}  {path.name}\n" for path, digest in map(fetch, SOURCES)))
    print("kept", len(out), dict(Counter(r["group"] for r in out)))
    print("dropped, age group not provable:", sum(unresolved.values()), dict(unresolved))
    print(f"age rule checked against reported ages: {right} right, {wrong} wrong")
    if wrong: sys.exit(1)


if __name__ == "__main__":
    main()
