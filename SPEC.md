# Audibility model

Two programs implement this page separately: `src/engine.ts` (the app) and `scripts/check_claim.py` (numpy).

**1. Spectrum.** Mix to mono. Cut into Hann-windowed frames of N samples, N = smallest power of two ≥ 0.15 s, hop N/2
(a shorter sound is zero-padded to one frame). Keep frames whose power is within 10 dB of the loudest frame. Average their power spectra.

**2. Level.** The user gives the level in dBA at 1 m while the sound is on. Scale the spectrum so its A-weighted sum
(IEC 61672 formula, 20 Hz–20 kHz) equals that level. Uploaded files carry no calibration, so only the *shape* of their spectrum is used.

**3. Auditory bands.** Cam(f) = 21.4·log10(0.00437 f + 1) (Glasberg & Moore 1990). For centres from Cam(500 Hz) to Cam(8000 Hz) in steps
of 0.25, sum the power within ±0.5 Cam; the band's frequency is its power centroid, limited to 500–8000 Hz.
Energy below 500 Hz is ignored because CDC did not test it.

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

**8. Shares.** Share missing = weight of people with margin < 0 ÷ weight of the group. Weights are all 1 for the bundled sample.
Interval = Wilson 95 % with n = (Σw)²/Σw².
