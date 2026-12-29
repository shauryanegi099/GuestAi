// Running jobs, trying them out, and taking them back. The browser and the server use exactly this.
import { jobOf, type Job, type JobName, type Step } from './jobs'
import { REMOVED } from './jobs/forget'
import { dropFees } from './jobs/guests'
import { hotelError, inCurrency, placeKey } from './jobs/hotel'
import { giveToCleaner, retyped, same, sentences as together, serveWaiting, squash, turnLine, Work } from './jobs/kit'
import { billed, isLive, isOpen, Look, momentAt, sameTaxes, standing } from './look'
import { promise, promiseHolds } from './place'
import { roomsByNumber } from './read'
import type { HotelState } from './state'
import { APPEND_ONLY, type Actor, type Blocked, type Booking, type Change, type Hotel, type Id, type Line, type Rule, type Table } from './types'
import { count, list, people, sameName } from './words'

export interface Context {
  /** Real time, milliseconds. */
  now: number
  by: Actor
  /** Random text, new for every request. It makes the ids, and a request that arrives twice is recognised by it. */
  seed: string
  via?: 'hand' | 'ai'
  /** Real time as well. An order that is not done by then is given up, so that nobody else waits for one that is far too large. */
  until?: number
}
export interface Done {
  job: JobName
  now: string
  past: string
  /** Why somebody should look twice, or empty. */
  unusual: string
  /** Guest AI has to ask before it does this. */
  asks: boolean
  final: string
  made: Id | null
  changes: Change[]
}
export type Outcome = { ok: true; state: HotelState; done: Done[]; changes: Change[] } | { ok: false; error: string; at: number; /** Somebody has changed this since then. */ blocked?: Blocked }

/** The rule that counts for a job in this hotel. */
export function ruleOf(hotel: Hotel, name: JobName): Rule {
  const j = jobOf(name)!
  if (j.personOnly) return 'never'
  const r = hotel.rules[name] ?? j.rule
  return j.locked && r === 'do' ? 'ask' : r
}
const notAllowed = (j: Job, by: Actor) => (j.who.includes(by.role) ? '' : j.who.length === 1 ? 'Only a manager can do that.' : 'Only the front desk can do that.')

/** What a person is shown before they say yes. The server compares it with its own, so nobody agrees to something that has changed in the meantime. */
export const sentences = (done: readonly Done[]) => done.map(d => (d.unusual ? `${d.now}\n${d.unusual}` : d.now))

/** Fields that hold the id of something. There, "#1" stands for what the first step made, so that a new booking can be used right away. */
const LINKS: ReadonlySet<string> = new Set(['booking', 'guest', 'room', 'type', 'staff', 'line', 'thread', 'notice', 'a', 'b'])
const linked = (args: unknown, done: readonly Done[]) =>
  typeof args !== 'object' || !args ? args : Object.fromEntries(Object.entries(args).map(([k, v]) => [k, LINKS.has(k) && typeof v === 'string' && /^#[1-9]\d*$/.test(v) ? (done[Number(v.slice(1)) - 1]?.made ?? v) : v]))

/** The second line of what somebody reads is the warning. So what people typed in several lines stands in one here. */
const oneLine = (text: string) => text.replace(/\s*[\n\r\u2028\u2029]\s*/g, ' ')

/** Every step or none. Nothing outside the returned state changes. */
export function run(state: HotelState, steps: readonly Step[], { now, by, seed, via = 'hand', until }: Context): Outcome {
  if (!steps.length) return { ok: false, error: 'There is nothing to do.', at: 0 }
  const w = new Work(state.fork(), now, by, seed)
  const done: Done[] = []
  for (const [at, s] of steps.entries()) {
    const no = (error: string): Outcome => ({ ok: false, error, at })
    if (until !== undefined && Date.now() > until) return no('That is too much at once. Do it in smaller parts.')
    const j = jobOf(s.job)
    if (!j) return no('That is not something I can do.')
    const right = notAllowed(j, by)
    if (right) return no(right)
    const l = Look.at(w.state, now)
    if (via === 'ai' && ruleOf(l.hotel, s.job) === 'never') return no(j.personOnly ? 'Only a person can do that.' : `Guest AI is not allowed to do that here: ${j.name.toLowerCase()}.`)
    const args = j.args.safeParse(linked(s.args, done))
    if (!args.success) return no(args.error.issues[0]?.code === 'custom' || /^[A-Z].*\.$/.test(args.error.issues[0]?.message ?? '') ? args.error.issues[0]!.message : 'Some details are missing or wrong.')
    const error = j.check(l, args.data, by)
    if (error) return no(error)
    const [text, past] = j.say(l, args.data, by).map(oneLine) as [string, string]
    const odd = j.unusual?.(l, args.data) ?? ''
    const asks = !!j.asks?.(l, args.data)
    const was = Look.at(w.state.fork(), now)
    const made = j.run(w, args.data, l) ?? null
    serveWaiting(w, was)
    const changes = w.take()
    if (!changes.length) return no('That would change nothing.')
    const is = Look.at(w.state, now)
    const wrong = broken(was, is, changes)
    if (wrong) return no(wrong)
    const unusual = oneLine(together(odd, beds(was, is, changes)))
    done.push({ job: s.job, now: text, past, unusual, asks: asks || !!unusual || ruleOf(l.hotel, s.job) !== 'do', final: j.final ?? '', made, changes })
  }
  return { ok: true, state: w.state, done, changes: squash(done.flatMap(d => d.changes)) }
}

/** What a step does to the beds of tonight while guests who should have left are still in their rooms. The nights are counted as if they had gone, so nothing else tells that somebody has no bed. */
function beds(was: Look, is: Look, changes: readonly Change[]): string {
  if (!changes.some(c => c.t === 'stays' || c.t === 'bookings' || (c.t === 'rooms' && c.was && (c.was.retired !== c.now?.retired || c.was.typeId !== c.now.typeId)))) return ''
  const mine = new Set(changes.flatMap(c => (c.t === 'bookings' ? [c.id] : c.t === 'stays' ? [c.now?.bookingId ?? ''] : [])))
  const known = new Set(was.shutOut().map(x => x.booking.id + x.room.id))
  const given = is.shutOut().find(x => mine.has(x.booking.id) && !known.has(x.booking.id + x.room.id))
  const before = new Set(was.bedless().map(b => b.id))
  const after = is.bedless(mine)
  // A new building can take several rooms away at once, so none of them is the last one.
  const several = was.beds().length - is.beds().length > 1
  return together(
    given ? `${is.person(given.inside, true)} is still in ${given.room.number} and ${is.shouldHaveLeft(given.inside)}.` : '',
    after.length <= before.size ? '' : several ? `${these(is, after.filter(b => !before.has(b.id)))} would have no room for tonight.` : lastBed(was, is, mine, after.find(b => !mine.has(b.id) && !before.has(b.id)) ?? after.find(b => mine.has(b.id)) ?? after[0]!),
  )
}
const these = (l: Look, bookings: Booking[]) => (bookings.length > 3 ? count(bookings.length, 'guest') : list(bookings.map(b => l.person(b))))
/** Somebody has no bed any more. Either the guest this is about, or one who was booked for tonight already. */
function lastBed(was: Look, is: Look, mine: ReadonlySet<Id>, loser: Booking): string {
  const free = was.beds()
  const large = (n: number) => free.filter(r => was.type(r.typeId).sleeps >= n).length
  const some = (n: number) => (free.length > large(n) ? ` for ${people(n)}` : '')
  if (mine.has(loser.id)) return is.roomOf(loser) ? `No other room is free${some(loser.people)}.` : `${is.noRoomNow(loser) || `No room is free${some(loser.people)}`}.`
  const others = is.needBed().filter(b => !mine.has(b.id))
  // Whoever needs a large room is short of one before the small ones are gone.
  const size = [...new Set(others.map(b => b.people))].sort((a, b) => b - a).find(n => n <= loser.people && others.filter(b => b.people >= n).length >= large(n)) ?? loser.people
  const need = others.filter(b => b.people >= size)
  if (need.length > 1) return `${these(is, need)} still need a room for tonight, and ${large(size) ? `only ${large(size)} ${large(size) === 1 ? 'is' : 'are'}` : 'none is'} free${some(size)}.`
  const out = is.shutOut().find(x => x.booking.id === loser.id)
  const comes = loser.waitingSince !== null ? 'is here' : loser.from === is.today ? 'arrives today' : `should have arrived on ${is.day(loser.from)}`
  return `${is.person(loser)} ${comes} and ${out ? `${is.person(out.inside, true)} is still in ${out.room.number}` : 'has no room yet'}. ${large(size) ? 'This is the last free room' : 'No other room is free'}${some(size)}.`
}

/** The rules that may never be broken, checked after every single step. The server checks some of them again when it saves, see rows.ts. */
function broken(was: Look, is: Look, changes: readonly Change[]): string {
  const rooms = new Set<Id>()
  const bookings = new Set<Id>()
  const nights = new Map<Id, [from: number, to: number]>()
  const sold = (typeId: Id | undefined, from: number, to: number) => {
    if (!typeId || to <= from) return
    const n = nights.get(typeId)
    nights.set(typeId, n ? [Math.min(n[0], from), Math.max(n[1], to)] : [from, to])
  }
  for (const c of changes) {
    if (c.t === 'stays') for (const s of [c.was, c.now]) if (s) {
      rooms.add(s.roomId)
      if (s.bookingId) bookings.add(s.bookingId)
      sold(is.room(s.roomId)?.typeId, s.from, s.to)
    }
    if (c.t === 'bookings') {
      bookings.add(c.id)
      for (const b of [c.was, c.now]) if (b) sold(b.typeId, b.from, b.to)
    }
    if (c.t === 'lines') bookings.add((c.now ?? c.was)!.bookingId)
    // Less tax makes bills smaller. More may have been taken off one of them than is left on it then.
    if (c.t === 'hotel' && c.was && c.now && !sameTaxes(c.was.taxes, c.now.taxes)) for (const s of ['in', 'booked'] as const) for (const b of is.h.by('bookings', 'status', s)) if (is.bill(b).charged < 0) bookings.add(b.id)
    if (c.t === 'rooms') rooms.add(c.id)
    if (c.t === 'rooms' && (!c.was || !c.now || c.was.typeId !== c.now.typeId || c.was.retired !== c.now.retired)) for (const r of [c.was, c.now]) if (r) sold(r.typeId, is.today, Math.max(is.today + 1, ...is.unplaced().map(b => b.to)))
  }
  const hotel = twins(is, changes) || hotelError(is, changes)
  if (hotel) return hotel
  for (const id of rooms) {
    const l = is.h.by('stays', 'room', id).filter(s => s.from < s.to)
    for (let i = 1; i < l.length; i++) if (l[i]!.from < l[i - 1]!.to) return `Room ${is.room(id)?.number} would be booked twice on ${is.day(l[i]!.from)}.`
    if (is.room(id)?.retired && l.some(s => s.to > is.today)) return `Room ${is.room(id)!.number} is no longer part of the hotel.`
  }
  for (const [typeId, [from, to]] of nights) {
    const type = is.h.get('types', typeId)
    // Whoever is still in a room although their nights are over is really there. No rule can change that.
    if (!type || to <= is.today) continue
    const waiting = is.unplaced().filter(b => b.typeId === typeId)
    for (let d = Math.max(from, is.today); d < to; d++) {
      if (is.left(typeId, d) >= 0 || is.left(typeId, d) >= was.left(typeId, d)) continue
      const loser = waiting.findLast(b => b.from <= d && d < b.to)
      return loser ? `No room of the type ${type.name} would be left for ${is.who(loser)} on ${is.day(d)}.` : `Not enough rooms of the type ${type.name} would be left on ${is.day(d)}.`
    }
    // Enough rooms every night is not enough: whoever waits for a room needs one that is free for all of their nights.
    const those = { from: Math.max(from, is.today), to }
    if (promiseHolds(is, typeId, { nights: those }) || promise(was, typeId, { nights: those }) !== 'yes') continue
    const near = waiting.filter(b => b.from < to && b.to > from)
    const loser = near.slice(-12).findLast(b => promiseHolds(is, typeId, { nights: those, without: b.id })) ?? near.at(-1) ?? waiting.at(-1)!
    return `No room of the type ${type.name} would be free for all nights of ${is.who(loser)}.`
  }
  for (const id of bookings) {
    const b = is.booking(id)
    if (!b) continue
    const bill = is.bill(b)
    if (bill.paid < 0) return `More would be refunded to ${is.person(b)} than was paid.`
    if (bill.charged < 0) {
      const most = bill.rows.filter(r => !r.gone && r.line.cents < 0 && r.line.kind !== 'payment').sort((x, y) => x.line.cents - y.line.cents)[0]
      return `More would be taken off the bill of ${is.person(b)} than is on it.${most ? ` Take back the ${is.money(-most.line.cents)} discount first.` : ''}`
    }
    if (b.status === 'in') {
      const room = is.roomOf(b)
      if (!room) return `${is.person(b)} would be here without a room.`
      if (room.retired) return `Room ${room.number} is no longer part of the hotel.`
      const other = is.h.by('bookings', 'status', 'in').find(o => o.id !== b.id && is.roomOf(o)?.id === room.id)
      if (other) return `${is.person(other, true)} is still in ${room.number}.`
    }
    if (!isOpen(b)) {
      if (is.stays(b).some(s => s.from < s.to && s.to > (b.status === 'out' ? is.leaveDay : is.today))) return `The booking of ${is.person(b)} is over.`
      continue
    }
    if (b.prices.length < b.to - b.from) return `A night of ${is.person(b)} would have no price.`
    if (!oneRoomANight(is, b)) return `The room and the dates of ${is.person(b)} would not match.`
    // On an old bill, money can still be put right.
    if (is.guest(b).forgotten) return REMOVED
  }
  return ''
}
/** Whether a booking that has a room has one for each of its nights, and for no other. */
function oneRoomANight(l: Look, b: Booking): boolean {
  const s = l.stays(b).filter(x => x.from < x.to && (b.status === 'in' || x.to > l.today))
  if (!s.length) return b.status === 'booked'
  return s[0]!.from <= Math.max(b.from, l.today) && s.at(-1)!.to === b.to && s.every((x, i) => !i || x.from === s[i - 1]!.to)
}
/** Two rooms, kinds of rooms or colleagues that nobody could tell apart, or a hotel that nobody could manage. */
function twins(is: Look, changes: readonly Change[]): string {
  const moved = new Set(changes.flatMap(c => (c.t === 'rooms' && c.now && !c.now.retired && (!c.was || c.was.retired || c.was.number !== c.now.number || placeKey(c.was) !== placeKey(c.now)) ? [c.id] : [])))
  if (moved.size) {
    const others = is.rooms.filter(r => !moved.has(r.id))
    const [numbers, places] = [roomsByNumber(others), new Map(others.map(r => [placeKey(r), r]))]
    for (const id of moved) {
      const r = is.room(id)!
      const [twin, there] = [numbers.get(r.number), places.get(placeKey(r))]
      if (twin) return twin.number.toLowerCase() === r.number.toLowerCase() ? `There is already a room ${r.number}.` : `There is a room ${twin.number} already, and ${r.number} looks the same.`
      if (there) return `${there.number} and ${r.number} would be at the same place in the building.`
      numbers.add(r)
      places.set(placeKey(r), r)
    }
  }
  for (const c of changes) {
    if (c.t === 'types' && c.now && is.types.some(t => t.id !== c.id && sameName(t.name, c.now!.name))) return `There is already a room type called ${c.now.name}.`
    if (c.t !== 'staff') continue
    const team = is.h.all('staff').filter(s => s.active)
    const twin = c.now?.active ? team.find(s => s.id !== c.id && (sameName(s.name, c.now!.name) || (s.email && s.email.toLowerCase() === c.now!.email.toLowerCase()))) : null
    if (twin) return sameName(twin.name, c.now!.name) ? `Somebody called ${twin.name} is already on the team.` : `${twin.name} already uses that email address.`
    if (c.was?.active && c.was.role === 'manager' && !team.some(s => s.role === 'manager')) return `${c.was.name} is the only manager.`
  }
  return ''
}

// These count upwards or follow the clock, so an undo leaves them alone.
const KEEP: { [T in Table]?: readonly string[] } = { hotel: ['nextRef', 'openDay', 'clockShift'] }
// What belongs to one day only. On the next day it means nothing any more.
const TODAY: { [T in Table]?: readonly string[] } = { rooms: ['clean', 'cleanSince', 'cleanedBy', 'cleanerId', 'cleanOrder', 'dnd', 'dndSince'], bookings: ['waitingSince'], staff: ['awayOn'] }
// Where a room is on a list follows from whose list it is on, and that follows from how clean the room is. Only what comes first has to be unchanged.
const FOLLOWS: Record<string, readonly string[]> = { cleanOrder: ['cleanerId', 'clean'], cleanerId: ['clean'], cleanSince: ['clean'], cleanedBy: ['clean'], dndSince: ['dnd'] }
const CLEANING = ['clean', 'cleanSince', 'cleanedBy', 'cleanerId', 'cleanOrder']
const NEWER = 'Something else changed since then. Undo the newer change first.'
/** What is in the way cannot be taken back itself: a message, for example, or something that somebody took back since then. */
export const STUCK = 'Something else changed since then, so this cannot be taken back any more. Change it by hand instead.'

/** Something from the record: what it changed, which jobs did it, and when. */
export interface Past {
  changes: readonly Change[]
  jobs: readonly string[]
  at: number
}

/** Puts back what an entry changed, if nobody has changed it since. */
export function undo(state: HotelState, { changes: each, jobs, at }: Past, { now, by, seed }: Context): Outcome {
  // The record keeps what every step did. Only what they did together can still be there.
  const changes = inCurrency(squash(each), state.hotel.currency)
  const no = (error: string): Outcome => ({ ok: false, error, at: 0 })
  /** key: only this of it is in the way. */
  const newer = (c: Change, key?: string): Outcome => held({ t: c.t, id: c.id, key, booking: ((c.now ?? c.was) as { bookingId?: Id } | null)?.bookingId })
  const held = (blocked: Blocked): Outcome => ({ ok: false, error: NEWER, at: 0, blocked })
  for (const j of jobs.map(jobOf)) {
    const right = j && notAllowed(j, by)
    if (right) return no(right)
    if (j?.final) return no(j.final)
  }
  // Everybody can say that they are not here today themselves. The front desk says it for others.
  if (by.role === 'cleaner' && changes.some(c => c.t === 'staff' && c.id !== by.id)) return no('Only the front desk can do that for somebody else.')
  const l = Look.at(state, now)
  const { today } = momentAt(state.hotel, at)
  const instead = jobs.includes('checkIn') ? 'Take back the check-in instead.' : !jobs.includes('checkOut') ? 'Change it instead.' : today === l.today - 1 ? 'Bring the booking back instead.' : 'Make a new booking instead.'
  const late = today < l.today ? `That was on ${l.day(today)}. ${instead}` : ''
  const w = new Work(state.fork(), now, by, seed)
  const bill = linesBack(state, w, changes)
  // A room gets dirty because somebody left it. What a cleaner has done there since then stays true when the guest goes back.
  const cleaned = new Set<string>()
  const peopled = new Set(changes.flatMap(c => (c.t === 'stays' ? [c.was, c.now].flatMap(s => s?.roomId ?? []) : c.t === 'bookings' ? state.by('stays', 'booking', c.id).map(s => s.roomId) : [])))
  for (const c of [...changes].reverse()) {
    const row = state.get(c.t, c.id) as unknown as Record<string, unknown> | undefined
    if (!c.was && c.now) {
      if (c.t === 'lines') {
        if (!row || !bill.turn(c.now)) return newer(c)
        continue
      }
      if (APPEND_ONLY.has(c.t)) return no('A message that was sent cannot be taken back.')
      // A new guest who has booked again since then stays known.
      if (c.t === 'guests' && (w.state.by('bookings', 'guest', c.id).length || w.state.by('threads', 'guest', c.id).length)) continue
      if (!row || !same(row, c.now)) return newer(c)
      const written = c.t === 'bookings' ? standing(w.state.by('lines', 'booking', c.id)) : []
      if (written.some(r => !r.gone)) return no('There is something on this bill already, so the booking has to stay. Cancel it instead.')
      // Nothing on a bill is ever thrown away, not even what was taken back. So the booking stays too, as cancelled.
      if (written.length) w.set('bookings', c.id, { status: 'cancelled', inAt: null, waitingSince: null })
      else w.drop(c.t, c.id)
    } else if (c.was && !c.now) {
      if (row) return newer(c)
      w.add(c.t, c.was as never)
    } else if (c.was && c.now) {
      if (!row) return newer(c)
      const was = c.was as unknown as Record<string, unknown>
      const then = c.now as unknown as Record<string, unknown>
      if (row['retired'] && !then['retired']) return newer(c, 'retired')
      // Nights in a room belong together: a part of them cannot go back alone.
      if (c.t === 'stays' && !same(row, then)) return newer(c)
      // How somebody left belongs together too. They may have come back since then, and left in another way.
      if (c.t === 'bookings' && was['status'] !== then['status'] && ['outAt', 'endedAt', 'bookedTo', 'letOff'].some(k => !same(row[k], then[k]))) return newer(c)
      const differs = new Set(Object.keys(then).filter(k => !same(was[k], then[k]) && !KEEP[c.t]?.includes(k)))
      const patch: Record<string, unknown> = {}
      if (c.t === 'rooms' && peopled.has(c.id) && row['clean'] !== then['clean']) cleaned.add(c.id)
      for (const k of differs) {
        if (late && TODAY[c.t]?.includes(k)) continue
        if (cleaned.has(c.id) && CLEANING.includes(k)) continue
        // Nobody waits for a room after they have left.
        if (k === 'waitingSince' && !['booked', 'in'].includes((patch['status'] ?? row['status']) as string)) continue
        if (!same(row[k], then[k]) && !FOLLOWS[k]?.some(x => differs.has(x))) {
          // Its place on a list only matters when somebody said that it comes next.
          if (k === 'cleanOrder' && !jobs.includes('cleanFirst')) continue
          return newer(c, k)
        }
        patch[k] = was[k] ?? null
      }
      // The nights that are over stay with the type they were sold as, as when somebody changes it back by hand.
      if (c.t === 'rooms' && 'typeId' in patch) Object.assign(patch, retyped(l, l.room(c.id)!, c.was.typeId))
      if (c.t === 'bookings' && row['status'] !== then['status'] && ['from', 'to', 'prices', 'typeId'].some(k => k in patch)) return newer(c)
      if (row['waitingSince'] && patch['status'] && patch['status'] !== 'booked' && !('waitingSince' in patch)) patch['waitingSince'] = null
      if (Object.keys(patch).length) w.set(c.t, c.id, patch as never)
    }
  }
  for (const c of changes) if (c.t === 'bookings' && c.now && !isLive(c.now) && c.was && isLive(c.was)) dropFees(w, c.id)
  // Nobody cleans a room any longer when its guest comes back into it.
  for (const id of cleaned) if (w.state.get('rooms', id)!.clean === 'cleaning' && !l.guestIn(id) && Look.at(w.state, now).guestIn(id)) w.set('rooms', id, { clean: 'dirty', cleanSince: null })
  signs(w, l, now)
  cleaningAgain(w, now, changes)
  // Whoever is in the house waits only as long as their room is not ready.
  for (const b of w.state.by('bookings', 'status', 'in')) {
    if (b.waitingSince === null) continue
    const is = Look.at(w.state, now)
    const room = is.roomOf(b)
    if (room && is.isReady(room)) w.set('bookings', b.id, { waitingSince: null })
  }
  // A room that somebody waits for again is on a list again.
  serveWaiting(w, Look.at(w.state, now))
  const s = w.state
  const back = w.take()
  if (!back.length) return no(bill.already() || late || 'There is nothing left to undo.')
  const torn = s.torn(back)
  if (torn) return held(torn)
  // What a cancelled booking still had to pay is no part of the bill any more once the booking is back.
  const billsOf = new Set(back.flatMap(c => (c.t === 'lines' ? [c.now!.bookingId] : c.t === 'bookings' ? [c.id] : [])))
  for (const id of billsOf) {
    const b = s.get('bookings', id)
    const fee = b && isLive(b) && standing(s.by('lines', 'booking', id)).find(r => r.line.kind === 'fee' && !r.gone)
    // Either somebody has brought the booking back since then, or the fee came later.
    if (fee) return held(isLive(state.get('bookings', id)!) ? { t: 'bookings', id, key: 'status' } : { t: 'lines', id: fee.line.id, booking: id })
  }
  if (late && back.some(c => c.t === 'bookings' && c.was && c.now && c.was.status !== c.now.status && [c.was.status, c.now.status].some(x => x === 'in' || x === 'out'))) return no(late)
  if (late && lived(l, back, 'was') !== lived(l, back, 'now')) return no(late)
  const is = Look.at(s, now)
  const wrong = broken(l, is, back) || crowded(l, is)
  return wrong ? no(`That cannot be undone now. ${wrong}`) : { ok: true, state: s, done: [], changes: back }
}

/** More people than the room sleeps, who all had a bed before. By hand nobody could do that without being told. A booking that was over comes back as it was. */
function crowded(was: Look, is: Look): string {
  const small = (l: Look, b: Booking | null) => {
    const last = b && l.stays(b).findLast(s => s.from < s.to && s.to > l.today)
    const [room, type] = [l.room(last?.roomId), b && l.type(l.room(last?.roomId)?.typeId ?? b.typeId)]
    return b && isOpen(b) && type && type.sleeps < b.people ? `${room?.number ?? type.name} sleeps ${type.sleeps}. ${l.person(b)} booked for ${people(b.people)}.` : ''
  }
  for (const b of is.h.all('bookings')) {
    const [now, before] = [small(is, b), was.booking(b.id)]
    if (now && before && isOpen(before) && !small(was, before)) return now
  }
  return ''
}

/** Puts lines on bills back to how they stood before an entry. What it wrote itself is taken back, and what it took back stands again. */
function linesBack(state: HotelState, w: Work, changes: readonly Change[]) {
  const written = new Set(changes.flatMap(c => (c.t === 'lines' ? [c.id] : [])))
  const seen = new Set<Id>()
  let already = ''
  return {
    already: () => already,
    /** false: the line this one belongs to is not there. */
    turn(line: Line): boolean {
      let first: Line | undefined = line
      while (first?.voids) first = state.get('lines', first.voids)
      if (!first) return false
      if (seen.has(first.id)) return true
      seen.add(first.id)
      const all = state.by('lines', 'booking', first.bookingId)
      const next = new Map(all.flatMap(x => (x.voids ? [[x.voids, x.id] as const] : [])))
      let gone = written.has(first.id)
      if (!gone) for (let x = next.get(first.id); x && !written.has(x); x = next.get(x)) gone = !gone
      if (standing(all).find(r => r.line.id === first.id)!.gone !== gone) turnLine(w, first.id)
      // What a refund took off the bill may have gone already, when the booking came back.
      else if (!first.of) already = gone ? 'That was already taken back on the bill.' : 'That is on the bill again already.'
      return true
    },
  }
}

/** What the record says about nights that are over. Nobody can sleep somewhere else afterwards. */
const lived = (l: Look, changes: readonly Change[], side: 'was' | 'now') =>
  changes.flatMap(c => {
    const nights = (from: number, to: number) => Array.from({ length: Math.max(0, Math.min(to, l.today) - from) }, (_, i) => from + i)
    if (c.t === 'stays' && c[side]) return nights(c[side].from, c[side].to).map(d => `${c[side]!.roomId} ${d} ${c[side]!.bookingId}`)
    if (c.t === 'bookings' && c[side] && isLive(c[side])) return nights(c[side].from, c[side].from + billed(c[side]).length).map((d, i) => `${c.id} ${d} ${c[side]!.prices[i]}`)
    return []
  }).sort().join('\n')

/** The sign on a door belongs to whoever is inside. When they go back to another room, it goes with them. */
function signs(w: Work, was: Look, now: number) {
  const l = Look.at(w.state, now)
  for (const r of w.state.all('rooms')) {
    if (!r.dnd || l.guestIn(r.id)) continue
    const guest = l.booking(was.guestIn(r.id)?.id)
    const room = guest?.status === 'in' ? l.roomOf(guest) : null
    w.set('rooms', r.id, { dnd: false, dndSince: null })
    if (room) w.set('rooms', room.id, { dnd: true, dndSince: r.dndSince })
  }
}
/** Rooms that are back on a list: only on the list of somebody who is here, nobody cleans two rooms at once, and nobody goes where they should not. */
function cleaningAgain(w: Work, now: number, changes: readonly Change[]) {
  const touched = changes.flatMap(c => (c.t === 'rooms' && c.was ? [c.id] : c.t === 'stays' ? [c.was, c.now].flatMap(s => s?.roomId ?? []) : c.t === 'staff' ? w.state.by('rooms', 'cleaner', c.id).map(r => r.id) : []))
  for (const id of new Set(touched)) {
    const room = w.state.get('rooms', id)
    if (!room?.cleanerId) continue
    const l = Look.at(w.state, now)
    if (l.closedOn(room.id) || (room.dnd && (l.guestIn(room.id)?.to ?? 0) > l.today)) {
      w.set('rooms', room.id, { cleanerId: null, cleanOrder: 0, ...(room.clean === 'cleaning' && { clean: 'dirty', cleanSince: null }) })
      continue
    }
    const here = l.cleaners.some(s => s.id === room.cleanerId)
    const busy = room.clean === 'cleaning' && w.state.by('rooms', 'cleaner', room.cleanerId).some(r => r.id !== room.id && r.clean === 'cleaning')
    if (room.clean === 'cleaning' && (busy || !here)) w.set('rooms', room.id, { clean: 'dirty', cleanSince: null })
    if (here) continue
    w.set('rooms', room.id, { cleanerId: null, cleanOrder: 0 })
    giveToCleaner(w, l, room)
  }
}
