// @vitest-environment jsdom
// The whole page, driven through its buttons, with the real engine. Runs where no browser can start.
// Stand-ins: the Web Worker (its real job code runs in this thread) and the sound card.
import { readFileSync } from 'node:fs'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { analyse, RATE, wav } from '../src/engine.ts'

const app = JSON.parse(readFileSync('public/app-results.json', 'utf8'))
// Upper limits only: this machine may be busy with other work.
configure({ asyncUtilTimeout: 30000 }); vi.setConfig({ testTimeout: 90000, hookTimeout: 60000 })
const old = '70 and over'
let decoded = new Float32Array(0), started = 0, saved: Blob | undefined

beforeEach(async () => {
  vi.resetModules()
  started = 0; saved = undefined
  const scope = globalThis as unknown as Record<string, unknown>
  let reply: (d: unknown) => void = () => {}
  scope.postMessage = (d: unknown) => reply(d)
  await import('../src/worker.ts')
  const handle = self.onmessage as unknown as (e: { data: unknown }) => void
  self.onmessage = null
  vi.stubGlobal('Worker', class {
    onmessage?: (e: { data: unknown }) => void
    constructor() { reply = d => this.onmessage?.({ data: d }) }
    postMessage(d: unknown) { setTimeout(() => handle({ data: d })) }
  })
  vi.stubGlobal('fetch', async (f: string) => ({ ok: true, json: async () => JSON.parse(readFileSync(`public/${f}`, 'utf8')) }))
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() {
      if (!decoded.length) throw new Error('not audio')
      return { length: decoded.length, numberOfChannels: 1, getChannelData: () => decoded }
    }
  })
  vi.stubGlobal('AudioContext', class {
    resume() {}
    createBuffer() { return { copyToChannel() {} } }
    createBufferSource() { return { connect() {}, start() { started++ }, stop() {} } }
  })
  URL.createObjectURL = b => { saved = b as Blob; return 'blob:test' }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = () => {}
  const { App } = await import('../src/App.tsx')
  render(<App />)
  await screen.findByText(`${app[0].groups[old].missed} of ${app[0].groups[old].n}`, { selector: 'b' }, { timeout: 30000 })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const upload = (x: Float32Array) => {
  decoded = x
  const file = new File(['x'], 'mine.wav', { type: 'audio/wav' })
  file.arrayBuffer = async () => new ArrayBuffer(1)
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } })
}
const tone = (f: number, n: number, a: number) => Float32Array.from({ length: n }, (_, i) => Math.max(-1, Math.min(1, a * Math.sin((2 * Math.PI * f * i) / RATE))))

test('find a better sound, hear it, download it', async () => {
  press('Find a better sound')
  const found = await screen.findByTestId('found', {}, { timeout: 30000 })
  expect(found.textContent).toContain(`${app[0].fix.groups[old].missed} would miss the replacement`)
  await waitFor(() => { for (const b of document.querySelectorAll<HTMLButtonElement>('.player button')) expect(b.disabled).toBe(false) }, { timeout: 30000 })
  expect(document.querySelectorAll('.player')).toHaveLength(4)
  press(/^Play\s*Healthy young hearing$/)
  expect(started).toBe(1)
  press(/^Stop\s*Healthy young hearing$/)
  press('Download WAV')
  // The download is the same sound the figures were computed from, in the original's rhythm.
  const file = await new Promise<ArrayBuffer>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as ArrayBuffer); r.readAsArrayBuffer(saved!) })
  expect(Buffer.compare(Buffer.from(file), readFileSync(`public/samples/${app[0].fix.file}`))).toBe(0)
})

test('every sample shows the figure in the results file', async () => {
  for (const r of app) {
    press(new RegExp(`^${r.name}`))
    await waitFor(() => expect(screen.getByTestId('headline').textContent).toContain(`${r.groups[old].missed} of ${r.groups[old].n}`), { timeout: 30000 })
  }
})

test('changing the room clears the old replacement', async () => {
  press('Find a better sound')
  await screen.findByTestId('found', {}, { timeout: 30000 })
  fireEvent.change(screen.getByLabelText(/Closed doors/), { target: { value: '3' } })
  expect(screen.queryByTestId('found')).toBeNull()
  expect(screen.getByTestId('headline').textContent).not.toContain(`${app[0].groups[old].missed} of`)
})

test('says so when nothing is better, and offers no replacement to play', async () => {
  fireEvent.change(screen.getByLabelText(/Loudness at 1 metre/), { target: { value: '40' } })
  fireEvent.change(screen.getByLabelText(/Distance/), { target: { value: '30' } })
  fireEvent.change(screen.getByLabelText(/Closed doors/), { target: { value: '3' } })
  expect(screen.getByText(/background noise covers this sound/)).toBeTruthy()
  press('Find a better sound')
  const found = await screen.findByTestId('found', {}, { timeout: 30000 })
  expect(within(found).getByText('Nothing better found')).toBeTruthy()
  expect(document.querySelectorAll('.player')).toHaveLength(2)
})

test('bad files are explained; a good one waits for a loudness', async () => {
  upload(new Float32Array(0)); await screen.findByText(/could not read this file/)
  upload(new Float32Array(20000)); await screen.findByText(/recording is silent/)
  upload(tone(3000, 300, 0.5)); await screen.findByText(/shorter than 0.02/)
  upload(tone(3000, RATE, 3)); await screen.findByText(/recording is clipped/)
  expect(screen.queryByTestId('headline')).toBeNull()
  press(/^Use \d+ dBA/)
  await screen.findByTestId('headline')
})

test('a downloaded WAV keeps its spectrum', () => {
  const x = tone(1000, RATE, 0.5), v = new DataView(wav(x)), y = x.map((_, i) => v.getInt16(44 + i * 2, true) / 32767)
  expect(analyse(y, RATE).bands[0].db).toBeCloseTo(analyse(x, RATE).bands[0].db, 0)
})

test('the blind trial hides the sound, counts false alarms and exports every answer', async () => {
  expect(screen.queryByText('Test it with a real listener')).toBeNull()
  press('Find a better sound')
  await screen.findByTestId('found', {}, { timeout: 30000 })
  press(/^Start a blind trial of 16/)
  for (let i = 0; i < 16; i++) {
    const box = await screen.findByTestId('trial')
    expect(box.textContent).toContain(`Trial ${i + 1} of 16`)
    expect(box.textContent).not.toMatch(/Hz|Silence|Original/)
    expect((screen.getByRole('button', { name: 'They heard it' }) as HTMLButtonElement).disabled).toBe(true)
    press('Play trial')
    press(i === 0 ? 'No signal' : 'They heard it')
  }
  const rows = [...(await screen.findByTestId('trial-result')).querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent))
  expect(rows.map(r => r[2])).toEqual(['4', '4', '4', '4'])
  expect(rows.reduce((n, r) => n + Number(r[1]), 0)).toBe(15)
  expect(rows[3][0]).toBe('Silence')
  expect(started).toBe(16)
  press('Download results as CSV')
  const text = await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsText(saved!) })
  expect(text.trim().split('\r\n')).toHaveLength(17)
  expect(text).toContain(`"Kitchen timer","${app[0].scene.level}"`)
})

test('trial clips are matched in A-weighted power and stay quiet', async () => {
  const { run } = await import('../src/audio.ts')
  const { synth } = await import('../src/engine.ts')
  const x = synth({ wave: 'sine', f: 4000 }, 'beeps')
  const clips = await run('trial', { x, sp: analyse(x, RATE), tone: { wave: 'sine', f: 560 }, pattern: 'beeps' })
  const power = clips.map(c => 10 * Math.log10(analyse(c, RATE).power))
  for (const p of power) expect(p).toBeCloseTo(power[0], 3)
  expect(Math.max(...clips.map(c => c.reduce((a, v) => Math.max(a, Math.abs(v)), 0)))).toBeCloseTo(0.3, 5)
})
