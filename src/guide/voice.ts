// Guest AI speaks. If the server has a key for Google's voices (see /api/voice), it uses one of those. Otherwise the browser reads aloud: Chrome brings Google's own voice along, and every other browser the best one of its computer.
// A browser lets a page speak only after somebody has pressed something on it. So `wake` belongs into the first press.
import { quiet } from '@/hotel/speech'

export interface Told {
  /** How loud it is right now, 0 to 1. */
  loud(x: number): void
  /** A sentence begins in this moment. lasts: so many milliseconds, or null where nobody knows. */
  begins?(sentence: string, lasts: number | null): void
  /** It has come to the word that begins at this letter of the sentence. Only some voices tell. */
  reaches?(letter: number): void
  end(): void
}
type Part = Pick<Told, 'loud' | 'begins' | 'reaches'>
const NONE: Told = { loud() {}, end() {} }

/** The better the voice, the lower the number. */
const BEST: readonly RegExp[] = [/^google us english$/i, /^google uk english female$/i, /\((natural|premium)\)|natural\b/i, /\(enhanced\)/i, /^(ava|allison|zoe|samantha|serena|karen|aria|jenny)\b/i, /^google\b/i]
/** The one that sounds most like a person. */
export function bestVoice<V extends Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'default'>>(all: readonly V[]): V | null {
  const english = all.filter(v => /^en([-_]|$)/i.test(v.lang))
  const rank = (v: V) => {
    const at = BEST.findIndex(b => b.test(v.name))
    return (at < 0 ? BEST.length : at) * 10 + (/^en[-_]us/i.test(v.lang) ? 0 : 3) + (v.default ? 0 : 1)
  }
  return english.reduce<V | null>((a, v) => (a && rank(a) <= rank(v) ? a : v), null)
}
/** Long texts make some browsers stop in the middle, so everything is read sentence by sentence. */
export const sentences = (text: string): string[] => text.match(/.+?(?:[.!?]+["')]*[.!?]*(?=\s|$)|$)/gs)?.map(x => x.trim()).filter(x => /[\p{L}\d]/u.test(x)) ?? []

/** Nothing has begun after so long: the browser does not let us speak. */
const SILENT = 2500
/** No voice takes longer than this for one letter. */
const PER_LETTER = 130

const canRead = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export class Voice {
  /** Google's voices from our own server. */
  cloud = false
  private audio: AudioContext | null = null
  private readonly ready = new Map<string, Promise<AudioBuffer | null>>()
  /** Whoever speaks last counts. */
  private turn = 0
  private stopNow = () => {}

  /** In a press. Without it the browser stays silent. */
  wake() {
    if (this.cloud && !this.audio && typeof AudioContext !== 'undefined') this.audio = new AudioContext()
    void this.audio?.resume().catch(() => {})
    if (!canRead()) return
    speechSynthesis.getVoices()
    // An iPhone wants to have been asked in a press once.
    const nothing = new SpeechSynthesisUtterance(' ')
    nothing.volume = 0
    speechSynthesis.speak(nothing)
  }
  /** Whether somebody has pressed anything here yet. */
  get may() {
    return typeof navigator !== 'undefined' && (navigator.userActivation?.hasBeenActive ?? true)
  }
  /** Fetches it in advance, so that there is no gap. */
  prepare(text: string) {
    if (this.cloud && this.audio) for (const s of sentences(text)) void this.sound(s)
  }
  /** Reads it aloud, whatever was being read before. */
  say(text: string, told: Told = NONE) {
    this.stop()
    const mine = ++this.turn
    const all = sentences(text)
    const over = () => {
      if (mine !== this.turn) return
      told.loud(0)
      told.end()
    }
    const next = async (i: number): Promise<void> => {
      if (mine !== this.turn) return
      if (i >= all.length) return over()
      const is = <A extends unknown[]>(f?: (...a: A) => void) => (...a: A) => void (mine === this.turn && f?.(...a))
      const part: Part = { loud: is(x => told.loud(x)), begins: is((s, lasts) => told.begins?.(s, lasts)), reaches: is(letter => told.reaches?.(letter)) }
      const went = (this.cloud && this.audio && (await this.play(all[i]!, mine, part))) || (mine === this.turn && (await this.read(all[i]!, part)))
      if (mine !== this.turn) return
      return went ? next(i + 1) : over()
    }
    void next(0)
  }
  stop() {
    this.turn++
    this.stopNow()
    this.stopNow = () => {}
    quiet()
  }

  // ---- with Google's voices
  private sound(sentence: string): Promise<AudioBuffer | null> {
    const has = this.ready.get(sentence)
    if (has) return has
    const made = fetch('/api/voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: sentence }), signal: AbortSignal.timeout(6000) })
      .then(async r => (r.ok && r.headers.get('content-type')?.startsWith('audio/') && this.audio ? this.audio.decodeAudioData(await r.arrayBuffer()) : null))
      .catch(() => null)
    if (this.ready.size > 60) this.ready.clear()
    this.ready.set(sentence, made)
    return made
  }
  /** false: there is no sound from there, so the browser has to read. */
  private async play(sentence: string, mine: number, { loud, begins }: Part): Promise<boolean> {
    const [audio, sound] = [this.audio!, await this.sound(sentence)]
    if (!sound) this.cloud = false
    if (!sound || mine !== this.turn || audio.state !== 'running') return false
    const [source, ear] = [audio.createBufferSource(), audio.createAnalyser()]
    source.buffer = sound
    ear.fftSize = 512
    source.connect(ear).connect(audio.destination)
    const wave = new Uint8Array(ear.fftSize)
    return new Promise(done => {
      let frame = 0
      const end = () => {
        cancelAnimationFrame(frame)
        done(true)
      }
      const listen = () => {
        frame = requestAnimationFrame(listen)
        ear.getByteTimeDomainData(wave)
        loud(Math.min(1, Math.sqrt(wave.reduce((a, x) => a + ((x - 128) / 128) ** 2, 0) / wave.length) * 4.5))
      }
      source.onended = end
      this.stopNow = () => {
        source.onended = null
        source.stop()
        end()
      }
      source.start()
      begins?.(sentence, sound.duration * 1000)
      listen()
    })
  }

  // ---- with the browser
  private async read(sentence: string, { loud, begins, reaches }: Part): Promise<boolean> {
    if (!canRead()) return false
    const mine = this.turn
    const all = await voices()
    if (mine !== this.turn) return false
    const u = new SpeechSynthesisUtterance(sentence)
    const voice = bestVoice(all)
    u.voice = voice
    u.lang = voice?.lang.replace('_', '-') ?? 'en-US'
    u.rate = 1.03
    return new Promise(done => {
      let frame = 0
      let timer: ReturnType<typeof setTimeout>
      const end = (went: boolean) => {
        cancelAnimationFrame(frame)
        clearTimeout(timer)
        done(went)
      }
      // A browser does not say how loud it reads. So this follows the usual rhythm of speech: about four syllables in a second, and never twice the same.
      const rhythm = (t: number) => {
        frame = requestAnimationFrame(rhythm)
        const s = t / 1000
        loud(0.34 + 0.3 * Math.abs(Math.sin(s * 12.9 + Math.sin(s * 3.1))) * (0.65 + 0.35 * Math.sin(s * 2.3)) + 0.16 * Math.sin(s * 7.3))
      }
      timer = setTimeout(() => end(false), SILENT)
      u.onboundary = e => e.name === 'word' && reaches?.(e.charIndex)
      u.onstart = () => {
        clearTimeout(timer)
        begins?.(sentence, null)
        // Some browsers forget to say that they are finished.
        timer = setTimeout(() => end(true), 3000 + sentence.length * PER_LETTER)
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(rhythm)
      }
      u.onend = () => end(true)
      u.onerror = () => end(false)
      this.stopNow = () => {
        u.onend = u.onerror = u.onstart = u.onboundary = null
        end(false)
      }
      speechSynthesis.speak(u)
      // Chrome throws away a sentence that nobody holds on to, and then never says that it has ended.
      held = u
    })
  }
}
let held: SpeechSynthesisUtterance | null = null
export const isReading = () => held !== null && canRead() && speechSynthesis.speaking

/** The list comes a moment later than the page. */
async function voices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices()
  if (now.length) return now
  return new Promise(done => {
    const come = () => {
      clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', come)
      done(speechSynthesis.getVoices())
    }
    const timer = setTimeout(come, 800)
    speechSynthesis.addEventListener('voiceschanged', come)
  })
}

/** One voice for the whole website: it goes along from page to page. */
export const voice = new Voice()
