import type { Pattern, Tone } from './engine.ts'
export interface Sample { id: string; name: string; note: string; tone: Tone; pattern: Pattern; level: number; distance: number; doors: number }
// Every sample is generated here. No product was recorded or measured; levels are starting assumptions.
export const PER_DOUBLING = 4
// Reference scenarios only. UL 217 distance conversion uses the starting drop.
const alarm = Math.round(85 + PER_DOUBLING * Math.log2(10 * 0.3048))
const conversation = 60 // NIDCD normal conversation, lower end
const timer = 65 // ISO 7731 reception-area benchmark, used as a scenario at 1 m
export const SAMPLES: Sample[] = [
  { id: 'timer', name: 'Kitchen timer', note: '4000 Hz pure tone', tone: { wave: 'sine', f: 4000 }, pattern: 'beeps', level: timer, distance: 5, doors: 1 },
  { id: 'alarm', name: 'Smoke alarm', note: '3100 Hz, three-pulse pattern', tone: { wave: 'sine', f: 3100 }, pattern: 'T3', level: alarm, distance: 10, doors: 2 },
  { id: 'pump', name: 'Medical device', note: '2800 Hz pure tone', tone: { wave: 'sine', f: 2800 }, pattern: 'beeps', level: conversation, distance: 5, doors: 1 },
  { id: 'washer', name: 'Washing machine', note: '2000 and 3000 Hz together', tone: { wave: 'pair', f: 2000 }, pattern: 'long', level: conversation, distance: 5, doors: 1 },
  { id: 'square', name: 'Low square wave', note: '520 Hz, three-pulse pattern', tone: { wave: 'square', f: 520 }, pattern: 'T3', level: alarm, distance: 10, doors: 2 },
]
export const NOISE = 35
