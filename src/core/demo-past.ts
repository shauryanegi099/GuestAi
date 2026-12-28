// What stands in the demo hotel's record when it opens: everything that was done there since yesterday morning. The hotel itself is the one from demoHotel().
// First everything since then is taken out of it. Then it happens again, one thing after the other, and what each one changes is written down, as the server does it.
import { epochAt, monthName, partsOf, type Day, type Minutes } from './days'
import { demoHotel } from './demo'
import { aboutOf } from './entries'
import { jobOf, step, type Step } from './jobs'
import { Look, momentAt } from './look'
import { HotelState } from './state'
import { TABLES, type Actor, type Booking, type Change, type Entry, type HotelData, type Id, type Room, type Table, type Tables } from './types'
import { lowerFirst } from './words'

/** steps: how it could be done again. */
export type Past = Omit<Entry, 'version' | 'about'> & { staffId: Id | null; about: Id[]; changes: Change[]; steps: Step[] }

const LENA: Actor = { id: 'lena', name: 'Lena Ortiz', role: 'manager' }
/** He has the front desk in the evening. */
const MARCO: Actor = { id: 'marco', name: 'Marco Diaz', role: 'desk' }
const CLOCK: Actor = { id: '', name: 'Guest AI', role: 'manager' }
const [FROM, UNTIL]: Minutes[] = [4 * 60, 17 * 60]
/** The first thing of a day: before anybody pays or leaves. */
const MORNING: Minutes = 6 * 60 + 30
const START: Minutes = 8 * 60
const LATE = 'Late check-out'
const DONE = { cleanSince: null, cleanerId: null, cleanOrder: 0 } as const

/** Something that happens. rank: what comes first when two things happen in the same minute. */
interface Event {
  at: number
  rank: number
  by: Actor
  steps: Step[]
  /** What somebody said to Guest AI. Then it did it. */
  asked?: string
  does: Does[]
}
type Does = (h: HotelState) => Change
const set = <T extends Table>(t: T, id: Id, patch: Partial<Tables[T]>): Does => h => ({ t, id, was: h.get(t, id)!, now: { ...h.get(t, id)!, ...patch } }) as Change
const add = <T extends Table>(t: T, row: Tables[T]): Does => () => ({ t, id: row.id, was: null, now: row }) as unknown as Change

/** One room that somebody cleans. */
interface Work {
  room: Id
  by: Id
  from: Minutes
  to: Minutes
}
interface Wanted {
  room: Room
  /** When it is empty, or null for a room where the guest stays: it is only freshened up, between the others. */
  free: Minutes | null
  minutes: number
}
/** Who cleaned what, and when. ends: until then everybody must be done. */
function cleaning(wanted: readonly Wanted[], ends: ReadonlyMap<Id, Minutes>, pace = 0.8): Work[] {
  const free = new Map([...ends.keys()].map(k => [k, START]))
  const left = [...wanted].sort((a, b) => (a.free ?? 0) - (b.free ?? 0))
  const work: Work[] = []
  while (left.length) {
    const [by, now] = [...free].sort((a, b) => a[1] - b[1])[0]!
    const next = left.find(w => w.free !== null && w.free <= now) ?? left.find(w => w.free === null) ?? left[0]!
    left.splice(left.indexOf(next), 1)
    const from = Math.max(now, next.free ?? 0) + 2
    const to = from + Math.max(12, Math.round(next.minutes * (next.free === null ? 0.4 : pace)))
    work.push({ room: next.room.id, by, from, to })
    free.set(by, to)
  }
  // A morning with many rooms goes faster.
  return pace > 0.25 && work.some(w => w.to > ends.get(w.by)!) ? cleaning(wanted, ends, pace - 0.05) : work
}

/** The demo hotel at this moment, and what happened there before, newest first. */
export function demoStart(id: Id, now: number): { data: HotelData; past: Past[] } {
  const data = demoHotel(id, now)
  const hotel = data.hotel[0]!
  const { today } = momentAt(hotel, now)
  const yesterday = today - 1
  const at = (day: Day, minutes: Minutes) => epochAt(hotel.timezone, day, minutes) - hotel.clockShift
  const time = (moment: number): Minutes => momentAt(hotel, moment).time
  const dayOf = (moment: number): Day => momentAt(hotel, moment).today
  const since = at(yesterday, FROM!)
  const desk = (moment: number) => (time(moment) < UNTIL! ? LENA : MARCO)
  data.lines = data.lines.map(l => ({ ...l, by: desk(l.at).name }))

  const names = new Map(data.guests.map(g => [g.id, g.name]))
  const booking = new Map(data.bookings.map(b => [b.id, b]))
  const rooms = new Map(data.rooms.map(r => [r.id, r]))
  const stay = new Map(data.stays.flatMap(s => (s.bookingId ? [[s.bookingId, s] as const] : [])))
  const roomOf = (b: Booking) => rooms.get(stay.get(b.id)?.roomId ?? '')
  const made = new Set(data.bookings.filter(b => b.madeAt >= since).map(b => b.id))
  const minutes = (r: Room) => data.types.find(t => t.id === r.typeId)!.cleanMinutes

  // ---- which rooms were cleaned, by whom and when
  const left = (day: Day) => data.bookings.filter(b => b.outAt !== null && dayOf(b.outAt) === day).map((b): Wanted => ({ room: roomOf(b)!, free: time(b.outAt!), minutes: minutes(roomOf(b)!) }))
  const waits = (r: Room) => r.clean === 'dirty' || r.clean === 'cleaning'
  const stays = (day: Day) => data.bookings.filter(b => (b.status === 'in' || b.status === 'out') && b.from < day && b.to > day && (day - b.from) % hotel.serviceEvery === 0).map(b => roomOf(b)!)
  const cleaners = data.staff.filter(s => s.role === 'cleaner')
  const whole = new Map(cleaners.map(s => [s.id, UNTIL!]))
  /** Whoever cleans a room right now was done with the ones before. */
  const until = new Map(cleaners.map(s => [s.id, Math.min(time(now), ...data.rooms.flatMap(r => (r.cleanerId === s.id && r.cleanSince ? [time(r.cleanSince)] : [])))]))
  const done = [
    { day: yesterday, work: cleaning([...left(yesterday), ...stays(yesterday).map((room): Wanted => ({ room, free: null, minutes: minutes(room) }))], whole) },
    { day: today, work: cleaning(left(today).filter(w => !waits(w.room)), until) },
  ]
  /** On whose list a room comes when somebody has left it, and at which place. */
  const listed = (room: Id, day: Day) => {
    const { work } = done.find(d => d.day === day)!
    const i = work.findIndex(w => w.room === room)
    const r = rooms.get(room)!
    return i >= 0 ? { cleanerId: work[i]!.by, cleanOrder: i + 1 } : { cleanerId: r.cleanerId, cleanOrder: Math.abs(r.cleanOrder) }
  }

  // ---- everything that happened
  const events: Event[] = []
  let [outs, paid] = [0, 0]
  for (const day of [yesterday, today]) {
    const fresh = day === today ? data.rooms.filter(r => r.clean === 'dirty' && stays(today).includes(r)) : stays(day)
    events.push({ at: at(day, MORNING), rank: 0, by: CLOCK, steps: [step('newDay', {})], does: [set('hotel', id, { openDay: day }), ...fresh.map(r => set('rooms', r.id, { clean: 'dirty', cleanedBy: null, ...listed(r.id, day) }))] })
  }
  for (const b of data.bookings) {
    const g = data.guests.find(x => x.id === b.guestId)!
    const room = roomOf(b)
    if (made.has(b.id))
      events.push({
        at: b.madeAt, rank: 1, by: desk(b.madeAt),
        steps: [step('newBooking', { name: g.name, email: g.email, phone: g.phone, type: b.typeId, from: b.from, to: b.to, people: b.people, room: room?.id ?? null, source: b.source, eta: b.eta })],
        does: [add('guests', g), add('bookings', { ...b, status: 'booked', idSeen: false, inAt: null, outAt: null, endedAt: null, leaveBy: null }), ...(room ? [add('stays', stay.get(b.id)!)] : [])],
      })
    if (b.inAt !== null && b.inAt >= since)
      events.push({ at: b.inAt, rank: 2, by: desk(b.inAt), steps: [step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id })], does: [set('bookings', b.id, { idSeen: true, status: 'in', inAt: b.inAt })] })
    if (b.outAt !== null && b.outAt >= since)
      events.push({
        at: b.outAt, rank: 4, by: desk(b.outAt), steps: [step('checkOut', { booking: b.id })], asked: outs++ % 3 === 1 ? `Check out ${room!.number}` : undefined,
        does: [set('bookings', b.id, { status: 'out', outAt: b.outAt }), set('rooms', room!.id, { clean: 'dirty', cleanSince: null, cleanedBy: null, ...listed(room!.id, dayOf(b.outAt)) })],
      })
    if (b.status === 'cancelled' && b.endedAt! >= since)
      events.push({ at: b.endedAt!, rank: 1, by: desk(b.endedAt!), steps: [step('cancel', { booking: b.id })], asked: `Cancel ${g.name}`, does: [set('bookings', b.id, { status: 'cancelled', endedAt: b.endedAt })] })
  }
  for (const l of data.lines) {
    if (l.at < since) continue
    const b = booking.get(l.bookingId)!
    const name = names.get(b.guestId)!
    const more = { at: l.at, rank: 3, by: desk(l.at) }
    const line = add('lines', l)
    if (l.kind === 'payment') {
      const how = l.text.endsWith('cash') ? 'cash' : 'card'
      events.push({ ...more, steps: [step('pay', { booking: b.id, cents: -l.cents, how })], asked: !made.has(b.id) && paid++ % 4 === 1 ? `${name} paid ${how === 'cash' ? 'in cash' : 'by card'}` : undefined, does: [line] })
    } else {
      const charge = step('charge', { booking: b.id, text: l.text, cents: l.cents })
      if (l.text === LATE) events.push({ ...more, steps: [step('editBooking', { booking: b.id, leaveBy: b.leaveBy }), charge], does: [set('bookings', b.id, { leaveBy: b.leaveBy }), line] })
      else events.push({ ...more, steps: [charge], asked: `Add ${lowerFirst(l.text)} ${l.cents / 100} for ${name}`, does: [line] })
    }
  }
  for (const { day, work } of done)
    for (const w of work) {
      const s = cleaners.find(c => c.id === w.by)!
      const by: Actor = { id: s.id, name: s.name, role: s.role }
      const mark = (minute: Minutes, who: Actor, to: Room['clean'], patch: Partial<Room>) => events.push({ at: at(day, minute), rank: 5, by: who, steps: [step('clean', { room: w.room, to })], does: [set('rooms', w.room, { clean: to, ...patch })] })
      mark(w.from, by, 'cleaning', { cleanSince: at(day, w.from), cleanedBy: null })
      mark(w.to, by, 'clean', { ...DONE, cleanedBy: s.id })
      const last = !done.some(d => d.day > day && d.work.some(x => x.room === w.room))
      if (last && rooms.get(w.room)!.clean === 'checked') mark(w.to + 9, LENA, 'checked', {})
    }
  for (const r of data.rooms) {
    if (r.cleanSince !== null) {
      const s = cleaners.find(c => c.id === r.cleanerId)!
      events.push({ at: r.cleanSince, rank: 5, by: { id: s.id, name: s.name, role: s.role }, steps: [step('clean', { room: r.id, to: 'cleaning' })], does: [set('rooms', r.id, { clean: 'cleaning', cleanSince: r.cleanSince })] })
    }
    if (r.cleanOrder < 0) events.push({ at: at(today, 9 * 60 + 50), rank: 5, by: LENA, steps: [step('cleanFirst', { room: r.id })], asked: `Clean ${r.number} next`, does: [set('rooms', r.id, { cleanOrder: r.cleanOrder })] })
    // The guest still has to leave, but it is clear already who cleans it.
    if (r.cleanerId && !waits(r)) {
      const s = cleaners.find(c => c.id === r.cleanerId)!
      events.push({ at: at(today, START + 5 + r.floor), rank: 5, by: LENA, steps: [step('cleaner', { room: r.id, staff: s.id })], asked: `Give ${r.number} to ${s.name}`, does: [set('rooms', r.id, { cleanerId: s.id, cleanOrder: r.cleanOrder })] })
    }
    if (r.dnd) events.push({ at: at(yesterday, 21 * 60 + 15), rank: 5, by: MARCO, steps: [step('dnd', { room: r.id, on: true })], asked: `${r.number} does not want to be disturbed`, does: [set('rooms', r.id, { dnd: true, dndSince: yesterday })] })
  }
  const busy = data.rates.filter(r => r.minStay !== null)
  if (busy.length) {
    events.push({
      at: at(yesterday, 10 * 60 + 5), rank: 5, by: LENA, asked: `At least ${busy[0]!.minStay} nights on ${partsOf(busy[0]!.day).date} ${monthName(busy[0]!.day)}`,
      steps: [step('minStay', { types: data.types.map(t => t.id), days: [busy[0]!.day], nights: busy[0]!.minStay! })], does: busy.map(r => set('rates', r.id, { minStay: r.minStay })),
    })
  }
  events.sort((a, b) => a.at - b.at || a.rank - b.rank)

  // ---- the hotel as it was yesterday, before the first of them
  const cleaned = new Set(events.flatMap(e => e.steps.flatMap(s => (s.job === 'clean' ? [(s.args as { room: Id }).room] : []))))
  let h = HotelState.from({
    ...data,
    hotel: [{ ...hotel, openDay: yesterday - 1 }],
    rooms: data.rooms.map(r => ({ ...r, ...DONE, clean: r.clean === 'checked' && !cleaned.has(r.id) ? 'checked' : 'clean', cleanedBy: null, dnd: false, dndSince: null })),
    guests: data.guests.filter(g => !data.bookings.some(b => b.guestId === g.id && made.has(b.id))),
    bookings: data.bookings.filter(b => !made.has(b.id)).map(b => {
      const later = (moment: number | null) => moment !== null && moment >= since
      if (later(b.endedAt)) return { ...b, status: 'booked', endedAt: null }
      const here = later(b.inAt)
      return { ...b, ...(later(b.outAt) && { status: 'in', outAt: null }), ...(here && { status: 'booked', idSeen: false, inAt: null, outAt: null }), ...(data.lines.some(l => l.bookingId === b.id && l.text === LATE && l.at >= since) && { leaveBy: null }) }
    }),
    stays: data.stays.filter(s => !s.bookingId || !made.has(s.bookingId)),
    lines: data.lines.filter(l => l.at < since),
    rates: data.rates.map(r => ({ ...r, minStay: null })),
  }, 1)

  const past = events.map(({ at: when, by, steps, asked = '', does }, i): Past => {
    const changes = does.map(f => f(h))
    const look = Look.at(h, when)
    const jobs = steps.map(s => jobOf(s.job)!)
    const lines = jobs.map((j, k) => (j.say as (l: Look, a: unknown, by: Actor) => [now: string, past: string])(look, j.args.parse(steps[k]!.args), by)[1])
    h = h.with(changes)
    const final = jobs.some(j => j.final)
    return { id: `past-${String(events.length - 1 - i).padStart(3, '0')}`, at: when, by: by.name, via: by === CLOCK ? 'clock' : asked ? 'ai' : 'hand', asked, lines, jobs: steps.map(s => s.job), undo: final ? 'final' : 'yes', undoes: null, staffId: by.id || null, about: aboutOf(changes, h), changes, steps }
  })
  return { data: Object.fromEntries(TABLES.map(t => [t, [...h.all(t)]])) as unknown as HotelData, past: past.reverse() }
}
