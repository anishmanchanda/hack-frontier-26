// Audibility model. Follows SPEC.md section by section; scripts/check_claim.py is the separate Python version.
export const FREQS = [500, 1000, 2000, 3000, 4000, 6000, 8000]
export const GROUPS = ['Under 20', '20-39', '40-69', '70 and over'] as const
export type Group = (typeof GROUPS)[number]
export interface Person { g: number; w: number; t: number[]; subsampleWeight?: number }
export interface Scene { level: number; distance: number; perDoubling: number; doors: number; doorLoss: number[]; noise: number }
export const DOOR_FREQS = [500, 1000, 2000, 4000, 8000]
// Field-incidence mass law with a fully transmitting undercut in parallel.
// Assumed panel mass 7 kg/m², 10 mm under a 2 m door. See SPEC.md.
export const DOOR_DEFAULT = DOOR_FREQS.map(f => {
  const gap = 0.01 / 2
  const panel = Math.max(0, 20 * Math.log10(7 * f) - 47)
  return Math.round(-10 * Math.log10(gap + (1 - gap) * 10 ** (-panel / 10)))
})
export interface Band { f: number; db: number }
/** power: A-weighted power of the raw samples, used only to match playback loudness. */
export interface Spectrum { bands: Band[]; lowShare: number; highShare: number; power: number }

// Free-field threshold of hearing, dB SPL (ISO 226 / ISO 389-7)
const MAF_F = [400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000]
const MAF_DB = [6.2, 4.4, 3.0, 2.2, 2.4, 3.5, 1.7, -1.3, -4.2, -6.0, -5.4, -1.5, 6.0, 12.6]

export function interpLog(f: number, xs: number[], ys: number[]) {
  if (f <= xs[0]) return ys[0]
  for (let i = 1; i < xs.length; i++)
    if (f <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * Math.log(f / xs[i - 1])) / Math.log(xs[i] / xs[i - 1])
  return ys[ys.length - 1]
}
export const referenceThreshold = (f: number) => interpLog(f, MAF_F, MAF_DB)
export const cam = (f: number) => 21.4 * Math.log10(0.00437 * f + 1)
const dB = (p: number) => 10 * Math.log10(p)

export function aWeight(f: number) {
  const q = f * f
  const r = (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2))
  return 20 * Math.log10(r) + 2.0
}

export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len / 2
    for (let k = 0; k < h; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len)
      for (let i = k; i < n; i += len) {
        const j = i + h, a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c
        re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b
      }
    }
  }
}

export class SoundError extends Error {}
export const UNSUPPORTED = 'Too little usable energy between 500 and 8000 Hz. No miss estimate is available.' 

/** Average spectrum of the loud part, scaled so its A-weighted total is 0 dB; levels are added later. */
export function analyse(x: Float32Array, rate: number): Spectrum {
  if (x.length < rate * 0.02) throw new SoundError('This sound is shorter than 0.02 seconds. Use a longer recording.')
  let peak = 0
  for (const v of x) peak = Math.max(peak, Math.abs(v))
  if (!(peak > 1e-4)) throw new SoundError('This recording is silent. Pick another file.')
  let n = 1
  while (n < 0.15 * rate) n *= 2
  const frames: Float64Array[] = [], powers: number[] = []
  for (let s = 0; s === 0 || s + n <= x.length; s += n / 2) {
    const re = new Float64Array(n), im = new Float64Array(n)
    for (let i = 0; i < n && s + i < x.length; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
    fft(re, im)
    const p = new Float64Array(n / 2)
    let sum = 0
    for (let k = 1; k < n / 2; k++) sum += p[k] = re[k] * re[k] + im[k] * im[k]
    frames.push(p); powers.push(sum)
  }
  const loud = Math.max(...powers) / 10
  const avg = new Float64Array(n / 2)
  frames.forEach((p, i) => { if (powers[i] >= loud) p.forEach((v, k) => (avg[k] += v)) })
  // Keep the full A-weighted denominator. Reject FFT bins outside the
  // measured range, including the inward skirts of nearby out-of-range peaks.
  let total = 0, low = 0, high = 0
  const hz = rate / n
  const excluded = new Set<number>()
  for (const edge of [500, 8000]) {
    const mid = Math.round(edge / hz)
    for (let k = mid - 3; k <= mid + 3; k++) {
      if (!(avg[k] > avg[k - 1] && avg[k] >= avg[k + 1])) continue
      const left = Math.log(Math.max(avg[k - 1] / avg[k], 1e-30))
      const right = Math.log(Math.max(avg[k + 1] / avg[k], 1e-30))
      const peakHz = hz * (k + 0.5 * (left - right) / (left + right))
      if (peakHz < 499.8 || peakHz > 8000.2)
        for (let j = k - 3; j <= k + 3; j++) excluded.add(j)
    }
  }
  avg.forEach((v, k) => {
    const f = k * hz
    if (f < 20 || f > 20000) return
    const a = v * 10 ** (aWeight(f) / 10)
    total += a
    if (f < 500 || (excluded.has(k) && f < 1000)) low += a
    else if (f > 8000 || excluded.has(k)) high += a
  })
  if (!(total > 0)) throw new SoundError('No sound between 20 Hz and 20 kHz was found in this file.')
  if (total - low - high < 0.005 * total) throw new SoundError(UNSUPPORTED)
  const bands: Band[] = []
  const camOf = Array.from(avg, (_, k) => cam(k * hz))
  for (let c = cam(500); c <= cam(8000) + 1e-9; c += 0.25) {
    let p = 0, m = 0
    for (let k = 1; k < avg.length; k++) {
      if (k * hz < 500 || k * hz > 8000 || excluded.has(k) || camOf[k] < c - 0.5) continue
      if (camOf[k] > c + 0.5) break
      p += avg[k]; m += avg[k] * k * hz
    }
    // Suppress weak leakage and quantisation residue.
    if (p > total * 1e-4) bands.push({ f: m / p, db: dB(p / total) })
  }
  if (!bands.length) throw new SoundError(UNSUPPORTED)
  return { bands, lowShare: low / total, highShare: high / total, power: total / frames.filter((_, i) => powers[i] >= loud).length / (n * n) }
}

const PINK_A = (() => { let s = 0; const steps = 1000, r = Math.log(1000) / steps
  for (let i = 0; i < steps; i++) s += 10 ** (aWeight(20 * Math.exp((i + 0.5) * r)) / 10) * r
  return s })()
/** Pink-noise level inside one auditory filter at f, dB SPL. */
export const noiseInBand = (f: number, dBA: number) => dBA - dB(PINK_A) + dB((24.7 * (0.00437 * f + 1)) / f)

export const pathLoss = (f: number, s: Scene) =>
  s.perDoubling * Math.log2(s.distance) + s.doors * interpLog(f, DOOR_FREQS, s.doorLoss)
export const personThreshold = (t: number[], f: number) => interpLog(f, FREQS, t) + referenceThreshold(f)

export const arriving = (sp: Spectrum, s: Scene): Band[] => sp.bands.map(b => ({ f: b.f, db: b.db + s.level - pathLoss(b.f, s) }))

export function margins(sp: Spectrum, s: Scene, people: Person[]): Float64Array {
  if (!sp.bands.length) throw new SoundError(UNSUPPORTED)
  const bands = arriving(sp, s).map(b => ({ ...b, n: noiseInBand(b.f, s.noise), r: referenceThreshold(b.f) }))
  return Float64Array.from(people, p => {
    let best = -200
    for (const b of bands) best = Math.max(best, b.db - Math.max(interpLog(b.f, FREQS, p.t) + b.r, b.n))
    return best
  })
}

export interface Share { n: number; missed: number; share: number; lo: number; hi: number }
export function shares(m: Float64Array, people: Person[]): Share[] {
  return GROUPS.map((_, g) => {
    let n = 0, missed = 0, w = 0, w2 = 0, mw = 0
    people.forEach((p, i) => {
      if (p.g !== g) return
      n++; w += p.w; w2 += p.w * p.w
      if (m[i] < 0) { missed++; mw += p.w }
    })
    if (!n) return { n, missed, share: 0, lo: 0, hi: 1 }
    const share = mw / w, ne = (w * w) / w2, z = 1.96, k = 1 + (z * z) / ne
    const mid = (share + (z * z) / (2 * ne)) / k, h = (z / k) * Math.sqrt((share * (1 - share)) / ne + (z * z) / (4 * ne * ne))
    return { n, missed, share, lo: Math.max(0, mid - h), hi: Math.min(1, mid + h) }
  })
}

// ---- Sensitivity to the room assumptions ----
export interface SwingRow { label: string; easy: string; hard: string; now: [number, number]; fixed?: [number, number] }
export interface Swing { n: number; rows: SwingRow[]; rooms: number; now: [number, number]; fixed?: [number, number]; better: number; worse: number }
/** Recounts who in one group misses the sound (and a replacement) while the assumptions move, one at a time and all together. */
export function swing(sp: Spectrum, s: Scene, people: Person[], target: number, fix?: Spectrum): Swing {
  const group = people.filter(p => p.g === target)
  const counter = (sound: Spectrum) => {
    const fs = sound.bands.map(b => b.f), need = group.map(p => fs.map(f => personThreshold(p.t, f)))
    return (c: Scene) => {
      const at = arriving(sound, c).map(b => (b.db >= noiseInBand(b.f, c.noise) ? b.db : -Infinity))
      return need.reduce((k, t) => k + (t.some((v, i) => at[i] >= v) ? 0 : 1), 0)
    }
  }
  const now = counter(sp), fixed = fix && counter(fix)
  const shift = (d: number) => s.doorLoss.map(v => Math.max(0, v + d))
  const level = [5, 0, -5].map(d => ({ level: s.level + d })), noise = [-10, 0, 10].map(d => ({ noise: s.noise + d }))
  const drop = s.distance > 1 ? [3, s.perDoubling, 6].map(d => ({ perDoubling: d })) : [{}]
  const door = s.doors ? [-5, 0, 5].map(d => ({ doorLoss: shift(d) })) : [{}]
  const rows: SwingRow[] = []
  const add = (label: string, easy: string, hard: string, a: Partial<Scene>, b: Partial<Scene>) => {
    const pair = (f: (c: Scene) => number): [number, number] => [f({ ...s, ...a }), f({ ...s, ...b })]
    rows.push({ label, easy, hard, now: pair(now), ...(fixed && { fixed: pair(fixed) }) })
  }
  add('Loudness at 1 metre', `${s.level + 5} dBA`, `${s.level - 5} dBA`, level[0], level[2])
  if (s.distance > 1) add('Drop per doubling of distance', '3 dB', '6 dB', drop[0], drop[2])
  if (s.doors) { add('Loss through each door', '5 dB less', '5 dB more', door[0], door[2]); add('Doors', 'all open', 'one more closed', { doors: 0 }, { doors: s.doors + 1 }) }
  add('Background noise', `${s.noise - 10} dBA`, `${s.noise + 10} dBA`, noise[0], noise[2])
  const a: number[] = [], b: number[] = [], seen = new Set<string>()
  for (const l of level) for (const q of noise) for (const d of drop) for (const o of door) {
    const c = { ...s, ...l, ...q, ...d, ...o }, key = JSON.stringify([c.level, c.noise, c.perDoubling, c.doorLoss])
    if (seen.has(key)) continue // e.g. a current drop of 3 dB is already the low end of the range
    seen.add(key)
    a.push(now(c)); if (fixed) b.push(fixed(c))
  }
  return { n: group.length, rows, rooms: a.length, now: [Math.min(...a), Math.max(...a)], ...(fixed && { fixed: [Math.min(...b), Math.max(...b)] as [number, number] }),
    better: b.filter((v, i) => v < a[i]).length, worse: b.filter((v, i) => v > a[i]).length }
}

// ---- Sound generation ----
export const RATE = 44100
export type Wave = 'sine' | 'square' | 'pair'
export interface Tone { wave: Wave; f: number }
export type Pattern = 'T3' | 'beeps' | 'long'
const PATTERN: Record<Pattern, [number, number][]> = { // [start, length] in seconds, over 4 s
  T3: [[0, 0.5], [1, 0.5], [2, 0.5]],
  beeps: [[0, 0.2], [0.4, 0.2], [0.8, 0.2], [2, 0.2], [2.4, 0.2], [2.8, 0.2]], long: [[0, 1], [2, 1]],
}
export const toneName = (t: Tone) => `${Math.round(t.f)} Hz ${{ sine: 'pure tone', square: 'square wave', pair: `and ${Math.round(t.f * 1.5)} Hz together` }[t.wave]}`

function value(t: Tone, time: number) {
  const s = (f: number) => Math.sin(2 * Math.PI * f * time)
  if (t.wave === 'sine') return s(t.f)
  if (t.wave === 'pair') return (s(t.f) + s(1.5 * t.f)) / 2
  let v = 0
  for (let h = 1; h * t.f < 16000; h += 2) v += s(h * t.f) / h // band-limited, so nothing folds back
  return v
}
export function synth(t: Tone, pattern: Pattern): Float32Array {
  const parts = PATTERN[pattern], x = new Float32Array(RATE * 4)
  for (const [a, len] of parts) {
    const n = Math.round(len * RATE), s = Math.round(a * RATE)
    for (let i = 0; i < n; i++) x[s + i] = 0.5 * value(t, i / RATE) * Math.min(1, i / 220, (n - i) / 220)
  }
  return x
}

export function wav(x: Float32Array, rate = RATE): ArrayBuffer {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, x.length * 2, true)
  x.forEach((s, i) => v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true))
  return b
}

// ---- Fix finder ----
export const REFERENCE: Tone = { wave: 'square', f: 520 }
export function candidates(smallBuzzer: boolean): Tone[] {
  const out: Tone[] = smallBuzzer ? [] : [REFERENCE], from = smallBuzzer ? 2000 : 500
  for (const wave of ['sine', 'square', 'pair'] as Wave[])
    for (let i = 0; ; i++) {
      const f = from * 2 ** (i / 6)
      if (f > 4001) break
      out.push({ wave, f: Math.round(f / 10) * 10 })
    }
  return out
}
const bank = new Map<string, Spectrum>()
/** Spectrum of the finished four-second sound, exactly as exported. */
const spectrumOf = (t: Tone, pattern: Pattern) => {
  const k = `${pattern} ${t.wave} ${t.f}`
  if (!bank.has(k)) bank.set(k, analyse(synth(t, pattern), RATE))
  return bank.get(k)!
}
export interface Found { reference: Share[]; tone: Tone; before: Share[]; after: Share[]; gained: number; lost: number; improves: boolean; tried: number }
/** Best candidate at the same dBA for one age group. Every candidate is scored in the on-off pattern it would be exported in. Ties: fewest missed overall, then largest average margin. */
export function findBetter(sp: Spectrum, s: Scene, people: Person[], target: number, smallBuzzer: boolean, pattern: Pattern): Found {
  const list = candidates(smallBuzzer)
  let best: { t: Tone; key: number[]; m: Float64Array } | undefined
  for (const t of list) {
    const m = margins(spectrumOf(t, pattern), s, people), sh = shares(m, people)
    let sum = 0
    people.forEach((p, i) => { if (p.g === target) sum += m[i] })
    const key = [-sh[target].share, -sh.reduce((a, b) => a + b.missed, 0), sum]
    const d = best ? key.map((v, i) => v - best!.key[i]).find(v => Math.abs(v) > 1e-9) ?? 0 : 1
    if (d > 0) best = { t, key, m }
  }
  const m0 = margins(sp, s, people), m1 = best!.m
  let gained = 0, lost = 0
  people.forEach((p, i) => { if (p.g !== target) return; if (m0[i] < 0 && m1[i] >= 0) gained++; if (m0[i] >= 0 && m1[i] < 0) lost++ })
  const before = shares(m0, people), after = shares(m1, people)
  const reference = shares(margins(spectrumOf(REFERENCE, pattern), s, people), people)
  return { reference, tone: best!.t, before, after, gained, lost, improves: after[target].share < before[target].share - 1e-12, tried: list.length }
}

// ---- Listening simulation ----
/** Filters x so each frequency is turned down by loss(f) dB; null means the frequency is removed. */
export function filterSound(x: Float32Array, rate: number, loss: (f: number) => number | null): Float32Array {
  let n = 1
  while (n < x.length + rate * 0.05) n *= 2
  const re = new Float64Array(n), im = new Float64Array(n)
  re.set(x)
  fft(re, im)
  for (let k = 0; k <= n / 2; k++) {
    const l = loss((k * rate) / n), g = l === null ? 0 : 10 ** (-l / 20)
    re[k] *= g; im[k] *= g
    if (k && k < n / 2) { re[n - k] *= g; im[n - k] *= g }
  }
  for (let i = 0; i < n; i++) im[i] = -im[i]
  fft(re, im)
  return Float32Array.from(re.subarray(0, x.length), v => v / n)
}
/** What one person is left with: hearing loss taken off each frequency, inaudible bands removed. */
export function throughEars(x: Float32Array, rate: number, sp: Spectrum, s: Scene, t: number[]): Float32Array {
  const heard = arriving(sp, s).filter(b => b.db >= Math.max(personThreshold(t, b.f), noiseInBand(b.f, s.noise))).map(b => cam(b.f))
  if (!heard.length) return new Float32Array(x.length)
  return filterSound(x, rate, f => {
    if (f < 500 || f > 8000) return null
    const c = cam(f)
    return heard.some(h => Math.abs(h - c) <= 0.75) ? Math.max(0, interpLog(f, FREQS, t)) : null
  })
}
