// Hotels for tests, and an inspector that does not trust the code it inspects.
import { demoHotel } from '@/core/demo'
import { step, type ArgsOf, type JobName, type Step } from '@/core/jobs'
import { Look, momentAt } from '@/core/look'
import { promise } from '@/core/place'
import { run, undo, type Outcome, type Past } from '@/core/run'
import { HotelState } from '@/core/state'
import { TABLES, type Actor, type Table, type Tax } from '@/core/types'
import { nameKey, searchKey } from '@/core/words'

export const LENA: Actor = { id: 'lena', name: 'Lena Ortiz', role: 'manager' }
export const MARCO: Actor = { id: 'marco', name: 'Marco Diaz', role: 'desk' }
export const AMIRA: Actor = { id: 'amira', name: 'Amira', role: 'cleaner' }
/** 24 December 2026, 11:20 in New York. */
export const NOW = Date.UTC(2026, 11, 24, 16, 20)
/** The milliseconds this test has worked so far. The time on the wall also runs while the computer is busy with something else. */
export const worked = () => {
  const { user, system } = process.threadCpuUsage()
  return (user + system) / 1000
}

const made = new Map<number, HotelState>()
/** Making it takes a moment, and it never changes in place, so one for each moment is enough. */
export function demo(now = NOW) {
  const h = made.get(now) ?? HotelState.from(demoHotel('demo', now), 1)
  made.set(now, h)
  return h
}

/** A tiny hotel: rooms 1 to 4, two types, nobody in it. */
export function tiny(now = NOW): HotelState {
  const h = demo(now).hotel
  const { today } = Look.at(demo(now), now)
  return HotelState.from({
    hotel: [{ ...h, id: 'tiny', name: 'Tiny', nextRef: 1001, demo: false, clockShift: 0, rules: {}, facts: {}, taxes: [], extras: [], contact: {}, serviceEvery: 1, openDay: today }],
    types: [{ id: 'a', name: 'Small', beds: 'One bed', sleeps: 2, price: 100_00, cleanMinutes: 30, position: 1 }, { id: 'b', name: 'Big', beds: 'Two beds', sleeps: 4, price: 150_00, cleanMinutes: 45, position: 2 }],
    rooms: ['1', '2', '3', '4'].map((number, i) => ({ id: `r${number}`, number, floor: i < 2 ? 1 : 2, typeId: i < 2 ? 'a' : 'b', wing: 'main', side: 'south' as const, slot: i % 2, clean: 'clean' as const, cleanSince: null, cleanedBy: null, cleanerId: null, cleanOrder: 0, dnd: false, dndSince: null, since: today - 400, retired: false, until: null })),
    staff: [{ id: 'lena', name: 'Lena Ortiz', role: 'manager', email: 'lena@example.com', active: true, awayOn: null }, { id: 'amira', name: 'Amira', role: 'cleaner', email: '', active: true, awayOn: null }, { id: 'joel', name: 'Joel', role: 'cleaner', email: '', active: true, awayOn: null }],
    guests: [], bookings: [], stays: [], lines: [], notes: [], notices: [], threads: [], messages: [], rates: [],
  }, 1)
}

let n = 0
export const doAll = (h: HotelState, steps: Step[], { now = NOW, by = LENA, via = 'hand' as 'hand' | 'ai', seed = `s${++n}` } = {}): Outcome => run(h, steps, { now, by, seed, via })
export const doOne = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: Parameters<typeof doAll>[2]) => doAll(h, [step(job, args)], more)
export function must(o: Outcome): Extract<Outcome, { ok: true }> {
  if (!o.ok) throw new Error(`Refused: ${o.error}`)
  return o
}
/** What the record keeps of an order: what every step changed. */
export const past = (o: Extract<Outcome, { ok: true }>, at: number): Past => ({ changes: o.done.flatMap(d => d.changes), jobs: o.done.map(d => d.job), at })
/** Takes back what was just done. */
export const back = (h: HotelState, o: Extract<Outcome, { ok: true }>, { now = NOW, by = LENA, at = now }: { now?: number; by?: Actor; at?: number } = {}): Outcome => undo(h, past(o, at), { now, by, seed: `u${++n}` })
export const refusal = (o: Outcome): string => (o.ok ? `(it was done: ${o.done.map(d => d.past).join('; ')})` : o.error)
export const book = (h: HotelState, name: string, type: string, from: number, to: number, more: Partial<ArgsOf<'newBooking'>> = {}, o?: Parameters<typeof doAll>[2]) => {
  const r = must(doOne(h, 'newBooking', { name, type, from, to, people: 1, ...more }, o))
  return { h: r.state, id: r.done[0]!.made! }
}

/** The tiny hotel with 8 rooms, two guests in the house, two more on the way, and rooms on the cleaning lists. */
export function lively(now = NOW): HotelState {
  let h = tiny(now)
  const today = Look.at(h, now).today
  const go = (steps: Step[]) => {
    h = must(run(h, steps, { now, by: LENA, seed: `l${h.version}` })).state.fork(h.version + 1)
  }
  go([step('addRooms', { rooms: ['5', '6', '7', '8'].map((number, i) => ({ number, type: i < 2 ? 'a' : 'b', wing: 'main', floor: 1, side: 'north' as const, slot: i })) })])
  const id = (n: string) => h.all('rooms').find(r => r.number === n)!.id
  for (const [name, n, from, to] of [['Ida Bell', '1', 0, 3], ['Per Lund', '3', 0, 2], ['Una Cole', '2', 0, 2], ['Max Roth', '5', 1, 3], ['Lia Kern', '6', 1, 3]] as const)
    go([step('newBooking', { name, email: name === 'Per Lund' ? '' : 'guest@example.com', type: h.get('rooms', id(n))!.typeId, room: id(n), from: today + from, to: today + to, people: 1 })])
  for (const b of h.all('bookings').slice(0, 2)) go([step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id })])
  go(['2', '4', '7', '8'].map(n => step('clean', { room: id(n), to: 'dirty' })))
  return HotelState.from(h.data(), 1)
}

/** Everything that must always be true. Returns the first thing that is not. */
/** What taxes and fees add to one price, worked out again without asking the program. night: null for an extra. free: they pay no taxes, so what is in the price comes off it. */
function onTop(taxes: readonly Tax[], free: boolean, price: number, day: number, night: { people: number; place: number } | null): number {
  if (price <= 0) return 0
  const some = taxes.filter(t => day >= t.from && (t.until === null || day < t.until) && (night ? t.rooms && (t.most === null || night.place < t.most) && (t.per !== 'stay' || !night.place) : t.extras && t.per === 'percent'))
  const all = some.filter(t => !t.included && (t.fee || !free))
  const of = (t: Tax, base: number) => (t.per === 'percent' ? Math.round((base * t.amount) / 100_000) : t.per === 'person' ? t.amount * night!.people : t.amount)
  const fees = all.reduce((n, t) => n + (t.fee ? of(t, price) : 0), 0)
  let off = 0
  if (free) {
    let left = price
    for (const t of some) if (t.included && t.per !== 'percent') {
      const sum = Math.min(left, of(t, 0))
      left -= sum
      if (!t.fee) off += sum
    }
    const inside = (fee: boolean) => some.filter(t => t.included && t.per === 'percent' && t.fee === fee)
    const rate = (all: readonly Tax[]) => 1 + all.reduce((n, t) => n + t.amount, 0) / 100_000
    for (const t of inside(false)) off += Math.round(((left / rate(inside(false))) * t.amount) / 100_000)
  }
  return fees - off + all.reduce((n, t) => n + (t.fee ? 0 : of(t, price + fees)), 0)
}

export function inspect(h: HotelState, now = NOW, before?: HotelState): string {
  const l = Look.at(h, now)
  const has = (t: Table, id: string | null) => id === null || !!h.get(t, id)
  // Its own lists, made from the raw rows, so a mistake in the shelves cannot hide itself.
  const group = <R,>(rows: readonly R[], key: (r: R) => string | null) => {
    const m = new Map<string | null, R[]>()
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r])
    return m
  }
  const staysOf = group(h.all('stays'), s => s.bookingId)
  const staysIn = group(h.all('stays'), s => s.roomId)
  const linesOf = group(h.all('lines'), x => x.bookingId)
  const [numbers, places] = [new Set<string>(), new Set<string>()]
  const atWork = new Set<string>()
  for (const r of h.all('rooms')) {
    if (!has('types', r.typeId) || !has('staff', r.cleanerId)) return `room ${r.number} points to nothing`
    if (r.retired !== (r.until !== null)) return `room ${r.number} is gone without a last day, or the other way round`
    if ((r.clean === 'cleaning') !== (r.cleanSince !== null)) return `room ${r.number} is ${r.clean} since ${r.cleanSince}`
    if (!has('staff', r.cleanedBy) || (r.cleanedBy !== null && (r.clean === 'dirty' || r.clean === 'cleaning'))) return `room ${r.number} is ${r.clean}, but was cleaned by ${r.cleanedBy}`
    if (r.dnd !== (r.dndSince !== null)) return `do not disturb of ${r.number} has no day`
    if (r.dnd && !l.guestIn(r.id)) return `the sign is on the door of ${r.number}, but nobody is in there`
    if (r.retired) {
      if (r.cleanerId || r.dnd) return `room ${r.number} is gone, but somebody still cleans it`
      continue
    }
    const place = `${r.wing} ${r.floor} ${r.side} ${r.slot}`
    if (numbers.has(r.number.toLowerCase()) || places.has(place)) return `there are two rooms ${r.number}, or two at its place`
    numbers.add(r.number.toLowerCase())
    places.add(place)
    if (!r.cleanerId) continue
    const s = h.get('staff', r.cleanerId)!
    if (!s.active || s.role !== 'cleaner' || s.awayOn === l.today) return `room ${r.number} is on the list of ${s.name}, who does not clean today`
    if (h.hotel.openDay === l.today && h.all('stays').some(x => x.roomId === r.id && x.bookingId === null && x.from <= l.today && l.today < x.to)) return `room ${r.number} is closed, but ${s.name} should clean it`
    if (h.hotel.openDay === l.today && r.dnd && (l.guestIn(r.id)?.to ?? 0) > l.today) return `${s.name} should disturb ${r.number}`
    if (r.clean === 'cleaning' && atWork.has(s.id)) return `${s.name} cleans two rooms at once`
    if (r.clean === 'cleaning') atWork.add(s.id)
  }
  const team = h.all('staff').filter(s => s.active)
  if (new Set(team.map(s => searchKey(s.name))).size !== team.length) return 'two people on the team have the same name'
  if (!team.some(s => s.role === 'manager')) return 'nobody manages the hotel'
  if (new Set(h.all('types').map(t => searchKey(t.name))).size !== h.all('types').length) return 'two room types have the same name'
  const outside = h.all('bookings').flatMap(b => b.outside ?? [])
  if (new Set(outside).size !== outside.length) return 'two bookings have the same number of the other program'
  for (const b of h.all('bookings')) {
    if (b.leadId !== null && h.get('bookings', b.leadId)?.leadId !== b.leadId) return `booking ${b.id} belongs to a party that nobody booked`
    if (!has('guests', b.guestId) || !has('types', b.typeId)) return `booking ${b.id} points to nothing`
    if (b.to < b.from) return `booking ${b.id} ends before it begins`
    if ((b.status === 'booked' || b.status === 'in') && b.prices.length < b.to - b.from) return `booking ${b.id} has ${b.prices.length} prices for ${b.to - b.from} nights`
    if (b.status !== 'out' && (b.letOff || b.bookedTo !== null)) return `booking ${b.id} is ${b.status}, but says how its guest left`
    if (b.bookedTo !== null && b.bookedTo === b.to) return `booking ${b.id} ended as booked and says otherwise`
    if (b.letOff && b.prices.length <= b.to - b.from) return `booking ${b.id} was let off no night at all`
    if (b.prices.some(p => !Number.isInteger(p) || p < 0)) return `booking ${b.id} has a strange price`
    if (b.waitingSince !== null && b.status !== 'booked' && (b.status !== 'in' || l.isReady(l.roomOf(b)!))) return `${l.name(b)} still waits, but is ${b.status}`
    if ((b.inAt === null) !== (b.status !== 'in' && b.status !== 'out') || (b.outAt === null) !== (b.status !== 'out')) return `booking ${b.id} is ${b.status}, in at ${b.inAt}, out at ${b.outAt}`
    const all = [...(staysOf.get(b.id) ?? [])].sort((x, y) => x.from - y.from)
    // Nights that nobody slept do not matter once they are over.
    const s = b.status === 'booked' ? all.filter(x => x.to > l.today) : b.status === 'in' ? all.filter(x => x.from < x.to) : all
    if ((b.status === 'cancelled' || b.status === 'noshow') && s.some(x => x.from < x.to && x.to > l.today)) return `booking ${b.id} is over but still holds a room`
    if (b.status === 'in' || (b.status === 'booked' && s.length)) {
      if (b.status === 'in' && !s.length) return `guest ${l.name(b)} is here without a room`
      if (s[s.length - 1]!.to !== b.to) return `the room of ${b.id} ends on another day than the booking`
      for (let i = 1; i < s.length; i++) if (s[i]!.from !== s[i - 1]!.to) return `booking ${b.id} has a night without a room, or with two`
      if (s[0]!.from > Math.max(b.from, l.today)) return `booking ${b.id} has no room for its first night`
    }
    let paid = 0
    const { taxes } = h.hotel
    const night = (i: number) => (i < b.taxedNights ? 0 : onTop(taxes, !!b.taxFree, b.prices[i]!, b.status === 'out' ? Math.min(b.from + i, b.to - 1) : b.from + i, { people: b.people, place: i }))
    let charged = b.status === 'cancelled' || b.status === 'noshow' ? 0 : b.prices.reduce((x, y, i) => (b.letOff && b.from + i >= b.to ? x : x + y + night(i)), 0)
    for (const x of linesOf.get(b.id) ?? []) {
      if (x.kind === 'payment' || x.kind === 'refund') paid -= x.cents
      else charged += x.cents
    }
    const taken = new Map((linesOf.get(b.id) ?? []).flatMap(x => (x.voids ? [[x.voids, x.id] as const] : [])))
    const counts = (id: string): boolean => !(taken.has(id) && counts(taken.get(id)!))
    const fees = (linesOf.get(b.id) ?? []).filter(x => x.kind === 'fee' && !x.voids && counts(x.id)).length
    for (const x of linesOf.get(b.id) ?? []) if (x.taxed && !x.voids && counts(x.id)) charged += onTop(taxes, !!b.taxFree, x.cents, momentAt(h.hotel, x.at).today, null)
    for (const { line, gone } of l.bill(b).rows) if (gone === counts(line.id)) return `line ${line.id} of ${b.id} is shown ${gone ? 'as taken back' : 'as it is'}, which is wrong`
    if (fees && b.status !== 'cancelled' && b.status !== 'noshow') return `booking ${b.id} is ${b.status}, but has the fee of a cancellation`
    if (paid < 0) return `booking ${b.id} got more back than it paid`
    if (charged < 0) return `booking ${b.id} has a bill below zero`
    const bill = l.bill(b)
    if (bill.paid !== paid || bill.charged !== charged || bill.due !== charged - paid) return `the bill of ${b.id} is added up wrongly`
    if (b.status !== 'in' && b.status !== 'booked' && bill.due && !l.unsettled().some(u => u.booking.id === b.id && u.due === bill.due)) return `booking ${b.id} is over and not settled, but nobody is told`
  }
  for (const s of h.all('stays')) {
    if (!has('rooms', s.roomId) || !has('bookings', s.bookingId)) return `stay ${s.id} points to nothing`
    if (s.to < s.from) return `stay ${s.id} ends before it begins`
  }
  const inside = h.all('bookings').filter(b => b.status === 'in').map(b => l.roomOf(b)!.id)
  if (new Set(inside).size !== inside.length) return 'two guests are in one room'
  for (const r of h.all('rooms')) {
    const s = (staysIn.get(r.id) ?? []).filter(x => x.from < x.to).sort((a, b) => a.from - b.from)
    for (let i = 1; i < s.length; i++) if (s[i]!.from < s[i - 1]!.to) return `room ${r.number} is taken twice on day ${s[i]!.from}`
    if (r.retired && s.some(x => x.to > l.today)) return `room ${r.number} is gone but still booked`
  }
  // The nights ahead are added up in one go. Here every night of every stay is counted by itself.
  const nights = new Map<string, number>()
  const count = (what: string, from: number, to: number) => {
    for (let d = Math.max(from, l.today + 1); d < Math.min(to, l.today + 70); d++) nights.set(`${what} ${d}`, (nights.get(`${what} ${d}`) ?? 0) + 1)
  }
  for (const s of h.all('stays')) {
    const [r, b] = [h.get('rooms', s.roomId)!, h.get('bookings', s.bookingId)]
    if (r.retired || b?.status === 'cancelled' || b?.status === 'noshow') continue
    count(r.typeId, s.from, s.to)
    if (!b) count('closed', s.from, s.to)
  }
  for (const b of h.all('bookings')) if (b.status === 'booked' && !(staysOf.get(b.id) ?? []).some(s => s.from < s.to)) count(b.typeId, b.from, b.to)
  for (let d = l.today + 1; d < l.today + 70; d++) {
    if (l.night(d).closed !== (nights.get(`closed ${d}`) ?? 0)) return `${l.night(d).closed} rooms are said to be closed on day ${d}`
    for (const t of l.types) if (l.left(t.id, d) !== h.all('rooms').filter(r => !r.retired && r.typeId === t.id).length - (nights.get(`${t.id} ${d}`) ?? 0)) return `${l.left(t.id, d)} ${t.name} are said to be free on day ${d}`
  }
  // Whoever should have left already still has the room, and nobody can change that. So these promises count as if they had gone.
  const gone = (s: HotelState) => Look.at(s.with(s.all('bookings').filter(b => b.status === 'in' && b.to < l.leaveDay).map(b => ({ t: 'bookings', id: b.id, was: b, now: { ...b, status: 'out', outAt: now } }))), now)
  const [was, is] = [before && gone(before), gone(h)]
  for (const t of l.types) for (let d = l.today; d < l.today + 70; d++) if (is.left(t.id, d) < 0 && !(was && was.h.get('types', t.id) && was.left(t.id, d) <= is.left(t.id, d))) return `${t.name} is sold ${-is.left(t.id, d)} times too often on day ${d}`
  for (const t of l.types) if (promise(is, t.id) === 'no' && was?.h.get('types', t.id) && promise(was, t.id) === 'yes') return `somebody who waits for a ${t.name} room cannot get one any more`
  for (const x of h.all('lines')) {
    if (!has('bookings', x.bookingId) || !has('lines', x.voids) || !has('lines', x.of)) return `line ${x.id} points to nothing`
    const [v, of] = [h.get('lines', x.voids), h.get('lines', x.of)]
    if (v && (v.cents !== -x.cents || v.bookingId !== x.bookingId || v.kind !== x.kind)) return `line ${x.id} takes back something else`
    if (of && (of.kind !== 'refund' || of.bookingId !== x.bookingId || x.cents >= 0)) return `line ${x.id} does not belong to a refund`
  }
  for (const id of new Set(h.all('lines').flatMap(x => x.voids ?? []))) if (h.all('lines').filter(x => x.voids === id).length > 1) return `line ${id} was taken back twice`
  for (const x of h.all('notices')) if (!has('rooms', x.roomId)) return `report ${x.id} points to nothing`
  for (const x of h.all('notes')) if (!has('bookings', x.bookingId)) return `note ${x.id} points to nothing`
  for (const x of h.all('threads')) if (!has('guests', x.guestId)) return `conversation ${x.id} points to nothing`
  // Whoever wanted to be forgotten is nowhere any more.
  for (const g of h.all('guests')) if (g.forgotten !== (g.name === 'Former guest') || (g.forgotten && (g.email || g.phone))) return `guest ${g.id} is half forgotten`
  for (const x of h.all('threads')) if (x.forgotten ? x.name !== 'Former guest' || x.open || x.enquiry || h.by('messages', 'thread', x.id).some(m => m.text !== 'Removed') : h.get('guests', x.guestId)?.forgotten) return `conversation ${x.id} is half forgotten`
  for (const x of h.all('notes')) if (h.get('guests', h.get('bookings', x.bookingId)!.guestId)!.forgotten) return `note ${x.id} is about somebody who was forgotten`
  for (const x of h.all('messages')) if (!has('threads', x.threadId)) return `message ${x.id} points to nothing`
  // The groupings that are kept up to date with every change must equal ones made from nothing.
  const fresh = HotelState.from(h.data(), h.version)
  for (const g of h.all('guests')) if (!h.by('guests', 'name', nameKey(g.name)).some(x => x.id === g.id)) return `guest ${g.id} cannot be found by name`
  const groups: [Table, string, string][] = [['rooms', 'type', 'typeId'], ['rooms', 'cleaner', 'cleanerId'], ['bookings', 'guest', 'guestId'], ['bookings', 'status', 'status'], ['stays', 'room', 'roomId'], ['stays', 'booking', 'bookingId'], ['lines', 'booking', 'bookingId'], ['notes', 'booking', 'bookingId'], ['notices', 'room', 'roomId'], ['threads', 'guest', 'guestId'], ['messages', 'thread', 'threadId'], ['rates', 'type', 'typeId']]
  for (const t of TABLES) if (ids(h.all(t)) !== ids(fresh.all(t))) return `${t} are in another order than when they are loaded`
  for (const [t, g, field] of groups)
    for (const k of new Set(h.all(t).map(r => String((r as unknown as Record<string, unknown>)[field])))) if (ids(h.by(t, g, k)) !== ids(fresh.by(t, g, k))) return `${t} by ${g} is out of date for ${k}`
  return ''
}
const ids = (l: readonly { id: string }[]) => l.map(x => x.id).join(' ')
/** All rows as text, for comparing two hotels. A field that is not there is the same as an empty one. */
export const text = (h: HotelState, skip: readonly Table[] = []) => JSON.stringify(TABLES.filter(t => !skip.includes(t)).map(t => (t === 'hotel' ? sorted(h.all(t)) : [...h.all(t)].sort((a, b) => (a.id < b.id ? -1 : 1)))), empty)
const empty = (_: string, v: unknown) => (v === null ? undefined : v)

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v)
/** The rows that differ between two hotels, wherever they came from. Empty when they are the same. */
export function differ(a: HotelState, b: HotelState, skip: readonly Table[] = []): string[] {
  const out: string[] = []
  for (const t of TABLES) {
    if (skip.includes(t)) continue
    for (const id of new Set([...a.all(t), ...b.all(t)].map(r => r.id))) {
      const [x, y] = [a.get(t, id), b.get(t, id)].map(r => JSON.stringify(sorted(r ?? null), empty) ?? 'null')
      if (x !== y) out.push(`${t} ${id}: ${x!.slice(0, 300)} / ${y!.slice(0, 300)}`)
    }
  }
  return out.slice(0, 5)
}
