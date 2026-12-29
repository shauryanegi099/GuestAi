// A conversation, as two people have it. The line is opened once and stays open. Guest AI speaks, and stops at once when somebody else begins. It hears from the words and from the pause behind them when they have finished. Whoever would rather type just types, and it goes on from there.
import { create } from 'zustand'
import { canHear } from '@/hotel/speech'
import { isEcho, ownWords, theirs, tokens, type Timed } from './echo'
import { Hearing } from './hearing'
import { Echo, openMic, type Mic, type Opened } from './mic'
import { goesOn, isNod, meant, pauseFor, wishIn, type Wish } from './turns'
import { sentences, voice, type Voice } from './voice'

export interface TalkNow {
  /** opening: the browser asks whether it may. rests: nobody has said anything for a long time, so it does not listen any more. */
  line: 'off' | 'opening' | 'on' | 'rests'
  /** speaks: Guest AI. listens: it is somebody's turn. hears: they are talking. thinks: they have finished, and an answer is on its way. */
  turn: 'calm' | 'speaks' | 'listens' | 'hears' | 'thinks'
  /** What somebody is saying right now. */
  words: string
  /** Why it does not work, in a sentence. */
  error: string
}
export const useTalk = create<TalkNow>(() => ({ line: 'off', turn: 'calm', words: '', error: '' }))

/** What Guest AI says, and what it wants to know. */
export interface Says {
  text: string
  /** Its last sentence. From there on whatever somebody says is an answer. Empty: it only tells something. */
  question: string
  /** A mere "yes" or "okay" is an answer to it. */
  nods: boolean
  /** These words are an answer, and nothing is missing in it. */
  whole(text: string): boolean
}
export interface TalkTold {
  /** Somebody has said this. more: it belongs to the answer before, which had not been finished. */
  said(text: string, more: boolean): void
  /** What they want from the conversation itself. on: go on, without an answer to this. */
  wish(wish: 'back' | 'all' | 'on' | 'wait'): void
  /** How loud it is right now, whoever is speaking. */
  loud(x: number): void
  /** Somebody has said another word. */
  word(): void
}
const NOBODY: TalkTold = { said() {}, wish() {}, loud() {}, word() {} }

const TICK = 50
/** The written words are always a little behind the sound. */
const BEHIND = 300
/** Without a microphone that can be measured, only the words tell when somebody has finished. They come in jerks. */
const JERKS = 400
/** In a loud place it never gets quiet. Then it is enough when no more words come. */
const NOISY = 1300
/** One odd word can be a mistake. If nothing has explained it after this, it is none. The second is for a place where it hears itself. */
const SURE = [450, 900] as const
/** Whoever goes on speaking within this time has not finished before. */
const MORE = 2200
/** Somebody has made a sound for so long, and has then been silent for so long, and not one word of it was understood. */
const [SOUND, SILENCE] = [700, 1700]
/** Whoever interrupts it so often within this time is no person, but an echo that is louder than it should be. For a while it then only listens when it has finished. */
const [OFTEN, CUTS] = [3, 45_000]
/** Between two sentences nobody is silent for so long. */
const PAUSE = 250
/** More than a cough. */
const SOME = 400
/** After so much silence it asks once more, and after so much more it does not listen any longer. */
const REMINDS = 12_000
const RESTS = 50_000
/** No answer takes longer than this to find. */
const LONGEST = 20_000
/** So long somebody says one letter. */
const PER_LETTER = 68
/** So many words without hearing itself, and it does not hear itself here. */
const CLEAN = 40
/** Words that are further apart than this do not belong to the same sentence. */
const APART = 1000
const TALKS = 'guest-ai talks'

const remembered = () => {
  try {
    return localStorage.getItem(TALKS) === 'yes'
  } catch {
    return false
  }
}
const remember = (yes: boolean) => {
  try {
    if (yes) localStorage.setItem(TALKS, 'yes')
    else localStorage.removeItem(TALKS)
  } catch {}
}

const written = (words: readonly Timed[]) => words.map(w => w.raw).join(' ')

interface Parts {
  voice: Pick<Voice, 'say' | 'stop' | 'may'>
  mic: () => Promise<Opened>
  hearing: (told: ConstructorParameters<typeof Hearing>[0]) => Hearing
}

export class Talk {
  private readonly voice: Parts['voice']
  private readonly hearing: Hearing
  private told: TalkTold = NOBODY
  private mic: Mic | null = null
  /** It can listen while it speaks. Older browsers cannot: there it listens when it has finished. */
  private both = false
  private tries = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private soon: ReturnType<typeof setTimeout> | undefined

  // ---- what it says
  private now: Says | null = null
  private aloud = true
  private own: Timed[] = []
  /** Where the words of this sentence begin, by their first letter. */
  private marks: { letter: number; word: Timed }[] = []
  /** When it has stopped speaking. null: it still does. */
  private over: number | null = 0
  private asked = true
  /** It has just stopped speaking, and has heard itself. Whoever speaks now gets a listener that has not heard anything else before: after a faint voice the browser often misses the next one. */
  private clears = false
  /** For how long there was a sound while it was speaking. */
  private heard = 0
  /** Whether its own words come back out of the loudspeaker. null: it does not know yet. */
  private leaks: boolean | null = null
  private clean = 0
  private echo = new Echo()
  /** When it was interrupted. So often in a row nobody does that. */
  private cuts: number[] = []

  // ---- what they say
  /** So many of the words that were heard are done with. */
  private done = 0
  private all: readonly Timed[] = []
  private mine: readonly Timed[] = []
  private text = ''
  private began = 0
  /** Since when there have been words of a person at all, and since when they are the same. */
  private odd = 0
  private changed = 0
  private maybe = false
  /** These words came with a voice that is louder than its own. */
  private sure = false
  private ending = false
  /** Nothing that is heard counts right now: somebody types, or a page is changing. */
  private deaf = false
  private last: { text: string; at: number } | null = null
  /** An answer has come while somebody was still speaking. */
  private waits = false
  /** Something short in between is being said. */
  private between = false

  // ---- silence
  private since = 0
  /** For how long somebody has made a sound without a word being understood. */
  private sound = 0
  private sorry = false
  private reminded = false
  /** They have said "wait". */
  private patient = false
  /** The page went out of sight while the line was open. */
  private away: 'silent' | 'speaking' | null = null

  constructor(parts: Partial<Parts> = {}) {
    this.voice = parts.voice ?? voice
    this.openMic = parts.mic ?? openMic
    const told = { words: (all: readonly Timed[]) => this.hears(all), lost: (why: string) => this.shut(why ? 'off' : 'rests', why) }
    this.hearing = parts.hearing?.(told) ?? new Hearing(told)
  }
  private readonly openMic: Parts['mic']
  get state() {
    return useTalk.getState()
  }
  private set(next: Partial<TalkNow>) {
    const now = this.state
    if ((Object.keys(next) as (keyof TalkNow)[]).some(k => next[k] !== now[k])) useTalk.setState(next)
  }
  /** Who hears about it. */
  tell(told: TalkTold): () => void {
    this.told = told
    return () => {
      if (this.told === told) this.told = NOBODY
    }
  }

  // ---- the line
  /** Belongs into a press, because the browser may ask for the microphone. */
  async open(): Promise<boolean> {
    const { line } = this.state
    if (line === 'on' || line === 'opening') return line === 'on'
    if (!canHear()) return false
    this.set({ line: 'opening', error: '' })
    const mine = ++this.tries
    const r = await this.openMic()
    if (mine !== this.tries) {
      if (r.ok) r.mic?.close()
      return false
    }
    if (!r.ok) {
      this.set({ line: 'off', error: r.error })
      return false
    }
    this.mic = r.mic
    this.both = r.mic !== null
    this.echo = new Echo()
    this.leaks = null
    this.cuts = []
    remember(true)
    this.empty()
    this.since = performance.now()
    this.set({ line: 'on', turn: this.over === null ? 'speaks' : 'listens' })
    if (this.both || this.over !== null) this.hearing.open(this.mic?.track ?? null, () => this.mic?.quiet() ?? null)
    clearInterval(this.timer)
    this.timer = setInterval(() => this.tick(), TICK)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.seen)
    return true
  }
  /** Opens by itself where somebody has talked before, if the browser does not have to ask. */
  async again(): Promise<boolean> {
    if (!canHear() || !remembered() || typeof navigator === 'undefined') return false
    const mine = this.tries
    const may = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).catch(() => null)
    // Somebody may have left the page meanwhile.
    return may?.state === 'granted' && mine === this.tries && this.open()
  }
  /** It listens while it speaks, so anybody can simply begin. Otherwise they have to press first. */
  get interrupts() {
    return this.both
  }
  /** The line has just been opened by hand. Whoever has pressed waits for something to happen, so it says where they are. whole: they have not heard any of it yet. */
  greet(whole: boolean) {
    const { now } = this
    // Where the browser is only now asking for the microphone, nothing may come between.
    if (!now || !this.both || this.over === null || this.text) return
    this.speak(whole ? now.text : now.question || now.text)
  }
  /** for: they do not want to talk any more, also not the next time. */
  close(how: 'for good' | 'for now' = 'for now') {
    if (how === 'for good') remember(false)
    this.shut('off')
  }
  private shut(line: 'off' | 'rests', error = '') {
    this.tries++
    clearInterval(this.timer)
    clearTimeout(this.soon)
    this.hearing.close()
    this.mic?.close()
    this.mic = null
    this.empty()
    this.last = null
    if (typeof document !== 'undefined' && !this.away) document.removeEventListener('visibilitychange', this.seen)
    const { turn } = this.state
    this.set({ line, error, words: '', turn: turn === 'speaks' || turn === 'thinks' ? turn : 'calm' })
  }
  /** Nobody is listened to behind their back. */
  private seen = () => {
    if (document.hidden) {
      if (this.state.line !== 'on') return
      this.away = this.over === null ? 'speaking' : 'silent'
      this.hush()
      this.shut('off')
      return
    }
    const { away } = this
    this.away = null
    if (!away) return
    void this.open().then(on => on && away === 'speaking' && this.now && !this.deaf && this.speak(this.now.question))
  }

  // ---- Guest AI
  /** Its turn. aloud: with the voice, or only in writing. */
  says(now: Says, aloud: boolean) {
    // Said once more, because something in between has been answered, it is still the same question.
    if (now.question !== this.now?.question) this.sorry = false
    this.now = now
    this.aloud = aloud
    this.reminded = this.patient = false
    // Nobody is talked over, also not itself. If it turns out that they have only coughed, it is said then.
    this.waits = (this.state.line === 'on' && (!!this.text || this.ending)) || (this.between && aloud)
    if (!this.waits) this.speak(now.text)
  }
  /** Something short in between, while the answer is still being looked for. */
  aside(text: string) {
    if (this.state.turn === 'thinks' && !this.text) this.speak(text, 'thinks')
  }
  private speak(text: string, then: 'listens' | 'thinks' = 'listens'): void {
    const now = performance.now()
    // What they have said is over with. Only while the answer to it is still being looked for it stays to be read.
    if (then === 'listens') this.set({ words: '' })
    this.sound = this.heard = 0
    this.waits = false
    this.between = then === 'thinks'
    this.own = this.own.filter(w => w.at > now - 6000 && w.at <= now)
    this.marks = []
    this.asked = false
    const end = (): void => {
      const at = performance.now()
      this.between = false
      this.over = at
      this.since = at
      this.clears = this.both && (!!this.leaks || this.heard > SOME)
      this.echo.stops(!this.text)
      this.asked = then === 'listens'
      this.told.loud(0)
      const on = this.state.line === 'on'
      if (this.text && !(isNod(this.text) && !this.now?.nods)) {
        this.begins()
        return this.set({ turn: 'hears', words: this.text })
      }
      // So far it has only heard itself, and somebody who nods.
      this.pass()
      if (this.waits && this.now) return this.speak(this.now.text)
      this.set({ turn: then === 'thinks' ? then : on ? 'listens' : 'calm' })
      if (on && !this.both) this.hearing.open(null)
    }
    if (!this.aloud || !this.voice.may) {
      this.voice.stop()
      return end()
    }
    this.over = null
    if (this.state.line === 'on' && !this.both) this.hearing.close()
    this.set({ turn: 'speaks' })
    const asks = this.now && sentences(this.now.question)[0]
    this.voice.say(text, {
      loud: x => this.told.loud(x),
      begins: (sentence, lasts) => {
        if (then === 'listens' && sentence === asks) this.asks()
        this.plan(sentence, lasts)
      },
      reaches: letter => this.reaches(letter),
      end,
    })
  }
  /** The question begins. Whatever they have nodded at before is not an answer to it. */
  private asks() {
    this.asked = true
    if (isNod(this.text)) this.pass()
    if (this.both && !this.text && !this.leaks && this.heard < SOME) this.hearing.ready()
  }
  /** When every word of a sentence will be said. */
  private plan(sentence: string, lasts: number | null) {
    const now = performance.now()
    const whole = lasts ?? sentence.length * PER_LETTER
    this.own = this.own.filter(w => w.at <= now)
    this.marks = []
    for (const m of sentence.matchAll(/\S+/g)) {
      const [t] = tokens(m[0])
      if (!t) continue
      const word: Timed = { ...t, at: now + (whole * m.index) / sentence.length }
      this.own.push(word)
      this.marks.push({ letter: m.index, word })
    }
    if (this.state.line !== 'on') return
    this.clean += this.marks.length
    if (this.clean > CLEAN) this.leaks = false
  }
  private reaches(letter: number) {
    const i = this.marks.findIndex(m => m.letter >= letter)
    if (i < 0) return
    const late = performance.now() - this.marks[i]!.word.at
    for (const m of this.marks.slice(i)) m.word.at += late
  }
  /** It is silent, and somebody else has the word. */
  hush() {
    this.voice.stop()
    this.between = false
    if (this.over !== null) return
    const now = performance.now()
    this.own = this.own.filter(w => w.at <= now)
    this.over = now
    this.since = now
    this.told.loud(0)
    const on = this.state.line === 'on'
    this.set({ turn: on ? 'listens' : 'calm' })
    if (on && !this.both && !this.deaf) this.hearing.open(null)
  }

  // ---- somebody else
  /** They type or press. What is heard meanwhile does not count. */
  types(yes: boolean) {
    if (yes) this.hush()
    if (yes === this.deaf) return
    this.deaf = yes
    this.last = null
    this.waits = false
    this.fresh()
    this.since = performance.now()
    if (this.state.line === 'on') this.set({ words: '', turn: yes ? 'calm' : 'listens' })
  }
  /** They have answered in another way. */
  answered() {
    this.hush()
    this.deaf = false
    this.last = null
    this.waits = false
    this.fresh()
    this.set({ turn: 'thinks', words: '', error: '' })
  }
  /** Nothing of what was heard before counts any more. */
  private empty() {
    this.done = 0
    this.all = this.mine = []
    this.text = ''
    this.maybe = this.sure = this.ending = false
  }
  private fresh() {
    this.empty()
    this.hearing.fresh()
  }
  /** The words so far are done with, but nobody is cut off for it. */
  private pass() {
    this.done = this.all.length
    this.mine = []
    this.text = ''
    this.maybe = this.sure = false
  }
  /** What a person has said of all that was heard. */
  private part(all: readonly Timed[]): readonly Timed[] {
    const rest = all.slice(this.done)
    const { over, leaks } = this
    if (over === null) {
      const own = ownWords(rest, this.own)
      const now = performance.now()
      this.sure ||= this.echo.louder() && this.cuts.filter(at => now - at < CUTS).length < OFTEN
      // Words without anybody who says them: they came out of the loudspeaker, whatever the browser has understood.
      if (isEcho(own) || (rest.length && !this.sure)) [this.leaks, this.clean] = [true, 0]
      return this.sure ? rest.slice(own.first) : []
    }
    const quiet = this.mic?.quiet() ?? null
    const sound = quiet === null ? null : performance.now() - quiet > over + 200
    return leaks || sound === false ? rest.slice(theirs(rest, this.own, over, sound)) : rest
  }
  /** It was a person who spoke while Guest AI did. Whatever was heard before that is done with. */
  private begins() {
    const rest = this.all.slice(this.done)
    let first = rest.length - this.mine.length
    // Where it does not hear itself, "my name is" is not the echo of "What is your name?" but the beginning of an answer.
    if (!this.leaks) while (first > 0 && rest[first]!.at - rest[first - 1]!.at < APART) first--
    this.done += first
    this.mine = rest.slice(first)
    this.text = written(this.mine)
    if (this.mine[0]) this.began = this.mine[0].at
  }
  private hears(all: readonly Timed[]) {
    if (this.deaf || this.ending) return
    this.all = all
    const mine = this.part(all)
    const text = written(mine)
    if (text === this.text) return
    if (mine[0]) this.began = mine[0].at
    this.mine = mine
    this.changed = performance.now()
    if (!this.text) this.odd = this.changed
    this.text = text
    if (this.over === null) {
      const m = meant(text, { echoes: this.leaks, answers: this.asked && !!this.now?.nods })
      this.maybe = m === 'maybe'
      if (m === 'speech') this.takes()
      return
    }
    if (!text) return this.state.turn === 'hears' ? this.set({ turn: 'listens', words: '' }) : undefined
    this.told.word()
    this.set({ turn: 'hears', words: text })
  }
  /** They begin to speak while it speaks. It stops in the middle of the word, as anybody would. */
  private takes() {
    this.voice.stop()
    this.between = false
    const now = performance.now()
    this.echo.stops(false)
    this.cuts = [...this.cuts, now].slice(-OFTEN)
    this.own = this.own.filter(w => w.at <= now)
    this.begins()
    this.over = now
    this.maybe = false
    this.told.loud(0)
    this.told.word()
    this.set({ turn: 'hears', words: this.text })
  }

  private tick() {
    const now = performance.now()
    const quiet = this.mic?.quiet() ?? null
    if (this.over !== null) this.told.loud(this.mic?.loud() ?? 0)
    if (this.over === null) {
      const db = this.mic?.level() ?? null
      if (db !== null) this.echo.hears(db, now)
      if (quiet !== null && quiet < 2 * TICK) this.heard += TICK
    }
    if (this.deaf || this.ending) return void (this.since = now)
    const still = now - this.changed
    if (this.over === null) {
      if (this.maybe && this.text && now - this.odd > SURE[this.leaks ? 1 : 0]) this.takes()
      return
    }
    const { text } = this
    if (this.clears && (text || (quiet !== null && quiet > PAUSE))) {
      this.clears = false
      if (!text) {
        this.fresh()
        // Of its own voice nothing can come any more.
        this.own = []
      }
    }
    if (text) {
      this.since = now
      this.sound = 0
      const pause = isNod(text) || wishIn(text) ? pauseFor('', true) : pauseFor(text, !!this.now?.whole(text))
      const over = quiet === null ? still > pause + JERKS : (quiet > pause && still > BEHIND) || still > pause + NOISY
      if (over) void this.finish()
      return
    }
    const silent = now - this.since
    if (this.state.turn === 'thinks') {
      if (silent > LONGEST) this.set({ turn: 'listens' })
      return
    }
    if (silent > RESTS) return this.shut('rests')
    if (quiet !== null && quiet < 2 * TICK) this.sound += TICK
    // Words may still be on their way, so it waits a little before it asks.
    else if (quiet !== null && quiet > SILENCE && this.sound) {
      const missed = this.sound > SOUND && !this.sorry && !this.patient && this.now?.question
      this.sound = 0
      if (missed) {
        this.sorry = true
        return this.speak(`Sorry, I did not get that. ${missed}`)
      }
    }
    if (silent > REMINDS && !this.reminded && !this.patient && this.now?.question) {
      this.reminded = true
      this.speak(`I am still here. ${this.now.question}`)
    }
  }
  /** They have finished. The last words are still on their way. */
  private async finish() {
    const before = this.text
    this.ending = true
    const all = await this.hearing.finish()
    if (!this.ending) return
    const text = written(this.part(all)) || before
    this.empty()
    this.reads(text)
  }
  private reads(text: string) {
    const now = performance.now()
    this.since = now
    const wish: Wish | null = wishIn(text)
    const listens = () => {
      this.set({ turn: 'listens', words: '' })
      if (this.waits && this.now) this.speak(this.now.text)
    }
    if (wish === 'wait') {
      this.patient = true
      this.last = null
      this.waits = false
      listens()
      return this.told.wish(wish)
    }
    // "I am back", or only "okay".
    if (this.patient && (wish === 'on' || isNod(text))) {
      this.patient = false
      if (this.now?.question) return this.speak(this.now.question)
      return this.told.wish('on')
    }
    if (wish === 'type') return this.close('for good')
    if (wish === 'again' && this.now) return this.speak(this.now.text)
    // They have heard enough of it, but have not heard the question yet.
    if (wish === 'on' && !this.asked && this.now?.question) return this.speak(this.now.question)
    if (isNod(text) && !this.now?.nods) return listens()
    this.waits = false
    if (wish === 'back' || wish === 'all' || wish === 'on') {
      this.last = null
      this.set({ turn: 'thinks', words: '' })
      return this.told.wish(wish)
    }
    const more = this.last !== null && this.began - this.last.at < MORE && goesOn(text)
    const whole = more ? `${this.last!.text} ${text}` : text
    this.last = { text: whole, at: now }
    this.set({ turn: 'thinks', words: whole })
    this.told.said(whole, more)
  }
}
/** One conversation for the whole website: it goes along from page to page. */
export const talk = new Talk()
