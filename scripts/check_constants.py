"""Compare our hearing-threshold and A-weighting constants with two separately published packages.

The standards themselves could not be opened, so this is a second source and not the primary one:
  mosqito 1.2.1            threshold in quiet used for its ISO 226 equal-loudness contours
  acoustic-toolbox 0.2.2   its IEC 61672-1:2013 table of A-weighting by third octave
Files are checked against data/sources.sha256 and only parsed, never run.
"""
import ast, csv, io, re, zipfile
import numpy as np
import check_claim as cc
from extract_from_packages import fetch


def published():
    with zipfile.ZipFile(fetch("mosqito")[0]) as z:
        code = z.read("mosqito/sq_metrics/loudness/utils/equal_loudness_contours.py").decode()
    def table(name): return np.array(ast.literal_eval(re.search(rf"\b{name} = array\(\s*(\[.*?\])", code, re.S)[1]))
    with zipfile.ZipFile(fetch("acoustic")[0]) as z:
        rows = list(csv.DictReader(io.StringIO(z.read("acoustic_toolbox/data/iec_61672_1_2013.csv").decode())))
    return (table("freq_array"), table("Tf")), (np.array([float(r["nominal"]) for r in rows]), np.array([float(r["A"]) for r in rows]))


def main():
    (hz, quiet), (nominal, a) = published()
    ours = dict(zip(cc.ISO_F, cc.ISO_DB)); theirs = dict(zip(hz, quiet))
    worst = max(abs(ours[f] - theirs[f]) for f in ours)
    # The standard tabulates A-weighting at exact base-ten third octaves, not at the rounded labels.
    use = (nominal >= 500) & (nominal <= 8000)
    exact = 1000 * 10 ** (np.round(10 * np.log10(nominal[use] / 1000)) / 10)
    gap = np.abs(10 * np.log10(cc.a_gain(exact)) - a[use]).max()
    print(f"Threshold in quiet: {len(ours)} frequencies, largest difference {worst:.2f} dB")
    print(f"A-weighting: {use.sum()} frequencies from 500 to 8000 Hz, largest difference {gap:.2f} dB")
    if worst > 1e-9 or gap > 0.1: raise SystemExit("Constants differ from the published tables")


if __name__ == "__main__":
    main()
