import { useEffect, useMemo, useRef, useState } from 'react'
import { MAX_SECONDS, play, readFile, run, stop } from './audio.ts'
import { arriving, DOOR_DEFAULT, DOOR_FREQS, FREQS, GROUPS, margins, noiseInBand, personThreshold, referenceThreshold, shares, synth, toneName, wav } from './engine.ts'
import type { Found, Pattern, Person, Scene, Share, Spectrum } from './engine.ts'
import { NOISE, PER_DOUBLING, SAMPLES } from './samples.ts'

interface Data { full: boolean; weighted: boolean; incomplete: number; cycles: string[]; people: Person[] }
interface Check { rows: { sound: string; group: string; n: number; app: number; python: number; same: boolean }[]; holdout: { sound: string; gain: number; worst: number; splits: number } }
interface Sound { id: string; name: string; x: Float32Array; pattern: Pattern; notes: string[] }

const AGE = ['aged under 20', 'aged 20 to 39', 'aged 40 to 69', 'aged 70 and over']
const AGE_LABEL = ['Under 20', '20 to 39', '40 to 69', '70 and over']
const pct = (v: number) => (v > 0 && v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`)
const range = (s: Share) => `${Math.round(s.lo * 100)} to ${Math.round(s.hi * 100)}%`
const sampleScene = (i: number): Scene => ({ level: SAMPLES[i].level, distance: SAMPLES[i].distance, doors: SAMPLES[i].doors, perDoubling: PER_DOUBLING, doorLoss: DOOR_DEFAULT, noise: NOISE })
const sampleSound = (i: number): Sound => ({ id: SAMPLES[i].id, name: SAMPLES[i].name, x: synth(SAMPLES[i].tone, SAMPLES[i].pattern), pattern: SAMPLES[i].pattern, notes: [] })

function Slider(p: { label: string; unit: string; min: number; max: number; step?: number; value: number; hint?: string; on: (v: number) => void }) {
  return <label className="slider"><span>{p.label}<b>{p.value} {p.unit}</b></span>
    <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={p.value} onChange={e => p.on(+e.target.value)} />
    {p.hint && <small>{p.hint}</small>}</label>
}

const COLS = 44
/** One mark per real participant, best hearing first. Shape and colour both carry the result. */
function People({ order, m, picked, pick, label }: { order: number[]; m: Float64Array; picked: number; pick: (i: number) => void; label: string }) {
  const rows = Math.ceil(order.length / COLS)
  return <svg className="people" viewBox={`0 0 ${COLS} ${rows}`} role="img" aria-label={label}
    onClick={e => { const i = (e.target as Element).getAttribute('data-i'); if (i) pick(+i) }}>
    {order.map((i, k) => {
      const x = (k % COLS) + 0.5, y = Math.floor(k / COLS) + 0.5
      return <g key={i}>
        {m[i] >= 0 ? <circle className="hears" cx={x} cy={y} r=".27" /> : <path className="misses" d={`M${x - 0.25} ${y - 0.25}l.5 .5m0 -.5l-.5 .5`} />}
        {i === picked && <circle className="picked" cx={x} cy={y} r=".44" />}
        <rect x={x - 0.5} y={y - 0.5} width="1" height="1" fill="transparent" data-i={i} />
      </g>
    })}
  </svg>
}

function Wave({ x, label }: { x?: Float32Array; label: string }) {
  const d = useMemo(() => {
    if (!x) return ''
    const n = 300, step = x.length / n
    let s = ''
    for (let i = 0; i < n; i++) {
      let p = 0
      for (let k = Math.floor(i * step); k < (i + 1) * step && k < x.length; k++) p = Math.max(p, Math.abs(x[k]))
      s += `M${i} ${30 - p * 95}V${30 + p * 95 + 0.4}`
    }
    return s
  }, [x])
  return <svg className="wave" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label={label}><path d={d} /></svg>
}

function Player(p: { title: string; note: string; x?: Float32Array; on: boolean; toggle: () => void }) {
  return <div className="player"><button onClick={p.toggle} disabled={!p.x}>{p.on ? 'Stop' : 'Play'}<span className="sr"> {p.title}</span></button>
    <div><strong>{p.title}</strong><span>{p.note}</span></div><Wave x={p.x} label={`Waveform: ${p.title}`} /></div>
}

function Chart({ sp, scene, t }: { sp: Spectrum; scene: Scene; t: number[] }) {
  const W = 640, H = 270, L = 40, B = 34, lo = -20, hi = 110
  const X = (f: number) => L + ((W - L - 12) * Math.log(f / 480)) / Math.log(8400 / 480), Y = (d: number) => 10 + ((H - B - 10) * (hi - d)) / (hi - lo)
  const fs = Array.from({ length: 60 }, (_, i) => 500 * 16 ** (i / 59))
  const line = (fn: (f: number) => number) => fs.map((f, i) => `${i ? 'L' : 'M'}${X(f).toFixed(1)} ${Y(Math.max(lo, fn(f))).toFixed(1)}`).join('')
  const bands = arriving(sp, scene).filter(b => b.db > lo)
  return <figure>
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Level of the sound at the listener compared with the quietest sound the chosen person can hear, from 500 to 8000 hertz">
      {[0, 20, 40, 60, 80, 100].map(d => <g key={d}><line className="grid" x1={L} x2={W - 12} y1={Y(d)} y2={Y(d)} /><text x={L - 6} y={Y(d) + 4} textAnchor="end">{d}</text></g>)}
      {FREQS.map(f => <g key={f}><line className="grid" x1={X(f)} x2={X(f)} y1={10} y2={H - B} /><text x={X(f)} y={H - B + 16} textAnchor="middle">{f}</text></g>)}
      {bands.map((b, i) => <line key={i} className="band" x1={X(b.f)} x2={X(b.f)} y1={Y(lo)} y2={Y(b.db)} />)}
      <path className="noise" d={line(f => noiseInBand(f, scene.noise))} />
      <path className="ref" d={line(referenceThreshold)} />
      <path className="person" d={line(f => personThreshold(t, f))} />
      <text x={W - 12} y={H - 3} textAnchor="end">Frequency, Hz (level in dB SPL)</text>
    </svg>
    <figcaption className="key"><span className="k-band">The sound when it arrives</span><span className="k-person">Quietest this person can hear</span><span className="k-ref">Quietest a healthy young ear can hear</span><span className="k-noise">Background noise</span></figcaption>
  </figure>
}

export function App() {
  const [data, setData] = useState<Data>()
  const [check, setCheck] = useState<Check>()
  const [failed, setFailed] = useState('')
  const [sound, setSound] = useState<Sound>(() => sampleSound(0))
  const [scene, setScene] = useState<Scene>(() => sampleScene(0))
  const [levelSet, setLevelSet] = useState(true)
  const [sp, setSp] = useState<Spectrum>()
  const [target, setTarget] = useState(3)
  const [picked, setPicked] = useState<number>()
  const [small, setSmall] = useState(false)
  const [found, setFound] = useState<Found>()
  const [searching, setSearching] = useState(false)
  const [clips, setClips] = useState<Float32Array[]>()
  const [playing, setPlaying] = useState(-1)
  const [problem, setProblem] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const version = useRef(0)

  useEffect(() => {
    const get = async (f: string) => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r.json() }
    get('people.json').then(setData, () => setFailed('The hearing data did not load. Reload the page to try again.'))
    get('check.json').then(setCheck, () => {})
  }, [])

  const reset = () => { version.current++; stop(); setPlaying(-1); setFound(undefined); setSearching(false) }
  const change = (p: Partial<Scene>) => { reset(); setScene(s => ({ ...s, ...p })) }
  const choose = (i: number) => { reset(); setProblem(''); setSp(undefined); setPicked(undefined); setSound(sampleSound(i)); setScene(sampleScene(i)); setLevelSet(true) }
  const upload = async (f?: File) => {
    if (!f) return
    setProblem('')
    try {
      const { x, clipped, cut } = await readFile(f)
      const s = await run('analyse', { x })
      const notes = []
      if (clipped) notes.push('The recording is clipped, which adds frequencies the real beep may not have. Record it again from further away.')
      if (cut) notes.push(`Only the first ${MAX_SECONDS} seconds are used.`)
      if (s.lowShare > 0.5) notes.push('Most of this sound is below 500 Hz, which the CDC did not test. The result may overstate how many people miss it.')
      reset(); setPicked(undefined); setSound({ id: 'upload', name: f.name, x, pattern: 'beeps', notes }); setSp(s); setLevelSet(false)
    } catch (e) { setProblem((e as Error).message) }
    if (file.current) file.current.value = ''
  }
  useEffect(() => {
    if (sound.id === 'upload') return
    let live = true
    run('analyse', { x: sound.x }).then(s => live && setSp(s), e => setProblem(e.message))
    return () => { live = false }
  }, [sound])

  const people = data?.people
  const r = useMemo(() => {
    if (!sp || !people) return
    const m = margins(sp, scene, people)
    const orders = GROUPS.map((_, g) => people.map((_, i) => i).filter(i => people[i].g === g).sort((a, b) => m[b] - m[a]))
    // An ear with no lower limit: if even that fails, the background noise alone hides the sound.
    const drowned = margins(sp, scene, [{ g: 0, w: 1, t: FREQS.map(() => -100) }])[0] < 0
    return { m, orders, sh: shares(m, people), drowned }
  }, [sp, scene, people])

  const order = r?.orders[target] ?? []
  const who = picked ?? order[Math.floor(order.length / 2)]
  const person = who === undefined ? undefined : people?.[who]
  const place = order.indexOf(who)
  const pick = (i: number) => { stop(); setPlaying(-1); setTarget(people![i].g); setPicked(i); if (people![i].g !== target) { version.current++; setFound(undefined); setSearching(false) } }

  useEffect(() => {
    if (!sp || !person || !levelSet) return
    let live = true
    setClips(undefined)
    const id = setTimeout(() => run('simulate', { x: sound.x, sp, scene, t: person.t, tone: found?.improves ? found.tone : null, pattern: sound.pattern }).then(c => live && setClips(c), () => {}), 150)
    return () => { live = false; clearTimeout(id) }
  }, [sound, sp, scene, person, found, levelSet])

  const toggle = (i: number) => {
    if (playing === i) { stop(); setPlaying(-1); return }
    if (!clips?.[i]) return
    play(clips[i], () => setPlaying(-1)); setPlaying(i)
  }
  const find = async () => {
    if (!sp || !people) return
    const v = ++version.current
    setSearching(true); setFound(undefined)
    try { const f = await run('find', { sp, scene, people, target, small, pattern: sound.pattern }); if (v === version.current) setFound(f) }
    catch (e) { setProblem((e as Error).message) }
    if (v === version.current) setSearching(false)
  }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([wav(synth(found!.tone, sound.pattern))], { type: 'audio/wav' }))
    a.download = `unheard-${Math.round(found!.tone.f)}hz-${found!.tone.wave}.wav`
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const s = r?.sh[target]
  const after = found?.after[target]
  const hears = r && who !== undefined && r.m[who] >= 0
  const fixedHears = useMemo(() => found && clips?.[3] ? clips[3].some(v => v !== 0) : false, [found, clips])
  const player = (i: number, title: string, note: string) => <Player title={title} note={note} x={clips?.[i]} on={playing === i} toggle={() => toggle(i)} />

  return <>
    <header>
      <h1>Unheard</h1>
      <p>Most beeps are high-pitched, and high pitches are the first thing ageing ears lose. Pick a sound and see who in a sample of {people?.length ?? '…'} people tested by the CDC could not hear it from another room.</p>
    </header>
    {failed && <p className="error" role="alert">{failed}</p>}
    <main>
      <section className="controls" aria-label="Sound and room">
        <h2>Sound</h2>
        <div className="samples" role="group" aria-label="Generated samples">
          {SAMPLES.map((q, i) => <button key={q.id} aria-pressed={sound.id === q.id} onClick={() => choose(i)}><strong>{q.name}</strong><span>{q.note}</span></button>)}
        </div>
        <label className={`upload ${sound.id === 'upload' ? 'on' : ''}`}><strong>{sound.id === 'upload' ? sound.name : 'Use your own recording'}</strong><span>WAV or MP3. It stays on this device.</span>
          <input ref={file} type="file" accept="audio/*,.wav,.mp3" onChange={e => upload(e.target.files?.[0])} /></label>
        {problem && <p className="error" role="alert">{problem}</p>}
        {sound.notes.map(n => <p className="warn" key={n}>{n}</p>)}
        <p className="fine">The samples are generated tones with assumed levels. No real product was measured.</p>

        <h2>Room</h2>
        <Slider label="Loudness at 1 metre" unit="dBA" min={40} max={110} value={scene.level} on={v => { change({ level: v }); setLevelSet(true) }}
          hint="Smoke alarms are about 91, kitchen gadgets 55 to 70. A phone sound-meter app gives a rough reading." />
        <Slider label="Distance" unit="m" min={1} max={30} value={scene.distance} on={v => change({ distance: v })} />
        <Slider label="Closed doors in between" unit="" min={0} max={3} value={scene.doors} on={v => change({ doors: v })} />
        <Slider label="Background noise" unit="dBA" min={15} max={70} value={scene.noise} on={v => change({ noise: v })} hint="Quiet bedroom about 30, conversation about 60." />
        <details><summary>Room acoustics</summary>
          <Slider label="Drop per doubling of distance" unit="dB" min={0} max={6} step={0.5} value={scene.perDoubling} on={v => change({ perDoubling: v })} hint="6 in open air. Rooms reflect sound, so less is lost indoors." />
          <fieldset><legend>Loss through one closed door, dB</legend>
            {DOOR_FREQS.map((f, i) => <label key={f}>{f} Hz<input type="number" min={0} max={60} value={scene.doorLoss[i]}
              onChange={e => change({ doorLoss: scene.doorLoss.map((v, k) => (k === i ? Math.min(60, Math.max(0, +e.target.value || 0)) : v)) })} /></label>)}
          </fieldset>
          <p className="fine">Planning values for a light interior door, not a measurement. Replace them if you know yours.</p>
        </details>
      </section>

      <div className="results">
        {!levelSet ? <section className="ask"><h2>How loud is it?</h2>
          <p>A recording does not say how loud the real thing was. Set “Loudness at 1 metre” to see the result.</p>
          <button onClick={() => setLevelSet(true)}>Use {scene.level} dBA</button></section>
        : !r || !s || !person ? !failed && <p role="status">Comparing the sound with each person’s hearing…</p> : <>
          <section aria-label="Who misses it">
            <h2 className="headline" aria-live="polite" data-testid="headline"><b>{s.missed} of {s.n}</b> people {AGE[target]} could not hear this.</h2>
            <p className="sub">That is {pct(s.share)} of the group{data!.weighted ? ', weighted to the US population' : ''}; sampling range {range(s)}. {sound.name}, {scene.distance} m away{scene.doors ? ` behind ${scene.doors} closed door${scene.doors > 1 ? 's' : ''}` : ''}.</p>
            {r.drowned && <p className="warn">The background noise covers this sound, so nobody could hear it, whatever their hearing.</p>}
            <p className="legend"><i className="dot" /> hears it <i className="cross">×</i> misses it. Each mark is one real person. Select one to listen as them.</p>
            {GROUPS.map((g, i) => <div className={`group ${i === target ? 'on' : ''}`} key={g} data-testid={`group-${i}`}>
              <button aria-pressed={i === target} onClick={() => { reset(); setTarget(i); setPicked(undefined) }}><strong>{AGE_LABEL[i]}</strong><span>{r.sh[i].missed} of {r.sh[i].n} miss it</span></button>
              <People order={r.orders[i]} m={r.m} picked={who} pick={pick} label={`${AGE_LABEL[i]}: ${r.sh[i].missed} of ${r.sh[i].n} people miss the sound`} />
            </div>)}
            {!data!.full && <p className="warn">These {people!.length} people come from a small public extract of the CDC survey that appears to favour people who completed most exams. Read the figures as “of these people”, not “of all Americans”.</p>}
          </section>

          <section aria-label="Listen as one person">
            <h2>Hear it as they would</h2>
            <div className="who"><p>Person {place + 1} of {order.length} {AGE[target]}, ordered from best to worst at hearing this sound. {hears ? 'They can hear it' : 'They cannot hear it'}, by a margin of {Math.abs(r.m[who]).toFixed(0)} dB.</p>
              <button onClick={() => pick(order[Math.max(0, place - 10)])} disabled={place <= 0}>Better hearing</button>
              <button onClick={() => pick(order[Math.min(order.length - 1, place + 10)])} disabled={place >= order.length - 1}>Worse hearing</button></div>
            {player(0, 'Healthy young hearing', 'The sound as it is')}
            {player(1, 'This person', hears ? 'Turned down by their measured hearing loss' : 'Below what they can hear, so this is silent')}
            {found?.improves && <>{player(2, 'Replacement, healthy young hearing', toneName(found.tone))}
              {player(3, 'Replacement, this person', !clips ? 'Working it out' : fixedHears ? 'Turned down by their measured hearing loss' : 'Still below what they can hear')}</>}
            <p className="fine">Start with your volume low. This is an approximation: real hearing loss also blurs and distorts sound.</p>
            <Chart sp={sp!} scene={scene} t={person.t} />
          </section>

          <section aria-label="Find a better sound">
            <h2>Find a better sound</h2>
            <p>Tries other tones at the same {scene.level} dBA in the same room, and keeps the one that reaches the most people {AGE[target]}.</p>
            <label className="check"><input type="checkbox" checked={small} onChange={e => { version.current++; setSearching(false); setFound(undefined); setSmall(e.target.checked) }} /> Only tones a tiny buzzer can make (2000 Hz and up)</label>
            <button className="primary" onClick={find} disabled={searching}>{searching ? 'Searching…' : 'Find a better sound'}</button>
            {found && after && <div className="found" data-testid="found" aria-live="polite">
              {found.improves ? <>
                <h3>{toneName(found.tone)}</h3>
                <p className="swing"><span><b>{found.before[target].missed}</b> miss it now</span><span><b>{after.missed}</b> would miss the replacement</span></p>
                <p>Of {after.n} people {AGE[target]}, {found.gained} gain and {found.lost} lose. Best of {found.tried} tones tried.
                  {GROUPS.map((_, i) => i !== target && found.after[i].missed > found.before[i].missed ? ` It is worse for people ${AGE[i]}: ${found.after[i].missed} miss it, up from ${found.before[i].missed}.` : '')}</p>
                {found.tone.f < 2000 && <p>A tone this low needs a proper speaker. If your product has a small buzzer, tick the box above and search again.</p>}
                <p>{sound.id === 'upload' ? 'The WAV plays it as groups of three short beeps, not in the rhythm of your recording.' : 'It keeps the on-off pattern of the original.'}</p>
                <button onClick={download}>Download WAV</button>
              </> : <><h3>Nothing better found</h3><p>None of the {found.tried} tones tried reaches more people {AGE[target]} at {scene.level} dBA. Making it louder or moving it closer will help more than changing the tone.</p></>}
            </div>}
          </section>
        </>}
      </div>

      <section className="check-claim" aria-label="Check the figures">
        <h2>Check the figures</h2>
        {check ? <><p>A separate Python program reads the hearing table and the WAV files and works out every figure again. At the starting settings, <b>{check.rows.filter(q => q.same).length} of {check.rows.length}</b> match the app. Run it yourself with <code>python scripts/check_claim.py</code>.</p>
          <div className="scroll"><table><thead><tr><th>Sound</th><th>People 70 and over</th><th>App: miss it</th><th>Python: miss it</th></tr></thead>
            <tbody>{check.rows.filter(q => q.group === '70 and over').map(q => <tr key={q.sound}><td>{q.sound}</td><td>{q.n}</td><td>{q.app}</td><td>{q.python}</td></tr>)}</tbody></table></div>
          <p>Does the fix only suit the people it was chosen on? For the {check.holdout.sound.toLowerCase()}, the tone was chosen using a random half of the 70 and over group and scored on the other half, {check.holdout.splits} times. The share missing fell by {Math.round(check.holdout.gain * 100)} points on average, and by at least {Math.floor(check.holdout.worst * 100)}.</p></>
          : <p>Check results are not in this build. Run <code>python scripts/check_claim.py</code>.</p>}
      </section>
      <section className="limits" aria-label="Limits and sources">
        <h2>Limits</h2>
        <ul>
          <li>This is a screening estimate. It is not a safety certification, a medical test or advice to change a life-safety alarm, which must follow its own standards.</li>
          <li>It estimates whether an awake, attentive person could detect a sound. It does not say who would wake up, notice it or know what it means.</li>
          <li>US survey participants only, without hearing aids, and only 500 to 8000 Hz.</li>
          {!data?.full && <li>{people?.length ?? 'The'} participants from a public extract with 100 rows per survey cycle, not survey-weighted. The oldest group is probably healthier than average, because the extract appears to favour complete exams. The full CDC files can be loaded with one script.</li>}
          <li>Sampling ranges cover chance only, not the room assumptions. Beeps shorter than about 0.2 seconds are harder to hear than this model says.</li>
        </ul>
        <h2>Sources</h2>
        <ul>
          <li>Hearing: CDC/NCHS National Health and Nutrition Examination Survey (NHANES) audiometry{data ? `, ${data.cycles[0].slice(0, 4)} to ${data.cycles.at(-1)!.slice(5)}` : ''}. The CDC does not endorse this project.</li>
          {!data?.full && <li>Extract: nhanes-helpy 1.0.0 by Christopher Hereau, CC BY 4.0, reshaped here. Ages checked with nhanes 0.5.1, MIT.</li>}
          <li>Threshold of hearing: ISO 226 and ISO 389-7 free-field values. Loudness weighting: IEC 61672. Hearing filters: Glasberg and Moore, 1990.</li>
          <li>Door loss, sample loudness and indoor distance drop are assumptions, so you can change all of them.</li>
        </ul>
      </section>
    </main>
  </>
}
