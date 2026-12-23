"""Optional: replace the bundled sample with the full CDC files (needs access to wwwn.cdc.gov).

  .venv/bin/pip install pandas && .venv/bin/python scripts/build_from_cdc.py

Downloads AUX and DEMO transport files into data/cdc/ (or uses files you put there), then writes
data/nhanes_full.csv with exact age groups and survey weights. build_people.py prefers that file.
The 2017-2020 pre-pandemic file is skipped because it repeats the 2017-2018 participants.
"""
import csv, sys, urllib.request
from collections import Counter
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
# cycle: (first year, audiometry file, demographics file, ages offered audiometry)
CYCLES = {
    "1999-2000": (1999, "AUX1", "DEMO", [(20, 69)]), "2001-2002": (2001, "AUX_B", "DEMO_B", [(20, 69)]),
    "2003-2004": (2003, "AUX_C", "DEMO_C", [(20, 69)]), "2005-2006": (2005, "AUX_D", "DEMO_D", [(12, 19), (70, 200)]),
    "2007-2008": (2007, "AUX_E", "DEMO_E", [(12, 19)]), "2009-2010": (2009, "AUX_F", "DEMO_F", [(12, 19), (70, 200)]),
    "2011-2012": (2011, "AUX_G", "DEMO_G", [(20, 69)]), "2015-2016": (2015, "AUX_I", "DEMO_I", [(20, 69)]),
    "2017-2018": (2017, "AUX_J", "DEMO_J", [(6, 19), (70, 200)]),
}
CODES = [("500", 500), ("1K1", 1000), ("1K2", 1001), ("2K", 2000), ("3K", 3000), ("4K", 4000), ("6K", 6000), ("8K", 8000)]


def group(age): return "Under 20" if age < 20 else "20-39" if age < 40 else "40-69" if age < 70 else "70 and over"


def rows_for(cycle, aux, demo, ages):
    keep = ["SEQN", "RIDAGEYR", "WTMEC2YR"]
    d = aux.merge(demo[keep], on="SEQN", how="inner")
    # 1999-2004 tested a half sample, which has its own weight
    weight = d["WTSAU2YR"] if "WTSAU2YR" in d else d["WTMEC2YR"]
    for (_, r), w in zip(d.iterrows(), weight):
        age = int(r["RIDAGEYR"])
        if not any(a <= age <= b for a, b in ages) or not w > 0: continue
        th = {}
        for e in "RL":
            for code, hz in CODES:
                v = r.get(f"AUXU{code}{e}")
                th[f"{e}{hz}"] = "" if v is None or pd.isna(v) else str(round(v))
        if any(th.values()):
            yield {"cycle": cycle, "seqn": int(r["SEQN"]), "group": group(age), "evidence": "RIDAGEYR", "known_age": age, "weight": float(w), **th}


def main(folder=ROOT / "data" / "cdc", target=ROOT / "data" / "nhanes_full.csv", cycles=CYCLES):
    folder.mkdir(parents=True, exist_ok=True)
    out = []
    for cycle, (year, aux, demo, ages) in cycles.items():
        tables = []
        for name in (aux, demo):
            f = folder / f"{name}.xpt"
            if not f.exists():
                f.write_bytes(urllib.request.urlopen(f"https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{year}/DataFiles/{name}.xpt").read())
            tables.append(pd.read_sas(f, format="xport"))
        out += rows_for(cycle, *tables, ages)
    # Pooling cycles: divide each weight by the number of cycles that covered that age group
    covered = {g: len({r["cycle"] for r in out if r["group"] == g}) for g in {r["group"] for r in out}}
    for r in out: r["weight"] = round(r["weight"] / covered[r["group"]], 2)
    with open(target, "w", newline="") as f:
        w = csv.DictWriter(f, out[0].keys(), lineterminator="\n"); w.writeheader(); w.writerows(out)
    print(len(out), "people", dict(Counter(r["group"] for r in out)))


if __name__ == "__main__":
    sys.exit(main())
