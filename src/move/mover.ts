// Moves a hotel over: reads everything there is, shows what it found, and only then brings it over, a hundred bookings at a time. It can stop at any moment and begin again, because nothing ever comes twice.
// Only the bookings have to be there. Whatever else cannot be read is missing afterwards, and somebody is told.
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Day } from '@/core/days'
import { AT_ONCE, zMoved, type Moved } from '@/core/moved'
import type { Id } from '@/core/types'
import { count, list } from '@/core/words'
import type { Hundred, Why } from '@/server/cloudbeds'
import type { Differs, Left, Taken } from '@/server/move'
import { extrasFrom, isLast, type Behind, type Closed, type Item, type Levied, type Levies, type Rated, type Sold, type Theirs } from './cloudbeds'
import { fitter, inTurn, learnt, likely, unknownIn, type Here, type Said } from './fit'

type Answer<T> = ({ ok: true } & T) | { ok: false; error: string; why?: Why }
export type Ask = (path: `/api/move/${string}`, body: object) => Promise<unknown>

/** What was read. Nothing has changed here yet. */
export interface Bag {
  /** The name of the program it comes from. */
  from: string
  bookings: Moved[]
  /** By the names of the rooms and types over there. */
  closed: Closed[]
  rates: Rated[]
  dirty: string[]
  /** What comes with every stay there, and what they sell besides rooms. behind: what cannot be charged here in the same way. */
  taxes: Levied[]
  extras: Sold[]
  behind: Behind[]
  currency: string | null
  /** What the key may not read. */
  missing: string[]
  /** What it may read, but they did not say all of it. */
  failed: string[]
  /** Lines of a file that are no booking. */
  unclear: { line: number; why: string }[]
  /** The numbers of the bookings that are here from before. */
  known: ReadonlySet<string>
}
/** What is not in it, and why, or empty. */
export const gapsIn = ({ missing, failed }: Pick<Bag, 'missing' | 'failed'>) => [missing.length ? `This key may not read ${list(missing)}.` : '', failed.length ? `Cloudbeds did not tell us everything about ${list(failed)}.` : ''].filter(Boolean).join(' ')
/** Those that would come over. */
export const freshIn = (bag: Pick<Bag, 'bookings' | 'known'>) => bag.bookings.filter(m => !bag.known.has(m.id))
export interface Result {
  brought: number
  /** They were here before. */
  known: number
  left: Left[]
  differs: Differs[]
  closed: number
  nights: number
  taxes: number
  extras: number
  /** Taxes and extras that somebody has to look at themselves. */
  behind: Behind[]
}
/** "2 taxes and 5 extras" */
export const costsText = (taxes: number, extras: number) => list([taxes ? count(taxes, 'tax', 'taxes') : '', extras ? count(extras, 'extra') : ''].filter(Boolean))
/** How it went, in a sentence or two, for somebody who has just set up their hotel. */
export function cameOver({ brought, known, left, nights, taxes, extras, behind }: Result, bag: Bag | null): string {
  const [here, from] = [brought + known, bag?.from ?? 'there']
  const why = 'Under Settings, Hotel you can look again and see why.'
  return [
    here ? `${count(here, 'booking')} came over from ${from}.` : left.length ? '' : `There are no bookings in ${from} yet. When some have come, bring them over under Settings, Hotel.`,
    !here && !left.length && nights ? 'The prices of the coming year are in place.' : '',
    taxes + extras ? `${costsText(taxes, extras)} from ${from} ${taxes + extras === 1 ? 'is' : 'are'} in place.` : '',
    behind.length ? `${count(behind.length, 'tax or extra', 'taxes or extras')} could not come. Add ${behind.length === 1 ? 'it' : 'them'} under Settings: ${list([...behind.slice(0, 4).map(x => x.name), ...(behind.length > 4 ? [`${behind.length - 4} more`] : [])])}.` : '',
    bag ? gapsIn(bag) : '',
    !left.length ? '' : here ? `${left.length === 1 ? 'One' : left.length} could not come. ${why}` : `${left.length === 1 ? 'The only booking could not' : `None of the ${left.length} bookings could`} come over. ${why}`,
  ].filter(Boolean).join(' ')
}
export type Stage =
  | { is: 'start'; error: string | null }
  /** part: from 0 to 1. */
  | { is: 'reading'; says: string; part: number }
  | { is: 'ready' }
  | { is: 'taking'; says: string; part: number }
  | { is: 'done'; error: string | null }
export interface Moving {
  stage: Stage
  bag: Bag | null
  /** Which type is meant by a name that nobody here knows. */
  said: Said
  /** Open balances of stays that are over stay behind. */
  settle: boolean
  /** Closed rooms and prices as well. Whoever does it a second time may have changed them here since. */
  rest: boolean
  result: Result
}
const NOTHING: Result = { brought: 0, known: 0, left: [], differs: [], closed: 0, nights: 0, taxes: 0, extras: 0, behind: [] }
const START: Moving = { stage: { is: 'start', error: null }, bag: null, said: {}, settle: false, rest: true, result: NOTHING }
/** Everything that ended in the last year, and all that is still to come. */
const [BACK, AHEAD] = [365, 1100]
/** So many days at a time, for the day on which they do not take all of it at once. Nobody has written down how long a period may be. */
const SPANS = [BACK + AHEAD, 365, 90, 31] as const
type Period = readonly [from: Day, to: Day]
const cut = (all: readonly Period[], days: number): Period[] =>
  all.flatMap(([from, to]) => Array.from({ length: Math.ceil((to - from + 1) / days) }, (_, i): Period => [from + i * days, Math.min(to, from + (i + 1) * days - 1)]))
/** They tell closed rooms for 34 days at a time and prices for 31, see server/cloudbeds.ts. */
const [WINDOW, MONTH, MONTHS] = [34, 31, 365]
class Stopped extends Error {}
class Trouble extends Error {}
const seed = () => `m${Array.from(crypto.getRandomValues(new Uint8Array(16)), b => (b % 36).toString(36)).join('')}`
const pieces = <T>(all: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size))

export class Mover {
  readonly state: StoreApi<Moving> = createStore<Moving>(() => START)
  private run = 0
  /** Only here, and only while the page is open. */
  private key = ''
  /** patience: how long to wait before asking somebody again who did not answer. */
  constructor(private readonly ask: Ask, private readonly patience = 3000) {}

  private set = (next: Partial<Moving>) => this.state.setState(next)
  private async call<T>(run: number, path: `/api/move/${string}`, body: object): Promise<Answer<T>> {
    const a = (await this.ask(path, body)) as Answer<T>
    if (run !== this.run) throw new Stopped()
    return a
  }
  private async must<T>(run: number, path: `/api/move/${string}`, body: object): Promise<T> {
    const a = await this.call<T>(run, path, body)
    if (!a.ok) throw new Trouble(a.error)
    return a
  }
  /** Back to the beginning. What came over already stays. */
  stop = () => {
    this.run++
    this.key = ''
    this.set(START)
  }
  /** Nobody looks any more. Whoever comes back begins anew, unless something there still needs a person. */
  leave = () => {
    const { stage, result } = this.state.getState()
    if (stage.is === 'done' && !stage.error && !result.left.length && !result.differs.length) this.stop()
  }
  say = (type: string, id: Id) => this.set({ said: { ...this.state.getState().said, [type]: id } })
  settle = (settle: boolean) => this.set({ settle })
  withRest = (rest: boolean) => this.set({ rest })
  /** Something was read in the browser itself. */
  async show(bag: Omit<Bag, 'known'>, now: Here): Promise<boolean> {
    const run = ++this.run
    this.key = ''
    return this.trying(() => this.ready(run, bag, now, {}))
  }
  private async trying(work: () => Promise<void>): Promise<boolean> {
    try {
      await work()
      return true
    } catch (e) {
      if (!(e instanceof Stopped)) this.set({ ...START, stage: { is: 'start', error: e instanceof Trouble ? e.message : 'Something went wrong here. Try again.' } })
      return false
    }
  }
  /** Everything was read. What is here already does not come again, so nobody is asked about it. */
  private async ready(run: number, bag: Omit<Bag, 'known'>, now: Here, said: Said) {
    this.set({ stage: { is: 'reading', says: 'What is here already', part: 0.98 } })
    const here = new Map<string, Id>()
    for (const some of pieces(bag.bookings, 5000)) {
      const a = await this.must<{ known: string[]; types: Id[] }>(run, '/api/move/known', { from: bag.from, ids: some.map(m => m.id) })
      for (const [i, id] of a.known.entries()) here.set(id, a.types[i]!)
    }
    const known = new Set(here.keys())
    const whole: Bag = { ...bag, known }
    this.set({ ...START, stage: { is: 'ready' }, bag: whole, said: { ...this.guess(whole, now), ...learnt(bag.bookings, here, now), ...said }, rest: !known.size })
  }
  /** The type that sounds most like it. Whoever moves sees it, and can say another one. */
  private guess = (bag: Bag, now: Here): Said => Object.fromEntries(unknownIn(freshIn(bag), fitter(now)).types.flatMap(u => (t => (t ? [[u.name, t.id]] : []))(likely(u.name, now.types))))

  /** Whether it can look again without being asked for a key. */
  get opened() {
    return this.key !== ''
  }
  again = (today: Day, currency: string, now: Here) => this.read(this.key, today, currency, now)
  /** Everything that a key opens. currency: prices in another one say nothing here. said: which type here is meant by a name over there, for whoever knows it already. */
  async read(key: string, today: Day, currency: string, now: Here, said: Said = {}): Promise<boolean> {
    const run = ++this.run
    this.key = ''
    const says = (says: string, part: number) => this.set({ stage: { is: 'reading', says, part } })
    const [missing, failed, twice] = [new Set<string>(), new Set<string>(), new Map<string, number>()]
    const lost = (name: string, why: Why | undefined) => (why === 'denied' ? missing : failed).add(name)
    /** Something that is nice to have. Whether the key may not read it or they do not answer, the rest goes on. After two times without an answer nobody asks for it any more. */
    const also = async <T>(name: string, what: string, more: object): Promise<T | null> => {
      if (missing.has(name) || (twice.get(name) ?? 0) > 1) return null
      const a = await this.call<T>(run, '/api/move/read', { what, key, ...more })
      twice.set(name, a.ok ? 0 : (twice.get(name) ?? 0) + 1)
      if (!a.ok) lost(name, a.why)
      return a.ok ? a : null
    }
    this.set({ ...START, stage: { is: 'reading', says: 'Opening the hotel', part: 0.02 } })
    return this.trying(async () => {
      const { hotel } = await this.must<{ hotel: Theirs }>(run, '/api/move/read', { what: 'hotel', key })
      const bookings = await this.bookings(run, { key, hotel: hotel.id }, today, says, lost)
      // What was written about them only matters for whoever is here or still comes.
      const open = [...bookings.values()].filter(m => m.rooms.some(r => r.to >= today && (r.status === 'in' || r.status === 'booked')))
      const some = pieces(open, 10)
      for (const [i, ten] of some.entries()) {
        const a = await also<{ notes: Record<string, string[]> }>('notes', 'notes', { ids: ten.map(m => m.id) })
        for (const m of ten) if (a?.notes[m.id]?.length) bookings.set(m.id, { ...m, notes: [...m.notes, ...a.notes[m.id]!].slice(0, 20) })
        says(`The notes of ${Math.min(open.length, (i + 1) * 10)} of ${open.length} bookings`, 0.55 + (0.2 * (i + 1)) / some.length)
      }
      const [rooms, types] = [hotel.rooms, hotel.types].map(all => new Map(all.map(x => [x.id, x.name])))
      const closed: Closed[] = []
      for (let day = today; day < today + MONTHS; day += WINDOW) {
        says('The rooms that are closed', 0.75 + (0.1 * (day - today)) / MONTHS)
        const a = await also<{ closed: Closed[] }>('closed rooms', 'closed', { from: day })
        for (const c of a?.closed ?? []) if (rooms!.has(c.room) && !closed.some(x => x.room === rooms!.get(c.room) && x.from <= c.from && x.to >= c.to)) closed.push({ ...c, room: rooms!.get(c.room)! })
      }
      const rates = new Map<string, Rated>()
      for (let day = today; hotel.currency === currency && day < today + MONTHS; day += MONTH) {
        says('The prices of the coming year', 0.85 + (0.12 * (day - today)) / MONTHS)
        const a = await also<{ rates: Rated[] }>('prices', 'rates', { from: day, currency })
        // The last night of one month can be the first one of the next.
        for (const r of a?.rates ?? []) if (types!.has(r.type)) rates.set(`${r.type} ${r.day}`, { ...r, type: types!.get(r.type)! })
      }
      const same = hotel.currency === currency
      says('Taxes and extras', 0.97)
      const levies = same ? (await also<{ levies: Levies }>('taxes', 'taxes', { hotel: hotel.id, currency, types: hotel.types.map(t => t.id), today }))?.levies : null
      const items = same ? ((await also<{ items: Item[] }>('extras', 'items', { hotel: hotel.id, currency }))?.items ?? []) : []
      const costs = extrasFrom(items, levies?.taxes ?? [])
      const dirty = (await also<{ dirty: string[] }>('which rooms are clean', 'dirty', { hotel: hotel.id }))?.dirty ?? []
      await this.ready(run, { from: 'Cloudbeds', bookings: [...bookings.values()], closed, rates: [...rates.values()], dirty, taxes: levies?.taxes ?? [], extras: costs.extras.slice(0, 500), behind: [...(levies?.behind ?? []), ...costs.behind], currency: hotel.currency, missing: [...missing], failed: [...failed].filter(x => !missing.has(x)), unclear: [] }, now, said)
      this.key = key
    })
  }

  /** All bookings that end between a year ago and three years from now. At once if they let us, else in pieces, and then first those who are here or still come. */
  private async bookings(run: number, who: { key: string; hotel: string }, today: Day, says: (says: string, part: number) => void, lost: (name: string, why: Why | undefined) => void) {
    const out = new Map<string, Moved>()
    const [first, last] = [today - BACK, today + AHEAD]
    let todo: Period[] = [[first, last]]
    let [span, pages, silent, gone, bare] = [0, 0, 0, 0, false]
    for (let now = todo.shift(); now; now = todo.shift()) {
      const [from, to] = now
      let [read, mark] = [0, '']
      for (let page = 1; page <= 500; page++) {
        const a = await this.call<Hundred>(run, '/api/move/read', { what: 'bookings', ...who, from, to, page, bare })
        if (!a.ok) {
          silent = a.why === 'away' ? silent + 1 : 0
          if ((a.why !== 'refused' && a.why !== 'away') || silent > 2) throw new Trouble(a.error)
          if (span + 1 < SPANS.length) {
            // Perhaps it was only too much at once.
            span++
            todo = cut(span === 1 ? [[today, last], [first, today - 1]] : [now, ...todo], SPANS[span]!)
            gone = last - first + 1 - todo.reduce((n, [from, to]) => n + to - from + 1, 0)
          } else if (pages) lost('some bookings', a.why)
          else throw new Trouble(a.error)
          if (silent) await wait(silent * this.patience)
          break
        }
        silent = 0
        pages++
        if (a.bare) {
          bare = true
          lost('contact details', a.bare)
        }
        // Whoever gets the same page twice has seen everything.
        if (a.mark && a.mark === mark) break
        mark = a.mark
        for (const m of a.bookings) out.set(m.id, m)
        read += a.read
        const whole = span === 0 && a.total
        says(whole ? `${Math.min(read, whole)} of ${whole} bookings` : `${out.size} bookings`, 0.05 + 0.5 * (whole ? Math.min(1, read / whole) : gone / (last - first + 1)))
        if (isLast(a.read, 100, read, a.total)) break
      }
      gone += span ? to - from + 1 : 0
    }
    return out
  }
  /** Brings over what was read. now: the hotel as it is here. */
  async take(now: Here): Promise<boolean> {
    const { bag, said, settle, rest: also } = this.state.getState()
    if (!bag) return false
    const run = ++this.run
    const fit = fitter(now, said)
    const all = inTurn(bag.bookings)
    const result: Result = { ...NOTHING, left: [] }
    const ready: Moved[] = []
    for (const m of all) {
      // Of those that are here already only the days are compared, so their type does not matter.
      const mine = fit.booking(m, bag.known.has(m.id) ? now.types[0]?.id : null)
      // One that is not possible here must not hold up the ninety-nine others that travel with it.
      if (mine && zMoved.safeParse(mine).success) ready.push(mine)
      else result.left.push({ id: m.id, name: m.name || 'Guest without a name', why: mine ? 'It has more rooms, or larger amounts, than a booking can have here.' : 'Nobody has said which type of room it is here.' })
    }
    const says = (n: number) => this.set({ stage: { is: 'taking', says: `${n} of ${ready.length} bookings`, part: ready.length ? (0.96 * n) / ready.length : 0.5 }, result: { ...result } })
    says(0)
    try {
      let done = 0
      for (const some of pieces(ready, Math.min(100, AT_ONCE))) {
        const a = await this.must<Extract<Taken, { ok: true }>>(run, '/api/move/take', { seed: seed(), from: bag.from, settle, bookings: some })
        result.brought += a.brought
        result.known += a.known
        result.left = [...result.left, ...a.left]
        result.differs = [...result.differs, ...a.differs]
        says((done += some.length))
      }
      const rest = also && {
        from: bag.from,
        closed: bag.closed.flatMap(c => (r => (r ? [{ ...c, room: r.id }] : []))(fit.room(c.room))),
        rates: bag.rates.flatMap(r => (t => (t ? [{ ...r, type: t }] : []))(fit.type(r.type))),
        dirty: bag.dirty.flatMap(name => fit.room(name)?.id ?? []),
        taxes: bag.taxes,
        extras: bag.extras,
      }
      if (rest && (rest.closed.length || rest.rates.length || rest.dirty.length || rest.taxes.length || rest.extras.length)) {
        this.set({ stage: { is: 'taking', says: 'Prices, taxes and closed rooms', part: 0.98 } })
        const a = await this.must<Pick<Result, 'closed' | 'nights' | 'taxes' | 'extras' | 'behind'>>(run, '/api/move/rest', { seed: seed(), ...rest })
        Object.assign(result, { closed: a.closed, nights: a.nights, taxes: a.taxes, extras: a.extras, behind: a.behind })
      }
      if (rest) result.behind = [...bag.behind, ...result.behind]
      this.set({ stage: { is: 'done', error: null }, result: { ...result } })
      return true
    } catch (e) {
      if (e instanceof Stopped) return false
      this.set({ stage: { is: 'done', error: e instanceof Trouble ? e.message : 'Something went wrong here.' }, result: { ...result } })
      return false
    }
  }
}

const wait = (ms: number) => new Promise(done => setTimeout(done, ms))
/** Talks to our own server. What gets lost on the way is sent again, and the same order is only done once. */
export const asker =
  (headers: Record<string, string> = {}): Ask =>
  async (path, body) => {
    for (let tries = 1; ; tries++) {
      const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(120_000) }).catch(() => null)
      const said = r && ((await r.json().catch(() => null)) as { ok?: unknown } | null)
      if (said && typeof said.ok === 'boolean') return said
      if (r?.status === 401) return { ok: false, error: 'You are signed out. Sign in and begin again: what is here already does not come twice.' }
      // Our server counts by the minute, so whoever has a lot waits for the next one.
      if (tries > (r?.status === 429 ? 16 : 4)) return { ok: false, error: r ? 'Our server cannot do that right now. Try again in a few minutes.' : 'There is no connection right now. Try again: what is here already does not come twice.' }
      await wait(r?.status === 429 ? 5000 : 800 * tries)
    }
  }
