// The microphone while somebody talks with Guest AI. The browser takes out of it what this computer says itself. Here it is only measured how loud somebody is: no sound is kept, and none ever reaches this website.
import { listener } from '@/hotel/speech'

export interface Mic {
  /** What the browser turns into words. */
  track: MediaStreamTrack
  /** How loud somebody is right now, 0 to 1. */
  loud(): number
  /** The same in decibels below the loudest there is, or null where it cannot tell. */
  level(): number | null
  /** For how long nobody has made a sound, in milliseconds. null: it cannot tell. */
  quiet(): number | null
  close(): void
}
/** mic: null where the browser opens it by itself. */
export type Opened = { ok: true; mic: Mic | null } | { ok: false; error: string }

/** Whether the browser can listen while it speaks. It has to take the microphone as it is given to it, and those that do so can also do everything else that came with it. */
export const hearsBoth = () => {
  const r = listener()
  return !!r && 'processLocally' in r
}

const WHY: Record<string, string> = {
  NotAllowedError: 'The microphone is blocked for this page. Allow it at the left end of the address bar and press again, or type.',
  NotFoundError: 'There is no microphone on this computer. You can type instead.',
  NotReadableError: 'Another program is using the microphone. Close it there and press again, or type.',
}
const NOT_HERE = 'The microphone is not available here. You can type instead.'

const EVERY = 40
/** Decibels below the loudest there is. Even in a silent room nothing under this counts as a voice. */
const SILENT = -62
/** So much louder than the room somebody has to be. */
const OVER = 10

/** Tells a voice from the noise of a room. */
export class Meter {
  private room = -55
  loud = 0
  level = -100
  constructor(private last = 0) {}
  /** strength: of the sound, 0 to 1. */
  hears(strength: number, now: number) {
    const db = 20 * Math.log10(strength + 1e-6)
    this.level = db
    // It gets used to silence quickly and to noise slowly. Otherwise a long sentence would become the noise of the room.
    this.room = db < this.room ? this.room + (db - this.room) * 0.3 : Math.min(this.room + 0.02, -28)
    const over = db - Math.max(this.room, SILENT)
    if (over > OVER) this.last = now
    this.loud = Math.min(1, Math.max(0, (over - OVER / 2) / 30))
  }
  quiet = (now: number) => now - this.last
}

/** Whoever has just spoken may not have been understood yet. */
const RECENT = 1700
/** How loud its own voice comes back into the microphone. Whoever talks over it has to be louder than that. Otherwise it would take itself for somebody else, stop, begin again, and stop again. */
export class Echo {
  /** In decibels, while nobody else was speaking. */
  private own: number[] = []
  private last: { db: number; at: number }[] = []
  /** While it speaks. */
  hears(db: number, now: number) {
    this.last.push({ db, at: now })
    while (now - this.last[0]!.at > RECENT) this.own.push(this.last.shift()!.db)
    if (this.own.length > 400) this.own.splice(0, this.own.length - 400)
  }
  /** Somebody has been louder within the last moments. While it is not known yet how loud it is itself, everybody is. */
  louder(): boolean {
    if (this.own.length < 12) return true
    // Speech goes up and down, so this lies above the loudest parts of it.
    const limit = [...this.own].sort((a, b) => a - b)[Math.floor(this.own.length * 0.75)]! + 8
    return this.last.filter(x => x.db > limit).length >= 3
  }
  /** It has stopped. alone: nobody has interrupted it, so all of that was its own voice. */
  stops(alone: boolean) {
    if (alone) this.own.push(...this.last.map(x => x.db))
    this.last = []
  }
}

export async function openMic(): Promise<Opened> {
  if (!hearsBoth()) return { ok: true, mic: null }
  // Without https a browser has no microphone at all.
  if (!(navigator.mediaDevices as MediaDevices | undefined)) return { ok: false, error: NOT_HERE }
  let stream: MediaStream
  try {
    // "all" is everything that this computer plays, also a voice that is not the browser's own. A browser that does not know the word takes it for a yes.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: { ideal: 'all' }, noiseSuppression: true, autoGainControl: true } })
  } catch (e) {
    return { ok: false, error: WHY[(e as Error | null)?.name ?? ''] ?? NOT_HERE }
  }
  const track = stream.getAudioTracks()[0]
  if (!track) return { ok: false, error: NOT_HERE }
  const close = () => stream.getTracks().forEach(t => t.stop())
  try {
    const audio = new AudioContext()
    void audio.resume().catch(() => {})
    const ear = audio.createAnalyser()
    ear.fftSize = 1024
    audio.createMediaStreamSource(stream).connect(ear)
    const wave = new Float32Array(ear.fftSize)
    const meter = new Meter(performance.now())
    const timer = setInterval(() => {
      if (audio.state !== 'running') return
      ear.getFloatTimeDomainData(wave)
      meter.hears(Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / wave.length), performance.now())
    }, EVERY)
    return {
      ok: true,
      mic: {
        track,
        loud: () => (audio.state === 'running' ? meter.loud : 0),
        level: () => (audio.state === 'running' ? meter.level : null),
        quiet: () => (audio.state === 'running' ? meter.quiet(performance.now()) : null),
        close() {
          clearInterval(timer)
          void audio.close().catch(() => {})
          close()
        },
      },
    }
  } catch {
    // It can still listen, only not measure.
    return { ok: true, mic: { track, loud: () => 0, level: () => null, quiet: () => null, close } }
  }
}
