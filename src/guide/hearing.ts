// The browser turns speech into words. It ends that by itself again and again: after some silence, after a minute, or when it likes to. Here it begins again every time, so that a conversation has one open line and not many short ones.
import { joined, listener, type Recognition } from '@/hotel/speech'
import { alike, tokens, type Timed } from './echo'

const BLOCKED = 'The microphone is blocked for this page. Allow it at the left end of the address bar, or type.'
const CANNOT = 'I cannot hear you in this browser right now. In Chrome and Edge it works, as long as you are online. You can type here.'
const GONE = 'I do not get any sound from the microphone. Look whether it is plugged in, or type.'

/** The last words come a moment after it has been stopped, usually after a tenth of a second. */
const LAST = 900
/** Words that went away and did not come back within this time were a mistake. */
const VANISHED = 700
/** An old listener has to be gone before a new one can begin. */
const GOES = 400
/** After eight seconds without a word the browser gives up, and whoever begins to speak at that very moment is not heard at all. So it begins anew earlier, as long as nobody makes a sound. */
const STALE = 5500
/** So long somebody has made a sound, and not a word has come of it: it has got stuck. That happens after it has listened to a faint voice for a while. On a slow line words may only be late, so it waits twice as long the next time. */
const STUCK = 3500
const QUIET = 250
const LOOKS = 100
const READY = 2500
/** Ending so soon without a word is no silence, something is wrong. So often in a row, and it is given up. */
const SOON = 900
const OFTEN = 5

/** The English that is spoken where somebody is. Browsers very often only know that it is English, and a name from India is then never understood. */
export function languageFor(language: string, zone: string): string {
  if (/^en-(?!us\b)[a-z]{2}\b/i.test(language)) return language
  const at = HERE.find(([where]) => where.test(zone))
  return at ? at[1] : 'en-US'
}
const HERE: readonly (readonly [RegExp, string])[] = [
  [/^Asia\/(Kolkata|Calcutta|Colombo|Kathmandu|Katmandu)$/, 'en-IN'], [/^Asia\/Karachi$/, 'en-PK'], [/^Asia\/Singapore$/, 'en-SG'], [/^Asia\/Manila$/, 'en-PH'], [/^Europe\/(London|Belfast|Jersey|Guernsey|Isle_of_Man)$/, 'en-GB'],
  [/^Europe\/Dublin$/, 'en-IE'], [/^Australia\//, 'en-AU'], [/^Pacific\/Auckland$/, 'en-NZ'], [/^Africa\/Johannesburg$/, 'en-ZA'], [/^Africa\/Lagos$/, 'en-NG'], [/^Africa\/Nairobi$/, 'en-KE'],
]
const spoken = () => (typeof navigator === 'undefined' ? 'en-US' : languageFor(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone))

export interface HearingTold {
  /** Every word since the last beginning, as it is understood right now. The last ones can still change. */
  words(all: readonly Timed[]): void
  /** It does not listen any more, and why. Empty: it wants to be asked again. */
  lost(why: string): void
}

export class Hearing {
  private is: Recognition | null = null
  private track: MediaStreamTrack | null = null
  /** Of listeners that have ended by themselves. */
  private kept: Timed[] = []
  private all: Timed[] = []
  /** The last words often vanish for a moment and come back. Until it is clear that they were a mistake, they stay. */
  private longer: { all: Timed[]; until: number } | null = null
  private gone: ReturnType<typeof setTimeout> | undefined
  private began = 0
  private failed = 0
  private stuck = STUCK
  private lang = ''
  private wanted = false
  /** It has listened at least once. If the browser does not want to any more, nothing is blocked: it only wants to be asked again. */
  private worked = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private watch: ReturnType<typeof setInterval> | undefined
  /** For how long nobody has made a sound, or null where nobody can tell. */
  private quiet: () => number | null = () => null
  /** Waits for the last words. */
  private last: ((all: Timed[]) => void) | null = null

  constructor(
    private readonly told: HearingTold,
    private readonly make: () => Recognition | null = listener,
  ) {}
  get on() {
    return this.wanted
  }
  open(track: MediaStreamTrack | null, quiet: () => number | null = () => null) {
    this.track = track
    this.quiet = quiet
    this.wanted = true
    this.failed = 0
    this.stuck = STUCK
    this.lang ||= spoken()
    this.fresh()
  }
  close() {
    this.wanted = false
    this.last?.([])
    this.drop()
    this.empty()
  }
  /** Whatever was heard before this is forgotten. */
  fresh() {
    if (!this.wanted) return
    this.last?.([])
    this.empty()
    this.anew()
  }
  /** A question begins, so somebody will soon speak. The browser hears best when it has been listening for a second or two, and has heard nothing else. */
  ready() {
    if (!this.is || this.last || performance.now() - this.began < READY) return
    this.kept = this.all = this.whole()
    this.anew()
  }
  /** Another listener instead of this one. Between them there is only a hundredth of a second. */
  private anew() {
    const old = this.is
    this.drop()
    if (!old) return this.begin()
    old.onend = () => this.wanted && !this.is && this.begin()
    this.after(GOES, () => !this.is && this.begin())
  }
  /** They have finished. Gives everything that was heard, with the last words, and listens on for what comes next. */
  finish(): Promise<Timed[]> {
    const r = this.is
    if (!r) {
      const { all } = this
      this.empty()
      return Promise.resolve(all)
    }
    return new Promise(done => {
      this.last = all => {
        this.last = null
        done(all)
      }
      const over = () => {
        const all = this.whole()
        const tell = this.last
        this.empty()
        this.drop()
        if (this.wanted) this.begin()
        tell?.(all)
      }
      r.onend = () => this.is === r && over()
      r.onerror = () => {}
      this.after(LAST, () => this.is === r && over())
      try {
        r.stop()
      } catch {
        over()
      }
    })
  }

  private after(ms: number, f: () => void) {
    clearTimeout(this.timer)
    this.timer = setTimeout(f, ms)
  }
  private whole(): Timed[] {
    const { all, longer } = this
    return longer && performance.now() < longer.until ? longer.all : all
  }
  private empty() {
    clearTimeout(this.gone)
    this.kept = []
    this.all = []
    this.longer = null
  }
  private drop() {
    clearTimeout(this.timer)
    clearInterval(this.watch)
    const r = this.is
    this.is = null
    if (!r) return
    r.onstart = r.onresult = r.onerror = r.onend = null
    try {
      r.abort()
    } catch {}
  }
  private lose(why: string) {
    this.close()
    this.told.lost(why)
  }
  private begin() {
    clearTimeout(this.timer)
    clearInterval(this.watch)
    const r = this.make()
    if (!r) return this.lose(CANNOT)
    this.is = r
    this.began = performance.now()
    r.lang = this.lang
    r.continuous = true
    r.interimResults = true
    let why = ''
    let some = false
    /** For how long there has been a sound since the last word. */
    let sound = 0
    r.onstart = () => (this.worked = true)
    r.onresult = e => {
      if (this.is !== r) return
      some = true
      sound = 0
      this.failed = 0
      this.stuck = STUCK
      const all = Array.from(e.results)
      this.hear(tokens(joined(all.map(x => x[0]?.transcript ?? ''))), all.every(x => x.isFinal))
    }
    r.onerror = e => {
      why = e.error
      if (e.error === 'language-not-supported') this.lang = 'en-US'
    }
    r.onend = () => {
      if (this.is !== r) return
      this.is = null
      if (!this.wanted) return
      if (why === 'audio-capture') return this.lose(GONE)
      if (why === 'not-allowed' || why === 'service-not-allowed') return this.lose(this.worked ? '' : BLOCKED)
      this.failed = !some && (why === 'network' || performance.now() - this.began < SOON) ? this.failed + (why === 'network' ? 2 : 1) : 0
      if (this.failed >= OFTEN) return this.lose(CANNOT)
      this.kept = this.whole()
      this.all = this.kept
      // At once, so that not a word is lost. Only when something is wrong it takes a breath first.
      if (this.failed) this.after(this.failed * 220, () => this.wanted && !this.is && this.begin())
      else this.begin()
    }
    try {
      if (this.track) r.start(this.track)
      else r.start()
    } catch {
      return this.lose(this.track && this.track.readyState !== 'live' ? GONE : CANNOT)
    }
    this.watch = setInterval(() => {
      const quiet = this.quiet()
      if (quiet === null || this.is !== r || this.last) return
      if (quiet < LOOKS) sound += LOOKS
      const stuck = sound > this.stuck
      if (!stuck && (some || quiet < QUIET || performance.now() - this.began < STALE)) return
      if (stuck) this.stuck *= 2
      this.kept = this.all = this.whole()
      this.anew()
    }, LOOKS)
  }
  private hear(words: Omit<Timed, 'at'>[], sure: boolean) {
    const now = performance.now()
    const from = this.kept.length
    const before = this.longer?.all ?? this.all
    // Every word keeps the moment in which it was heard first, also when it moves a little or is understood better.
    let next = from
    this.all = [
      ...this.kept,
      ...words.map((x, n) => {
        const near = before.slice(next, Math.max(next, from + n + 3)).findIndex(o => alike(o.w, x.w, true))
        if (near < 0) return { ...x, at: Math.min(now, before[from + n]?.at ?? now) }
        next += near + 1
        return { ...x, at: before[next - 1]!.at }
      }),
    ]
    const { all } = this
    const shorter = !sure && all.length < before.length && all.every((x, i) => x.w === before[i]!.w)
    if (shorter && this.longer) return
    clearTimeout(this.gone)
    this.longer = shorter ? { all: before, until: now + VANISHED } : null
    if (!shorter) return this.told.words(all)
    this.gone = setTimeout(() => {
      this.longer = null
      this.told.words(this.all)
    }, VANISHED)
  }
}
