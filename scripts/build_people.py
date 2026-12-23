"""data/nhanes_extract.csv (or data/nhanes_full.csv, if you built it) -> public/people.json"""
import csv, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ["Under 20", "20-39", "40-69", "70 and over"]
FREQS = [500, 1000, 2000, 3000, 4000, 6000, 8000]


def reading(row, ear, hz):
    keys = [f"{ear}{hz}"] + ([f"{ear}1001"] if hz == 1000 else [])
    for k in keys:
        v = row.get(k, "")
        if v not in ("", "888"):
            return 120 if v == "666" else int(v)
    return None


def better_ear(row):
    out = []
    for hz in FREQS:
        v = [x for x in (reading(row, "R", hz), reading(row, "L", hz)) if x is not None]
        if not v: return None
        out.append(min(v))
    return out


def build(src):
    people, incomplete = [], 0
    seen = set()
    for r in csv.DictReader(open(src)):
        if r["cycle"] == "2017-2020" or r["seqn"] in seen:
            raise ValueError("Overlapping survey release or repeated survey ID")
        seen.add(r["seqn"])
        t = better_ear(r)
        if t is None: incomplete += 1; continue
        person = {"g": GROUPS.index(r["group"]), "w": round(float(r.get("weight") or 1), 2), "t": t}
        if r.get("subsample_weight"):
            person["subsampleWeight"] = float(r["subsample_weight"])
        people.append(person)
    full = src.name == "nhanes_full.csv"
    return {"full": full, "weighted": full, "incomplete": incomplete,
            "cycles": sorted({r["cycle"] for r in csv.DictReader(open(src))}), "people": people}


if __name__ == "__main__":
    full = ROOT / "data" / "nhanes_full.csv"
    d = build(full if full.exists() else ROOT / "data" / "nhanes_extract.csv")
    (ROOT / "public").mkdir(exist_ok=True)
    (ROOT / "public" / "people.json").write_text(json.dumps(d, separators=(",", ":")))
    print(len(d["people"]), "people;", d["incomplete"], "left out for a missing frequency")
