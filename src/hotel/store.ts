// What this browser knows about the hotel. A click shows at once, the server confirms it a moment later, and what others do arrives by itself.
//
//   base    what the server has saved, version by version
//   orders  what was done here and is not in the base yet, in order
//   look    the base with the orders on top. This is what screens show.
import { createStore } from 'zustand/vanilla'
import { aboutOf, entriesOf, FEW, inTheWay } from '@/core/entries'
import { eraser } from '@/core/erase'
import { fits } from '@/core/fits'
import type { Step } from '@/core/jobs'
import { traceIn } from '@/core/jobs/forget'
import { Look, momentAt } from '@/core/look'
import { unpack } from '@/core/pack'
import { run, sentences, undo, type Outcome, type Past } from '@/core/run'
import { HotelState } from '@/core/state'
import type { Blocked, Change, Entry, Guest, Id, Role, Saved } from '@/core/types'
import { count, searchKey } from '@/core/words'
import { connectLive, type LiveOptions, type LiveStatus } from './live-client'

export interface Me {
  id: Id
  name: string
  role: Role
  hotelId: Id
  demo: boolean
  email: string
}
/** Everything a browser needs to begin, or to begin again. */
export interface Start {
  me: Me
  version: number
  /** From pack(). */
  data: string
  now: number
  /** The newest things in the record, newest first. */
  entries: Entry[]
  /** Whether Claude may be asked, see ask.ts. */
  claude: boolean
  /** The server cannot call: ask it. */
  asks?: boolean
}
/** What the server says to an order. ask: the hotel changed in the meantime, and this is what would happen now. */
export type Answer = { ok: true; saved: Saved[] } | { ok: false; error: string; ask?: string[]; newer?: Entry }
/** late: it was on the screen already, and the server said no a moment later. old: it waited so long that nobody should do it without asking again. newer: this has to be taken back first. */
export type Result = { ok: true; entries: Entry[] } | { ok: false; error: string; ask?: string[]; late?: true; old?: true; newer?: Entry }
type No = Extract<Result, { ok: false }>

/** What this person did last, or something that could not be saved. It stands above the box until the next change, or until they have decided. */
export interface Last {
  seed: Id
  /** One sentence for each thing, in the past. */
  lines: readonly string[]
  /** saving: it shows, but the server has not confirmed it. refused: it was not saved, and the screen has gone back to the truth. */
  state: 'saving' | 'saved' | 'refused'
  error: string
  /** The hotel changed in the meantime, and this is what would happen now. */
  ask?: readonly string[]
  /** It was said a while ago, and nothing has happened since. error says when, and ask what it would do now. */
  old?: true
  /** Who said it, when this page belonged to somebody else then. */
  by?: string
  /** What another press can do about it: take it back, or do it once more. */
  next: 'undo' | 'again' | null
  /** The entry that this took back. */
  undoes: Id | null
  jobs: readonly string[]
  steps: readonly Step[]
  how: How
  at: number
}

export interface HotelNow {
  look: Look
  /** The record, newest first. What waits to be saved stands on top. */
  entries: readonly Entry[]
  status: LiveStatus
  /** Things that show here but are not saved yet. */
  waiting: number
  /** Saving takes longer than it should. */
  stuck: boolean
  last: Last | null
}

/** The network, so that tests can put a bad one in its place. */
export interface Io {
  /** Asks the server. With a body it is a POST. Throws Away or Failed. */
  ask(path: string, body?: unknown): Promise<unknown>
  live(o: LiveOptions): { close(): void }
  /** Nobody is signed in here any more, or somebody else. */
  leave(why: 'signed-out' | 'changed'): void
  /** Something for the next page in this tab. */
  kept?: { read(): string | null; write(text: string | null): void }
  now(): number
  wait(ms: number): Promise<void>
}
/** The server cannot be reached. */
export class Away extends Error {}
/** The server answered, but not with an answer. */
export class Failed extends Error {
  constructor(readonly status: number) {
    super(`The server answered ${status}`)
  }
}

/** Everything about the demo hotel says so in its address, because it has a session of its own. */
export const addressIn = (demo: boolean, path: string) => (demo ? `${path}${path.includes('?') ? '&' : '?'}demo` : path)

/** Whom the page was made for. The server says no when somebody else is signed in by then, or the same person to another hotel of theirs. */
export const madeFor = (me: Pick<Me, 'id' | 'hotelId'>) => ({ 'x-staff': me.id, 'x-hotel': me.hotelId })

export const browser = (demo: boolean, me?: Me): Io => {
  const rest = `guest-ai not saved${demo ? ' demo' : ''}`
  return {
    async ask(path, body) {
      const how = body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }
      const headers = { ...(me && madeFor(me)), ...(body !== undefined && { 'Content-Type': 'application/json' }) }
      const r = await fetch(addressIn(demo, path), { ...how, headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) }).catch(() => {
        throw new Away()
      })
      if (!r.ok) throw new Failed(r.status)
      return r.json().catch(() => {
        throw new Away()
      })
    },
    live: o => connectLive({ ...o, url: addressIn(demo, '/api/live') }),
    // A page load, not a link: nothing of what was on the screen may stay.
    leave: why => (why === 'changed' ? location.reload() : location.replace(new URL(demo ? '/demo' : '/sign-in?ended=1', location.href))),
    // Some browsers allow nobody to keep anything. Then the next page simply does not know.
    kept: {
      read() {
        try {
          return sessionStorage.getItem(rest)
        } catch {
          return null
        }
      },
      write(text) {
        try {
          if (text === null) sessionStorage.removeItem(rest)
          else sessionStorage.setItem(rest, text)
        } catch {}
      },
    },
    now: () => Date.now(),
    wait: ms =>
      new Promise(done => {
        const go = () => {
          clearTimeout(t)
          window.removeEventListener('online', go)
          done()
        }
        const t = setTimeout(go, ms)
        window.addEventListener('online', go)
      }),
  }
}

interface Order {
  seed: Id
  /** What is told about it. */
  is: Last
  path: string
  body: unknown
  again(h: HotelState): Outcome
  /** How it will stand in the record. */
  entries: readonly Entry[]
  /** The hotel in which it was said, and what it changes there. */
  saw: HotelState
  changes: readonly Change[]
  tells: boolean
  answered: boolean
  /** The version that contains it, once the server has said so. */
  version: number
  /** It was taken back before it was saved, so it is not sent any more. */
  off?: true
  done(r: Result): void
}
/** Nobody can take back a message that was sent. This one was not yet. */
const canStop = (o: Order) => !o.answered && o.entries.some(e => e.undo === 'final')

export interface How {
  via?: 'hand' | 'ai'
  /** What the person said to Guest AI. */
  asked?: string
  /** The person was asked and said yes. */
  yes?: boolean
  /** What the person agreed to, when the hotel had changed in between. */
  expect?: string[]
  /** Whoever asks for this tells the person themself if it could not be saved. */
  tells?: boolean
}

/** What a page takes along for the next one in the same tab, because nobody else knows it. Each person who has used the tab has one. */
interface Rest {
  hotel: Id
  staff: Id
  name: string
  items: Last[]
  /** Who can be meant in them. If their personal details are removed in between, the next page would not know the name any more. */
  people: Known[]
}
type Known = Pick<Guest, 'id' | 'name'>

const TOO_MUCH = 'That is too much at once. Do it in smaller parts.'
const UNSURE = 'That could not be saved. Look whether it is there before you do it again.'
const OUT_OF_DATE = 'This page may be out of date. Load it again, then do it once more.'
const LEAVING = 'This page is loading again. Do it once more in a moment.'

/** So many steps the server takes at once. */
const MOST = 2000
/** After loading the page again, a change younger than this can still be taken back from the line above the box. */
const RECENT = 600_000
/** A clock that is wrong by less than this is right enough. */
const DRIFT = 4000
/** What waited longer than this is only sent after a fresh look at the hotel. */
const SOON = 5000
/** What was said longer ago than this is not done without asking again. */
const LONG = 600_000
/** Bookings and conversations from long ago that a fresh copy brings along. */
const OLD = 50
const KEPT = 200

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('')
/** The record in its order. What was taken back says so. */
const tidy = (entries: readonly Entry[], undone: ReadonlySet<Id | null>) =>
  entries.map(e => (e.undo === 'yes' && undone.has(e.id) ? { ...e, undo: 'undone' as const } : e)).sort((a, b) => b.version - a.version || (a.id < b.id ? -1 : 1))
const no = (error: string): Promise<Result> => Promise.resolve({ ok: false, error })
const hidden = () => typeof document !== 'undefined' && document.hidden
const ago = (ms: number) => {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'a moment ago'
  return `${minutes < 60 ? count(minutes, 'minute') : minutes < 2880 ? count(Math.floor(minutes / 60), 'hour') : count(Math.floor(minutes / 1440), 'day')} ago`
}
/** What is sent, as the server reads it. Half letters go, such as one half of a picture, and then both work with the same words. */
const whole = <T>(v: T): T => JSON.parse(JSON.stringify(v), (_, x: unknown) => (typeof x === 'string' ? x.replace(/[\0\p{Surrogate}]/gu, '') : x)) as T

const has = (h: HotelState, id: Id) => !!(h.get('bookings', id) ?? h.get('threads', id))
const oldIn = (rows: readonly Change[]) => rows.filter(c => c.t === 'bookings' || c.t === 'threads').map(c => c.id)
/** A hotel with one more saved step in it. null: something is missing there. */
function plus(h: HotelState, s: Saved): HotelState | null {
  const more = (s.more ?? []).filter(c => !h.get(c.t, c.id))
  const ready = more.length ? h.with(more) : h
  return fits(ready, s.changes) ? ready.with(s.changes, s.version) : null
}
const PEOPLE = ['guests', 'threads'] as const
/** Everything that is said in something. */
const textOf = (x: unknown) => JSON.stringify(x).replace(/\\[nrt]/g, ' ')
const wordsOf = (text: string) => searchKey(text).match(/[\p{L}\p{M}]+/gu) ?? []
/** Somebody's personal details were removed between these two. Then this says whether something is about them, by the same rules as on the server. sure: not when it can mean somebody else. known: who it can be, when nobody was there to see it. */
export function removed(was: HotelState, is: HotelState, known: readonly Known[] = PEOPLE.flatMap(t => (was.all(t) === is.all(t) ? [] : [...was.all(t)].filter(p => !p.forgotten)))): ((x: unknown, sure?: boolean) => boolean) | null {
  const gone = known.filter(p => PEOPLE.some(t => is.get(t, p.id)?.forgotten))
  if (!gone.length) return null
  const ids = new Set(gone.flatMap(p => [p.id, ...was.by('bookings', 'guest', p.id).map(b => b.id)]))
  const them = eraser(traceIn(was, gone.map(p => ({ email: '', phone: '', ...p })), ids), '')
  return (x, sure = false) => {
    const text = textOf(x)
    if ([...ids].some(id => text.includes(`"${id}"`))) return true
    // With the booking or the conversation of somebody else in it, it is about them. "Yara" is Yara Park then, and not Yara Hartley.
    const others = /"(?:booking|thread|guest)":"/.test(text)
    return (sure || others ? them.other : them.own)(text) !== text
  }
}
/** What some changes are about, as it stands in a hotel: the rooms, bookings and people, what was written to the same guest, and of everything else, such as an address or a price, only what the changes set. */
function sight(h: HotelState, changes: readonly Change[]): string {
  const ids = new Set<Id | null | undefined>()
  const rows: (object | undefined)[] = []
  for (const { t, id, was, now } of changes) {
    const row = t === 'hotel' ? h.hotel : h.get(t, id)
    rows.push(row && Object.fromEntries(Object.entries(row).filter(([k]) => JSON.stringify(was?.[k as never]) !== JSON.stringify(now?.[k as never]))))
    if (t === 'hotel') continue
    ids.add(id)
    for (const x of [was, now] as { roomId?: Id; bookingId?: Id | null }[]) ids.add(x?.roomId).add(x?.bookingId)
    if (t === 'threads') for (const x of [id, ...h.by('threads', 'guest', (now ?? was)!.guestId).map(x => x.id)]) rows.push(...h.by('messages', 'thread', x))
  }
  rows.push(...[...ids].flatMap(id => [h.get('rooms', id), h.get('bookings', id), h.get('staff', id), ...h.by('stays', 'room', id), ...h.by('stays', 'booking', id), ...h.by('lines', 'booking', id)]))
  // What the server fills in by itself can differ a little: the exact moment, a number, a place in a list.
  const word = ([k, v]: [string, unknown]) => (v == null || k === 'ref' || k === 'nextRef' || k === 'cleanOrder' ? [] : /^at$|At$|Since$/.test(k) ? k : `${k} ${JSON.stringify(v)}`)
  return rows.map(r => Object.entries(r ?? {}).flatMap(word).sort().join()).join('\n')
}

/** A store that goes on when one of its listeners fails. Otherwise an error anywhere on the screen would stop something else, such as saving. */
export function steady<T>(first: () => T) {
  const store = createStore<T>(first)
  const { subscribe } = store
  store.subscribe = tell =>
    subscribe((now, was) => {
      try {
        tell(now, was)
      } catch (e) {
        console.error('Something on the screen failed.', e)
      }
    })
  return store
}

export class HotelStore {
  me: Me
  readonly claude: boolean
  readonly state
  private base: HotelState
  private orders: Order[] = []
  private entries: Entry[]
  private status: LiveStatus = 'connecting'
  private stuck = false
  /** Bookings and conversations from long ago, the newest last. A fresh copy has to contain them again. true: somebody looked at it. */
  private older = new Map<Id, boolean>()
  /** What each entry changed, as far as this browser knows, so that undo shows at once too. */
  private changed = new Map<Id, Past>()
  /** What was done here, so that it can be done once more after it was taken back. */
  private did = new Map<Id, Last>()
  private last: Last | null = null
  /** What could not be saved. It is told one after the other, and each waits until the person has decided. */
  private refused: Last[] = []
  private ahead = 0
  /** What the last sign of life said about the clock. */
  private heard = NaN
  private opened = false
  private holders = 0
  private sleep = () => {}
  /** This page belongs to somebody who is not signed in here any more. */
  private gone = false
  /** What others have left in this tab, and this person must not see. */
  private others: Rest[] = []
  private sending = false
  private loading: Promise<void> | null = null
  private following: Promise<void> | null = null
  /** What was saved while a fresh copy is on its way. */
  private since: Saved[] | null = null
  private copied = 0
  /** So many fresh copies in a row did not come. */
  private misses = 0
  private behind = false
  private renewing = false
  private tickAt: ReturnType<typeof setTimeout> | undefined
  private gapAt: ReturnType<typeof setTimeout> | undefined
  private looked = 0

  constructor(
    private readonly start: Start,
    private readonly io: Io = browser(start.me.demo, start.me),
  ) {
    this.me = start.me
    this.claude = start.claude
    this.base = HotelState.from(unpack(start.data), start.version)
    this.entries = [...start.entries]
    const mine = start.entries.find(e => e.by === start.me.name)
    if (mine?.undo === 'yes' && start.now - mine.at < RECENT) this.last = { seed: mine.id, lines: mine.lines, state: 'saved', error: '', next: 'undo', undoes: null, jobs: mine.jobs, steps: [], how: {}, at: mine.at }
    this.state = steady<HotelNow>(() => this.picture())
  }

  // ---- time
  /** The first picture is made with the server's time, so that it is the same there and here. */
  now = () => (this.opened ? this.io.now() + this.ahead : this.start.now)
  private setClock(off: number) {
    const ahead = Math.abs(off) < DRIFT ? 0 : off
    const far = Math.abs(ahead - this.ahead) >= DRIFT
    this.ahead = ahead
    if (far && this.holders) this.tick()
  }
  /** The server's time, with a sign of life. It can have waited on its way, for example while a laptop was closed. So a clock that is behind is put right at once, and one that is ahead only when two in a row say so. */
  private hear(server: number) {
    const off = server - this.io.now()
    const before = this.heard
    this.heard = off
    if (off - this.ahead > DRIFT || (this.ahead - off > DRIFT && Math.abs(off - before) < DRIFT)) this.setClock(off)
  }
  private tick = () => {
    clearTimeout(this.tickAt)
    const { hotel } = this.base
    const now = this.now()
    this.tickAt = setTimeout(this.tick, 60_000 - ((((now + hotel.clockShift) % 60_000) + 60_000) % 60_000) + 20)
    this.show()
    // It is a new day at the hotel, and the server starts it when anybody asks. And without the line nobody says what has changed.
    if ((this.look.today > hotel.openDay || this.status === 'away') && !hidden() && Math.abs(now - this.looked) > 50_000) {
      this.looked = now
      void this.refresh().catch(() => {})
    }
  }

  // ---- opening and closing
  /** Several parts of a page can hold it open. It stops with the last one. */
  open(): () => void {
    if (!this.holders++) this.wake()
    let over = false
    return () => {
      if (over) return
      over = true
      if (!--this.holders) this.sleep()
    }
  }
  private wake() {
    if (!this.opened) {
      this.opened = true
      this.setClock(this.start.now - this.io.now())
      this.pickUp()
    }
    const line = this.io.live({
      hotel: this.me.hotelId,
      who: `${this.me.id} ${this.me.role}`,
      asks: this.start.asks,
      version: () => this.base.version,
      change: e => this.apply(e.body as Saved),
      refresh: () => this.refresh(),
      time: now => this.hear(now),
      status: s => {
        this.status = s
        this.show()
        // A copy did not come while nobody could be reached.
        if (s === 'live' && this.misses) void this.renew()
      },
      signedOut: () => this.leave('signed-out'),
      changed: () => this.leave('changed'),
    })
    // A phone throws away a page that nobody looks at, without a word.
    const seen = () => (hidden() ? this.leaveBehind() : this.tick())
    const stay = (e: BeforeUnloadEvent) => !this.gone && this.orders.some(o => !o.answered) && e.preventDefault()
    const leaving = () => this.leaveBehind()
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', seen)
      window.addEventListener('beforeunload', stay)
      window.addEventListener('pagehide', leaving)
    }
    this.sleep = () => {
      line.close()
      clearTimeout(this.tickAt)
      clearTimeout(this.gapAt)
      this.gapAt = undefined
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', seen)
        window.removeEventListener('beforeunload', stay)
        window.removeEventListener('pagehide', leaving)
      }
    }
    this.tick()
    if (this.behind) void this.renew()
  }
  private leave(why: 'signed-out' | 'changed') {
    if (this.gone) return
    this.gone = true
    this.leaveBehind()
    this.io.leave(why)
  }
  /** What is not saved goes along to the next page in this tab. */
  private leaveBehind() {
    const items = [...this.refused, ...this.orders.filter(o => !o.answered).map(o => o.is)]
    const rests = [...this.others]
    if (items.length) {
      // Compared without blanks, so that "the Zorrows" counts too. This finds too many people, and removed() looks closely.
      const said = wordsOf(textOf(items)).join('')
      const meant = (words: string[]) => [words.join(''), ...words.filter(w => w.length > 2)].some(w => said.includes(w))
      const people = PEOPLE.flatMap(t => [...this.base.all(t)].filter(p => !p.forgotten && meant(wordsOf(p.name))).map(({ id, name }) => ({ id, name })))
      rests.push({ hotel: this.me.hotelId, staff: this.me.id, name: this.me.name, items, people })
    }
    this.io.kept?.write(rests.length ? JSON.stringify(rests) : null)
  }
  /** What the pages before this one could not save. Nobody does it by themselves now, the person is asked. It stays in the tab until this page leaves, because this one can be thrown away too. */
  private pickUp() {
    try {
      const rests = JSON.parse(this.io.kept?.read() ?? '[]') as Rest[]
      // Housekeeping reads nothing about guests.
      const mine = (r: Rest) => r.hotel === this.me.hotelId && (r.staff === this.me.id || this.me.role !== 'cleaner')
      this.others = rests.filter(r => !mine(r))
      const here = new Set(this.entries.map(e => e.id))
      this.refused = rests.filter(mine).flatMap(({ staff, name, items, people }) => {
        const about = removed(this.base, this.base, people)
        const left = items.filter(l => !here.has(l.seed) && !about?.(l, true))
        // Something that was taken back before it was saved needs nobody any more.
        const over = new Set(left.flatMap(l => (left.some(x => x.seed === l.undoes) ? [l.seed, l.undoes] : [])))
        return left.filter(l => !over.has(l.seed)).map((l): Last => ({ ...l, state: 'refused', next: null, old: true, ...(staff !== this.me.id && !l.by && { by: name }) }))
      })
    } catch {}
  }

  // ---- the picture
  /** end: only with the orders before this one. */
  private view(end?: Order): HotelState {
    let h = this.base
    for (const o of this.orders) {
      if (o === end) break
      if (o.off && !o.answered) continue
      const r = o.again(h)
      if (r.ok) h = r.state
    }
    return h
  }
  /** What waits to be saved is the newest thing that was done here. Until then all of it can be taken back, also a message. */
  private record(): readonly Entry[] {
    if (!this.orders.length) return this.entries
    const whole = (o: Order): readonly Entry[] => (canStop(o) ? [{ ...o.entries[0]!, lines: [...o.is.lines], jobs: [...o.is.jobs], undo: 'yes' }] : o.entries)
    const mine = this.orders.flatMap((o, i) => whole(o).map(e => ({ ...e, version: this.base.version + 1 + i })))
    return tidy([...mine, ...this.entries], new Set(this.orders.map(o => o.is.undoes)))
  }
  private picture = (): HotelNow => {
    const h = this.view()
    const waiting = this.orders.filter(o => !o.answered).length
    const [first] = this.refused
    return {
      look: Look.at(h, this.now()),
      entries: this.record(),
      // When no fresh copy comes, nobody knows what is missing here.
      status: this.status === 'live' && this.misses > 2 ? 'away' : this.status,
      waiting,
      stuck: this.stuck && waiting > 0,
      last: first?.old ? this.asOld(first, h) : (first ?? this.last),
    }
  }
  private show() {
    this.state.setState(this.picture(), true)
  }
  get look() {
    return this.state.getState().look
  }

  // ---- doing something
  /** What would happen. Nothing changes. */
  preview(steps: readonly Step[], via: How['via'] = 'hand'): Outcome {
    if (steps.length > MOST) return { ok: false, error: TOO_MUCH, at: 0 }
    return run(this.look.h, whole(steps), { now: this.now(), by: this.me, seed: 'preview', via })
  }
  /** Shows it now and saves it. The answer comes when the server has it. */
  do(steps: readonly Step[], how: How = {}): Promise<Result> {
    return this.act(newId(), steps, how)
  }
  private act(seed: Id, given: readonly Step[], { via = 'hand', asked: said = '', yes, expect, tells = false }: How): Promise<Result> {
    if (given.length > MOST) return no(TOO_MUCH)
    const steps = whole(given)
    const asked = whole(said)
    const at = this.now()
    const again = (h: HotelState) => run(h, steps, { now: at, by: this.me, seed, via })
    const first = again(this.look.h)
    if (!first.ok) return no(first.error)
    // As the server writes it down: one entry for everything that can be taken back together, and one for each thing that cannot.
    const soft = first.done.filter(d => !d.final)
    const entries = entriesOf(first.done, seed).map(({ changes, ...e }): Entry => ({ ...e, version: 0, at, by: this.me.name, byId: this.me.id, via, asked, about: aboutOf(changes, first.state).slice(0, FEW) }))
    if (soft.length) this.changed.set(seed, { changes: soft.flatMap(d => d.changes), jobs: soft.map(d => d.job), at })
    const is: Last = { seed, lines: first.done.map(d => d.past), state: 'saving', error: '', next: soft.length ? 'undo' : null, undoes: null, jobs: first.done.map(d => d.job), steps, how: { via, ...(asked && { asked }) }, at }
    return this.order({ is, path: '/api/act', body: { seed, expect: expect ?? sentences(first.done), via, ...(asked && { asked }), yes, steps }, again, entries, changes: first.changes, tells })
  }
  /** known: the entry itself, when a page has read it further down in the record. */
  undo(entry: Id, { tells = false, known }: Pick<How, 'tells'> & { known?: Entry } = {}): Promise<Result> {
    return this.takeBack(newId(), entry, tells, known)
  }
  /** Something that nobody could take back once it is sent, such as a message, still waits here. */
  unsent = (entry: Id | undefined): boolean => this.orders.some(o => o.seed === entry && !o.off && canStop(o))
  private takeBack(seed: Id, entry: Id, tells = false, known?: Entry): Promise<Result> {
    const ctx = { now: this.now(), by: this.me, seed }
    const again = (h: HotelState): Outcome => {
      const past = this.changed.get(entry)
      const o = past && undo(h, past, ctx)
      // Without the changes it still works. It only shows a moment later. And the server knows better what is in the way.
      return !o || (!o.ok && o.blocked && !this.newerOne(entry, o.blocked)) ? { ok: false, error: '', at: 0 } : o
    }
    const first = again(this.look.h)
    const waits = this.orders.find(o => o.seed === entry && canStop(o))
    if (!waits && !first.ok && first.error) return Promise.resolve({ ok: false, error: first.error, newer: first.blocked && this.newerOne(entry, first.blocked) })
    const did = this.did.get(entry)
    const e = this.record().find(x => x.id === entry) ?? known
    if (waits) waits.off = true
    const lines = (e?.lines ?? did?.lines ?? ['something older']).map(s => `Undone: ${s}`)
    const is: Last = { seed, lines, state: 'saving', error: '', next: did ? 'again' : null, undoes: entry, jobs: e?.jobs ?? did?.jobs ?? [], steps: did?.steps ?? [], how: did?.how ?? {}, at: ctx.now }
    const mine: Entry = { id: seed, version: 0, at: ctx.now, by: this.me.name, byId: this.me.id, via: 'hand', asked: '', lines, jobs: [...is.jobs], undo: 'undo', undoes: entry, about: e?.about }
    return this.order({ is, path: '/api/undo', body: { seed, entry }, again, entries: [mine], changes: first.ok ? first.changes : [], tells })
  }
  /** What has to be taken back before this one, as far as this browser knows. */
  private newerOne(entry: Id, b: Blocked): Entry | undefined {
    const all = this.record()
    const newer = all.slice(0, Math.max(0, all.findIndex(e => e.id === entry))).flatMap(e => (e.undo === 'yes' && this.changed.has(e.id) ? [{ e, changes: this.changed.get(e.id)!.changes }] : []))
    return inTheWay(newer, b)?.e
  }
  /** What was taken back is done once more, with the same steps. */
  again(): Promise<Result> {
    const { last } = this.state.getState()
    return last?.next === 'again' ? this.do(last.steps, { ...last.how, yes: true }) : no('There is nothing to do again.')
  }
  /** Leaves what could not be saved as it is. */
  leaveIt() {
    if (this.refused.length) this.refused = this.refused.slice(1)
    else this.last = null
    this.show()
  }
  /** Tries once more what could not be saved. It keeps its name, so the server never does it twice, and what was built on it still fits. */
  async tryAgain(): Promise<Result> {
    const { last } = this.state.getState()
    if (last?.state !== 'refused') return no('')
    const { seed, undoes, steps, how, ask } = last
    const stays = (error: string, ask?: readonly string[]) => {
      this.refused = this.refused.map(l => (l.seed === seed ? { ...l, error, ask } : l))
      this.show()
    }
    const now = undoes || ask ? null : this.preview(steps, how.via)
    if (now?.ok && now.done.map(d => d.past).join() !== last.lines.join()) {
      // Not what they have read, so they have to read it first.
      stays('Something changed a moment ago.', sentences(now.done))
      return { ok: false, error: '', late: true }
    }
    const r = await (undoes ? this.takeBack(seed, undoes) : this.act(seed, steps, { ...how, yes: true, ...(ask && { expect: [...ask] }) }))
    // It was not even sent, so it is still there. Now it says why.
    if (!r.ok && !r.late) stays(r.error)
    return r
  }
  private order(o: Pick<Order, 'is' | 'path' | 'body' | 'again' | 'entries' | 'changes' | 'tells'>): Promise<Result> {
    if (this.gone) return no(LEAVING)
    const { seed, undoes, steps } = o.is
    // Whoever does the same thing once more has decided.
    this.refused = this.refused.filter(l => l.seed !== seed && (l.undoes !== undoes || JSON.stringify(l.steps) !== JSON.stringify(steps)))
    // Whoever changes an old booking has looked at it.
    for (const c of o.changes) this.keep([(c.now as { bookingId?: Id } | null)?.bookingId ?? c.id].filter(id => this.older.has(id)), true)
    this.last = o.is
    this.did.set(seed, o.is)
    return new Promise(done => {
      this.orders = [...this.orders, { ...o, seed, saw: this.look.h, done, answered: false, version: 0 }]
      this.show()
      void this.send()
    })
  }

  /** One after the other, because the second may need the first. */
  private async send() {
    if (this.sending) return
    this.sending = true
    try {
      for (let o = this.next(); o && !this.gone; o = this.next()) {
        try {
          const a = await this.deliver(o)
          if (a && !o.answered) this.take(o, a)
        } catch (e) {
          console.error('Something could not be saved.', e)
          if (!o.answered) this.refuse(o, { ok: false, error: UNSURE })
        }
        this.stuck = false
        this.show()
        // Nobody says when a page that is not looked at is thrown away.
        if (hidden()) this.leaveBehind()
      }
    } finally {
      this.sending = false
    }
  }
  private next = () => this.orders.find(o => !o.answered)

  /** Sends it until there is an answer. The server does the same order only once, however often it arrives. null: there is no need to any more. */
  private async deliver(o: Order): Promise<Answer | No | null> {
    for (let fails = 0, broken = 0; ; fails++) {
      const waited = this.now() - o.is.at > SOON
      let sent = false
      try {
        // It can be saved although the answer was lost. And while it waited, others have worked on.
        if (o.off || broken || (fails && this.outdated(o)) || (waited && Math.abs(this.io.now() - this.copied) > SOON))
          await this.refresh().catch(e => {
            // When no copy comes at all, something new enough goes without. The server compares what it does with what the person has read.
            if (this.misses < 3 || o.off || this.outdated(o)) throw e
          })
        if (o.answered) return null
        if (o.off) return { ok: false, error: '' }
        if (broken > 5) return { ok: false, error: UNSURE }
        if ((fails || waited) && this.outdated(o)) {
          const { error, ask } = this.asOld(o.is, this.view(o))
          return { ok: false, error, ...(ask && { ask: [...ask] }), old: true }
        }
        sent = true
        return (await this.ask(o.path, o.body)) as Answer
      } catch (e) {
        if (this.gone) return null
        if (sent && e instanceof Failed) {
          // Only a clear no ends it. A server that is starting again or has too much to do is asked once more. But when it answers everything else, it is this order that breaks it.
          if (e.status >= 500) broken += this.misses ? 0 : 1
          else if (e.status !== 408 && e.status !== 429) return { ok: false, error: e.status === 413 ? TOO_MUCH : OUT_OF_DATE }
        } else if (sent && !(e instanceof Away)) throw e
        this.stuck = true
        this.show()
        await this.io.wait(Math.min(10_000, 400 * 2 ** fails) * (0.7 + Math.random() * 0.3))
      }
    }
  }
  /** It waited, and may mean something else now: a long time, a new day, or somebody has worked on the same room or booking. Whoever cleans marks rooms where there is no connection, and those are still clean an hour later. */
  private outdated(o: Order): boolean {
    const { hotel } = this.base
    const now = this.now()
    return (now - o.is.at > LONG && (o.is.how.via === 'ai' || o.is.steps.some(s => s.job !== 'clean'))) || momentAt(hotel, now).today !== momentAt(hotel, o.is.at).today || sight(o.saw, o.changes) !== sight(this.view(o), o.changes)
  }
  /** What somebody said a while ago, and what it would do now. */
  private asOld(is: Last, h: HotelState): Last {
    const error = `${is.by ?? 'You'} said this ${ago(this.now() - is.at)}.`
    if (is.undoes) return { ...is, error, ask: is.lines.map(s => s.replace(/^Undone: /, 'Take back: ')) }
    const o = run(h, is.steps, { now: this.now(), by: this.me, seed: is.seed, via: is.how.via })
    return o.ok ? { ...is, error, ask: sentences(o.done) } : { ...is, error: `${error} ${o.error}`, ask: undefined }
  }

  private take(o: Order, a: Answer | No) {
    if (!a.ok) return this.refuse(o, a)
    o.version = Math.max(0, ...a.saved.map(s => s.version))
    for (const s of a.saved) this.apply(s)
    this.saved(o, a.saved.flatMap(s => s.entries))
    this.settle()
    if (this.orders.includes(o)) this.closeGap()
  }
  /** The server has it. */
  private saved(o: Order, entries: readonly Entry[]) {
    if (o.answered) return
    o.answered = true
    const mine = entries.filter(e => e.id === o.seed || e.id.startsWith(`${o.seed}+`))
    if (this.last?.seed === o.seed) this.last = { ...this.last, state: 'saved', ...(mine.length && { lines: mine.flatMap(e => e.lines) }) }
    o.done({ ok: true, entries: mine })
  }
  private refuse(o: Order, a: No) {
    // Somebody who has taken it back already does not need to hear that it was never saved.
    const back = this.orders.find(x => x.is.undoes === o.seed)
    this.orders = this.orders.filter(x => x !== o && x !== back)
    this.changed.delete(o.seed)
    if (this.last?.seed === o.seed) this.last = null
    if (back) for (const x of [o, back]) this.saved(x, [])
    else {
      if (!o.tells) this.refused = [...this.refused, { ...o.is, state: 'refused', next: null, error: a.error, ask: a.ask, ...(a.old && { old: true }) }]
      o.done({ ...a, late: true })
    }
    // It looked possible here, so something is missing on this screen.
    if (!o.off) void this.renew()
  }

  // ---- hearing what was saved, here or elsewhere
  /** Puts one saved step into the base, if it is the next one. */
  private apply(s: Saved) {
    if (s.version !== this.base.version + 1) return
    const was = this.base
    const next = plus(was, s)
    if (!next) return void this.renew()
    this.base = next
    this.since?.push(s)
    this.keep(oldIn(s.more ?? []))
    if (s.entries.some(e => e.jobs.includes('forget'))) {
      // Personal details were removed, also from the record, and what stands in it here still has them.
      this.entries = []
      this.forget(was)
      void this.renew()
    }
    this.remember(s.entries)
    const [only] = s.entries
    if (only && s.entries.length === 1) this.changed.set(only.id, { changes: s.changes, jobs: only.jobs, at: only.at })
    else for (const e of s.entries) this.changed.delete(e.id)
    this.settle()
    this.show()
    const me = s.changes.find(c => c.t === 'staff' && c.id === this.me.id)?.now as { name: string; email: string; role: Role; active: boolean } | null | undefined
    if (!me) return
    if (me.role !== this.me.role || !me.active) return this.leave(me.active ? 'changed' : 'signed-out')
    this.me = { ...this.me, name: me.name, email: me.email || this.me.email }
  }
  /** What this page remembers about people whose details were removed. */
  private forget(was: HotelState) {
    const about = removed(was, this.base)
    if (!about) return
    for (const known of [this.changed, this.did]) for (const [id, x] of known) if (about(x)) known.delete(id)
    this.refused = this.refused.filter(l => !about(l, true))
    if (about(this.last, true)) this.last = null
  }
  /** Whatever is in the base or in the record now does not wait any more. */
  private settle() {
    const here = new Set(this.entries.map(e => e.id))
    for (const o of this.orders) if (here.has(o.seed)) this.saved(o, this.entries)
    this.orders = this.orders.filter(o => !here.has(o.seed) && !(o.answered && this.base.version >= o.version))
    this.refused = this.refused.filter(l => !here.has(l.seed))
  }
  private remember(news: readonly Entry[]) {
    const all = new Map([...this.entries, ...news].map(e => [e.id, e]))
    this.entries = tidy([...all.values()], new Set(news.map(e => e.undoes))).slice(0, KEPT)
    for (const known of [this.changed, this.did])
      for (const id of known.keys()) {
        if (known.size <= KEPT) break
        known.delete(id)
      }
  }
  /** The steps in between usually arrive a moment later. If they do not, load everything. */
  private closeGap() {
    this.gapAt ??= setTimeout(() => {
      this.gapAt = undefined
      if (this.orders.some(o => o.answered)) void this.renew()
    }, 1500)
  }

  /** Asks the server something. The page is left when it belongs to somebody who is not signed in here any more. */
  async ask(path: string, body?: unknown): Promise<unknown> {
    if (this.gone) throw new Away()
    const asked = this.io.now()
    try {
      const a = await this.io.ask(path, body)
      const now = this.io.now()
      const server = (a as { now?: number } | null)?.now
      // The server looked at its clock somewhere in between. After a long wait nobody knows when.
      if (server !== undefined && now >= asked && now - asked <= DRIFT) this.setClock(server - (asked + now) / 2)
      return a
    } catch (e) {
      if (e instanceof Failed && (e.status === 401 || e.status === 409)) this.leave(e.status === 401 ? 'signed-out' : 'changed')
      throw e
    }
  }
  /** A fresh copy of everything, asked for after this moment. */
  refresh(): Promise<void> {
    // One that is on its way already can be from before. So one more follows it, for everybody who asks until then.
    return (this.following ??= (this.loading ?? Promise.resolve())
      .catch(() => {})
      .then(() => {
        this.following = null
        return (this.loading = this.load().finally(() => (this.loading = null)))
      }))
  }
  /** Something here is wrong or missing. Loads a fresh copy, again and again until it is there. */
  private async renew() {
    this.behind = true
    if (this.renewing) return
    this.renewing = true
    for (let fails = 0; this.behind && this.holders && !this.gone; ) {
      this.behind = false
      try {
        await this.refresh()
        fails = 0
      } catch {
        this.behind = true
        await this.io.wait(Math.min(30_000, 1000 * 2 ** fails++))
      }
    }
    this.renewing = false
  }
  private async load(): Promise<void> {
    const older = [...this.older.keys()]
    const from = this.base.version
    const since: Saved[] = (this.since = [])
    const asked = this.io.now()
    let s: Start
    try {
      s = (await this.ask('/api/hotel', older.length ? { older } : undefined)) as Start
    } catch (e) {
      this.misses++
      this.show()
      throw e
    } finally {
      this.since = null
    }
    if (s.me.hotelId !== this.me.hotelId || s.me.id !== this.me.id || s.me.role !== this.me.role) return this.leave('changed')
    let base = HotelState.from(unpack(s.data), s.version)
    // What was saved while the copy was on its way comes on top of it.
    const news: Entry[] = []
    for (const x of since) {
      const next = x.version === base.version + 1 ? plus(base, x) : null
      if (!next) continue
      base = next
      news.push(...x.entries)
    }
    // A step did not fit, or an old booking was opened since then. The next copy has everything. But when the copy is older than what was here at the start, the hotel itself went back.
    if ((base.version < this.base.version && s.version >= from) || [...this.older.keys()].some(id => !older.includes(id) && !has(base, id))) return this.load()
    const was = this.base
    this.base = base
    this.me = s.me
    this.copied = asked
    this.misses = 0
    this.forget(was)
    // Not mixed with the older list: something may be missing in between, and a demo that started again has a new record.
    this.entries = [...s.entries]
    this.remember(news)
    if (this.last?.state === 'saved' && this.last.at > (s.entries.at(-1)?.at ?? 0) && !this.entries.some(e => e.id === this.last?.seed)) this.last = null
    this.settle()
    this.show()
  }

  // ---- longer ago
  /** Bookings and conversations from any time that match what was typed. They are in the picture when this is done, and look.find() finds them there. */
  async find(text: string): Promise<Id[]> {
    return oldIn(await this.fetchOlder(`/api/find?q=${encodeURIComponent(whole(text.slice(0, 200)))}`))
  }
  /** Makes sure that a booking or a conversation is here, and that it stays. False: there is none with this id. */
  async bring(id: Id): Promise<boolean> {
    if (!has(this.base, id)) await this.fetchOlder(`/api/find?id=${encodeURIComponent(id)}`)
    if (!has(this.base, id)) return false
    this.keep([id], true)
    return true
  }
  /** Only the newest ones, or one day they would be too many for any copy. What somebody looked at stays longest. */
  private keep(ids: readonly Id[], looked = false) {
    for (const id of ids) {
      const was = this.older.get(id) ?? false
      this.older.delete(id)
      this.older.set(id, was || looked)
    }
    for (const seen of [false, true]) for (const [id, was] of this.older) if (this.older.size > OLD && was === seen) this.older.delete(id)
  }
  private async fetchOlder(path: string): Promise<Change[]> {
    // Housekeeping has no guests to look for.
    if (this.me.role === 'cleaner') return []
    for (let i = 0; ; i++) {
      const { version, rows } = (await this.ask(path)) as { version: number; rows: Change[] }
      // Read before something that is already here, so it may be out of date.
      if (version < this.base.version && i < 3) continue
      if (version < this.base.version) void this.renew()
      this.keep(oldIn(rows).filter(id => this.older.has(id) || !has(this.base, id)))
      const fresh = rows.filter(c => !this.base.get(c.t, c.id))
      if (fresh.length) {
        this.base = this.base.with(fresh)
        this.show()
      }
      return rows
    }
  }
}
