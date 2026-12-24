import { useEffect, useMemo, useRef, useState } from 'react'
import { MAX_SECONDS, play, readFile, run, stop } from './audio.ts'
import { arriving, DOOR_DEFAULT, DOOR_FREQS, FREQS, GROUPS, margins, noiseInBand, personThreshold, RATE, referenceThreshold, shares, synth, toneName, UNSUPPORTED, wav } from './engine.ts'
import type { Found, Pattern, Person, Scene, Spectrum, Swing } from './engine.ts'
import { NOISE, PER_DOUBLING, SAMPLES } from './samples.ts'
import { Trial } from './Trial.tsx'

interface Data { full: boolean; weighted: boolean; incomplete: number; cycles: string[]; people: Person[] }
interface Check { rows: { sound: string; group: string; n: number; app: number; python: number; same: boolean }[]; roomRanges: number; searches: { n: number; same: number }; holdout: { sound: string; gain: number; worst: number; vs520: number; profiles: number; splits: number } }
interface Survey { n: number; missed: number; fixed: number; yes: { n: number; missed: number }; no: { n: number; missed: number } }
interface Room { fixedModel: number; hz: number[]; model: number[]; calculated: number[]; low: number[]; high: number[]; rooms: number; n: number; missedModel: number; missedCalculated: number; missedRange: number[]; fixedCalculated: number; fixedRange: number[]; hearingLoss: { n: number; over25: number; share: number }; knownAge?: { n: number; missed: number }; variants: { label: string; timer: number; reference: number; fix: number }[] }
interface Real { system: string; scene: Scene; best: { name: string; missed: number }; sounds: { name: string; reason?: string; peak: number; outside: number; missed: number[]; n: number[] }[] }
interface Sound { id: string; name: string; x: Float32Array; pattern: Pattern; notes: string[]; unsupported?: boolean }

const AGE = ['aged under 20', 'aged 20 to 39', 'aged 40 to 69', 'aged 70 and over']
const AGE_LABEL = ['Under 20', '20 to 39', '40 to 69', '70 and over']
const pct = (v: number) => (v > 0 && v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`)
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

function SwingChart({ w, now, fixed }: { w: Swing; now: number; fixed?: number }) {
  const bar = (v: [number, number], c: string, at: number) => <span className={`bar ${c}`} role="img" aria-label={`${v[0]} to ${v[1]} of ${w.n} miss ${c === 'now' ? 'it' : 'the replacement'}`}>
    <i style={{ left: `${(100 * Math.min(...v)) / w.n}%`, width: `${(100 * Math.abs(v[1] - v[0])) / w.n}%` }} /><em style={{ left: `${(100 * at) / w.n}%` }} /><b>{v[0]} to {v[1]}</b></span>
  return <div className="swings">{w.rows.map(q => <div className="swing-row" key={q.label}><p><strong>{q.label}</strong><span>{q.easy} to {q.hard}</span></p>
    <div>{bar(q.now, 'now', now)}{q.fixed && fixed !== undefined && bar(q.fixed, 'fixed', fixed)}</div></div>)}</div>
}

function Wave({ x, label, on }: { x?: Float32Array; label: string; on?: boolean }) {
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
  return <svg className="wave" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label={label}><path d={d} />{on && x && <line className="head" x1="0" x2="0" y1="0" y2="60" style={{ animationDuration: `${x.length / RATE}s` }} />}</svg>
}

function Player(p: { title: string; note: string; x?: Float32Array; on: boolean; toggle: () => void }) {
  return <div className="player"><button onClick={p.toggle} disabled={!p.x}>{p.on ? 'Stop' : 'Play'}<span className="sr"> {p.title}</span></button>
    <div><strong>{p.title}</strong><span>{p.note}</span></div><Wave x={p.x} label={`Waveform: ${p.title}`} on={p.on} /></div>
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
  const [survey, setSurvey] = useState<Survey>()
  const [room, setRoom] = useState<Room>()
  const [real, setReal] = useState<Real>()
  const [swung, setSwung] = useState<Swing>()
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
    get('survey-check.json').then(setSurvey, () => {})
    get('check.json').then(setCheck, () => {}); get('assumptions.json').then(setRoom, () => {}); get('real-sounds.json').then(setReal, () => {})
  }, [])

  const reset = () => { version.current++; stop(); setPlaying(-1); setFound(undefined); setSearching(false) }
  const change = (p: Partial<Scene>) => { reset(); setScene(s => ({ ...s, ...p })) }
  const choose = (i: number) => { reset(); setProblem(''); setSp(undefined); setPicked(undefined); setSound(sampleSound(i)); setScene(sampleScene(i)); setLevelSet(true) }
  const upload = async (f?: File) => {
    if (!f) return
    reset()
    const request = version.current
    setProblem('')
    try {
      const { x, clipped, cut } = await readFile(f)
      const s = await run('analyse', { x })
      if (request !== version.current) return
      const notes = []
      if (clipped) notes.push('The recording is clipped, which adds frequencies the real beep may not have. Record it again from further away.')
      if (cut) notes.push(`Only the first ${MAX_SECONDS} seconds are used.`)
      if (s.lowShare + s.highShare >= 0.05) notes.push(`Only the 500–8000 Hz portion is tested. About ${pct(s.lowShare + s.highShare)} of A-weighted energy was excluded. The model may overstate misses.`)
      reset(); setPicked(undefined); setSound({ id: 'upload', name: f.name, x, pattern: 'beeps', notes }); setSp(s); setLevelSet(false)
    } catch (e) {
      if (request !== version.current) return
      if ((e as Error).message === UNSUPPORTED) {
        setSp(undefined)
        setSound({ id: 'upload', name: f.name, x: new Float32Array(), pattern: 'beeps', notes: [], unsupported: true })
      } else setProblem((e as Error).message)
    }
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
    const weighted = people.flatMap((p, i) => p.subsampleWeight ? [{ ...p, w: p.subsampleWeight, margin: m[i] }] : [])
    const subset = shares(Float64Array.from(weighted, p => p.margin), weighted)
    return { m, orders, sh: shares(m, people), drowned, subset }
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

  useEffect(() => {
    if (!sp || !people || !levelSet) return
    let live = true
    setSwung(undefined)
    const id = setTimeout(() => run('swing', { sp, scene, people, target, tone: found?.improves ? found.tone : null, pattern: sound.pattern }).then(w => live && setSwung(w), () => {}), 200)
    return () => { live = false; clearTimeout(id) }
  }, [sound, sp, scene, people, target, found, levelSet])

  const median = (g: number, k: number) => { const v = people!.filter(p => p.g === g).map(p => p.t[k]).sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 }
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

  const openCount = swung?.rows.find(row => row.label === 'Doors')?.now[0]
  const s = r?.sh[target]
  const after = found?.after[target]
  const hears = r && who !== undefined && r.m[who] >= 0
  const fixedHears = useMemo(() => found && clips?.[3] ? clips[3].some(v => v !== 0) : false, [found, clips])
  const player = (i: number, title: string, note: string) => <Player title={title} note={note} x={clips?.[i]} on={playing === i} toggle={() => toggle(i)} />

  return <>
    <header>
      <h1>Unheard</h1>
      <div><p className="lead">Designing a timer alert for a kitchen appliance or an app? Compare it with {people?.length ?? '…'} measured US audiograms, then find a tone more people might hear.</p>
        {people && <p>Pitch matters. To be heard by the typical person aged 70 and over in this CDC sample, a 4000 Hz tone must be {median(3, 4) - median(0, 4)} dB stronger than for the typical under-20. At 500 Hz the gap is {median(3, 0) - median(0, 0)} dB.</p>}</div>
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
        <p className="fine">The samples are generated tones, not recordings of products. Their loudness is assumed.</p>

        <h2>Room</h2>
        <Slider label="Loudness at 1 metre" unit="dBA" min={40} max={110} value={scene.level} on={v => { change({ level: v }); setLevelSet(true) }}
          hint="Use an A-weighted reading at 1 m while the sound plays. See Sources for sample levels." />
        <Slider label="Distance" unit="m" min={1} max={30} value={scene.distance} on={v => change({ distance: v })} />
        <Slider label="Closed doors in between" unit="" min={0} max={3} value={scene.doors} on={v => change({ doors: v })} />
        <Slider label="Background noise" unit="dBA" min={15} max={70} value={scene.noise} on={v => change({ noise: v })} hint="Assumed steady pink noise at the listener." />
        <details><summary>Room acoustics</summary>
          <Slider label="Drop per doubling of distance" unit="dB" min={0} max={6} step={0.5} value={scene.perDoubling} on={v => change({ perDoubling: v })} hint="6 in open air. Rooms reflect sound, so less is lost indoors." />
          <fieldset><legend>Loss through one closed door, dB</legend>
            {DOOR_FREQS.map((f, i) => <label key={f}>{f} Hz<input type="number" min={0} max={60} value={scene.doorLoss[i]}
              onChange={e => change({ doorLoss: scene.doorLoss.map((v, k) => (k === i ? Math.min(60, Math.max(0, +e.target.value || 0)) : v)) })} /></label>)}
          </fieldset>
          <p className="fine">Defaults use mass law for a 7 kg/m² panel with a 10 mm gap underneath. Replace these estimates with measurements if available.</p>
        </details>
      </section>

      <div className="results">
        {sound.unsupported ? <section className="ask" role="alert"><h2>Outside the hearing data</h2>
          <p>{UNSUPPORTED}</p><p>Try another recording or select a generated sample.</p></section>
        : !levelSet ? <section className="ask"><h2>How loud is it?</h2>
          <p>A recording does not say how loud the real thing was. Set “Loudness at 1 metre” to see the result.</p>
          <button onClick={() => setLevelSet(true)}>Use {scene.level} dBA</button></section>
        : !r || !s || !person ? !failed && <p role="status">Comparing the sound with each person’s hearing…</p> : <>
          <section aria-label="Who misses it">
            <h2 className="headline" aria-live="polite" data-testid="headline"><b>{s.missed} of {s.n}</b> people {AGE[target]} may miss this sound.</h2>
            <p className="sub">Estimated share of this group: {pct(s.share)}{data!.weighted ? ' (survey-weighted)' : ''}. {swung ? <strong data-testid="range">Across {swung.rooms} room scenarios it runs from {swung.now[0]} to {swung.now[1]}.</strong> : 'Checking other rooms…'} {openCount !== undefined && <span>With all doors open, {openCount} miss it. </span>}{sound.name}, {scene.level} dBA at 1 m, {scene.distance} m away{scene.doors ? ` behind ${scene.doors} closed door${scene.doors > 1 ? 's' : ''}` : ''}.</p>
            {r.drowned && <p className="warn">The background noise covers this sound in every modeled band.</p>}
            <p className="legend"><i className="dot" /> hears it <i className="cross">×</i> misses it. Each mark represents one audiogram. Select one to try the simulation.</p>
            {GROUPS.map((g, i) => <div className={`group ${i === target ? 'on' : ''}`} key={g} data-testid={`group-${i}`}>
              <button aria-pressed={i === target} onClick={() => { reset(); setTarget(i); setPicked(undefined) }}><strong>{AGE_LABEL[i]}</strong><span>{r.sh[i].missed} of {r.sh[i].n} miss it</span></button>
              <People order={r.orders[i]} m={r.m} picked={who} pick={pick} label={`${AGE_LABEL[i]}: ${r.sh[i].missed} of ${r.sh[i].n} people miss the sound`} />
            </div>)}
            {!data!.full && <p className="warn">Small US sample · {people!.length} measured audiograms from a public NHANES extract. Most age groups are inferred. Counts are unweighted and cannot represent all Americans.</p>}
            {r.subset.some(q => q.n) && <details><summary>How do survey weights affect the earlier records?</summary>
              <p>Only the 1999–2004 subset has matching audiometry weights. These adjust for survey sampling, but cannot correct selection into this extract. No weights are available for the older group.</p>
              {r.subset.map((q, i) => q.n > 0 && <p key={i}>{AGE_LABEL[i]} · {q.missed} of {q.n} miss it ({pct(q.missed / q.n)} unweighted, {pct(q.share)} with subsample weights).</p>)}
            </details>}
          </section>

          <section aria-label="How much the room matters">
            <h2>How much depends on the room?</h2>
            <p>The count moves with the assumptions, so here is each one pushed both ways. The tick marks your current setting.</p>
            {swung ? <><SwingChart w={swung} now={s.missed} fixed={found?.improves ? after?.missed : undefined} />
              <p data-testid="rooms">Moving loudness, noise, distance drop and door loss together gives {swung.rooms} rooms: {swung.now[0]} to {swung.now[1]} of {swung.n} miss this sound.
                {swung.fixed && ` The replacement is missed by ${swung.fixed[0]} to ${swung.fixed[1]}. It reaches more people in ${swung.better} of the ${swung.rooms} rooms, fewer in ${swung.worse}, and ties in ${swung.rooms - swung.better - swung.worse}.`}
                {swung.now[1] === swung.n && ' In the hardest rooms nobody hears it.'}</p></> : <p role="status">Working through the rooms…</p>}
          </section>

          <section aria-label="Listen as one person">
            <h2>Hear it as they would</h2>
            <div className="who"><p>Person {place + 1} of {order.length} {AGE[target]}, ordered from best to worst at hearing this sound. {hears ? 'They can hear it' : 'They cannot hear it'}, in this model, by a margin of {Math.abs(r.m[who]).toFixed(0)} dB.</p>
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
            <label className="check"><input type="checkbox" checked={small} onChange={e => { version.current++; setSearching(false); setFound(undefined); setSmall(e.target.checked) }} /> Model a tiny buzzer (fundamentals from 2000 Hz up)</label>
            <button className="primary" onClick={find} disabled={searching}>{searching ? 'Searching…' : 'Find a better sound'}</button>
            {found && after && <div className="found" data-testid="found" aria-live="polite">
              {found.improves ? <>
                <h3>{toneName(found.tone)}</h3>
                <p className="swing"><span><b>{found.before[target].missed}</b> miss it now</span><span><b>{after.missed}</b> would miss the replacement</span></p>
                <p data-testid="benchmark">A 520 Hz square wave in the same rhythm and room at {scene.level} dBA gives <strong>{found.reference[target].missed} of {after.n}</strong> modeled misses.{small && ' This reference is outside the buzzer range.'}</p>
                <p>Of {after.n} people {AGE[target]}, {found.gained} gain and {found.lost} lose. We scored {found.tried} tones as finished four-second sounds in this rhythm. None is missed by fewer people {AGE[target]} in this room.
                  {GROUPS.map((_, i) => i !== target && found.after[i].missed > found.before[i].missed ? ` It is worse for people ${AGE[i]}: ${found.after[i].missed} miss it, up from ${found.before[i].missed}.` : '')}</p>
                <p>The WAV has no calibrated output level. Test its pitch and level on the intended speaker. The buzzer filter cannot verify hardware compatibility.</p>
                <p>{sound.id === 'upload' ? 'The WAV plays it as groups of three short beeps, not in the rhythm of your recording.' : 'It keeps the on-off pattern of the original.'}</p>
                <button onClick={download}>Download WAV</button>
              </> : <><h3>Nothing better found</h3><p>A 520 Hz square wave in the same rhythm and room gives {found.reference[target].missed} modeled misses.</p><p>None of the {found.tried} tones tried reaches more people {AGE[target]} at {scene.level} dBA, each scored as a finished sound in this rhythm. Making it louder or moving it closer will help more than changing the tone.</p></>}
            </div>}
          </section>
          {found && <Trial key={version.current} name={sound.name} x={sound.x} sp={sp!} scene={scene} tone={found.improves ? found.tone : null} pattern={sound.pattern} onPlay={() => setPlaying(-1)} />}
        </>}
      </div>

      <section className="check-claim" aria-label="Check the figures">
        <h2>Check the figures</h2>
        {check ? <><p>A separate Python program reads the hearing table and the WAV files and works out the group figures, room ranges and tone searches again; it does not cover the system-sound or rule-variant tables. At the starting settings, <b>{check.rows.filter(q => q.same).length} of {check.rows.length}</b> match the app, and so do all {check.roomRanges} room ranges. It also scored every candidate tone itself in {check.searches.n} searches, including the timer at each level from 50 to 90 dBA. In {check.searches.same}, no tone beat the app’s pick. Both follow the same written method, and use the same table and WAVs. Agreement checks the arithmetic. It cannot establish real-world accuracy. Run it yourself with <code>python scripts/check_claim.py</code>.</p>
          <div className="scroll"><table><thead><tr><th>Sound</th><th>People 70 and over</th><th>App: miss it</th><th>Python: miss it</th></tr></thead>
            <tbody>{check.rows.filter(q => q.group === '70 and over').map(q => <tr key={q.sound}><td>{q.sound}</td><td>{q.n}</td><td>{q.app}</td><td>{q.python}</td></tr>)}</tbody></table></div>
          <p>In a separate test of the same kinds of tone for the {check.holdout.sound.toLowerCase()}, Python split {check.holdout.profiles} distinct 70+ hearing profiles equally into selection and scoring sets, {check.holdout.splits} times. On the scoring sets, the selected tone reduced estimated misses by {(check.holdout.gain * 100).toFixed(1)} percentage points on average versus the timer and {(check.holdout.vs520 * 100).toFixed(1)} versus the 520 Hz square wave. These splits reuse the same sample and room. They provide no external validation.</p></>
          : <p>Check results are not in this build. Run <code>python scripts/check_claim.py</code>.</p>}
      </section>
      {room && <section className="wide" aria-label="Checks from outside the model">
        <h2>Is the method believable?</h2>
        <p><strong>The room.</strong> A second calculation uses the same door physics with sound reflecting between two furnished rooms instead of a fixed distance drop. That calculation has <strong>{room.missedCalculated} of {room.n}</strong> people aged 70 and over missing the timer; the app says {room.missedModel}. Across {room.rooms} combinations of door weight, gap, room size and echo it gives {room.missedRange[0]} to {room.missedRange[1]}. The replacement is missed by {room.fixedCalculated} ({room.fixedRange[0]} to {room.fixedRange[1]}), against {room.fixedModel ?? '…'} in the app.</p>
        <div className="scroll"><table><thead><tr><th>Sound lost on the way, dB</th>{room.hz.map(h => <th key={h}>{h} Hz</th>)}</tr></thead><tbody>
          <tr><td>This app</td>{room.model.map((v, i) => <td key={i}>{v}</td>)}</tr><tr><td>Room acoustics</td>{room.calculated.map((v, i) => <td key={i}>{v}</td>)}</tr>
          <tr><td>Lowest to highest</td>{room.low.map((v, i) => <td key={i}>{v}–{room.high[i]}</td>)}</tr></tbody></table></div>
        <p><strong>The hearing rules.</strong> The model says a tone is heard once it reaches both the person’s threshold and the background noise in one hearing filter. Neither rule was tested on these sounds, so this table moves each one. Figures are people aged 70 and over who miss the sound, of {room.n}.</p>
        <div className="scroll"><table data-testid="variants"><thead><tr><th>Rule</th><th>Timer</th><th>520 Hz square</th><th>Replacement</th></tr></thead>
          <tbody>{room.variants.map(v => <tr key={v.label}><td>{v.label}</td><td>{v.timer}</td><td>{v.reference}</td><td>{v.fix}</td></tr>)}</tbody></table></div>
        <p><strong>Hearing in the sample.</strong> For {room.hearingLoss.over25} of {room.hearingLoss.n} people aged 70 and over ({pct(room.hearingLoss.share)}), the average threshold exceeds 25 dB HL across 500, 1000, 2000 and 4000 Hz, taking the better ear at each pitch.</p>
        {room.knownAge && survey && <p data-testid="age-check"><strong>Checking published ages.</strong> The 2017–18 extract has {survey.n} people confirmed to be 70 or older with complete thresholds. The model flags {survey.missed} for the timer and {survey.fixed} for its replacement. It flags {survey.yes.missed} of {survey.yes.n} who reported serious hearing difficulty and {survey.no.missed} of {survey.no.n} who did not. This survey question (DLQ010) measures general difficulty. Nobody was asked to listen to this timer.</p>}
      </section>}
      {real && !data?.full && <section className="wide" aria-label="Real product sounds">
        <h2>Tried on real product sounds</h2>
        <p>These are the {real.sounds.length} alert sounds that ship with {real.system}, read from the original files and set to the kitchen timer’s loudness and room. A notification designer can compare the in-band frequencies of real alerts here. At the same loudness the 4000 Hz timer is missed by {room?.missedModel ?? '…'}, and the best tone found by {real.best.missed}.</p>
        <div className="scroll"><table><thead><tr><th>macOS sound</th><th>Strongest pitch in range</th><th>People 70 and over who miss it</th></tr></thead>
          <tbody>{real.sounds.map(q => <tr key={q.name}><td>{q.name}{q.outside > 0.5 ? ' *' : ''}</td>{q.reason ? <td colSpan={2}>No estimate · insufficient energy in range</td> : <><td>{q.peak} Hz</td><td>{q.missed[3]} of {q.n[3]}</td></>}</tr>)}</tbody></table></div>
        <p className="fine">* Most A-weighted energy is outside the usable range. Misses may be overstated. These are sound files, not recordings of a speaker in a room. They belong to Apple and are not included here.</p>
      </section>}
      <section className="wide" aria-label="Research and earlier work">
        <h2>What already exists</h2>
        <ul>
          <li><strong>The 520 Hz alarm.</strong> Bruck and Thomas tested alarms on sleeping adults who are hard of hearing. A 520 Hz square wave woke more of them than the usual high-pitched tone. The US fire alarm code, NFPA 72, now asks for a low-frequency signal in sleeping areas of many buildings. Unheard estimates awake detection. The waking study cannot validate that estimate.</li>
          <li><strong>Standards for product beeps.</strong> ISO 24500 and ISO 24501 cover the pitch, pattern and loudness of consumer product signals for older people. ISO 7029 gives typical hearing by age.</li>
          <li><strong>How common hearing loss is.</strong> Lin, Niparko and Ferrucci (2011) used NHANES to estimate US prevalence of hearing loss in both ears. Their national estimates use survey weights.</li>
        </ul>
        <p><strong>What Unheard adds:</strong> standards and studies give a rule or an average. Unheard takes your own sound and your own room, counts the real audiograms that miss it, lets you listen as one of them, and hands you a replacement file.</p>
        <p className="fine">References were written from the AI builder’s knowledge, without opening the papers. Full details are in the README.</p>
      </section>
      <section className="limits" aria-label="Limits and sources">
        <h2>Limits</h2>
        <ul>
          <li>This is a screening estimate. It is not a safety certification, a medical test or advice to change a life-safety alarm, which must follow its own standards.</li>
          <li>It estimates whether an awake, attentive person could detect a sound. It does not say who would wake up, notice it or know what it means.</li>
          <li>US survey participants only, without hearing aids, and only 500 to 8000 Hz. We decline estimates below 0.5% usable A-weighted energy. This cutoff limits spectral leakage and has no clinical basis.</li>
          {!data?.full && <li>{people?.length ?? 'The'} participants from a public extract with 100 rows per survey cycle, not survey-weighted. Selection may favor complete exams. The combined 2017–2020 release is excluded to avoid double counting. The optional full-file importer has only been tested on transport fixtures and package extracts.</li>}
          <li>The room ranges above cover the assumptions we varied, not every possible room. Beeps shorter than about 0.2 seconds are harder to hear than this model says.</li>
        </ul>
        <h2>Sources</h2>
        <ul>
          <li>Hearing: CDC/NCHS National Health and Nutrition Examination Survey (NHANES) audiometry{data ? `, ${data.cycles[0].slice(0, 4)} to ${data.cycles.at(-1)!.slice(5)}` : ''}. The CDC does not endorse this project.</li>
          {!data?.full && <li>Extract: nhanes-helpy 1.0.0 by Christopher Hereau, CC BY 4.0, reshaped here. Reported ages used where available, including from nhanes 0.5.1, MIT.</li>}
          <li>Threshold of hearing: ISO 226 and ISO 389-7 free-field values. Loudness weighting: IEC 61672. Hearing filters: Glasberg and Moore, 1990.</li>
          <li>Door loss uses the mass law and parallel sound paths described by Bies and Hansen, Engineering Noise Control. We assume {PER_DOUBLING} dB per doubling between the furnished-room estimate of 3 dB (Schultz, 1985) and free-field spreading of 6 dB.</li>
          <li>Generated samples use reference levels as scenarios. The alarm pair uses UL 217’s 85 dBA at 10 feet converted to {SAMPLES[1].level} dBA at 1 m. The timer borrows the ISO 7731 danger-signal benchmark of {SAMPLES[0].level} dBA. The other two start at conversational level ({SAMPLES[2].level} dBA, NIDCD). These are neither product measurements nor compliance tests.</li>
        </ul>
      </section>
    </main>
  </>
}
