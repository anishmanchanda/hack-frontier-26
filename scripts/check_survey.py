"""Check the age join on actual 2017–18 package rows. Only aggregates are saved."""
import io, json, tarfile, zipfile
import numpy as np
import pandas as pd
from build_from_cdc import CYCLES, rows_for
from build_people import better_ear
from check_claim import ROOT, margins
from extract_from_packages import fetch


def main():
    cycle = "2017-2018"
    with tarfile.open(fetch("helpy")[0]) as archive:
        exam = next(m for m in archive if m.name.endswith(f"/{cycle}_EXAM.csv"))
        aux = pd.read_csv(io.BytesIO(archive.extractfile(exam).read()),
                          usecols=lambda k: k == "SEQN" or k.startswith("AUXU"))
    with zipfile.ZipFile(fetch("nhanes")[0]) as archive:
        f = next(n for n in archive.namelist() if n.endswith(f"NHANES_data_{cycle}.tsv"))
        demo = pd.read_csv(archive.open(f), sep="\t", usecols=[
            "SEQN", "AgeInYearsAtScreening", "HaveSeriousDifficultyHearing"
        ]).rename(columns={"AgeInYearsAtScreening": "RIDAGEYR"})
    # This source has no MEC weights. Exercise the CDC join on real values,
    # explicitly disabling weighting. Do not extrapolate to a population.
    aux = aux.dropna(subset=aux.filter(regex="^AUXU").columns, how="all")
    rows = list(rows_for(cycle, aux, demo, CYCLES[cycle][3], weighted=False))
    answers = demo.set_index("SEQN").HaveSeriousDifficultyHearing
    old = [(better_ear(r), answers[r["seqn"]]) for r in rows if r["known_age"] >= 70 and better_ear(r)]
    thresholds = np.array([p for p, _ in old], dtype=float)
    report = np.array([a for _, a in old])
    public = ROOT / "public"
    timer = json.loads((public / "app-results.json").read_text())[0]
    def count(sound):
        return margins(thresholds, public / "samples" / sound["file"], timer["scene"]) < 0
    original, replacement = count(timer), count(timer["fix"])
    result = {"n": len(old), "missed": int(original.sum()), "fixed": int(replacement.sum())}
    if result != json.loads((public / "assumptions.json").read_text())["knownAge"]:
        raise ValueError("Packaged source recount disagrees with the known-age subset")
    for label, value in [("yes", 1), ("no", 0)]:
        mask = report == value
        result[label] = {"n": int(mask.sum()), "missed": int(original[mask].sum())}
    print("2017–18 package age join and DLQ010 comparison", result)
    (public / "survey-check.json").write_text(json.dumps(result, indent=1) + "\n")


if __name__ == "__main__":
    main()
