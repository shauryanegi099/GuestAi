// Speaking to Guest AI. The browser itself turns the sound into words, so no sound ever reaches this site. The microphone opens only when somebody presses its button.

/** What browsers have for it. Safari and Chrome still use the old name. */
export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  /** track: newer browsers take the sound that a page gives them. The others open the microphone by themselves. */
  start(track?: MediaStreamTrack): void
  stop(): void
  abort(): void
  onstart: (() => void) | null
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
type Maker = new () => Recognition
const maker = (): Maker | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
export const canHear = () => maker() !== null
export const listener = (): Recognition | null => {
  const Make = maker()
  return Make && new Make()
}

/** After so much silence the sentence is over. While the last words are still being understood, a little more. */
const SILENCE = 1000
const UNSURE = 1700
/** Nobody has said anything. */
const NOTHING = 8000
/** The last words come after the microphone has closed. No browser may keep a sentence longer than this. */
const LAST = 2500

const WHY: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in the browser, or type instead.',
  'service-not-allowed': 'The microphone is blocked. Allow it in the browser, or type instead.',
  network: 'Voice needs an internet connection. You can type instead.',
  'no-speech': 'I did not hear anything.',
}
const NOT_HERE = 'The microphone is not available here. You can type instead.'

/** What a browser writes when it does not know what hotels talk about. */
const MEANT: readonly (readonly [RegExp, string])[] = [
  [/\b(who|guests?) (?:lives?|leads?|leafs?|lifts?|lips)(?= (?:today|tonight|tomorrow|this|next|on|early|late|before|after|at \d))/gi, '$1 leaves'],
  [/\b(?:guess|guest|gas) (?:ai|eye|a\.? ?i\.?|high|i)\b(?=$|[ ,.?!])/gi, 'Guest AI'],
]
export const asMeant = (text: string) => MEANT.reduce((t, [wrong, right]) => t.replace(wrong, right), text)

/** One sentence out of all parts. Some phones say everything again with every part, and then the longest one counts. */
export function joined(parts: readonly string[]): string {
  const out: string[] = []
  for (const part of parts) {
    const p = part.trim().replace(/\s+/g, ' ')
    const last = out.at(-1)
    if (!p) continue
    if (last !== undefined && p.toLowerCase().startsWith(last.toLowerCase())) out[out.length - 1] = p
    else if (last === undefined || !last.toLowerCase().startsWith(p.toLowerCase())) out.push(p)
  }
  return out.join(' ')
}

export interface EarNow {
  /** opening: the browser asks whether it may. */
  state: 'off' | 'opening' | 'on'
  /** Why it does not work, in a sentence. */
  error: string
}
export interface EarTold {
  /** Everything that was said so far. */
  words(text: string): void
  /** The sentence is over and wants to be sent. */
  done(text: string): void
  now(now: EarNow): void
}

export class Ear {
  private is: Recognition | null = null
  private text = ''
  /** They keep the button pressed. Then no silence ends the sentence, only letting go. */
  private held = false
  private over = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private state: EarNow = { state: 'off', error: '' }
  private told: EarTold = { words() {}, done() {}, now() {} }

  constructor(private readonly make: () => Recognition | null = listener) {}
  /** Who hears about it. Whoever leaves closes the microphone too. */
  tell(told: EarTold) {
    this.told = told
    return () => this.stop()
  }
  get now() {
    return this.state
  }
  get on() {
    return this.state.state !== 'off'
  }

  open(held = false) {
    if (this.on) return
    const r = this.make()
    if (!r) return this.change('off', NOT_HERE)
    this.is = r
    this.text = ''
    this.held = held
    this.over = false
    const language = typeof navigator === 'undefined' ? '' : navigator.language
    r.lang = language.toLowerCase().startsWith('en') ? language : 'en-US'
    r.continuous = true
    r.interimResults = true
    // Whatever an earlier one still has to say is over.
    const mine = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => void (this.is === r && f(...a))
    r.onstart = mine(() => {
      this.change('on')
      this.wait(NOTHING)
    })
    r.onresult = mine(e => {
      const all = Array.from(e.results)
      this.text = joined(all.map(x => x[0]?.transcript ?? ''))
      this.told.words(this.text)
      if (!this.over && this.text) this.wait(all.at(-1)?.isFinal ? SILENCE : UNSURE)
    })
    r.onerror = mine(e => {
      if (e.error === 'aborted') return
      // Silence after some words is the end of the sentence.
      if (e.error === 'no-speech' && this.text) return this.send()
      this.end(WHY[e.error] ?? NOT_HERE)
    })
    r.onend = mine(() => this.send())
    this.change('opening')
    try {
      r.start()
    } catch {
      this.end(NOT_HERE)
    }
  }
  /** It was only a short press, or the browser asked something first. From now on silence ends the sentence. */
  letGo() {
    this.held = false
    if (this.state.state === 'on' && !this.over) this.wait(this.text ? SILENCE : NOTHING)
  }
  /** They are finished. The last words are still on their way. */
  finish() {
    if (!this.on || this.over) return
    if (this.state.state === 'opening') return this.stop()
    this.over = true
    this.wait(LAST)
    this.is?.stop()
  }
  /** Nothing is sent. What was said so far stays where it is. */
  stop() {
    if (this.on || this.state.error) this.end('')
  }

  private wait(ms: number) {
    clearTimeout(this.timer)
    if (this.held && !this.over) return
    this.timer = setTimeout(() => {
      if (this.over || !this.text) this.send()
      else this.finish()
    }, ms)
  }
  private send() {
    const { text } = this
    this.end(text ? '' : WHY['no-speech']!)
    if (text) this.told.done(text)
  }
  private end(error: string) {
    clearTimeout(this.timer)
    const r = this.is
    this.is = null
    this.change('off', error)
    try {
      r?.abort()
    } catch {}
  }
  private change(state: EarNow['state'], error = '') {
    this.state = { state, error }
    this.told.now(this.state)
  }
}

// ---- what this browser remembers about it
const KEYS = { told: 'guest-ai speaks', aloud: 'guest-ai reads aloud' }
const remembered = (key: string) => {
  try {
    return localStorage.getItem(key) === 'yes'
  } catch {
    return false
  }
}
const remember = (key: string, yes: boolean) => {
  try {
    if (yes) localStorage.setItem(key, 'yes')
    else localStorage.removeItem(key)
  } catch {}
}
/** They have read once where the sound goes. */
export const wasTold = () => remembered(KEYS.told)
export const nowTold = () => remember(KEYS.told, true)

/** Answers are read aloud only where somebody has switched it on: at a desk other guests listen. */
export const canRead = () => typeof window !== 'undefined' && 'speechSynthesis' in window
export const readsAloud = () => canRead() && remembered(KEYS.aloud)
export const readAloud = (on: boolean) => {
  remember(KEYS.aloud, on)
  if (!on) quiet()
}
export function say(text: string) {
  if (!readsAloud() || !text.trim()) return
  quiet()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-US'
  speechSynthesis.speak(u)
}
/** Whoever speaks or types next is not talked over. */
export const quiet = () => {
  if (canRead()) speechSynthesis.cancel()
}
