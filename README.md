# Unheard

**Demo:** [[OWNER: public demo link]] · **Source:** [[OWNER: repository link]] · [narrated screen walkthrough](media/demo.mp4)

**Who might miss your timer?** Unheard is for an appliance engineer or app sound designer checking an alert before it ships. Pick a generated sample or load a WAV or MP3, set the room, hear the sound through one anonymous measured audiogram, and download a replacement tone at the same modeled dBA.

[![153 of 220 participants aged 70 and over miss the generated timer in the model, with the range across rooms](media/result.png)](media/demo.mp4)

FRONTIER//26, SHIP track.

## The problem

A beep that is plain to its designer can be below the threshold of an older listener. In this data, the typical person aged 70 and over needs a 4000 Hz tone 45 dB stronger than the typical person under 20. At 500 Hz the gap is 15 dB. Product-signal standards give rules and studies give averages. Unheard applies your own sound and room to individual audiograms.

## Run it

Needs Node.js 22.18+ with npm, and Bash. The checks also need Python 3.14 with pip and venv. First setup downloads from npm and PyPI. No account, API key or database.

```sh
./run.sh              # builds, then serves http://localhost:8000
PORT=12416 ./run.sh   # another port
./test.sh             # rebuilds figures, runs unit and browser tests
```

After installation the demo works offline, and audio stays on your device.

## Hear it, then fix it

1. The page opens on a generated 4000 Hz kitchen timer: 65 dBA at 1 m, listener 5 m away, one closed door, 35 dBA background.
2. Start with low volume. Under **Hear it as they would**, compare healthy young hearing with one participant's.
3. Select **Find a better sound**, play the replacement and download the WAV.
4. Tick the tiny buzzer box to limit the search to 2000 Hz and up, or open the door.

| Listen | Small-buzzer result |
|---|---|
| ![Playback and threshold plot](media/listen.png) | ![Small-buzzer result and WAV download](media/fix.png) |

## How it works

1. **Spectrum.** The sound is cut into frames and scaled to the dBA you give. Only its 500–8000 Hz content is tested.
2. **Room.** Distance and closed doors remove level at each frequency.
3. **Hearing.** A person detects the sound if any auditory band reaches both their threshold and the background noise.
4. **Search.** Sine, square and paired tones are each synthesized as a finished four-second sound and scored the same way.

The app is React and TypeScript, built with Vite, with the heavy work in a web worker ([src/engine.ts](src/engine.ts)). A separate NumPy program ([scripts/check_claim.py](scripts/check_claim.py)) implements the same written method ([SPEC.md](SPEC.md)). No AI model runs in the app.

## Measured results

"Measured" means computed by this software from measured hearing thresholds. No one listened to these sounds in a study. Counts are participants aged 70 and over, of 220, in a small unweighted US extract. Run `./test.sh` first.

| Result | Reproduce with |
|---|---|
| 4000 Hz timer: 153 miss it. 560 Hz replacement: 27. 520 Hz square wave: 32 | `node scripts/results.ts`, then `.venv/bin/python scripts/check_claim.py` |
| Across 81 room scenarios: timer 121–220, replacement 12–220. Replacement does better in 76, ties in 5 | `.venv/bin/python scripts/check_claim.py` |
| All doors open: timer 57, replacement 4 | `node scripts/results.ts` |
| Tiny buzzer (2000 Hz and up): 100 | `.venv/bin/python scripts/check_claim.py` |
| App and Python agree on 80 of 80 group figures; no candidate beats the app's pick in 92 searches | `.venv/bin/python scripts/check_claim.py` |
| Second room calculation: timer 153 (137–176), replacement 31 (20–73) | `.venv/bin/python scripts/check_assumptions.py` |
| Hearing thresholds moved by -5 to +10 dB: timer 137–176 | `.venv/bin/python scripts/check_assumptions.py` |
| 37 people with published ages of 70+: 29 miss the timer, 4 the replacement | `.venv/bin/python scripts/check_survey.py` |
| macOS 27.3 alerts: Ping missed by 32, Sosumi by 45 (needs those system files) | `node scripts/real_sounds.ts` |

Most of the gain over the timer comes from moving to a low tone: the 520 Hz reference gets 32 against the search's 27. The full tables, rule-by-rule sensitivity and settings are in [CHECKS.md](CHECKS.md).

## Limits

- A screening estimate for an awake, attentive person without hearing aids. It says nothing about waking, understanding or individual safety. Never use it to modify a life-safety alarm.
- Model estimates from US survey data under stated assumptions. There was no user trial, clinical validation or safety certification.
- The sample is 621 audiograms from a public NHANES extract. It is small, unweighted, and most age groups are inferred. It is not a national estimate. The full CDC file pipeline is unverified.
- Sample sounds are generated. No product speaker was recorded or measured, and their levels are assumptions.
- Downloaded WAVs have no calibrated level. Test them on the intended hardware.
- Threshold error moves the counts a lot. In the hardest modeled rooms nobody aged 70+ hears either sound.
- The page includes a blind listening trial. No person has taken it.

## Data, sources and reuse

- **Data.** CDC/NCHS NHANES audiometry and demographics, cycles 1999–2000, 2001–02, 2003–04, 2005–06, 2007–08, 2009–10, 2015–16 and 2017–18, via [nhanes-helpy 1.0.0](https://pypi.org/project/nhanes-helpy/1.0.0/) by Christopher Hereau (CC BY 4.0, reshaped here) and [nhanes 0.5.1](https://pypi.org/project/nhanes/0.5.1/) (MIT). The CDC does not endorse this project.
- **Threshold conversion.** ISO 226 and ISO 389-7 free-field values, IEC 61672 A-weighting, Glasberg and Moore (1990) auditory filters.
- **Door and distance loss.** Bies and Hansen, *Engineering Noise Control*; Schultz (1985), ASHRAE Transactions 91(1).
- **Alarm sounds.** Bruck and Thomas, *Waking effectiveness of alarms for adults who are hard of hearing* (Fire Protection Research Foundation, 2007); NFPA 72; ISO 24500 and 24501; ISO 7029; ISO 7731; UL 217.
- These references were written from the AI builder's knowledge. Their full texts were not opened.
- **Software.** React, react-dom, Vite, @vitejs/plugin-react, Vitest, Testing Library, jsdom (MIT); TypeScript, Playwright (Apache-2.0); NumPy, pandas (BSD-3-Clause); pyreadstat (Apache-2.0); pytest (MIT); PySide6 QtWebEngine (LGPL, browser tests only). ffmpeg encodes the video.
- **Font.** Atkinson Hyperlegible, SIL Open Font License 1.1.
- **Cross-check only.** Tables from mosqito 1.2.1 (Apache-2.0) and acoustic-toolbox 0.2.2 (BSD-3-Clause) are compared with ours. Their code does not run.
- **Reuse.** No earlier project code is used. [REUSED.md](REUSED.md) records the revision rounds on this implementation.
- The macOS alert sounds belong to Apple and are not included; only derived figures are.

## AI use

Unheard was built with Claude agents (through Claude Code) and OpenAI Codex, directed by the entrant. The agents did most of the building. They also wrote the text, the screenshot script and the walkthrough steps in [demo.json](demo.json). The narration in [the video](media/demo.mp4) is a synthetic voice reading those steps. The video has no captions and does not play the app's sounds; hear those in the app. The sample sounds are synthesized by the app's code, not by an AI audio model.
