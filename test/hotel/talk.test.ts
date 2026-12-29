// A conversation without a hand on anything. The room here is made up, but it behaves as the real one was measured: words are understood half a second late, the last ones come and go, and a loudspeaker is heard by the microphone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Talk, useTalk, type Says } from '@/guide/conversation'
import { alike, ownWords, theirs, tokens } from '@/guide/echo'
import { Hearing, languageFor } from '@/guide/hearing'
import { Meter } from '@/guide/mic'
import { goesOn, isNod, meant, pauseFor, wishIn } from '@/guide/turns'
import { sentences } from '@/guide/voice'
import type { Recognition } from '@/hotel/speech'

const LETTER = 68
const now = () => performance.now()
interface Sound {
  word: string
  at: number
}
/** Everything that sounds in the room, and everybody who hears it. */
class Room {
  sounds: Sound[] = []
  /** Somebody makes a sound until then. */
  loud = 0
  /** The loudspeaker is heard until then. */
  faint = 0
  noisy = false
  echo = false
  /** How loud the loudspeaker comes back into the microphone, in decibels. */
  back = -44
  /** After a faint voice the browser sometimes gets stuck, and hears nothing more until it begins anew. */
  sticks = false
  stuck: Fake | null = null
  /** What the loudspeaker sounds like to the browser. */
  mishears: Record<string, string> = {}
  ears: Fake[] = []
  lag = 500
  asked = 0
  /** Somebody makes sounds that are no words, or that nobody understands. */
  async hums(ms: number) {
    this.loud = now() + ms
    await vi.advanceTimersByTimeAsync(ms)
  }
  spoken: { text: string; at: number; cut?: number }[] = []
  closed = 0
  mic = {
    track: { readyState: 'live' } as MediaStreamTrack,
    loud: () => Number(now() < this.loud),
    // Somebody near the microphone, the voice out of the loudspeaker, and the room.
    level: () => (now() < this.loud ? -20 : this.echo && this.voice.timer ? this.back + (Math.floor(now() / 50) % 7) : -70),
    quiet: () => (this.noisy ? 0 : Math.max(0, now() - Math.max(this.loud, this.faint))),
    close: () => void this.closed++,
  }
  /** A person says this, one word after the other. Resolves when they have finished. */
  async says(text: string, each = 280) {
    for (const word of text.split(' ')) {
      this.sounds.push({ word, at: now() })
      this.loud = now() + each
      await vi.advanceTimersByTimeAsync(each)
    }
  }
  voice = {
    may: true,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    say: (text: string, told: { loud(x: number): void; begins?(s: string, l: number | null): void; end(): void }) => {
      this.voice.stop()
      const mine = { text, at: now() } as Room['spoken'][number]
      this.spoken.push(mine)
      const all = sentences(text)
      const next = (i: number) => {
        const s = all[i]
        if (!s) {
          mine.cut = undefined
          this.voice.timer = undefined
          return told.end()
        }
        told.begins?.(s, null)
        if (this.echo) for (const m of s.matchAll(/\S+/g)) this.sounds.push({ word: this.mishears[tokens(m[0])[0]?.w ?? ''] ?? m[0], at: now() + m.index * LETTER })
        if (this.echo) this.faint = now() + s.length * LETTER
        this.voice.timer = setTimeout(() => next(i + 1), s.length * LETTER)
      }
      this.voice.timer = setTimeout(() => next(0), 200)
    },
    stop: () => {
      if (!this.voice.timer) return
      clearTimeout(this.voice.timer)
      this.voice.timer = undefined
      this.spoken.at(-1)!.cut = now()
      this.faint = Math.min(this.faint, now())
      if (this.echo) this.sounds = this.sounds.filter(s => s.at <= now())
    },
  }
}
class Fake implements Recognition {
  lang = ''
  continuous = false
  interimResults = false
  onstart: Recognition['onstart'] = null
  onresult: Recognition['onresult'] = null
  onerror: Recognition['onerror'] = null
  onend: Recognition['onend'] = null
  from = 0
  track: MediaStreamTrack | undefined
  timer: ReturnType<typeof setInterval> | undefined
  told = ''
  constructor(readonly room: Room) {
    room.ears.push(this)
  }
  start(track?: MediaStreamTrack) {
    if (this.timer) throw new Error('InvalidStateError')
    this.track = track
    this.from = now()
    this.timer = setInterval(() => this.hear(now() - this.room.lag), 60)
    setTimeout(() => this.onstart?.(), 4)
  }
  hear(until: number, final = false) {
    const first = this.room.sounds.find(s => s.at >= this.from - 60)?.at ?? Infinity
    // It gives up after eight seconds without a word, and whoever begins just before that is never heard.
    if ((this.room.sticks && this.told) || this.room.stuck === this) return
    if (first > this.from + 7800) return final || now() < this.from + 8000 || first < this.from + 8000 ? undefined : this.fail('no-speech')
    const words = this.room.sounds.filter(s => s.at >= this.from - 60 && s.at <= until).map(s => s.word)
    // The last word goes away now and then, and comes back.
    const shown = !final && words.length > 2 && Math.floor(now() / 60) % 5 === 0 ? words.slice(0, -1) : words
    const text = shown.join(' ')
    if (text === this.told && !final) return
    this.told = text
    if (text) this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: final })] })
  }
  over() {
    clearInterval(this.timer)
    this.timer = undefined
    this.onend?.()
  }
  stop() {
    const at = now()
    clearInterval(this.timer)
    setTimeout(() => (this.hear(at, true), this.over()), 120)
  }
  abort() {
    clearInterval(this.timer)
    setTimeout(() => this.over(), 5)
  }
  fail(error: string) {
    this.onerror?.({ error })
    this.over()
  }
}

let room: Room
let talk: Talk
let said: [string, boolean][]
let wishes: string[]
const state = () => useTalk.getState()
const make = (both = true) =>
  new Talk({
    voice: room.voice,
    mic: () => (room.asked++, Promise.resolve({ ok: true as const, mic: both ? room.mic : null })),
    hearing: told => new Hearing(told, () => new Fake(room)),
  })
const NAME: Says = { text: 'Hello, I am Guest AI. What is your name?', question: 'What is your name?', nods: false, whole: t => /maya|noah/i.test(t) }
const HOTEL: Says = { text: 'Hey Maya. Now we get started with Guest AI. I answer your guests, move bookings, plan the cleaning and watch your prices. What is your hotel called?', question: 'What is your hotel called?', nods: false, whole: t => /hotel$/i.test(t) }
const USES: Says = { text: 'Sea View Hotel, good. We will draw its building together. Do you run it with Cloudbeds?', question: 'Do you run it with Cloudbeds?', nods: true, whole: t => /cloudbeds|paper/i.test(t) }
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const finished = async () => {
  for (let i = 0; i < 600 && state().turn === 'speaks'; i++) await wait(50)
}
const begin = async (says: Says, both = true) => {
  talk = make(both)
  talk.tell({ said: (t, more) => said.push([t, more]), wish: w => wishes.push(w), loud() {}, word() {} })
  expect(await talk.open()).toBe(true)
  talk.says(says, true)
}
beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  const store = new Map<string, string>()
  vi.stubGlobal('window', { SpeechRecognition: Fake })
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
  useTalk.setState({ line: 'off', turn: 'calm', words: '', error: '' })
  room = new Room()
  said = []
  wishes = []
})
afterEach(() => {
  talk?.close()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a conversation', () => {
  it('goes on from question to question, and the microphone is opened once', async () => {
    await begin(NAME)
    expect(state()).toMatchObject({ line: 'on', turn: 'speaks' })
    await finished()
    expect(state().turn).toBe('listens')
    await wait(900)
    await room.says('My name is Maya')
    expect(state()).toMatchObject({ turn: 'hears' })
    await wait(1100)
    expect(said).toEqual([['My name is Maya', false]])
    talk.says(HOTEL, true)
    expect(state().turn).toBe('speaks')
    await finished()
    await room.says('It is called Sea View Hotel')
    await wait(1100)
    expect(said.at(-1)).toEqual(['It is called Sea View Hotel', false])
    talk.says(USES, true)
    await finished()
    await room.says('yes')
    await wait(1100)
    expect(said.at(-1)).toEqual(['yes', false])
    expect(room.asked).toBe(1)
    expect(room.closed).toBe(0)
  })
  it('stops in the middle of a word when somebody begins to speak, and hears what they say', async () => {
    await begin(HOTEL)
    await wait(3000)
    expect(state().turn).toBe('speaks')
    const from = now()
    await room.says('sorry what can you do')
    await wait(300)
    expect(room.spoken.at(-1)!.cut! - from).toBeLessThan(700)
    await wait(1500)
    expect(said).toEqual([['sorry what can you do', false]])
  })
  it('waits as long as somebody looks for the word', async () => {
    await begin(NAME)
    await finished()
    await room.says('my name is')
    await wait(1700)
    expect(said).toEqual([])
    await room.says('Maya')
    await wait(1200)
    expect(said).toEqual([['my name is Maya', false]])
  })
  it('takes both parts for one answer when it was too quick', async () => {
    await begin(NAME)
    await finished()
    await room.says('Maya')
    await wait(900)
    expect(said).toEqual([['Maya', false]])
    talk.says(HOTEL, true)
    await wait(300)
    await room.says('Lind', 400)
    await wait(1500)
    expect(said.at(-1)).toEqual(['Maya Lind', true])
    expect(room.spoken.at(-1)!.cut).toBeDefined()
  })
  it('is not stopped by somebody who nods, but a yes to a question is an answer', async () => {
    await begin(HOTEL)
    await wait(2500)
    await room.says('okay')
    await wait(1200)
    await room.says('mm-hm')
    await finished()
    expect(room.spoken.at(-1)!.cut).toBeUndefined()
    await wait(2500)
    expect(said).toEqual([])
    await room.says('okay')
    await wait(1500)
    // It is no name of a hotel, so it goes on listening.
    expect([said, state().turn]).toEqual([[], 'listens'])
    talk.says(USES, true)
    await wait(200 + 'Sea View Hotel, good. We will draw its building together. Do you run'.length * LETTER)
    await room.says('yes')
    await wait(1500)
    expect(said).toEqual([['yes', false]])
    expect(room.spoken.at(-1)!.cut).toBeDefined()
  })
  it('hears itself out of a loudspeaker, and does not answer itself', async () => {
    room.echo = true
    room.mishears = { sea: 'CPU', view: 'for', guests: 'guest', ai: 'eye', cleaning: 'clean', watch: 'what' }
    await begin(HOTEL)
    await finished()
    await wait(3000)
    talk.says(USES, true)
    await finished()
    await wait(3000)
    expect([said, room.spoken.map(s => s.cut)]).toEqual([[], [undefined, undefined]])
    // And still somebody who says the word that it has just said is heard.
    await room.says('Cloudbeds', 600)
    await wait(1600)
    expect(said).toEqual([['Cloudbeds', false]])
  })
  it('is stopped by a person also where it hears itself', async () => {
    room.echo = true
    await begin(HOTEL)
    await wait(4000)
    await room.says('wait a moment please')
    await wait(900)
    expect(room.spoken.at(-1)!.cut).toBeDefined()
    expect([said, wishes]).toEqual([[], ['wait']])
    // Nobody is hurried after that.
    await wait(20_000)
    expect(room.spoken).toHaveLength(1)
    await room.says('okay')
    await wait(1200)
    expect(room.spoken.at(-1)!.text).toBe(HOTEL.question)
  })
  it('hears the answer that somebody gives right after the question, with the same word in it', async () => {
    await begin(USES)
    await finished()
    await wait(150)
    await room.says('Cloudbeds', 600)
    await wait(1200)
    expect(said).toEqual([['Cloudbeds', false]])
  })
  it('does not answer into the words of somebody who speaks again', async () => {
    await begin(NAME)
    await finished()
    await room.says('how does this work')
    await wait(1700)
    expect(said).toHaveLength(1)
    // The answer is still being looked for.
    expect(state().turn).toBe('thinks')
    void room.says('and is it expensive for a small hotel')
    await wait(1300)
    talk.says({ ...NAME, text: 'I can do a lot. What is your name?' }, true)
    expect(room.spoken).toHaveLength(1)
    await wait(3000)
    expect(said.at(-1)![0]).toBe('and is it expensive for a small hotel')
    expect(room.spoken).toHaveLength(1)
  })
  it('hears somebody who has thought about it for almost eight seconds', async () => {
    for (const after of [5400, 7000, 7850, 7950, 8050, 11_400]) {
      room = new Room()
      said = []
      await begin(NAME)
      await finished()
      await wait(after - (now() % 1))
      await room.says('My name is Maya')
      await wait(1300)
      expect(said, `${after}`).toEqual([['My name is Maya', false]])
      talk.close()
    }
  })
  it('hears somebody who interrupts it late in a long text', async () => {
    const long: Says = { ...HOTEL, text: `${'I answer your guests and plan the cleaning. '.repeat(6)}What is your hotel called?` }
    for (const after of [7400, 7850, 7980, 9000]) {
      room = new Room()
      said = []
      await begin(long)
      await wait(after)
      await room.says('it is called Sea View Hotel')
      await wait(1300)
      expect(said, `${after}`).toEqual([['it is called Sea View Hotel', false]])
      talk.close()
    }
  })
  it('does not take itself for somebody else, whatever the browser makes of its voice', async () => {
    room.echo = true
    room.mishears = { inn: 'in', '20': '2016', rooms: 'coins', kinds: 'the', bookings: 'king', guests: 'yes', come: 'stop' }
    const FOUND: Says = { text: 'I found The Practice Inn: 20 rooms of 3 kinds. The bookings and the guests come along by themselves. What takes most of your time?', question: 'What takes most of your time?', nods: false, whole: t => /clean/.test(t) }
    await begin(NAME)
    await finished()
    talk.says(FOUND, true)
    await finished()
    expect(room.spoken.map(s => s.cut)).toEqual([undefined, undefined])
    await wait(400)
    await room.says('the cleaning')
    await wait(1300)
    expect(said).toEqual([['the cleaning', false]])
    // Whoever is louder than that can still interrupt it.
    talk.says(FOUND, true)
    await wait(2500)
    await room.says('sorry what can you do')
    await wait(1300)
    expect(room.spoken.at(-1)!.cut).toBeDefined()
    expect(said.at(-1)![0]).toMatch(/what can you do$/)
  })
  it('is not caught in a circle where its echo is as loud as a person', async () => {
    room.echo = true
    room.mishears = { inn: 'in', '20': '2016', rooms: 'coins' }
    const FOUND: Says = { text: 'I found The Practice Inn: 20 rooms of 3 kinds. What takes most of your time?', question: 'What takes most of your time?', nods: false, whole: t => /clean/.test(t) }
    await begin(FOUND)
    talk.tell({ said: (t, more) => (said.push([t, more]), talk.says({ ...FOUND }, true)), wish: w => wishes.push(w), loud() {}, word() {} })
    // The louder it gets, the more often it takes itself for somebody.
    const louder = setInterval(() => (room.back += 5), 1500)
    await wait(30_000)
    clearInterval(louder)
    expect(room.spoken.filter(s => s.cut).length).toBeLessThanOrEqual(3)
    room.back = -44
    await wait(20_000)
    await finished()
    await wait(400)
    said = []
    await room.says('the cleaning')
    await wait(1300)
    expect(said[0]).toEqual(['the cleaning', false])
  })
  it('hears the answer also when the listener has got stuck over its own voice', async () => {
    room.echo = room.sticks = true
    await begin(HOTEL)
    await finished()
    await wait(700)
    room.sticks = false
    await room.says('it is called Sea View Hotel')
    await wait(1500)
    expect(said).toEqual([['it is called Sea View Hotel', false]])
  })
  it('begins anew when somebody speaks and speaks and no word comes', async () => {
    await begin(NAME)
    await finished()
    await wait(400)
    room.stuck = room.ears.at(-1)!
    await room.says('let me think about that for a moment because it is not so easy to say but my name is Maya')
    await wait(1500)
    expect(said).toEqual([[expect.stringMatching(/my name is Maya$/), false]])
  })
  it('says so when it has heard somebody and understood nothing, but only once', async () => {
    await begin(NAME)
    await finished()
    await room.hums(1200)
    await wait(1900)
    expect(room.spoken.at(-1)!.text).toBe('Sorry, I did not get that. What is your name?')
    await finished()
    await room.hums(1200)
    await wait(4000)
    expect(room.spoken).toHaveLength(2)
    expect(said).toEqual([])
    talk.says(HOTEL, true)
    await finished()
    // A cough is no sentence.
    await room.hums(300)
    await wait(4000)
    expect(room.spoken).toHaveLength(3)
    await room.hums(900)
    await wait(2500)
    expect(room.spoken.at(-1)!.text).toBe('Sorry, I did not get that. What is your hotel called?')
  })
  it('does not leave their words standing while it speaks again', async () => {
    await begin(NAME)
    await finished()
    await room.says('wait a moment')
    await wait(1300)
    await room.says('okay go on')
    await wait(1300)
    expect([room.spoken.length, state().words]).toEqual([2, ''])
  })
  it('says that it is still looking, and does not cut that off with the answer', async () => {
    await begin(NAME)
    await finished()
    await room.says('is it expensive')
    await wait(1500)
    expect(state().turn).toBe('thinks')
    talk.aside('Let me think.')
    await wait(400)
    talk.says({ ...NAME, text: 'It is not. What is your name?' }, true)
    expect(room.spoken.map(s => s.text)).toEqual([NAME.text, 'Let me think.'])
    await wait(1500)
    expect(room.spoken.map(s => [s.text, s.cut])).toEqual([[NAME.text, undefined], ['Let me think.', undefined], ['It is not. What is your name?', undefined]])
  })
  it('begins with the question when the line is opened by hand, and does not talk into itself', async () => {
    talk = make()
    talk.says(NAME, true)
    await finished()
    await talk.open()
    talk.greet(false)
    expect(room.spoken.map(s => s.text)).toEqual([NAME.text, NAME.question])
    talk.greet(false)
    expect(room.spoken).toHaveLength(2)
    talk.close()
    talk.hush()
    await talk.open()
    talk.greet(true)
    expect(room.spoken.at(-1)!.text).toBe(NAME.text)
  })
  it('does not open by itself any more when somebody has left meanwhile', async () => {
    let may = (_: { state: string }) => {}
    vi.stubGlobal('navigator', { language: 'en-US', permissions: { query: () => new Promise(done => (may = done)) } })
    localStorage.setItem('guest-ai talks', 'yes')
    talk = make()
    const opened = talk.again()
    talk.close()
    may({ state: 'granted' })
    expect([await opened, room.asked]).toEqual([false, 0])
  })
  it('asks once more after a long silence, and later it does not listen any longer', async () => {
    await begin(NAME)
    await finished()
    await wait(12_500)
    expect(room.spoken.at(-1)!.text).toBe('I am still here. What is your name?')
    await finished()
    await wait(49_000)
    expect(room.spoken).toHaveLength(2)
    expect(state().line).toBe('on')
    await wait(2000)
    expect([state().line, state().error, room.closed]).toEqual(['rests', '', 1])
    expect(room.ears.at(-1)!.timer).toBeUndefined()
  })
  it('ends an answer also where it never gets quiet', async () => {
    room.noisy = true
    await begin(NAME)
    await finished()
    await room.says('My name is Maya')
    await wait(3000)
    expect(said).toEqual([['My name is Maya', false]])
  })
  it('keeps every word when the browser stops listening by itself', async () => {
    await begin(NAME)
    await finished()
    await room.says('hello there I am called')
    await wait(520)
    room.ears.at(-1)!.over()
    await room.says('Maya Lind')
    await wait(1500)
    expect(said).toEqual([['hello there I am called Maya Lind', false]])
  })
})

describe('what somebody can say to it', () => {
  it('says it again', async () => {
    await begin(NAME)
    await finished()
    await room.says('sorry can you repeat that')
    await wait(1200)
    expect(room.spoken.map(s => s.text)).toEqual([NAME.text, NAME.text])
  })
  it('leaves out the rest and asks', async () => {
    await begin(HOTEL)
    await wait(2500)
    await room.says('skip')
    await wait(1300)
    expect(room.spoken.at(-1)!.text).toBe(HOTEL.question)
    await finished()
    // Now the question itself is skipped.
    await room.says('skip')
    await wait(1300)
    expect([said, wishes]).toEqual([[], ['on']])
  })
  it('goes on after "wait" where there is no question, as soon as somebody says so', async () => {
    await begin({ text: 'Every window is a room.', question: '', nods: false, whole: () => false })
    await finished()
    await room.says('wait a moment')
    await wait(1200)
    await wait(30_000)
    // Nothing was asked, so nobody is reminded of anything.
    expect([room.spoken.length, wishes]).toEqual([1, ['wait']])
    await room.says('okay go on')
    await wait(1300)
    expect([room.spoken.length, wishes]).toEqual([1, ['wait', 'on']])
  })
  it('goes back, skips everything, and closes the microphone', async () => {
    await begin(NAME)
    await finished()
    await room.says('go back')
    await wait(1200)
    talk.says(NAME, true)
    await finished()
    await room.says('skip everything')
    await wait(1200)
    expect(wishes).toEqual(['back', 'all'])
    talk.says(NAME, true)
    await finished()
    await room.says('stop listening')
    await wait(1200)
    expect([state().line, room.closed, said]).toEqual(['off', 1, []])
    expect(await talk.again()).toBe(false)
  })
})

describe('typing', () => {
  it('is silent at once, does not count what is heard meanwhile, and goes on afterwards', async () => {
    await begin(NAME)
    await wait(900)
    talk.types(true)
    expect(room.spoken[0]!.cut).toBeDefined()
    await room.says('no I will type it')
    await wait(2500)
    expect([said, state().words]).toEqual([[], ''])
    talk.answered()
    talk.says(HOTEL, true)
    await finished()
    await room.says('Sea View Hotel')
    await wait(1200)
    expect(said).toEqual([['Sea View Hotel', false]])
  })
})

describe('when something is not as it should be', () => {
  it('listens after it has spoken where the browser cannot do both', async () => {
    await begin(NAME, false)
    await wait(10)
    expect(room.ears.filter(e => e.timer)).toHaveLength(0)
    await finished()
    await wait(100)
    expect(room.ears.filter(e => e.timer)).toHaveLength(1)
    expect(room.ears.at(-1)!.track).toBeUndefined()
    await room.says('My name is Maya')
    await wait(2000)
    expect(said).toEqual([['My name is Maya', false]])
  })
  it('says why, once, when the browser does not let it', async () => {
    await begin(NAME, false)
    await finished()
    await wait(100)
    room.ears.at(-1)!.fail('not-allowed')
    expect(state().line).toBe('rests')
    talk = make(false)
    room.lag = 1e9
    const h: string[] = []
    const one = new Hearing({ words() {}, lost: why => h.push(why) }, () => new Fake(room))
    one.open(null)
    room.ears.at(-1)!.fail('not-allowed')
    expect(h).toEqual([expect.stringMatching(/^The microphone is blocked/)])
  })
  it('gives up when nobody turns the speech into words', async () => {
    await begin(NAME)
    await finished()
    for (let i = 0; i < 8 && state().line === 'on'; i++) {
      room.ears.at(-1)!.fail('network')
      await wait(1200)
    }
    expect(state()).toMatchObject({ line: 'off', error: expect.stringMatching(/Chrome and Edge/) })
  })
  it('takes another English when the browser does not know this one', async () => {
    const h = new Hearing({ words() {}, lost: () => {} }, () => new Fake(room))
    h.open(null)
    room.ears.at(-1)!.fail('language-not-supported')
    await wait(600)
    expect(room.ears.at(-1)!.lang).toBe('en-US')
    h.close()
  })
  it('does not listen while nobody looks, and comes back by itself', async () => {
    const page = Object.assign(new EventTarget(), { hidden: false })
    vi.stubGlobal('document', page)
    await begin(HOTEL)
    await wait(2000)
    page.hidden = true
    page.dispatchEvent(new Event('visibilitychange'))
    expect([state().line, room.closed]).toEqual(['off', 1])
    expect(room.spoken[0]!.cut).toBeDefined()
    page.hidden = false
    page.dispatchEvent(new Event('visibilitychange'))
    await wait(100)
    expect([state().line, room.spoken.at(-1)!.text]).toEqual(['on', HOTEL.question])
  })
  it('opens by itself only where somebody has talked before and nothing has to be asked', async () => {
    let may = 'prompt'
    vi.stubGlobal('navigator', { language: 'en-US', permissions: { query: () => Promise.resolve({ state: may }) } })
    talk = make()
    expect(await talk.again()).toBe(false)
    await talk.open()
    talk.close()
    expect(await talk.again()).toBe(false)
    may = 'granted'
    expect(await talk.again()).toBe(true)
    talk.close('for good')
    expect(await talk.again()).toBe(false)
  })
})

describe('its own voice', () => {
  const at = (text: string, from: number, each = 350) => tokens(text).map((t, i) => ({ ...t, at: from + i * each }))
  it('is told from a person by the words and by the moment', () => {
    const own = at('Now we get started with Guest AI', 1000)
    const [text] = [(heard: ReturnType<typeof at>) => heard.slice(ownWords(heard, own).first).map(w => w.raw).join(' ')]
    expect(text(at('now we get started with', 1600))).toBe('')
    expect(text(at('now we got started wait a moment', 1600))).toBe('wait a moment')
    expect(text(at('hold on', 1600))).toBe('hold on')
    // Long after it was said it is somebody else who says it.
    expect(text(at('get started', 9000))).toBe('get started')
  })
  it('gives the last word to a person when it is quiet', () => {
    const own = at('Do you run it with Cloudbeds', 1000)
    const over = 3400
    const one = at('Cloudbeds', 3900)
    expect(theirs(one, own, over, false)).toBe(1)
    expect(theirs(at('Cloudbeds', 4600), own, over, true)).toBe(0)
    expect(theirs(at('with cloudbeds yes with Cloudbeds', 3300), own, over, true)).toBe(2)
  })
  it('knows which words sound alike', () => {
    expect([alike('guest', 'guests') > 0.7, alike('star', 'started', true) > 0.7, alike('cat', 'dog'), alike('no', 'now')]).toEqual([true, true, 0, 0])
  })
})

describe('whose turn it is', () => {
  it('knows a nod', () => {
    for (const t of ['okay', 'mm-hm', 'yeah yeah', 'uh huh', 'I see', 'oh nice', 'got it']) expect([t, isNod(t)]).toEqual([t, true])
    for (const t of ['no', 'yes we use Cloudbeds', 'okay wait', 'Maya', 'right side']) expect([t, isNod(t)]).toEqual([t, false])
  })
  it('knows who wants to interrupt', () => {
    const plain = { echoes: false, answers: false }
    expect(['wait', 'no no', 'can you', 'Maya Lind', 'okay', 'uh'].map(t => meant(t, plain))).toEqual(['speech', 'speech', 'speech', 'speech', 'nothing', 'maybe'])
    expect(['wait', 'CPU', 'my hotel', 'okay', 'stop it'].map(t => meant(t, { echoes: true, answers: true }))).toEqual(['speech', 'maybe', 'maybe', 'speech', 'speech'])
    expect(['wait', 'Maya'].map(t => meant(t, { echoes: null, answers: false }))).toEqual(['speech', 'maybe'])
  })
  it('knows when a sentence is not finished', () => {
    const open = pauseFor('my name is', true)
    for (const t of ['it is called', 'we use', 'Maya and', 'um', 'the', 'I think']) expect([t, pauseFor(t, true)]).toEqual([t, open])
    expect(pauseFor('Maya', true)).toBeLessThan(pauseFor('something else', false))
    expect(pauseFor('something else', false)).toBeLessThan(open)
  })
  it('understands what is meant for the conversation, and nothing else', () => {
    const is = { wait: ['wait', 'stop', 'hold on a second', 'one moment please', 'okay stop talking', 'just a minute'], again: ['say that again', 'sorry?', 'what did you say', 'can you repeat that please', 'I did not hear you', 'pardon'], back: ['go back', 'back please', 'undo that'], type: ['stop listening', 'turn off the microphone', "I'd rather type"], all: ['skip everything', 'skip all of this', 'skip the intro'], on: ['next', 'skip', 'go on', 'skip it please', "I'm back"] }
    for (const [wish, all] of Object.entries(is)) for (const t of all) expect([t, wishIn(t)]).toEqual([t, wish])
    for (const t of ['stop the sales tax', 'Back Bay Inn', 'what can you do', 'we have to wait for guests', 'Next Hotel', 'I type everything into Excel', 'the back office', 'no', 'yes']) expect([t, wishIn(t)]).toEqual([t, null])
  })
  it('knows the second half of an answer', () => {
    expect(['Lind', 'and Sons', 'Hotel and Spa'].map(goesOn)).toEqual([true, true, true])
    expect(['yes', 'what is that', 'we use Opera', 'stop', 'okay'].map(goesOn)).toEqual([false, false, false, false, false])
  })
})

describe('the microphone', () => {
  it('tells a voice from the noise of a room', () => {
    const m = new Meter(0)
    let t = 0
    const hears = (strength: number, ms: number) => {
      for (const end = t + ms; t < end; t += 40) m.hears(strength * (0.8 + 0.4 * ((t / 40) % 2)), t)
    }
    hears(0.004, 2000)
    expect(m.quiet(t)).toBeGreaterThan(1500)
    hears(0.09, 1200)
    expect([m.quiet(t) < 100, m.loud > 0.3]).toEqual([true, true])
    hears(0.004, 800)
    expect(m.quiet(t)).toBeGreaterThan(700)
    // Somebody speaks for a long time without a break, and is still heard.
    hears(0.09, 20_000)
    expect(m.quiet(t)).toBeLessThan(100)
  })
  it('expects the English of the place', () => {
    expect([languageFor('en-US', 'Asia/Kolkata'), languageFor('en-GB', 'America/Detroit'), languageFor('de-DE', 'Europe/London'), languageFor('en-US', 'America/Detroit'), languageFor('en', 'Australia/Perth')]).toEqual(['en-IN', 'en-GB', 'en-GB', 'en-US', 'en-AU'])
  })
})
