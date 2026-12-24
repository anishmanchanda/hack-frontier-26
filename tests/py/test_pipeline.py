import csv, json, sys
from pathlib import Path
import numpy as np, pandas as pd, pyreadstat, pytest
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import build_from_cdc, build_people, check_assumptions, check_claim, extract_from_packages as ex


def test_missing_and_no_response_codes():
    row = {f"{e}{h}": "10" for e in "RL" for h in (500, 1000, 1001, 2000, 3000, 4000, 6000, 8000)}
    assert build_people.better_ear({**row, "R4000": "666"})[4] == 10
    assert build_people.better_ear({**row, "R4000": "666", "L4000": "888"})[4] == 120
    assert build_people.better_ear({**row, "R4000": "888", "L4000": ""}) is None
    assert build_people.better_ear({**row, "R1000": "888", "L1000": "", "R1001": "25", "L1001": "30"})[1] == 25


def test_bundled_json_matches_table():
    d = json.loads((ROOT / "public/people.json").read_text())
    t, g, w = check_claim.load_people(ROOT / "data" / ("nhanes_full.csv" if d["full"] else "nhanes_extract.csv"))
    assert np.array_equal(t, np.array([p["t"] for p in d["people"]]))
    assert [build_people.GROUPS[p["g"]] for p in d["people"]] == list(g)


def test_extract_has_no_impossible_values():
    for r in csv.DictReader(open(ROOT / "data/nhanes_extract.csv")):
        for k, v in r.items():
            if k[0] in "RL" and k[1:].isdigit() and v: assert -10 <= int(v) <= 120 or v in ("666", "888")


def test_age_rule():
    assert ex.group_for("2005-2006", {"VIXNC1": "1"})[0] == "70 and over"
    assert ex.group_for("2005-2006", {})[0] is None
    assert ex.group_for("2007-2008", {})[0] == "Under 20"
    assert ex.group_for("2011-2012", {"OHDPDSTS": "1"})[0] is None  # 30+ does not settle 20-39 or 40-69
    assert ex.group_for("1999-2000", {"LEAARM": "1", "OHX02SE": "1"}) == (None, "conflict")
    assert ex.clean("5.397605346934028e-79") == "0"


def test_known_ages_agree_with_group():
    n = 0
    for r in csv.DictReader(open(ROOT / "data/nhanes_extract.csv")):
        if r["known_age"]:
            n += 1; assert build_from_cdc.group(int(r["known_age"])) == r["group"]
    assert n > 50


def test_hand_calculation(tmp_path):
    """1000 Hz tone, 60 dBA at 1 m, 4 m away outdoors: 60 - 12 = 48 dB. A 45 dB HL person needs 45 + 2.4 = 47.4."""
    fs = 44100; x = np.sin(2 * np.pi * 1000 * np.arange(fs) / fs)
    import wave
    with wave.open(str(tmp_path / "a.wav"), "wb") as w:
        w.setparams((1, 2, fs, 0, "NONE", "")); w.writeframes((x * 16000).astype("<i2").tobytes())
    s = {"level": 60, "distance": 4, "perDoubling": 6, "doors": 0, "doorLoss": [0] * 5, "noise": 0}
    m = check_claim.margins(np.array([[45.0] * 7, [50.0] * 7]), tmp_path / "a.wav", s)
    assert m == pytest.approx([0.6, -4.4], abs=0.1)


def test_full_cdc_pipeline_on_made_up_transport_files(tmp_path):
    codes = [c for c, _ in build_from_cdc.CODES]
    aux = pd.DataFrame({"SEQN": [1., 2., 3., 4.], **{f"AUXU{c}{e}": [10., 0., 666., np.nan] for c in codes for e in "RL"}})
    demo = pd.DataFrame({"SEQN": [1., 2., 3., 4.], "RIDAGEYR": [15., 45., 80., 75.], "WTMEC2YR": [100., 200., 300., 400.]})
    pyreadstat.write_xport(aux, str(tmp_path / "AUX_J.xpt"), file_format_version=5)
    pyreadstat.write_xport(demo, str(tmp_path / "DEMO_J.xpt"), file_format_version=5)
    out = tmp_path / "nhanes_full.csv"
    build_from_cdc.main(tmp_path, out, {"2017-2018": build_from_cdc.CYCLES["2017-2018"]})
    d = build_people.build(out)
    assert d["full"] and [(p["g"], p["w"], p["t"][0]) for p in d["people"]] == [(0, 100.0, 10), (3, 300.0, 120)]


def test_door_and_room_against_hand_calculation():
    """7 kg/m2 at 1000 Hz: 20 log10(7000) - 47 = 29.9 dB. A 10 mm gap in 2 m lets 0.5 % through, so 23.0 dB at most."""
    assert check_assumptions.door_loss(np.array([1000.0]), 7, 0)[0] == pytest.approx(29.9, abs=0.05)
    assert check_assumptions.door_loss(np.array([1000.0]), 7, 10)[0] == pytest.approx(22.2, abs=0.1)
    d = json.loads((ROOT / "public/assumptions.json").read_text())
    assert d["doorModel"] == [round(v) for v in d["doorCalculated"]]


def test_real_sounds_match_python():
    """Recounts the macOS sounds with the numpy version. Needs a Mac, because the files are not in the repository."""
    d = json.loads((ROOT / "public/real-sounds.json").read_text())
    files = [ROOT / ".cache/mac-sounds" / f"{s['name']}.wav" for s in d["sounds"]]
    if not all(f.exists() for f in files): pytest.skip("not a Mac")
    t, g, _ = check_claim.load_people(ROOT / "data" / ("nhanes_full.csv" if (ROOT / "data/nhanes_full.csv").exists() else "nhanes_extract.csv"))
    for f, s in zip(files, d["sounds"]):
        if "reason" in s:
            with pytest.raises(ValueError, match="usable"):
                check_claim.spectrum(f)
            assert "missed" not in s
            continue
        assert int((check_claim.margins(t[g == "70 and over"], f, d["scene"]) < 0).sum()) == s["missed"][3], s["name"]


def test_pooled_cdc_subsample_weights_and_bad_joins():
    aux = pd.DataFrame({
        "SEQN": [1.], "WTSAU4YR": [120.], "WTSAU2YR": [350.],
        **{f"AUXU{code}{ear}": [10.] for code, _ in build_from_cdc.CODES for ear in "RL"}
    })
    demo = pd.DataFrame({"SEQN": [1.], "RIDAGEYR": [45.], "WTMEC2YR": [800.]})

    def parse(cycle, demographics):
        return list(build_from_cdc.rows_for(cycle, aux, demographics, [(20, 69)]))

    assert parse("1999-2000", demo)[0]["weight"] == 240.
    assert parse("2001-2002", demo)[0]["weight"] == 240.
    assert parse("2003-2004", demo)[0]["weight"] == 350.
    assert parse("2015-2016", demo)[0]["weight"] == 800.
    with pytest.raises(ValueError, match="matching age"):
        parse("2015-2016", demo.iloc[:0])
    with pytest.raises(pd.errors.MergeError):
        parse("2015-2016", pd.concat([demo, demo]))


def test_real_age_subset_agrees_with_packaged_exam_join():
    assumptions = json.loads((ROOT / "public/assumptions.json").read_text())
    if "knownAge" not in assumptions:
        return  # full survey mode, no inferred ages
    subset = json.loads((ROOT / "public/survey-check.json").read_text())
    for key, value in assumptions["knownAge"].items():
        assert subset[key] == value
    for key in ("n", "missed"):
        assert subset["yes"][key] + subset["no"][key] == subset[key]


def test_nonoverlapping_extract_and_separated_holdouts():
    path = ROOT / "data/nhanes_extract.csv"
    rows = list(csv.DictReader(open(path)))
    assert "2017-2020" not in ex.DESIGN
    assert len({r["seqn"] for r in rows}) == len(rows)
    assert all(r["cycle"] in ex.DESIGN for r in rows)
    for r in rows:
        if r["cycle"] == "2017-2018":
            assert r["known_age"] and r["evidence"] == "reported age"
        if r["cycle"] in ("1999-2000", "2001-2002", "2003-2004"):
            assert float(r["subsample_weight"]) > 0
        else:
            assert not r["subsample_weight"]
    t, g, _ = check_claim.load_people(path)
    old = t[g == "70 and over"]
    assert len(np.unique(old, axis=0)) == len(old)
    for train, score in check_claim.splits(old, 200):
        assert train.sum() == score.sum()
        assert np.all(train ^ score)
        assert set(map(tuple, old[train])).isdisjoint(map(tuple, old[score]))
    duplicated = np.vstack([old, old[0]])
    for train, _ in check_claim.splits(duplicated, 10):
        assert train[0] == train[-1]


def test_boundary_and_mixed_wavs(tmp_path):
    import wave
    fs = 44100
    def make(name, frequencies):
        out = tmp_path / name
        x = sum(np.sin(2 * np.pi * f * np.arange(fs) / fs) for f in frequencies)
        with wave.open(str(out), "wb") as w:
            w.setparams((1, 2, fs, 0, "NONE", ""))
            w.writeframes((x * 8000).astype("<i2").tobytes())
        return out
    for f in (300, 470, 499, 8001, 8100, 9000):
        with pytest.raises(ValueError, match="usable"):
            check_claim.spectrum(make(f"{f}.wav", [f]))
    for f in (500, 8000):
        bands, _ = check_claim.spectrum(make(f"{f}.wav", [f]))
        assert len(bands) and np.all((500 <= bands) & (bands <= 8000))
    bands, levels = check_claim.spectrum(make("mixed.wav", [470, 2000, 8100]))
    assert len(bands) and np.all(abs(bands - 2000) < 5)
    assert levels.max() < check_claim.spectrum(make("pure.wav", [2000]))[1].max()


def test_rooms_are_counted_once():
    """A current distance drop of 3 or 6 dB is already one end of the range, so 54 rooms are distinct, not 81."""
    s = json.loads((ROOT / "public/app-results.json").read_text())[0]["scene"]
    for drop, n in ((3, 54), (4, 81), (6, 54)):
        found = list(check_claim.rooms({**s, "perDoubling": drop}))
        assert len(found) == n
        assert len({(r["level"], r["noise"], float(r["perDoubling"]), *r["doorLoss"]) for r in found}) == n


def test_every_search_agrees_with_an_exhaustive_recount():
    """check_claim.py rescored every finished candidate, including the timer at 71 dBA."""
    checked = json.loads((ROOT / "public/check.json").read_text())["searches"]
    sweep = json.loads((ROOT / "public/search-check.json").read_text())
    assert checked["same"] == checked["n"] == len(sweep) + 10
    assert any(q["level"] == 71 and not q["small"] for q in sweep)
    assert all(q["improves"] == (q["missed"] < q["before"]) for q in sweep)


def test_hearing_and_masking_rules_move_the_right_way():
    d = json.loads((ROOT / "public/assumptions.json").read_text()); v = {q["label"]: q for q in d["variants"]}
    base = v["As used in the app"]
    assert (base["timer"], base["fix"]) == (d["missedModel"], d["fixedModel"])
    for k in ("timer", "reference", "fix"):
        assert v["Every threshold 5 dB better"][k] <= base[k] <= v["Every threshold 5 dB worse"][k] <= v["Every threshold 10 dB worse"][k]
        assert v["No masking by background noise"][k] <= base[k] <= v["Tone must exceed the noise by 10 dB"][k]
