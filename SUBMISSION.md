# FRONTIER//26 submission answers

The organisers' pages state no length limits. Fill every [[OWNER: ...]] before pasting. The deadline shown on Devpost is 25 December 2026, 10:15 am GMT+5:30. The rules page says 11 December AoE, so trust the live Devpost countdown and submit early.

## Project title

Unheard

## Short description

Check whether an alert beep might be missed by older listeners, hear it as one of them would in the model, and download a lower replacement tone. Built on hearing thresholds from US survey data.

## Selected track

SHIP (Buildathon)

## Problem statement and proposed solution

A beep that is plain to its designer can be below an older listener's threshold. In the data used here, the typical person aged 70 and over needs a 4000 Hz tone 45 dB stronger than the typical person under 20; at 500 Hz the gap is 15 dB.

Unheard is for an appliance engineer or app sound designer checking an alert before shipping it. Choose a generated sample or load a WAV or MP3, set the room, and see which of 621 measured audiograms would miss it in the model. Listen as one anonymous participant, search for a tone at the same dBA that reaches more people, and download it.

For a generated 4000 Hz kitchen timer (65 dBA at 1 m, listener 5 m away, one closed door), the model gives 153 of 220 participants aged 70 and over missing it, and 27 for a 560 Hz replacement. A standard 520 Hz square wave gives 32. These are model estimates, not observed outcomes.

## Key features and intended impact

Features:
- Misses by age group, one mark per audiogram
- Range across 81 room scenarios shown beside the headline
- Listening simulation for one participant, with a threshold plot
- Tone search, with an option limiting it to 2000 Hz and up for a tiny buzzer
- WAV download
- Your own WAV or MP3, processed on your device
- Blind listening trial with silent trials and CSV export
- A separate Python recount of the app's figures

Intended impact: help designers notice, before a product ships, that an alert's pitch may leave older users out, and give them a candidate to test on hardware. The impact has not been measured. No designer or listener has tried it in a study.

## Team information and roles

[[OWNER: full name(s)]]. Solo project: direction, decisions and submission. [[OWNER: adjust the role wording, or add team members and their roles]]

AI coding agents (Claude, through Claude Code) did most of the building, and helped with the text and any AI-generated media. OpenAI Codex also revised the project.

## Tools and technologies

TypeScript, React, Vite, Web Workers and the browser's Web Audio; Python with NumPy, pandas and pyreadstat; Vitest, Testing Library, jsdom, Playwright and pytest for tests; PySide6 QtWebEngine as a test browser fallback; Node.js, npm and Bash; ffmpeg for video encoding; a synthetic voice for the video narration. AI tools: Claude through Claude Code, and OpenAI Codex. The app calls no AI model and no external API.

## SHIP: working demo link or accessible prototype

[[OWNER: public demo link. SHIP requires one. The repository includes .github/workflows/pages.yml, which has not been run: set Settings > Pages > Source to "GitHub Actions", push to main, then open the link in a private window.]]

Local alternative: `./run.sh`, then http://localhost:8000 (Node.js 22.18+).

## SHIP: demo video or screenshots

Video: media/demo.mp4, a narrated screen walkthrough of the page. It has no captions and does not play the app's sounds; judges can play those in the demo. [[OWNER: watch it once, upload it and paste the public link]]
Screenshots: media/result.png, media/listen.png, media/fix.png

## SHIP: source repository

[[OWNER: repository link, checked to be accessible to judges]]

## SHIP: explanation of technologies used

The app is a static React and TypeScript site built with Vite. A web worker computes the spectrum of each sound, applies distance and door losses, compares each auditory band with each person's threshold and the background noise, and searches candidate tones. Survey data is bundled as a JSON file, so there is no server, account or database. A NumPy program implements the same written method (SPEC.md) and recounts the figures: 80 of 80 group results agree, and no candidate beats the app's pick in 92 searches. That checks the arithmetic, not real-world accuracy.

## SPARK fields (for reference only)

This entry is SHIP. The rules do not allow the same project in multiple tracks unless the organisers permit it. Use these only if the form asks.

**Detailed problem explanation.** Hearing loss with age is larger at high pitches, and many electronic alerts are high-pitched. A missed timer, washer or device alert matters to the person who did not hear it, and the designer, who may hear it easily, gets no signal that anything is wrong. The affected group considered here is older adults without hearing aids.

**Solution explanation.** Apply the designer's own sound and room to individual measured audiograms, show who falls below threshold, let the designer listen to an approximation, and search for a better tone at the same dBA.

**Research and references.** CDC/NCHS NHANES audiometry; Bruck and Thomas (2007), Fire Protection Research Foundation, on waking adults who are hard of hearing with a 520 Hz square wave; NFPA 72; ISO 24500, ISO 24501, ISO 7029, ISO 226, ISO 389-7, ISO 7731; Glasberg and Moore (1990); Lin, Niparko and Ferrucci (2011), https://doi.org/10.1001/archinternmed.2011.506. These were cited from the AI builder's knowledge and their full texts were not opened. [[OWNER: open the ones you rely on and confirm them]]

**Originality, feasibility and impact.** Low-frequency alarms and standards for accessible product signals already exist, so the low tone itself is not new. What this adds is a tool that runs a specific recording in a specific room against individual audiograms and hands back a file. It is feasible as shown: a working static web app with no running costs on a server side. Remaining work is validation with listeners and measured hardware. Impact is potential, not demonstrated.

**PDF, presentation or visual proposal.** deck.html (10 slides), with a PDF copy at media/deck.pdf. [[OWNER: check the PDF before uploading it]]

## Disclosure of third-party tools, datasets, APIs, open-source components and AI-generated resources

**AI.** AI coding agents (Claude, through Claude Code) did most of the building, and helped with the text and any AI-generated media. OpenAI Codex revised the model, data checks, browser setup, documentation and demo. The screenshots and the demo video show the real page. The video's narration is a synthetic voice reading the agent-written steps in demo.json; it has no captions and none of the app's sounds. [[OWNER: name the voice tool used for the narration]]

**Earlier work.** No earlier project code is used.

**Data.** CDC/NCHS NHANES audiometry and demographics data, cycles 1999–2000, 2001–02, 2003–04, 2005–06, 2007–08, 2009–10, 2015–16 and 2017–18. Obtained through nhanes-helpy 1.0.0 by Christopher Hereau (CC BY 4.0, reshaped here) and nhanes 0.5.1 (MIT). The CDC does not endorse this project.

**Sources for hearing-threshold conversion, door loss and alarm sounds.**
- Thresholds and weighting: ISO 226 and ISO 389-7 free-field values, IEC 61672, Glasberg and Moore (1990)
- Door and distance loss: Bies and Hansen, *Engineering Noise Control*; Schultz (1985), ASHRAE Transactions 91(1). The 7 kg/m² door panel and 10 mm gap are assumptions
- Alarm sounds and levels: Bruck and Thomas (2007), NFPA 72, UL 217, ISO 7731, ISO 24500, ISO 24501, NIDCD noise guide

**Open-source components and licences.**
- React, react-dom, Vite, @vitejs/plugin-react, Vitest, Testing Library, jsdom, pytest: MIT
- TypeScript, Playwright, pyreadstat: Apache-2.0
- NumPy, pandas: BSD-3-Clause
- PySide6 QtWebEngine: LGPL (tests only)
- mosqito 1.2.1 (Apache-2.0) and acoustic-toolbox 0.2.2 (BSD-3-Clause): two tables read for a cross-check; their code does not run or ship
- ffmpeg: video encoding only, not distributed

**Fonts and icons.** Atkinson Hyperlegible, SIL Open Font License 1.1. The page icon is a small inline SVG made for this project. No icon library.

**Sound samples.** All five samples in the app (kitchen timer, smoke alarm, medical device, washing machine, low square wave), the 520 Hz references and the replacements are synthesized by the project's code. No real product was recorded or measured, and the levels are assumptions. A separate comparison analyses 14 alert files shipped with macOS 27.3; they belong to Apple, are not included, and only derived figures are.

**APIs and hosting.** No external API at run time. Packages are downloaded from npm and PyPI at setup. [[OWNER: hosting service used for the demo link, for example GitHub Pages, and for the video]]

**Results.** Results are model estimates from US survey data under stated assumptions. There was no user trial, clinical validation or safety certification.

## Submission through Devpost

[[OWNER: register, select SHIP, paste the answers above, check every link while signed out, and press submit before the deadline]]
