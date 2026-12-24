# Unheard

[Open the local demo after running ./run.sh](http://localhost:8000/) · [Watch the 102-second captioned video with sound](media/demo.mp4) · [Listen screen](media/listen.png) · [Small-buzzer result](media/fix.png)

**Who might miss your timer?** Unheard helps an appliance engineer or app sound designer check an alert before shipping it. Pick a generated sample or load a WAV or MP3, adjust the room, listen through one anonymous audiogram, and export a replacement at the same modeled dBA.

[![The generated timer falls below the modeled detection threshold for 153 of 220 older participants. The same page shows the range across different rooms.](media/result.png)](media/demo.mp4)

FRONTIER//26 · SHIP · Solo project. The demo is local. This sandbox could not publish it. [The included workflow](.github/workflows/pages.yml) publishes to GitHub Pages on a push to `main`, once Pages > Source is set to GitHub Actions in the repository settings. It has not been run.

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
| 4000 Hz timer | 1 of 142 | 3 of 98 | 14 of 161 | **153 of 220** | 121 to 220 |
| 560 Hz replacement | 1 of 142 | 1 of 98 | 0 of 161 | **27 of 220** | 12 to 220 |

For comparison, the [520 Hz square wave](public/samples/timer-520.wav) in the timer’s rhythm gives **32 of 220** modeled misses at the same level, versus **27** for the [560 Hz candidate](public/samples/timer-fix.wav). Most of the improvement over the timer already comes from switching to the reference. The search includes the reference and scores every candidate as its finished four-second sound. The separate Low square wave preset uses the alarm scenario, so it answers a different question.

With all doors open, the timer count drops to **57 of 220**. A second closed door takes it to 220. The scenario grid varies source level, background, distance drop and loss per door while holding door count fixed. Each distinct room counts once, so a distance drop of 3 or 6 dB gives 54 rooms instead of 81. The replacement improves the count in 76 scenarios and ties in the remaining 5. Restricting the search to 2000 Hz and above gives 100 misses under the starting assumptions.

| Listen to a simulation | Restrict the speaker range |
|---|---|
| ![Playback and threshold plot](media/listen.png) | ![Small-buzzer result and WAV download](media/fix.png) |

## What the checks establish

[App results](public/app-results.json) · [Python recount](public/check.json) · [Room calculations](public/assumptions.json) · [Age check](public/survey-check.json) · [Product sounds](public/real-sounds.json) · [Equations](SPEC.md)

- **Arithmetic.** The Python and TypeScript implementations agree on 80 group results, including the 520 Hz comparisons, and 10 room ranges. Both use the same extracted survey data, app-generated WAVs and written equations. Shared errors remain possible.
- **Search.** Python synthesizes its own WAV of every candidate and rescores all of them in 92 searches: every sample with and without the buzzer limit, and the timer at each level from 50 to 90 dBA. No candidate beats the app's pick in any of them.
- **Constants.** [A script](scripts/check_constants.py) compares our threshold-in-quiet values with those in mosqito 1.2.1 (identical at all 14 frequencies) and our A-weighting with the IEC 61672 table in acoustic-toolbox 0.2.2 (within 0.05 dB from 500 to 8000 Hz). These are second sources, not the standards themselves.
- **Stability within this sample.** Python separately generates its candidates, leaving out the 520 Hz reference. The 220 older records have distinct better-ear profiles. For each of 200 seeded splits, Python selects one candidate on half the profiles and scores the other half. The mean reduction in modeled misses was 57.2 percentage points versus the timer and 2.1 versus the 520 Hz reference. The smallest reduction versus the timer was 47.3 points. The same people and assumed room recur across splits. There is no external validation.
- **Room sensitivity.** A second calculation shares the door model and replaces the distance rule with direct and reverberant sound. It gives 153 timer misses and 31 replacement misses. Varying panel mass, gap, volume and reverberation gives 137–176 and 20–73 respectively. Neither room has been measured.
- **Published ages.** A separate join of the 2017–18 package files finds 37 people aged 70+ with complete thresholds. Of these, 29 miss the timer in the model and 4 miss the replacement. The timer count includes 13 of 13 reporting serious hearing difficulty and 16 of 24 reporting none (NHANES DLQ010). That question concerns everyday hearing. No participant heard these demo sounds as part of the study.
- **Real product example.** For a designer selecting a desktop notification, we analyzed 14 actual macOS 27.3 alert files at the timer's assumed level and room. The model flags 32 of 220 for Ping and 45 for Sosumi. Bottle has insufficient usable energy for an estimate. Five scored alerts have most of their energy outside the modeled range. Their counts may substantially overstate misses. These are shipped audio files. No physical speaker was recorded and no listener or professional provided feedback.

After `./test.sh`, the individual commands on a standard checkout are

```sh
.venv/bin/python scripts/extract_from_packages.py
.venv/bin/python scripts/build_people.py
node scripts/results.ts
.venv/bin/python scripts/check_constants.py
node scripts/real_sounds.ts
.venv/bin/python scripts/check_assumptions.py
.venv/bin/python scripts/check_survey.py
.venv/bin/python scripts/check_claim.py
```

The test script handles restricted macOS paths automatically. To record again on a machine with Chrome and ffmpeg, run `node scripts/make_video.mjs` after the build. The recorder captures the page, adds captions and mixes the same worker-generated clips.

## Evidence and prior work

- **Low-frequency alarms.** Bruck and Thomas, *Waking effectiveness of alarms for adults who are hard of hearing* (Fire Protection Research Foundation, 2007), compared a 520 Hz square wave with a high-frequency signal during sleep. NFPA 72 covers low-frequency signals in certain sleeping areas. The demo's awake detection model cannot confirm waking effectiveness.
- **Age and product signals.** ISO 24500:2010 and ISO 24501:2010 address accessible consumer product signals and their levels. ISO 7029 describes hearing thresholds by age. Unheard lets a designer apply a recording to individual audiograms, vary the room and export a candidate for testing.
- **Prevalence.** Lin, Niparko and Ferrucci, [Hearing loss prevalence in the United States](https://doi.org/10.1001/archinternmed.2011.506) (2011), estimated national prevalence using NHANES. In this extract, 126 of 220 older participants have a mean above 25 dB HL across 500, 1000, 2000 and 4000 Hz using the better ear at each frequency. That calculation can switch ears and does not reproduce a clinical better-ear pure-tone average.

### Where the settings come from

| Input | Basis and limits |
|---|---|
| Closed door | Field-incidence mass law and parallel transmission paths, Bies and Hansen, *Engineering Noise Control*. The assumed 7 kg/m² panel and 10 mm gap under a 2 m door yield rounded losses of 20, 22, 23, 23 and 23 dB from 500 to 8000 Hz. See [the calculation](scripts/check_assumptions.py). |
| Distance | Geometric spreading gives about 6 dB per doubling outdoors. Schultz (1985), *Relationship between sound power level and sound pressure level in dwellings and offices*, ASHRAE Transactions 91(1), gives roughly 3 dB per doubling indoors. The demo uses an adjustable 4 dB between those bounds. |
| Timer | ISO 7731:2003 uses 65 dBA as a reception-area benchmark for danger signals. We borrow it for a generated 1 m scenario. It is no specification for a kitchen timer. |
| Alarm and low square | UL 217 smoke alarm reference of 85 dBA at 10 feet, converted using the initial distance rule to 91 dBA at 1 m. Both signals use the same starting level. |
| Medical and washer examples | 60 dBA, the lower end of normal conversation in the [NIDCD noise guide](https://www.nidcd.nih.gov/health/noise-induced-hearing-loss). This is a comparison level only. |
| Background | 35 dBA of steady pink noise is an adjustable example. Uploaded files carry no calibrated level. Enter a measured on-sound level at 1 m when available. |

### Detection and masking rules

The model says a sound is detected when one hearing filter receives at least the person's threshold and at least the background noise power in that filter.

| Rule | Basis | Weakness |
|---|---|---|
| Threshold | Measured by NHANES with pure tones over headphones, in 5 dB steps. The free-field reference comes from ISO 226 and ISO 389-7. | Free field, one listener facing the source. Real rooms, attention and the test's own repeat error all shift it. |
| Noise | A tone near the noise power in one auditory filter is around the limit of detection for good ears (Glasberg and Moore 1990 give the filter width). | Damaged ears have wider filters, so they need more. The noise is assumed steady and pink. |
| Several components | Any one audible band is enough. | Ignores added loudness across bands, and beeps under about 0.2 s are harder to hear. |

We have not validated either rule on these sounds. This recount of the 220 older records shows how much each one matters in the starting room.

| Rule | Timer | 520 Hz square | 560 Hz replacement |
|---|---|---|---|
| As used in the app | 153 | 32 | 27 |
| Every threshold 5 dB better | 137 | 20 | 19 |
| Every threshold 5 dB worse | 164 | 53 | 47 |
| Every threshold 10 dB worse | 176 | 81 | 73 |
| No masking by background noise | 153 | 31 | 27 |
| Tone heard 4 dB below the noise | 153 | 31 | 27 |
| Tone must exceed the noise by 5 dB | 153 | 33 | 27 |
| Tone must exceed the noise by 10 dB | 153 | 33 | 27 |

Threshold error moves the counts far more than masking does here, because the path loss leaves the sound near older listeners' thresholds and well above the assumed noise. In a noisy room that would change.

The literature and standards above are background references from model knowledge. Their full texts could not be checked here. No sample level is a device measurement. Equal dBA cannot guarantee equivalent perceived loudness or output from a specific speaker.

## Survey provenance and limits

CDC/NCHS NHANES audiometry, via [nhanes-helpy 1.0.0](https://pypi.org/project/nhanes-helpy/1.0.0/) by Christopher Hereau (CC BY 4.0, reshaped) and [nhanes 0.5.1](https://pypi.org/project/nhanes/0.5.1/) (MIT, age and questionnaire check). Public US survey data, no CDC endorsement.

- Each cycle in the source package has 100 exam rows. Retained records come from 1999–2000, 2001–02, 2003–04, 2005–06, 2007–08, 2009–10, 2015–16 and 2017–18. We exclude the entire overlapping 2017–March 2020 release because participants can have different IDs in the two releases. Repeated survey IDs fail the build. No 2011–12 candidate had sufficient evidence for the age split.
- Reported ages take precedence. We joined the packaged demographic samples by cycle and survey ID and used the additional 2017–18 age file. Of the 621 complete audiograms, 89 have reported ages. Other groups follow from exam eligibility and age-specific markers. The rule agreed in all 41 cases where both sources gave a group before the completeness filter. We excluded 188 uncertain age groups and 6 incomplete audiograms. Selection may favor complete exams. The 20–39 group skews young.
- In the 1999–2004 subset only, the general and audiometry-specific copies of the subsample weight match. We use two thirds of WTSAU4YR for the first two cycles and one third of WTSAU2YR for the third. Expand the survey weights comparison below the chart to compare the same records with and without weighting. For the timer this covers 80 records aged 20–39 and 161 aged 40–69. These weights cannot repair selection into the extract. We lack matching weights for the later cycles, including all 70+ records. The headline and optimization use unweighted counts.
- Full CDC transport files were unavailable. The optional `scripts/build_from_cdc.py` can read locally supplied AUX and DEMO files under `data/cdc/` or fetch them where CDC access is allowed. It uses reported ages (some top-coded) and pooled examination or audiometry subsample weights. Its XPT reader was tested on generated fixtures and its age join on real package rows. The complete CDC pipeline and population weights remain unverified. Running it and then `./test.sh` replaces the sample results, making the figures and media here obsolete.
- This is a screening estimate for an attentive person without hearing aids, limited to 500–8000 Hz. It cannot predict waking, understanding, attention or individual safety. Playback approximates loss by attenuating frequencies. There has been no trial, clinical validation or safety certification. Never use the results to modify a life-safety alarm.

### What remains to validate

The page has a **blind listening trial** to collect the missing evidence. After a search, it plays the original, the 520 Hz reference, the replacement and silence four times each in a hidden random order, matched in dBA. A helper records whether the listener signalled, then downloads a CSV. It has been tested only by software. No person has taken it.

The hearing thresholds are measured. Detection of these sounds is modeled. There are no observed detection outcomes for these clips, calibrated room or device measurements, designer usability sessions or public deployment in this build.

For a future trial, freeze the timer, 520 Hz reference and candidate before testing. Verify the output spectrum and on-sound level of each exported file on the intended hardware with a calibrated meter at 1 m and at the listener. Record background and room losses. With appropriate oversight and consent, compare randomized, level-matched clips and silent trials against predictions from independent audiograms. Report false alarms, misses and paired differences by room and hardware. Separately observe appliance and notification designers importing, calibrating, comparing and exporting a real alert. The current simulations cannot substitute for those checks.

## Credits

Claude Code produced the earlier implementation and text. OpenAI Codex revised the model, data checks, browser setup, documentation and demo. No AI service runs in the app. See [REUSED.md](REUSED.md).

React, Vite, TypeScript, Vitest, Testing Library, jsdom, Playwright, NumPy, pandas, pyreadstat, pytest and PySide6 QtWebEngine (LGPL, tests only). Atkinson Hyperlegible is distributed under the SIL Open Font License. ffmpeg encodes the demo. Two tables are read from mosqito and acoustic-toolbox for the constants check. None of their code runs or ships. The app generates all samples in `src/engine.ts`. Apple owns the macOS sound files and only derived measurements are included. The model draws on ISO 226 and ISO 389-7 free-field hearing thresholds, IEC 61672 A-weighting and Glasberg and Moore (1990) auditory filters.
