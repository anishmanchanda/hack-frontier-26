# Unheard

[Open the local demo after running ./run.sh](http://localhost:8000/) · [Watch the 95-second captioned video with sound](media/demo.mp4) · [Listen screen](media/listen.png) · [Small-buzzer result](media/fix.png)

**Who might miss your timer?** Unheard helps an appliance engineer or app sound designer check an alert before shipping it. Pick a generated sample or load a WAV or MP3, adjust the room, listen through one anonymous audiogram, and export a replacement at the same modeled dBA.

[![The generated timer falls below the modeled detection threshold for 208 of 292 older participants. The same page shows the range across different rooms.](media/result.png)](media/demo.mp4)

FRONTIER//26 · SHIP · Solo project. The demo is local. No public deployment was made in this sandbox.

## Run and test

Use Node.js 22.18+ with npm and Bash. For the checks, use Python 3.14 with pip and venv. The first setup needs npm and PyPI access. No model, account, database or API key is needed.

```sh
./run.sh                       # http://localhost:8000
PORT=12416 ./run.sh            # alternative local port
./test.sh                      # from a clean checkout, no running server required
```

Run one server at a time. Stop it with Ctrl+C. The demo works offline after installation. All audio decoding, spectrum analysis, playback, search and export happen locally. The scripts keep dependencies and caches in this folder. The static site in `dist/` can be served under a subdirectory.

The test script rebuilds the figures, checks the source packages from PyPI against [pinned hashes](data/sources.sha256), runs Python and TypeScript tests, builds the app and drives a real browser with Playwright. It tries installed Chrome, Chromium or Edge, then QtWebEngine from PyPI. Browser startup failure fails the suite. The local browser checks use ports 12411 and 12419 by default. Set `TEST_PORT` and `CDP_PORT` if needed. On systems without the Apple sounds, the original audio recount is unavailable and the stored comparison remains visible.

## Try the kitchen timer

Start with low playback volume. Select the generated 4000 Hz timer and the 70+ group. Compare the two play buttons under **Hear it as they would**. Select **Find a better sound** to hear both versions and download the WAV. Try opening the door or enabling the tiny buzzer constraint.

The starting scenario uses 65 dBA at 1 m, a listener 5 m away, one closed door and a 35 dBA background. These are modeled misses among participants in a **small unweighted US extract**. Most age groups were inferred.

| Generated sound | Under 20 | 20–39 | 40–69 | 70 and over | 70+ across 81 scenarios |
|---|---|---|---|---|---|
| 4000 Hz timer | 1 of 158 | 3 of 98 | 14 of 161 | **208 of 292** | 169 to 292 |
| 560 Hz replacement | 1 of 158 | 1 of 98 | 0 of 161 | **36 of 292** | 13 to 292 |

With all doors open, the timer count drops to **83 of 292**. A second closed door takes it to 292. The scenario grid varies source level, background, distance drop and loss per door while holding door count fixed. The replacement improves the count in 76 scenarios and ties in the remaining 5. Restricting the search to 2000 Hz and above gives 141 misses under the starting assumptions.

| Listen to a simulation | Restrict the speaker range |
|---|---|
| ![Playback and threshold plot](media/listen.png) | ![Small-buzzer result and WAV download](media/fix.png) |

## What the checks establish

[App results](public/app-results.json) · [Python recount](public/check.json) · [Room calculations](public/assumptions.json) · [Age check](public/survey-check.json) · [Product sounds](public/real-sounds.json) · [Equations](SPEC.md)

- **Arithmetic.** The Python and TypeScript implementations agree on 60 group results and 10 room ranges. Both use the same extracted survey data, app-generated WAVs and written equations. Shared errors remain possible.
- **Stability within this sample.** Python separately generates sine and square candidates. It selects one using half of the older group and scores the other half. Across 200 seeded splits, the average modeled reduction is 58.9 percentage points and the smallest is 52.1. The same people and assumed room recur across splits. There is no external validation.
- **Room sensitivity.** A second calculation shares the door model and replaces the distance rule with direct and reverberant sound. It gives 208 timer misses and 40 replacement misses. Varying panel mass, gap, volume and reverberation gives 190–237 and 27–91 respectively. Neither room has been measured.
- **Published ages.** A separate join of the 2017–18 package files finds 37 people aged 70+ with complete thresholds. Of these, 29 miss the timer in the model and 4 miss the replacement. The timer count includes 13 of 13 reporting serious hearing difficulty and 16 of 24 reporting none (NHANES DLQ010). That question concerns everyday hearing. No participant heard these demo sounds as part of the study.
- **Real product example.** For a designer selecting a desktop notification, we analyzed 14 actual macOS 27.3 alert files at the timer's assumed level and room. The model flags 41 of 292 for Ping and 61 for Sosumi. Five alerts have most of their energy below the modeled range. Their counts may substantially overstate misses. These are shipped audio files. No physical speaker was recorded and no listener or professional provided feedback.

After `./test.sh`, the individual commands on a standard checkout are

```sh
.venv/bin/python scripts/extract_from_packages.py
.venv/bin/python scripts/build_people.py
node scripts/results.ts
node scripts/real_sounds.ts
.venv/bin/python scripts/check_assumptions.py
.venv/bin/python scripts/check_survey.py
.venv/bin/python scripts/check_claim.py
```

The test script handles restricted macOS paths automatically. To record again on a machine with Chrome and ffmpeg, run `node scripts/make_video.mjs` after the build. The recorder captures the page, adds captions and mixes the same worker-generated clips.

## Evidence and prior work

- **Low-frequency alarms.** Bruck and Thomas, *Waking effectiveness of alarms for adults who are hard of hearing* (Fire Protection Research Foundation, 2007), compared a 520 Hz square wave with a high-frequency signal during sleep. NFPA 72 covers low-frequency signals in certain sleeping areas. The demo's awake detection model cannot confirm waking effectiveness.
- **Age and product signals.** ISO 24500:2010 and ISO 24501:2010 address accessible consumer product signals and their levels. ISO 7029 describes hearing thresholds by age. Unheard lets a designer apply a recording to individual audiograms, vary the room and export a candidate for testing.
- **Prevalence.** Lin, Niparko and Ferrucci, [Hearing loss prevalence in the United States](https://doi.org/10.1001/archinternmed.2011.506) (2011), estimated national prevalence using NHANES. In this extract, 175 of 292 older participants have a mean above 25 dB HL across 500, 1000, 2000 and 4000 Hz using the better ear at each frequency. That calculation can switch ears and does not reproduce a clinical better-ear pure-tone average.

### Where the settings come from

| Input | Basis and limits |
|---|---|
| Closed door | Field-incidence mass law and parallel transmission paths, Bies and Hansen, *Engineering Noise Control*. The assumed 7 kg/m² panel and 10 mm gap under a 2 m door yield rounded losses of 20, 22, 23, 23 and 23 dB from 500 to 8000 Hz. See [the calculation](scripts/check_assumptions.py). |
| Distance | Geometric spreading gives about 6 dB per doubling outdoors. Schultz (1985), *Relationship between sound power level and sound pressure level in dwellings and offices*, ASHRAE Transactions 91(1), gives roughly 3 dB per doubling indoors. The demo uses an adjustable 4 dB between those bounds. |
| Timer | ISO 7731:2003 uses 65 dBA as a reception-area benchmark for danger signals. We borrow it for a generated 1 m scenario. It is no specification for a kitchen timer. |
| Alarm and low square | UL 217 smoke alarm reference of 85 dBA at 10 feet, converted using the initial distance rule to 91 dBA at 1 m. Both signals use the same starting level. |
| Medical and washer examples | 60 dBA, the lower end of normal conversation in the [NIDCD noise guide](https://www.nidcd.nih.gov/health/noise-induced-hearing-loss). This is a comparison level only. |
| Background | 35 dBA of steady pink noise is an adjustable example. Uploaded files carry no calibrated level. Enter a measured on-sound level at 1 m when available. |

The literature and standards above are background references from model knowledge. Their full texts could not be checked here. No sample level is a device measurement. Equal dBA cannot guarantee equivalent perceived loudness or output from a specific speaker.

## Survey provenance and limits

CDC/NCHS NHANES audiometry, via [nhanes-helpy 1.0.0](https://pypi.org/project/nhanes-helpy/1.0.0/) by Christopher Hereau (CC BY 4.0, reshaped) and [nhanes 0.5.1](https://pypi.org/project/nhanes/0.5.1/) (MIT, age and questionnaire check). Public US survey data, no CDC endorsement.

- The extract contains 100 exam rows per cycle. Retained records come from 1999–2000, 2001–02, 2003–04, 2005–06, 2007–08, 2009–10, 2015–16, 2017–18 and 2017–March 2020. Duplicate survey IDs are removed. None of the 2011–12 candidates had sufficient evidence for the age split.
- Most groups follow from exam eligibility and age-specific markers. The rule agreed with all 40 overlapping known ages checked. We excluded 188 uncertain age groups and 9 incomplete audiograms, leaving 709. Selection may favor complete exams. The 20–39 group skews young.
- Full CDC transport files were unavailable. The optional `scripts/build_from_cdc.py` can read locally supplied AUX and DEMO files under `data/cdc/` or fetch them where CDC access is allowed. It uses reported ages (some top-coded) and pooled examination or audiometry subsample weights. Its XPT reader was tested on generated fixtures and its age join on real package rows. The complete CDC pipeline and population weights remain unverified. Running it and then `./test.sh` replaces the sample results, making the figures and media here obsolete.
- This is a screening estimate for an attentive person without hearing aids, limited to 500–8000 Hz. It cannot predict waking, understanding, attention or individual safety. Playback approximates loss by attenuating frequencies. There has been no trial, clinical validation or safety certification. Never use the results to modify a life-safety alarm.

## Credits

Claude Code produced the earlier implementation and text. OpenAI Codex revised the model, data checks, browser setup, documentation and demo. No AI service runs in the app. See [REUSED.md](REUSED.md).

React, Vite, TypeScript, Vitest, Testing Library, jsdom, Playwright, NumPy, pandas, pyreadstat, pytest and PySide6 QtWebEngine (LGPL, tests only). Atkinson Hyperlegible is distributed under the SIL Open Font License. ffmpeg encodes the demo. The app generates all samples in `src/engine.ts`. Apple owns the macOS sound files and only derived measurements are included. The model draws on ISO 226 and ISO 389-7 free-field hearing thresholds, IEC 61672 A-weighting and Glasberg and Moore (1990) auditory filters.
