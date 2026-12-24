# Audibility model

Two programs implement this page separately: `src/engine.ts` (the app) and `scripts/check_claim.py` (numpy).

**1. Spectrum.** Mix to mono. Cut into Hann-windowed frames of N samples, N = smallest power of two ≥ 0.15 s, hop N/2
(a shorter sound is zero-padded to one frame). Keep frames whose power is within 10 dB of the loudest frame. Average their power spectra.

**2. Level.** The user gives the level in dBA at 1 m while the sound is on. Scale the spectrum so its A-weighted sum
(IEC 61672 formula, 20 Hz–20 kHz) equals that level. Uploaded files carry no calibration, so only the *shape* of their spectrum is used.

**3. Auditory bands.** Cam(f) = 21.4·log10(0.00437 f + 1) (Glasberg & Moore 1990). For centres from Cam(500 Hz) to Cam(8000 Hz) in steps
of 0.25, sum power within ±0.5 Cam using only bins from 500 through 8000 Hz. Each band uses its power centroid. Out-of-range energy still contributes to the overall level in step 2.

To suppress leakage at each boundary, inspect local peaks within three bins of the nearest boundary bin. Estimate each peak by parabolic interpolation of three log powers. If its estimated centre lies outside 500–8000 Hz by more than 0.2 Hz, exclude that peak and its three neighbours on either side. The tolerance applies only to peak estimation. The bin limits stay strict. Reject an analysis if less than 0.5% of the total A-weighted energy remains, or if no band exceeds 0.0001 times the overall A-weighted power. These engineering cutoffs suppress residual energy and are not clinical thresholds. Finite resolution may also exclude part of a genuine boundary tone. The hearing simulation removes out-of-range frequencies.

**4. Path.** Level at listener = level at 1 m − D·log2(distance in m) − doors·loss(f).
D is dB lost per doubling of distance: 6 outdoors, less indoors. loss(f) is interpolated on log-frequency.

**5. Threshold.** Person's threshold in dB SPL = better-ear hearing level (interpolated on log-frequency between the 7 CDC test
frequencies) + ISO 226/389-7 free-field reference threshold (interpolated on log-frequency).
"No response" (code 666) counts as 120 dB HL. "Could not obtain" (888) counts as missing for that ear.
A person with a frequency missing in both ears is left out. 1000 Hz uses the first reading, or the retest if the first is missing.

**6. Noise.** Pink noise (equal power per octave, 20 Hz–20 kHz) at the given dBA at the listener. It masks a band when its power inside one
ERB = 24.7·(0.00437 f + 1) Hz at the band frequency exceeds the band's level.

**7. Decision.** A person can detect the sound if any band is at or above both their threshold and the noise.
Margin = the largest value over bands of level − max(threshold, noise).

**8. Shares.** Share missing = weight of people with margin < 0 ÷ weight of the group. Weights are all 1 for the bundled headline. A separate comparison uses only 1999–2004 records with matching subsample weights, as detailed in CHECKS.md.
Interval = Wilson 95 % with n = (Σw)²/Σw².

**9. Room range.** Recount the 70+ group over every mix of level −5/0/+5 dB, background noise −10/0/+10 dB, distance drop 3/current/6 dB
per doubling, and door loss −5/0/+5 dB at each frequency (never below 0). The page reports the smallest and largest counts, and in how many
rooms a replacement does better or worse. Each distinct room counts once: when the current drop is already 3 or 6 dB there are 54 rooms, not 81. The page also moves each assumption alone, and opens or adds a door. At 1 m the distance drop, and
with no door the door loss, has nothing to change and is left out.

**10. Search.** Candidates are sine, square and paired (f and 1.5f) tones every sixth of an octave from 500 Hz (2000 Hz for the small buzzer) to 4000 Hz,
plus the 520 Hz square wave. Each is synthesized as the finished four-second sound in the export rhythm and scored by steps 1 to 8. Fewest misses in the
chosen group wins, then fewest misses overall, then the largest summed margin. `check_claim.py` makes its own WAV of every candidate and confirms that none beats the pick.

**11. Hearing rules** (`scripts/check_assumptions.py`). Recount with every threshold moved by −5, +5 or +10 dB, with no noise limit, and with the tone required to exceed the noise in
step 7 by −4, +5 or +10 dB.

**12. Room cross-check** (`scripts/check_assumptions.py`, outside the app). Replaces step 4 with textbook acoustics:
door panel loss = 20·log10(mass × f) − 47 dB, in parallel with an open gap under it; near room by direct plus reverberant sound, 1/(4π) + 4/A;
next room by door loss − 10·log10(door area / A); A = 0.161·V/T60.

### Default assumptions and sensitivity

For each octave centre in the door table, use a 7 kg/m² panel and an open fraction of 0.010 / 2.0. For mass-law loss L, the composite transmission is (1 − open fraction) × 10^(−L/10) + open fraction. Round −10 log10(transmission) to the nearest dB. The alternate room calculation uses unrounded values. Both share that assumption. The default distance drop of 4 dB per doubling is between furnished-room and free-field reference cases. The source levels are scenario inputs. [CHECKS.md](CHECKS.md) lists their references.

Room ranges are unweighted counts with door count held fixed. The open-door and extra-door comparisons vary that count separately. The Wilson calculation in the engine is not displayed as a confidence interval for the nonrandom extract. The 2017–18 age check joins the packaged exam rows with published ages, reuses step 7 and summarizes the answers to DLQ010 separately. DLQ010 is never an input to the detection model.


### Reference and repeat splits

For each sample, generate a band-limited 520 Hz square wave with the same pulse pattern, on-sound dBA and scene. The reference is also one of the search candidates, except when the small-buzzer limit excludes it, so the search never returns a tone that does worse than it. For uploads the comparison and export use the same generated short-beep pattern. The WAV files encode digital samples only. Hardware needs calibration to reproduce the modeled levels.

The bundled survey excludes the combined 2017–March 2020 release before joining ages. Repeated IDs are errors. For the separate Python stability check, group equal seven-threshold vectors together and randomly split the distinct older profiles into selection and scoring halves with seed 1. In each split, minimize selection-set misses over independently synthesized sine, square and paired tones in the timer rhythm, leaving out the 520 Hz reference and breaking ties in generation order. Compare the selected tone on the scoring half with both the timer and the 520 Hz reference using the timer scene. These are repeated internal comparisons on one sample.
