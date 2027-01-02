// Takes bookings from another program into a hotel, as many as fit. What does not fit is told with its reason, and never stops the others.
import 'server-only'
import { shortDate, type Day } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { taxesNow } from '@/core/jobs/costs'
import { squash } from '@/core/jobs/kit'
import { Look } from '@/core/look'
import { bookingsIn, outsideOf, statusOf, type Moved } from '@/core/moved'
import { readEmail } from '@/core/read'
import { run, type Done } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Change, Id } from '@/core/types'
import { count, list, sameName } from '@/core/words'
import type { Behind, Levied, Sold } from '@/move/cloudbeds'
import type { Me } from './accounts'
import { db, within, type Db } from './db'
import { save } from './hotel'
import { inTurn, type Purses } from './pace'

export interface Order {
  seed: Id
  /** The name of the other program. */
  from: string
  /** Old balances stay behind. */
  settle: boolean
  /** With the rooms and types of this hotel. */
  bookings: readonly Moved[]
}
export interface Left {
  id: string
  name: string
  why: string
}
/** A booking that is here already and has changed over there since. */
export interface Differs {
  /** Its number here. */
  ref: number
  name: string
  /** "cancelled", "now 4 Jan to 6 Jan" */
  what: string
}
interface Counts {
  brought: number
  known: number
  left: Left[]
  differs: Differs[]
}
export type Taken = ({ ok: true } & Counts) | { ok: false; error: string }

/** What has happened over there with a booking that was open here, or empty. */
function differs(l: Look, from: string, m: Moved): Differs | null {
  const b = l.h.by('bookings', 'outside', outsideOf(from, m.id))[0]
  if (!b || (b.status !== 'booked' && b.status !== 'in')) return null
  const part = bookingsIn(m)[0]!
  const [there, first, last] = [statusOf(part), part[0]!.from, part.at(-1)!.to]
  const what =
    there === 'cancelled' || there === 'noshow' ? (there === 'cancelled' ? 'cancelled' : 'did not come')
    : there === 'out' && b.status === 'in' ? 'checked out'
    : there === 'in' && b.status === 'booked' ? 'checked in'
    : first !== b.from || last !== b.to ? `now ${shortDate(first, l.today)} to ${shortDate(last, l.today)}`
    : ''
  return what ? { ref: b.ref, name: l.name(b), what } : null
}

/** The numbers of those that are here already, and which type each of them has here. */
export async function knownOf(me: Me, from: string, ids: readonly string[]): Promise<{ known: string[]; types: Id[] }> {
  const rows = await db.of('bookings').find({ hotel: me.hotelId, outside: { $in: ids.map(id => outsideOf(from, id)) } }, { fields: { outside: 1, typeId: 1 } })
  return { known: rows.map(r => r.outside!.slice(outsideOf(from, '').length)), types: rows.map(r => r.typeId) }
}
export async function take(me: Me, a: Order, purses: Purses): Promise<Taken> {
  const out: Counts = { brought: 0, known: 0, left: [], differs: [] }
  const outside = a.bookings.map(m => outsideOf(a.from, m.id))
  /** Bookings that are here from before, and everybody whose address is in the list, however long ago they came. */
  const needs = async (db: Db) => {
    const known = await db.of('bookings').find({ hotel: me.hotelId, outside: { $in: outside } }, { fields: { id: 1 } })
    const mails = a.bookings.flatMap(m => (e => (e.ok && e.value ? [e.value.toLowerCase()] : []))(readEmail(m.email)))
    const guests = mails.length ? await db.of('guests').find({ _id: within(me.hotelId), forgotten: false, mail: { $in: mails } }, { fields: { id: 1 } }) : []
    return { ids: [...known, ...guests].map(r => r.id) }
  }
  /** Some of them in one piece. */
  const one = (bookings: readonly Moved[], seed: Id, bare: boolean) =>
    inTurn(purses, async busily => {
      /** Stays empty when the same order was done before. */
      const got: Counts[] = []
      const r = await save({
        hotelId: me.hotelId, seed, by: me, needs,
        work: (h, now, _, by) =>
          busily(() => {
            const l = Look.at(h, now)
            const fresh = bookings.filter(m => !l.h.by('bookings', 'outside', outsideOf(a.from, m.id)).length)
            const told: Counts = { brought: 0, known: bookings.length - fresh.length, left: [], differs: bookings.flatMap(m => differs(l, a.from, m) ?? []) }
            got[0] = told
            let [state, tries]: [HotelState, number] = [h, 0]
            const changes: Change[] = []
            const go = (some: readonly Moved[], bare: boolean): void => {
              if (!some.length) return
              const o = run(state, [step('bring', { from: a.from, settle: a.settle, bookings: bare ? some.map(withoutRooms) : [...some] })], { now, by, seed: `${seed}-${++tries}` })
              if (o.ok) {
                state = o.state
                changes.push(...o.changes)
                told.brought += some.length
              } else if (some.length > 1) {
                const half = Math.ceil(some.length / 2)
                go(some.slice(0, half), bare)
                go(some.slice(half), bare)
                // The room is taken here. The booking still counts, and somebody chooses another room for it.
              } else if (!bare && canDoWithout(some[0]!)) go(some, true)
              else told.left.push({ id: some[0]!.id, name: some[0]!.name || 'Guest without a name', why: o.error })
            }
            go(fresh, bare)
            if (!told.brought) return { ok: true, state: h, changes: [], entries: [] }
            const line = `Brought ${count(told.brought, 'booking')} over from ${a.from}`
            const all = squash(changes)
            return { ok: true, state, changes: all, afresh: true, entries: [{ id: seed, lines: [line], jobs: ['bring'], undo: 'final', undoes: null, changes: [], about: all.flatMap(c => (c.t === 'bookings' && !c.was ? [c.id] : [])) }] }
          }),
      })
      return { r, got: got[0] ?? null }
    })
  const go = async (bookings: readonly Moved[], seed: Id, bare = false): Promise<string> => {
    let { r, got } = await one(bookings, seed, bare)
    // The same order came before, and its answer was lost on the way. Whatever is here now was brought by it.
    const again = r.ok && !got
    if (again) ({ r, got } = await one(bookings, `${seed}r`, bare))
    if (r.ok) {
      if (!got) return ''
      out.brought += got.brought + (again ? got.known : 0)
      out.known += again ? 0 : got.known
      out.left.push(...got.left)
      out.differs.push(...got.differs)
      return ''
    }
    if (!r.clash) return r.error
    if (bookings.length > 1) {
      const half = Math.ceil(bookings.length / 2)
      return (await go(bookings.slice(0, half), `${seed}a`, bare)) || go(bookings.slice(half), `${seed}b`, bare)
    }
    const m = bookings[0]!
    if (!bare && canDoWithout(m)) return go(bookings, `${seed}x`, true)
    out.left.push({ id: m.id, name: m.name || 'Guest without a name', why: r.error })
    return ''
  }
  const error = await go(a.bookings, a.seed)
  return error ? { ok: false, error } : { ok: true, ...out }
}
const canDoWithout = (m: Moved) => m.rooms.some(r => r.room !== null) && !m.rooms.some(r => r.status === 'in')
const withoutRooms = (m: Moved): Moved => ({ ...m, rooms: m.rooms.map(r => ({ ...r, room: null })) })

// ---- everything that is no booking
export interface Rest {
  seed: Id
  /** The name of the other program. */
  from: string
  closed: readonly { room: Id; from: Day; to: Day; why: string }[]
  /** What a night costs, and how long somebody has to stay at least. */
  rates: readonly { type: Id; day: Day; cents: number; least: number }[]
  dirty: readonly Id[]
  taxes: readonly Levied[]
  extras: readonly Sold[]
}
/** behind: what the hotel could not take, and why. */
export interface Came {
  closed: number
  nights: number
  taxes: number
  extras: number
  behind: Behind[]
}
/** Each thing by itself: a room that cannot be closed, because somebody sleeps in it, does not stop the others. In the record it is one line, and all of it can be taken back together. */
export async function takeRest(me: Me, a: Rest, purses: Purses): Promise<({ ok: true } & Came) | { ok: false; error: string }> {
  let told: Came = { closed: 0, nights: 0, taxes: 0, extras: 0, behind: [] }
  const r = await inTurn(purses, busily =>
    save({
      hotelId: me.hotelId, seed: a.seed, by: me,
      work: (h, now, _, by) =>
        busily(() => {
          const l = Look.at(h, now)
          const [nights, prepare] = [new Set<Day>(), new Set<Id>()]
          told = { closed: 0, nights: 0, taxes: 0, extras: 0, behind: [] }
          // A hotel that charges taxes already would charge them twice, under two names.
          const taxes = taxesNow(l).length ? [] : a.taxes
          const extras = a.extras.filter(x => !l.hotel.extras.some(e => sameName(e.name, x.name)))
          const types = [...new Set(a.rates.map(x => x.type))].filter(t => l.h.get('types', t))
          const steps: Step[] = [
            ...taxes.map(t => step('setTax', { ...t, tax: null, from: l.today })),
            ...extras.map(x => step('setExtra', { ...x, extra: null, per: 'once', online: false })),
            ...a.closed.map(c => step('block', { room: c.room, from: Math.max(c.from, l.today), to: c.to, why: c.why.slice(0, 80) || 'Closed' })),
            ...types.map(type => step('setPrice', { cells: a.rates.filter(x => x.type === type && x.day >= l.today).map(x => ({ type, day: x.day, cents: x.cents })) })),
            ...types.flatMap(type => {
              const by = new Map<number, Day[]>()
              for (const x of a.rates) if (x.type === type && x.day >= l.today && l.minStay(type, x.day) !== x.least) by.set(x.least, [...(by.get(x.least) ?? []), x.day])
              return [...by].map(([nights, days]) => step('minStay', { types: [type], days, nights: Math.min(30, nights) }))
            }),
            ...a.dirty.map(room => step('clean', { room, to: 'dirty' })),
          ]
          let state = h
          const done: Done[] = []
          steps.forEach((s, i) => {
            const o = run(state, [s], { now, by, seed: `${a.seed}-${i + 1}` })
            if (!o.ok) {
              if (s.job === 'setTax' || s.job === 'setExtra') told.behind.push({ name: s.args.name, why: o.error })
              return
            }
            state = o.state
            done.push(...o.done)
            if (s.job === 'block') told.closed++
            if (s.job === 'setTax') told.taxes++
            if (s.job === 'setExtra') told.extras++
            for (const c of o.changes) {
              if (s.job === 'setPrice' && c.t === 'rates') nights.add((c.now ?? c.was)!.day)
              if (s.job === 'clean') prepare.add(c.id)
            }
          })
          told.nights = nights.size
          const parts = [
            told.taxes && count(told.taxes, 'tax', 'taxes'),
            told.extras && count(told.extras, 'extra'),
            told.closed && count(told.closed, 'closed room'),
            nights.size && `the ${nights.size === 1 ? 'price' : 'prices'} of ${count(nights.size, 'night')}`,
            prepare.size && `${count(prepare.size, 'room')} to clean`,
          ].filter(x => typeof x === 'string')
          const changes = squash(done.flatMap(d => d.changes))
          const line = `Took over from ${a.from}: ${list(parts.length ? parts : ['how long guests stay at least'])}`
          return { ok: true, state, changes, entries: done.length ? [{ id: a.seed, lines: [line], jobs: [...new Set(done.map(d => d.job))], undo: 'yes', undoes: null, changes }] : [] }
        }),
    }),
  )
  return r.ok ? { ok: true, ...told } : { ok: false, error: r.error }
}
