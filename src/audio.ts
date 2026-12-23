import { RATE } from './engine.ts'
import type { Jobs } from './worker.ts'

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>()
let next = 0
worker.onmessage = e => {
  const w = waiting.get(e.data.id)
  waiting.delete(e.data.id)
  if (e.data.error) w?.no(new Error(e.data.error)); else w?.ok(e.data.ok as never)
}
export const run = <K extends keyof Jobs>(job: K, args: Parameters<Jobs[K]>[0]) =>
  new Promise<ReturnType<Jobs[K]>>((ok, no) => { waiting.set(++next, { ok, no }); worker.postMessage({ id: next, job, args }) })

export const MAX_SECONDS = 15
export async function readFile(file: File): Promise<{ x: Float32Array; clipped: boolean; cut: boolean }> {
  if (file.size > 50e6) throw new Error('This file is over 50 MB. Trim it to a few seconds and try again.')
  let buf: AudioBuffer
  try {
    buf = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer())
  } catch {
    throw new Error('Your browser could not read this file as audio. Try a WAV or MP3.')
  }
  const n = Math.min(buf.length, MAX_SECONDS * RATE), x = new Float32Array(n)
  let hot = 0
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < n; i++) { x[i] += d[i] / buf.numberOfChannels; if (Math.abs(d[i]) > 0.999) hot++ }
  }
  return { x, clipped: hot > n * 0.001, cut: buf.length > n }
}

let ctx: AudioContext | undefined, node: AudioBufferSourceNode | undefined
export function stop() { try { node?.stop() } catch { /* already stopped */ } node = undefined }
export function play(x: Float32Array, done: () => void) {
  stop()
  ctx ??= new AudioContext()
  void ctx.resume()
  const b = ctx.createBuffer(1, x.length, RATE), n = ctx.createBufferSource()
  b.copyToChannel(x as Float32Array<ArrayBuffer>, 0)
  n.buffer = b; n.connect(ctx.destination)
  n.onended = () => { if (node === n || !node) done() }
  node = n; n.start()
}
