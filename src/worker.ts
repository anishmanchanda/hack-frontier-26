import { analyse, findBetter, RATE, SoundError, swing, synth, throughEars } from './engine.ts'
import type { Pattern, Person, Scene, Spectrum, Tone } from './engine.ts'

const jobs = {
  analyse: (a: { x: Float32Array }) => analyse(a.x, RATE),
  find: (a: { sp: Spectrum; scene: Scene; people: Person[]; target: number; small: boolean; pattern: Pattern }) => findBetter(a.sp, a.scene, a.people, a.target, a.small, a.pattern),
  swing: (a: { sp: Spectrum; scene: Scene; people: Person[]; target: number; tone: Tone | null; pattern: Pattern }) =>
    swing(a.sp, a.scene, a.people, a.target, a.tone ? analyse(synth(a.tone, a.pattern), RATE) : undefined),
  /** Source and simulated sound; the replacement is matched to the original's dBA. One gain for all four keeps them comparable. */
  simulate: (a: { x: Float32Array; sp: Spectrum; scene: Scene; t: number[]; tone: Tone | null; pattern: Pattern }) => {
    const out = [a.x, throughEars(a.x, RATE, a.sp, a.scene, a.t)]
    if (a.tone) {
      const y = synth(a.tone, a.pattern), sp = analyse(y, RATE), k = Math.sqrt(a.sp.power / sp.power)
      const z = y.map(v => v * k)
      out.push(z, throughEars(z, RATE, sp, a.scene, a.t))
    }
    let peak = 0
    for (const s of out) for (const v of s) peak = Math.max(peak, Math.abs(v))
    return out.map(s => s.map(v => (v * 0.3) / peak)) // playback never exceeds 30 % of full scale
  },
}
export type Jobs = typeof jobs
self.onmessage = (e: MessageEvent) => {
  const { id, job, args } = e.data
  try {
    postMessage({ id, ok: (jobs[job as keyof Jobs] as (a: unknown) => unknown)(args) })
  } catch (err) {
    postMessage({ id, error: err instanceof SoundError ? err.message : 'The calculation failed. Reload the page and try again.' })
  }
}
