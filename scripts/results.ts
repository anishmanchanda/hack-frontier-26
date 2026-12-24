// Runs the app's own engine on every sample: node scripts/results.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { analyse, DOOR_DEFAULT, findBetter, GROUPS, margins, RATE, REFERENCE, shares, swing, synth, toneName, wav } from '../src/engine.ts'
import { NOISE, PER_DOUBLING, SAMPLES } from '../src/samples.ts'
const people = JSON.parse(readFileSync('public/people.json', 'utf8')).people
mkdirSync('public/samples', { recursive: true })
const out = SAMPLES.map(s => {
  const pcm = Buffer.from(wav(synth(s.tone, s.pattern)))
  writeFileSync(`public/samples/${s.id}.wav`, pcm)
  const scene = { level: s.level, distance: s.distance, perDoubling: PER_DOUBLING, doors: s.doors, doorLoss: DOOR_DEFAULT, noise: NOISE }
  const sp = analyse(synth(s.tone, s.pattern), RATE)
  const row = (sh: ReturnType<typeof shares>) => Object.fromEntries(GROUPS.map((g, i) => [g, { n: sh[i].n, missed: sh[i].missed, share: sh[i].share }]))
  const fix = (small: boolean) => {
    const f = findBetter(sp, scene, people, 3, small, s.pattern), file = `${s.id}-fix${small ? '-small' : ''}.wav`
    writeFileSync(`public/samples/${file}`, Buffer.from(wav(synth(f.tone, s.pattern))))
    return { name: toneName(f.tone), file, improves: f.improves, swing: swing(sp, scene, people, 3, analyse(synth(f.tone, s.pattern), RATE)), groups: row(f.after) }
  }
  const file = `${s.id}-520.wav`, ref = synth(REFERENCE, s.pattern)
  writeFileSync(`public/samples/${file}`, Buffer.from(wav(ref)))
  const reference = { file, groups: row(shares(margins(analyse(ref, RATE), scene, people), people)) }
  return { reference, id: s.id, name: s.name, file: `${s.id}.wav`, scene, groups: row(shares(margins(sp, scene, people), people)), fix: fix(false), smallFix: fix(true) }
})
writeFileSync('public/app-results.json', JSON.stringify(out, null, 1))
// The search again at every loudness from 50 to 90 dBA, so check_claim.py can rescore all candidates and confirm the pick.
const s0 = SAMPLES[0], sp0 = analyse(synth(s0.tone, s0.pattern), RATE), sweep = []
for (const small of [false, true]) for (let level = 50; level <= 90; level++) {
  const f = findBetter(sp0, { ...out[0].scene, level }, people, 3, small, s0.pattern)
  sweep.push({ level, small, tone: f.tone, tried: f.tried, before: f.before[3].missed, missed: f.after[3].missed, improves: f.improves })
}
writeFileSync('public/search-check.json', JSON.stringify(sweep))
for (const r of out) console.log(r.id.padEnd(8), ...GROUPS.map(g => `${g}: ${r.groups[g].missed}/${r.groups[g].n}`), '| 520 Hz', r.reference.groups[GROUPS[3]].missed, '| fix', r.fix.name, r.fix.groups[GROUPS[3]].missed, '| small', r.smallFix.name, r.smallFix.groups[GROUPS[3]].missed)
for (const r of out) for (const [k, f] of [['any speaker', r.fix], ['small buzzer', r.smallFix]] as const) console.log(`${r.id.padEnd(8)} ${k}: over ${f.swing.rooms} rooms ${f.swing.now.join('-')} miss it, replacement ${f.swing.fixed!.join('-')}; better in ${f.swing.better}, worse in ${f.swing.worse}`)
