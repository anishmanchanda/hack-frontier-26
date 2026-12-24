// Records the captioned demo from the real page: media/demo.mp4 and the screenshots. Needs ffmpeg.
//   .cache/qt/bin/python tests/qt_browser.py 12419 node scripts/make_video.mjs     (or plain `node` where Chrome can start)
// Every figure in a caption is read from the results files. The sound is what the page's own worker makes.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { analyse, margins, RATE, synth, wav } from '../src/engine.ts'
import { SAMPLES } from '../src/samples.ts'

const json = f => JSON.parse(readFileSync(`public/${f}.json`, 'utf8'))
const timer = json('app-results')[0], check = json('check'), real = json('real-sounds'), room = json('assumptions'), people = json('people').people
const old = timer.groups['70 and over'], fixed = timer.fix.groups['70 and over'], small = timer.smallFix.groups['70 and over'], w = timer.fix.swing

// The four sounds on the page for the middle person of the 70+ group, from the worker itself.
let reply
globalThis.self = globalThis; globalThis.postMessage = d => { reply = d }
await import('../src/worker.ts')
const x = synth(SAMPLES[0].tone, SAMPLES[0].pattern), sp = analyse(x, RATE), m = margins(sp, timer.scene, people)
const order = people.map((_, i) => i).filter(i => people[i].g === 3).sort((a, b) => m[b] - m[a]), place = Math.floor(order.length / 2)
const [wave, hz] = [timer.fix.name.includes('square') ? 'square' : 'sine', parseInt(timer.fix.name)]
self.onmessage({ data: { id: 1, job: 'simulate', args: { x, sp, scene: timer.scene, t: people[order[place]].t, tone: { wave, f: hz }, pattern: SAMPLES[0].pattern } } })
const clips = reply.ok
if (clips[1].some(v => v)) throw new Error('The middle person now hears the timer. Rewrite the "silence" caption.')
if (!clips[3].some(v => v)) throw new Error('The middle person misses the replacement. Rewrite its caption.')

const dir = '.cache/video', port = '12412'
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); mkdirSync('media', { recursive: true })
const browser = process.env.UNHEARD_CDP ? await chromium.connectOverCDP(process.env.UNHEARD_CDP, { noDefaults: true }) : await chromium.launch({ channel: 'chrome' })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--configLoader', 'native', '--port', port, '--strictPort', '--host', 'localhost'], { stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok, no) => { server.stdout.on('data', d => String(d).includes('Local') && ok()); server.on('exit', () => no(new Error(`port ${port} is in use`))) })
const list = [], sounds = []
let clock = 0
try {
  const page = browser.contexts()[0]?.pages()[0] ?? await browser.newPage()
  page.setDefaultTimeout(30000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`http://localhost:${port}/`)
  await page.getByTestId('headline').getByText(`${old.missed} of ${old.n}`, { exact: true }).waitFor()
  await page.getByTestId('range').filter({ hasText: `${w.now[0]} to ${w.now[1]}.` }).waitFor()
  await page.screenshot({ path: 'media/result.png' })
  await page.evaluate(() => {
    AudioBufferSourceNode.prototype.start = () => {} // the sound is added afterwards, so each frame can be held still
    const c = document.createElement('div'); c.id = 'cap'
    c.style.cssText = 'position:fixed;inset:auto 0 0 0;height:104px;background:#15233b;color:#fff;font-size:27px;line-height:1.3;display:grid;place-items:center;text-align:center;padding:0 90px;z-index:9;text-wrap:balance'
    document.body.append(c); document.body.style.paddingBottom = '700px'
  })
  const say = t => page.evaluate(t => { document.getElementById('cap').textContent = t }, t)
  const frame = async secs => { const f = `${String(list.length).padStart(4, '0')}.png`; await page.screenshot({ path: `${dir}/${f}` }); list.push([f, secs]); clock += secs }
  const to = async (label, gap = 20) => {
    const [from, end] = await page.evaluate(([l, g]) => [scrollY, Math.max(0, document.querySelector(l).getBoundingClientRect().top + scrollY - g)], [label, gap])
    for (let i = 1; i <= 10; i++) { const k = i / 10; await page.evaluate(y => scrollTo(0, y), from + (end - from) * k * k * (3 - 2 * k)); await frame(0.06) }
  }
  const listen = async (name, clip) => {
    await page.getByRole('button', { name: `Play ${name}`, exact: true }).click()
    sounds.push([clock, clip])
    for (let i = 0; i < 40; i++) { await page.evaluate(t => document.getAnimations().forEach(a => { a.pause(); a.currentTime = t }), i * 100); await frame(0.1) }
    await page.getByRole('button', { name: `Stop ${name}`, exact: true }).click()
  }
  await say(`♪ This is a ${SAMPLES[0].tone.f} Hz kitchen timer. Who can’t hear it?`)
  sounds.push([0.5, clips[0]]); await frame(5)
  await say(`At ${timer.scene.level} dBA at one metre, from five metres behind a closed door, ${old.missed} of ${old.n} people aged 70 and over in this CDC sample may miss it in this model. Each mark is one audiogram.`)
  await to('[aria-label="Who misses it"]'); await frame(8.5)
  await say(`That depends on the room, so the range is always shown: ${w.now[0]} to ${w.now[1]} across ${w.rooms} rooms.`)
  await to('[aria-label="How much the room matters"]'); await frame(7)
  await say('♪ Healthy young hearing')
  await to('[aria-label="Listen as one person"]'); await frame(0.6); await listen('Healthy young hearing', clips[0])
  await say(`[silence] The same beep for person ${place + 1} of ${order.length}, using their measured hearing`)
  await frame(1); await listen('This person', clips[1])
  await say('Now search for a tone at the same dBA, in the same room, that reaches more of them.')
  await to('[aria-label="Find a better sound"]'); await frame(3)
  await page.getByRole('button', { name: 'Find a better sound' }).click()
  await page.getByTestId('found').waitFor()
  await page.waitForFunction(() => [...document.querySelectorAll('.player button')].length === 4 && [...document.querySelectorAll('.player button')].every(b => !b.disabled))
  await page.locator('[data-testid=rooms]', { hasText: 'The replacement' }).waitFor()
  await say(`Modeled misses at equal dBA • Timer ${old.missed} • 520 Hz square wave ${timer.reference.groups['70 and over'].missed} • ${timer.fix.name} ${fixed.missed}. Download the candidate WAV for hardware testing.`)
  await to('[aria-label="Find a better sound"]'); await frame(7)
  await say('♪ The replacement, healthy young hearing')
  await to('[aria-label="Listen as one person"]'); await frame(0.6); await listen('Replacement, healthy young hearing', clips[2])
  await say(`♪ The replacement for the same person ${place + 1}: quieter, but there`)
  await listen('Replacement, this person', clips[3])
  await page.getByLabel(/tiny buzzer/).check()
  await page.getByRole('button', { name: 'Find a better sound' }).click()
  await page.getByTestId('found').locator('.swing span').filter({ hasText: `${small.missed} would miss the replacement` }).waitFor()
  await say(`Restricting the search to 2000 Hz and up gives ${small.missed} modeled misses instead of ${old.missed}. No hardware has been tested.`)
  await to('[aria-label="Find a better sound"]'); await frame(6.5)
  await say(`A Python recount uses the same data and assumptions. ${check.rows.filter(r => r.same).length} of ${check.rows.length} figures match.`)
  await to('[aria-label="Check the figures"]'); await frame(6.5)
  await say(`A second room calculation with the same door model gives ${room.missedCalculated} of ${room.n}, or ${room.missedRange[0]} to ${room.missedRange[1]} across ${room.rooms} rooms.`)
  await to('[aria-label="Checks from outside the model"]'); await frame(7)
  await say(`Tried on ${real.sounds.length} alert sounds that ship with macOS. These are the original files played at an assumed level.`)
  await to('[aria-label="Real product sounds"]'); await frame(7)
  await say('Next: check the model against people. The page includes a blind listening trial with silent catches. Nobody has taken it yet.')
  await to('[aria-label="Test it with a listener"]'); await frame(6.5)
  await say('A screening estimate from a small, unweighted US sample. No safety certification. It says nothing about who would wake up. No user trial yet.')
  await to('[aria-label="Limits and sources"]'); await frame(8)
  await say('Unheard. Check the beep before it ships.')
  await to('header', 0); await frame(4)
  await page.evaluate(() => document.getElementById('cap').remove())
  await page.locator('[aria-label="Find a better sound"]').screenshot({ path: 'media/fix.png' })
  await page.locator('[aria-label="Listen as one person"]').screenshot({ path: 'media/listen.png' })
} finally { server.kill() }

const track = new Float32Array(Math.ceil(clock * RATE))
for (const [at, c] of sounds) c.forEach((v, i) => { const k = Math.round(at * RATE) + i; if (k < track.length) track[k] += v })
writeFileSync(`${dir}/sound.wav`, Buffer.from(wav(track)))
writeFileSync(`${dir}/list.txt`, list.map(([f, s]) => `file '${f}'\nduration ${s}`).join('\n') + `\nfile '${list.at(-1)[0]}'\n`)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', `${dir}/list.txt`, '-i', `${dir}/sound.wav`, '-vf', 'fps=20,scale=1280:720', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-t', String(clock), '-movflags', '+faststart', 'media/demo.mp4'])
console.log(`media/demo.mp4: ${clock.toFixed(0)} seconds, ${list.length} frames`)
process.exit(0)
