// Tests real product sounds: the alert sounds that ship with macOS. Runs only on a Mac.
// Only the results are saved. The sound files belong to Apple and are never copied into the repository.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { analyse, GROUPS, margins, RATE, shares, SoundError } from '../src/engine.ts'
const from = '/System/Library/Sounds', tmp = '.cache/mac-sounds'
if (!existsSync(from)) { console.log('Not a Mac: keeping the saved results in public/real-sounds.json.'); process.exit(0) }
mkdirSync(tmp, { recursive: true })
const people = JSON.parse(readFileSync('public/people.json', 'utf8')).people
const timer = JSON.parse(readFileSync('public/app-results.json', 'utf8'))[0]
const sounds = readdirSync(from).filter(f => f.endsWith('.aiff')).sort().map(f => {
  const name = f.replace('.aiff', ''), wav = `${tmp}/${name}.wav`
  execFileSync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', `LEI16@${RATE}`, '-c', '1', `${from}/${f}`, wav])
  const b = readFileSync(wav)
  let o = 12
  while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4)
  const x = Float32Array.from({ length: Math.min(b.readUInt32LE(o + 4), b.length - o - 8) >> 1 }, (_, i) => b.readInt16LE(o + 8 + i * 2) / 32768)
  const sha256 = createHash('sha256').update(readFileSync(`${from}/${f}`)).digest('hex').slice(0, 16)
  let sp
  try { sp = analyse(x, RATE) }
  catch (error) {
    if (error instanceof SoundError) return { name, sha256, reason: error.message }
    throw error
  }
  const top = sp.bands.reduce((a, c) => (c.db > a.db ? c : a)), sh = shares(margins(sp, timer.scene, people), people)
  return { name, peak: Math.round(top.f), outside: +(sp.lowShare + sp.highShare).toFixed(3), sha256, missed: sh.map(s => s.missed), n: sh.map(s => s.n) }
}).sort((a, b) => (b.missed?.[3] ?? -1) - (a.missed?.[3] ?? -1))
const system = `macOS ${execFileSync('/usr/bin/sw_vers', ['-productVersion']).toString().trim()}`
writeFileSync('public/real-sounds.json', JSON.stringify({ system, scene: timer.scene, best: { name: timer.fix.name, missed: timer.fix.groups[GROUPS[3]].missed }, sounds }, null, 1))
for (const s of sounds) console.log(s.name.padEnd(10), s.reason ?? `${s.peak} Hz, outside ${s.outside}, 70+: ${s.missed[3]}/${s.n[3]}`)
