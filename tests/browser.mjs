// Clicks through the built page. Exit code 77 means no browser could start here.
// UNHEARD_CDP=http://127.0.0.1:PORT uses an already running Chromium instead.
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const port = process.env.TEST_PORT ?? '12411', url = `http://localhost:${port}/`
let browser
if (process.env.UNHEARD_CDP) browser = await chromium.connectOverCDP(process.env.UNHEARD_CDP, { noDefaults: true })
else for (const o of [{ channel: 'chrome' }, {}, { channel: 'msedge' }]) try { browser = await chromium.launch({ ...o, timeout: 15000 }); break } catch { /* try the next one */ }
if (!browser) { console.log('No Chrome, Edge or Playwright Chromium could start.'); process.exit(77) }

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--configLoader', 'native', '--port', port, '--strictPort', '--host', 'localhost'], { stdio: ['ignore', 'pipe', 'inherit'] })
let code = 0
// Wait for our own server to say it is up, so a stranger on the same port is never tested by mistake.
const ready = new Promise(ok => { server.stdout.on('data', d => String(d).includes('Local') && ok(true)); server.on('exit', () => ok(false)) })
const wavFile = (name, samples, rate = 44100) => {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF'); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2))
  return { name, mimeType: 'audio/wav', buffer: b }
}
const sine = (f, n, a) => Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / 44100))
try {
  assert.ok(await ready, `The test server could not use port ${port}. Set TEST_PORT to a free one.`)
  const page = browser.contexts()[0]?.pages()[0] ?? await browser.newPage()
  page.setDefaultTimeout(30000)
  const errors = [], outside = []
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('request', r => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) outside.push(r.url()) })
  const shot = n => process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }) : null
  const headline = page.getByTestId('headline'), found = page.getByTestId('found')
  const step = async (name, fn) => { const t = Date.now(); await fn(); console.log('ok', name, process.env.TIMES ? `${Date.now() - t} ms` : '') }
  const full = (await (await fetch(url + 'people.json')).json()).full
  const app = await (await fetch(url + 'app-results.json')).json()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(url)

  await step('first screen shows the computed timer result', async () => {
    const g = app[0].groups['70 and over']
    await headline.getByText(`${g.missed} of ${g.n}`, { exact: true }).waitFor()
  })
  await step('fix finder result matches the results file', async () => {
    await page.getByRole('button', { name: 'Find a better sound' }).click()
    await found.waitFor()
    assert.match(await found.innerText(), new RegExp(`${app[0].fix.groups['70 and over'].missed}\\s+would miss the replacement`))
    await page.getByRole('button', { name: 'Play Replacement, this person' }).waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('.player button')].every(b => !b.disabled))
    const ref = app[0].reference.groups['70 and over']
    assert.ok((await found.getByTestId('benchmark').innerText()).includes(`${ref.missed} of ${ref.n}`))
    await shot('fixed')
  })
  await step('the room range sits beside the headline and matches the results file', async () => {
    const w = app[0].fix.swing
    await page.getByTestId('range').filter({ hasText: `it runs from ${w.now[0]} to ${w.now[1]}.` }).waitFor()
    const open = w.rows.find(r => r.label === 'Doors').now[0]
    await page.getByText(`With all doors open, ${open} miss it.`).waitFor()
    await page.getByTestId('rooms').filter({ hasText: `more people in ${w.better} of the ${w.rooms} rooms, fewer in ${w.worse}` }).waitFor()
  })
  await step('outside checks, real sounds and earlier work are on the page', async () => {
    if (!full) {
      await page.getByRole('heading', { name: 'Tried on real product sounds' }).waitFor()
      const known = await (await fetch(url + 'survey-check.json')).json()
      await page.getByTestId('age-check').getByText('Checking published ages.').waitFor()
      assert.ok((await page.getByTestId('age-check').innerText()).includes(`${known.missed} for the timer and ${known.fixed} for its replacement`))
    }
    for (const h of ['Is the method believable?', 'What already exists']) await page.getByRole('heading', { name: h }).waitFor()
  })
  await step('a blind listening trial runs to a result', async () => {
    await page.getByRole('button', { name: /^Start a blind trial/ }).click()
    for (let i = 1; i <= 16; i++) {
      await page.getByText(`Trial ${i} of 16`).waitFor()
      await page.getByRole('button', { name: 'Play trial' }).click()
      await page.getByRole('button', { name: 'No signal' }).click()
    }
    await page.getByTestId('trial-result').getByText('What this listener heard').waitFor()
    await shot('trial')
  })
  await step('download produces a WAV', async () => {
    const size = await page.evaluate(async () => {
      let href; const real = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function () { href = this.href }
      ;[...document.querySelectorAll('button')].find(b => b.textContent === 'Download WAV').click()
      HTMLAnchorElement.prototype.click = real
      return (await (await fetch(href)).arrayBuffer()).byteLength
    })
    assert.equal(size, 44 + 4 * 44100 * 2)
  })
  await step('play and stop', async () => {
    await page.getByRole('button', { name: 'Play Healthy young hearing' }).click()
    await page.getByRole('button', { name: 'Stop Healthy young hearing' }).click()
    await page.getByRole('button', { name: 'Play Healthy young hearing' }).waitFor()
  })
  await step('small buzzer option', async () => {
    await page.getByLabel(/tiny buzzer/).check()
    await page.getByRole('button', { name: 'Find a better sound' }).click()
    await found.locator('.swing span').filter({ hasText: `${app[0].smallFix.groups['70 and over'].missed} would miss the replacement` }).waitFor()
    await page.getByLabel(/tiny buzzer/).uncheck()
  })
  await step('every sample matches the results file', async () => {
    for (const r of app) {
      await page.getByRole('button', { name: r.name }).first().click()
      await headline.getByText(`${r.groups['70 and over'].missed} of ${r.groups['70 and over'].n}`, { exact: true }).waitFor()
    }
  })
  await step('room controls work from the keyboard and clear an old fix', async () => {
    await page.getByRole('button', { name: 'Kitchen timer' }).click()
    await page.getByRole('button', { name: 'Find a better sound' }).click()
    await found.waitFor()
    const before = await headline.innerText()
    await page.getByLabel(/Closed doors/).focus()
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(t => document.querySelector('.headline').innerText !== t, before)
    assert.equal(await found.count(), 0)
  })
  await step('choosing a mark and another group', async () => {
    await page.locator('[data-testid=group-2] rect').nth(100).click()
    assert.match(await headline.innerText(), /aged 40 to 69/)
    const size = app[0].groups['40-69'].n
    await page.getByText(`Person 101 of ${size}`).waitFor()
    await page.getByRole('button', { name: 'Worse hearing' }).click()
    await page.getByText(`Person 111 of ${size}`).waitFor()
  })
  const input = page.locator('input[type=file]')
  await step('bad files are explained', async () => {
    await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not audio') })
    await page.getByText(/could not read this file/).waitFor()
    await input.setInputFiles(wavFile('silent.wav', new Array(20000).fill(0)))
    await page.getByText(/recording is silent/).waitFor()
    await input.setInputFiles(wavFile('short.wav', sine(3000, 300, 0.5)))
    await page.getByText(/shorter than 0.02/).waitFor()
  })
  await step('out-of-range recordings give no miss count or noise explanation', async () => {
    for (const hz of [300, 470, 8100, 9000]) {
      const name = `tone-${hz}.wav`
      await input.setInputFiles(wavFile(name, sine(hz, 44100, 0.5)))
      await page.locator('.upload strong').filter({ hasText: name }).waitFor()
      await page.getByRole('alert').filter({ hasText: 'No miss estimate' }).waitFor()
      assert.equal(await headline.count(), 0)
      assert.equal(await page.getByText(/background noise covers/).count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Find a better sound' }).count(), 0)
    }
  })
  await step('mixed content tests only the supported component', async () => {
    const mid = sine(2000, 44100, 0.25), high = sine(9000, 44100, 0.25)
    await input.setInputFiles(wavFile('mixed.wav', sine(470, 44100, 0.25).map((v, i) => v + mid[i] + high[i])))
    await page.getByText(/of A-weighted energy was excluded/).waitFor()
    await page.getByRole('button', { name: /^Use .* dBA$/ }).click()
    await headline.waitFor()
    assert.ok(await page.locator('.chart .band').count() > 0)
  })
  await step('a clipped upload warns, then waits for a loudness', async () => {
    await input.setInputFiles(wavFile('clipped.wav', sine(3000, 44100, 3)))
    await page.getByText(/recording is clipped/).waitFor()
    await page.getByText('How loud is it?').waitFor()
    assert.equal(await headline.count(), 0)
    await page.getByLabel(/Loudness at 1 metre/).focus()
    await page.keyboard.press('ArrowRight')
    await headline.waitFor()
  })
  await step('nothing scrolls sideways on a phone', async () => {
    await page.setViewportSize({ width: 375, height: 800 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await shot('phone')
  })
  assert.deepEqual(outside, [], 'requests left this machine')
  assert.deepEqual(errors, [], 'errors in the console')
  console.log('ok no console errors, no outside requests')
} catch (e) {
  console.error('FAILED', e); code = 1
  const seen = browser.contexts()[0]?.pages()[0]?.locator('body').innerText({ timeout: 5000 }).catch(() => 'The page did not answer.')
  console.error('The page showed:', (await seen)?.slice(0, 1500))
} finally {
  server.kill()
  if (process.env.UNHEARD_CDP) process.exit(code)
  await browser.close()
}
process.exit(code)
