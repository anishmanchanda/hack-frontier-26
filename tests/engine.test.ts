import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { analyse, aWeight, candidates, DOOR_DEFAULT, filterSound, findBetter, margins, noiseInBand, RATE, shares, SoundError, swing, synth, throughEars, wav } from '../src/engine.ts'
import type { Person, Scene } from '../src/engine.ts'

const flat = (hl: number, g = 3, w = 1): Person => ({ g, w, t: Array(7).fill(hl) })
const scene = (p: Partial<Scene> = {}): Scene => ({ level: 60, distance: 1, perDoubling: 6, doors: 0, doorLoss: DOOR_DEFAULT, noise: 0, ...p })
const tone = (f: number, amp = 0.5, secs = 1) => Float32Array.from({ length: RATE * secs }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / RATE))
const people: Person[] = JSON.parse(readFileSync('public/people.json', 'utf8')).people

test('A-weighting matches the published table', () => {
  for (const [f, db] of [[500, -3.2], [1000, 0], [2000, 1.2], [4000, 1.0], [8000, -1.1]]) expect(aWeight(f)).toBeCloseTo(db, 0.9)
})
test('margin of a pure tone matches a hand calculation', () => {
  // 60 dBA at 1 m, 4 m away: 60 - 12 = 48 dB. Needs 45 + 2.4 = 47.4 dB at 1000 Hz.
  const m = margins(analyse(tone(1000), RATE), scene({ distance: 4 }), [flat(45), flat(50)])
  expect(m[0]).toBeCloseTo(0.6, 0.9); expect(m[1]).toBeCloseTo(-4.4, 0.9)
})
test('each closed door takes off its loss', () => {
  const sp = analyse(tone(2000), RATE)
  const [a] = margins(sp, scene(), [flat(0)]), [b] = margins(sp, scene({ doors: 2 }), [flat(0)])
  expect(a - b).toBeCloseTo(46, 1)
})
test('recording volume does not change the result, only the entered level does', () => {
  const a = margins(analyse(tone(3100, 0.5), RATE), scene(), [flat(20)])[0], b = margins(analyse(tone(3100, 0.01), RATE), scene(), [flat(20)])[0]
  expect(a).toBeCloseTo(b, 3)
})
test('loud background noise hides a sound a good ear would hear', () => {
  const sp = analyse(tone(1000), RATE)
  expect(margins(sp, scene({ level: 40 }), [flat(0)])[0]).toBeGreaterThan(0)
  expect(margins(sp, scene({ level: 40, noise: 70 }), [flat(0)])[0]).toBeLessThan(0)
  expect(noiseInBand(1000, 60)).toBeLessThan(60)
})
test('weights and the interval', () => {
  const p = [flat(0, 3, 3), flat(90, 3, 1)]
  const s = shares(Float64Array.from([5, -5]), p)[3]
  expect(s.share).toBe(0.25); expect(s.missed).toBe(1); expect(s.lo).toBeLessThan(0.25); expect(s.hi).toBeGreaterThan(0.25)
  expect(shares(Float64Array.from([]), [])[0].n).toBe(0)
})
test('silent and very short sounds are refused', () => {
  expect(() => analyse(new Float32Array(RATE), RATE)).toThrow(SoundError)
  expect(() => analyse(new Float32Array(100).fill(0.5), RATE)).toThrow(/0.02 seconds/)
})
test('fix finder: never reports a gain that is not there, and respects the buzzer limit', () => {
  const sp = analyse(synth({ wave: 'sine', f: 4000 }, 'beeps'), RATE), s = scene({ level: 65, distance: 5, perDoubling: 4, doors: 1, noise: 35 })
  const f = findBetter(sp, s, people, 3, false, 'beeps')
  expect(f.improves).toBe(true)
  expect(f.before[3].missed - f.after[3].missed).toBe(f.gained - f.lost)
  expect(findBetter(analyse(synth(f.tone, 'beeps'), RATE), s, people, 3, false, 'beeps').improves).toBe(false)
  expect(candidates(true).every(t => t.f >= 2000)).toBe(true)
})
test('filter and simulation', () => {
  const x = tone(2000), y = filterSound(x, RATE, () => 20), peak = (v: Float32Array) => v.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
  expect(peak(y)).toBeCloseTo(0.05, 3)
  const sp = analyse(x, RATE)
  expect(peak(throughEars(x, RATE, sp, scene(), Array(7).fill(90)))).toBe(0)
  const z = throughEars(x, RATE, sp, scene(), Array(7).fill(20))
  expect(peak(z)).toBeGreaterThan(0.03); expect(peak(z)).toBeLessThan(0.07)
})
test('WAV header', () => {
  const v = new DataView(wav(new Float32Array(10)))
  expect(v.byteLength).toBe(64); expect(v.getUint32(24, true)).toBe(RATE)
})
test('room ranges bracket the current room, agree with a direct count and compare a replacement', () => {
  const sp = analyse(synth({ wave: 'sine', f: 4000 }, 'beeps'), RATE), fix = analyse(synth({ wave: 'square', f: 500 }, 'beeps'), RATE)
  const s = scene({ level: 65, distance: 5, perDoubling: 4, doors: 1, noise: 35 }), w = swing(sp, s, people, 3, fix)
  const count = (q: typeof sp, c: Scene) => shares(margins(q, c, people), people)[3].missed
  expect(w.rooms).toBe(81); expect(w.now[0]).toBeLessThanOrEqual(count(sp, s)); expect(w.now[1]).toBeGreaterThanOrEqual(count(sp, s))
  expect(w.rows.find(q => q.label === 'Doors')!.now).toEqual([count(sp, { ...s, doors: 0 }), count(sp, { ...s, doors: 2 })])
  expect(w.rows[0].fixed).toEqual([count(fix, { ...s, level: 70 }), count(fix, { ...s, level: 60 })])
  expect(w.better + w.worse).toBeLessThanOrEqual(81)
  expect(swing(sp, { ...s, doors: 0, distance: 1 }, people, 3).rooms).toBe(9)
})

test('out-of-range tones and Hann leakage cannot supply a detection band', () => {
  for (const f of [300, 470, 490, 499, 8001, 8020, 8100, 9000]) {
    expect(() => analyse(tone(f), RATE)).toThrow(/No miss estimate/)
  }
  for (const f of [500, 8000]) {
    const sp = analyse(tone(f), RATE)
    expect(sp.bands.length).toBeGreaterThan(0)
    expect(sp.bands.every(b => b.f >= 500 && b.f <= 8000)).toBe(true)
    expect(() => margins({ ...sp, bands: [] }, scene(), [flat(0)])).toThrow(/No miss estimate/)
  }
})

test('out-of-range power counts toward calibration but never creates a band', () => {
  const low = tone(470, 0.25), high = tone(8100, 0.25), mid = tone(2000, 0.25)
  const mixed = analyse(mid.map((v, i) => v + low[i] + high[i]), RATE)
  const single = analyse(mid, RATE)
  expect(mixed.lowShare).toBeGreaterThan(0.1)
  expect(mixed.highShare).toBeGreaterThan(0.1)
  expect(mixed.bands.every(b => Math.abs(b.f - 2000) < 5)).toBe(true)
  const penalty = 10 * Math.log10(1 - mixed.lowShare - mixed.highShare)
  expect(Math.max(...mixed.bands.map(b => b.db)) - Math.max(...single.bands.map(b => b.db))).toBeCloseTo(penalty, 2)
})
