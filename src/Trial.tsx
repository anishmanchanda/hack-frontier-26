import { useEffect, useRef, useState } from 'react'
import { play, run, stop } from './audio.ts'
import type { Pattern, Scene, Spectrum, Tone } from './engine.ts'
import { toneName } from './engine.ts'

const REPEATS = 4
export const SILENCE = 'Silence'
export interface Answer { sound: string; heard: boolean }
/** Heard and played counts for each sound, in the order given. */
export const tally = (names: string[], answers: Answer[]) => names.map(sound => {
  const own = answers.filter(a => a.sound === sound)
  return { sound, played: own.length, heard: own.filter(a => a.heard).length }
})
export function shuffled<T>(list: T[], random = Math.random): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const cell = (v: string | number) => `"${String(v).replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`

/** A blinded listening trial on the user's own speaker. Nothing is sent or stored. */
export function Trial(p: { name: string; x: Float32Array; sp: Spectrum; scene: Scene; tone: Tone | null; pattern: Pattern; onPlay: () => void }) {
  const [clips, setClips] = useState<Record<string, Float32Array>>()
  const [order, setOrder] = useState<string[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [state, setState] = useState<'ready' | 'playing' | 'played'>('ready')
  const [meter, setMeter] = useState('')
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const names = ['Original', '520 Hz square wave', ...(p.tone ? [`Replacement, ${toneName(p.tone)}`] : []), SILENCE]
  const now = order[answers.length], done = order.length > 0 && !now

  const start = async () => {
    const [a, b, c] = await run('trial', { x: p.x, sp: p.sp, tone: p.tone, pattern: p.pattern })
    if (!live.current) return
    setClips(Object.fromEntries(names.map((n, i) => [n, n === SILENCE ? new Float32Array(a.length) : [a, b, c][i]])))
    setAnswers([]); setState('ready'); setOrder(shuffled(names.flatMap(n => Array<string>(REPEATS).fill(n))))
  }
  const listen = () => { p.onPlay(); setState('playing'); play(clips![now], () => live.current && setState(s => (s === 'playing' ? 'played' : s))) }
  const answer = (heard: boolean) => { stop(); setAnswers(a => [...a, { sound: now, heard }]); setState('ready') }
  const save = () => {
    const head = ['trial', 'sound', 'heard', 'source', 'assumed_dBA_at_1m', 'distance_m', 'closed_doors', 'meter_dBA_at_listener']
    const rows = answers.map((a, i) => [i + 1, a.sound, a.heard ? 1 : 0, p.name, p.scene.level, p.scene.distance, p.scene.doors, meter])
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([[head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv' }))
    link.download = 'unheard-listening-trial.csv'
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return <section aria-label="Test it with a listener">
    <h2>Test it with a real listener</h2>
    <p>The counts above are modeled. This checks them against a person. Put this device where the product would be and the listener where they would normally be. They signal when they hear something, and you record it. The order is random and hidden, and some trials are silent to catch guesses.</p>
    {!order.length ? <button onClick={start}>Start a blind trial of {names.length * REPEATS}</button>
      : !done ? <div className="found" data-testid="trial">
        <h3>Trial {answers.length + 1} of {order.length}</h3>
        <div className="who"><button className="primary" onClick={listen} disabled={state === 'playing'}>{state === 'playing' ? 'Listen now' : state === 'played' ? 'Play again' : 'Play trial'}</button>
          <button onClick={() => answer(true)} disabled={state === 'ready'}>They heard it</button>
          <button onClick={() => answer(false)} disabled={state === 'ready'}>No signal</button></div>
      </div> : <div className="found" data-testid="trial-result">
        <h3>What this listener heard</h3>
        <div className="scroll"><table><thead><tr><th>Sound</th><th>Heard</th><th>Played</th></tr></thead>
          <tbody>{tally(names, answers).map(r => <tr key={r.sound}><td>{r.sound}</td><td>{r.heard}</td><td>{r.played}</td></tr>)}</tbody></table></div>
        <p>“Heard” during silence is a false alarm. One listener on one speaker cannot confirm the model. Collect many, in more than one room.</p>
        <label className="slider"><span>Meter reading at the listener, dBA (optional)</span><input type="number" min={0} max={130} value={meter} onChange={e => setMeter(e.target.value)} /></label>
        <div className="who"><button onClick={save}>Download results as CSV</button><button onClick={start}>Run it again</button></div>
      </div>}
    <p className="fine">Do not enter names. Start quietly, since the files are matched in dBA to each other but your speaker is uncalibrated. No trial has been run for this project yet, so no listener results are shown here.</p>
  </section>
}
