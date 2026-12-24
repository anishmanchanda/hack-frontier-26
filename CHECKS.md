# Checks, settings and data provenance

Back to the [README](README.md). Equations are in [SPEC.md](SPEC.md). Run `./test.sh` once before the individual commands.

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

The test script handles restricted macOS paths automatically. The committed `media/demo.mp4` is a narrated screen walkthrough following [demo.json](demo.json), with no captions and none of the app's sounds. `scripts/make_video.mjs` is a separate recorder for a captioned version with the app's clips; it did not produce the committed video. Running it needs Chrome and ffmpeg and overwrites `media/demo.mp4` and the screenshots.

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

## What remains to validate

The page has a **blind listening trial** to collect the missing evidence. After a search, it plays the original, the 520 Hz reference, the replacement and silence four times each in a hidden random order, matched in dBA. A helper records whether the listener signalled, then downloads a CSV. It has been tested only by software. No person has taken it.

The hearing thresholds are measured. Detection of these sounds is modeled. There are no observed detection outcomes for these clips, calibrated room or device measurements, designer usability sessions or public deployment in this build.

For a future trial, freeze the timer, 520 Hz reference and candidate before testing. Verify the output spectrum and on-sound level of each exported file on the intended hardware with a calibrated meter at 1 m and at the listener. Record background and room losses. With appropriate oversight and consent, compare randomized, level-matched clips and silent trials against predictions from independent audiograms. Report false alarms, misses and paired differences by room and hardware. Separately observe appliance and notification designers importing, calibrating, comparing and exporting a real alert. The current simulations cannot substitute for those checks.

