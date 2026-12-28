// What housekeeping shows: who cleans which room when, who waits for it, and in which words. Pure, so that every situation can be tested without a screen.
import { sayTime, type Minutes } from '@/core/days'
import { JOBS, step, type Step } from '@/core/jobs'
import type { CleaningJob, Look } from '@/core/look'
import { CLEAN, type Actor, type Booking, type Clean, type Id, type Notice, type Room, type Staff } from '@/core/types'
import { count, list, people } from '@/core/words'
import { closedText } from '../../open/room/state'
import { expected } from '../../parts/guest'

export type Tab = 'todo' | 'clean' | 'checked' | 'all'
export const tabOf = (text: string | undefined): Tab => (text === 'clean' || text === 'checked' || text === 'all' ? text : 'todo')

/** One room on a list. */
export interface Slot {
  room: Room
  /** When it will probably be cleaned. A room that nobody has yet has no hour. */
  from: Minutes
  to: Minutes
  /** Somebody is cleaning it. */
  now: boolean
  /** Nobody gets to it before cleaning ends. */
  over: boolean
  /** Whoever gets it today. */
  next: Booking | null
  /** They are here before it is ready. */
  late: boolean
  /** The guest who leaves it first. */
  inside: Booking | null
  /** They should have left already. */
  still: boolean
  /** The guest lives there and stays, so it is only freshened up. */
  service: boolean
}
export interface Lane {
  /** null: on nobody's list. */
  staff: Staff | null
  slots: Slot[]
}

/** Who goes into which room today. Whoever stands at the desk already comes first. */
export function comingInto(l: Look): ReadonlyMap<Id, Booking> {
  const out = new Map<Id, Booking>()
  for (const b of [...l.atTheDesk(), ...l.missed().filter(b => !l.tooLate(b)), ...l.arriving()]) {
    const id = l.roomOf(b)?.id
    if (id && !out.has(id)) out.set(id, b)
  }
  return out
}

export function lanesOf(l: Look): Lane[] {
  const coming = comingInto(l)
  // Where nobody has a list no room has an hour. Only somebody who stands at the desk already waits for it then.
  const listed = hasCleaners(l)
  const slot = (room: Room, j: Partial<CleaningJob>, now: boolean): Slot => {
    const next = coming.get(room.id) ?? null
    const guest = l.guestIn(room.id)
    const inside = guest && guest.id !== next?.id && guest.to <= l.today ? guest : null
    return { room, from: j.from ?? 0, to: j.to ?? 0, now, over: !!j.over, next, late: !!next && !!l.lateFor(next) && (listed || next.waitingSince !== null), inside, still: !!inside && l.tooLate(inside), service: !!guest && guest.to > l.today && guest.waitingSince === null }
  }
  const lanes: Lane[] = l.h.all('staff').filter(x => l.cleaners.includes(x) || l.order(x.id).length > 0).map(staff => ({ staff, slots: l.plan(staff.id).map(j => slot(j.room, j, j.room.clean === 'cleaning')) }))
  const loose = l.withoutCleaner().map(r => slot(r, {}, r.clean === 'cleaning'))
  return loose.length ? [...lanes, { staff: null, slots: loose }] : lanes
}
/** Whoever cleans rooms here and is not here today. */
export const awayToday = (l: Look): Staff[] => l.h.all('staff').filter(x => x.active && x.role === 'cleaner' && x.awayOn === l.today)
export const slotsOf = (lanes: readonly Lane[]): Slot[] => lanes.flatMap(x => x.slots)

// ---- the hours
export interface Scale {
  from: Minutes
  to: Minutes
}
const HOUR = 60
/** The hours that are drawn: a little of what is over, and all that is planned. */
export function scaleOf(l: Look, lanes: readonly Lane[]): Scale {
  const all = lanes.flatMap(x => (x.staff ? x.slots.filter(j => !j.over) : []))
  const starts = Math.min(...all.map(j => j.from), l.time + 3 * HOUR)
  // In the middle of the night the morning is what counts.
  const from = starts > l.time + 90 ? starts - 30 : Math.max(l.time - 75, Math.min(l.time - 20, starts))
  const to = Math.max(from + 3 * HOUR, ...all.map(j => j.to + 5))
  return { from, to: Math.ceil(to / HOUR) * HOUR }
}
export const placeOf = ({ from, to }: Scale, at: Minutes) => Math.min(1, Math.max(0, (at - from) / Math.max(1, to - from)))
/** The full hours under the line, as many as there is room for. */
export function hoursOf({ from, to }: Scale): Minutes[] {
  const every = to - from > 13 * HOUR ? 2 : 1
  const out: Minutes[] = []
  for (let h = Math.ceil((from + 10) / HOUR); h * HOUR < to; h++) if (h % every === 0) out.push(h * HOUR)
  return out
}

// ---- in words
const rooms = (n: number) => count(n, 'room')
/** "1:00 pm", "waiting since 12:05 pm", "expected since Wed 23 Dec" */
export function comesText(l: Look, b: Booking): string {
  if (b.waitingSince !== null) return `waiting since ${sayTime(l.clock(b.waitingSince).minutes)}`
  return b.from < l.today ? `expected since ${l.day(b.from)}` : sayTime(expected(l, b))
}
/** What is short enough for a narrow bar. */
export const comesShort = (l: Look, b: Booking) => (b.waitingSince !== null || b.from < l.today ? 'waits' : sayTime(expected(l, b)))

const leavesText = (l: Look, b: Booking) => (l.tooLate(b) ? l.shouldHaveLeft(b) : `leaves by ${sayTime(l.leavesBy(b))}`)
/** Who has the room today, and who after them. The room stands beside it, so that two guests with the same name need nothing more: "Nora Pelletier leaves by 11:00 am, then Greta Holm, 6:00 pm" */
export function tonightOf(l: Look, room: Room, next: Booking | null): string {
  const inside = l.guestIn(room.id)
  const then = next && next.id !== inside?.id ? `${l.name(next)}, ${comesText(l, next)}` : ''
  if (inside) {
    // They wait outside until it is clean.
    if (inside.waitingSince !== null) return `${l.name(inside)}, ${comesText(l, inside)}`
    const own = inside.to > l.today ? `${l.name(inside)} stays until ${l.day(inside.to)}` : `${l.name(inside)} ${leavesText(l, inside)}`
    return then ? `${own}, then ${then}` : own
  }
  const closed = l.closure(room.id)
  if (closed && l.stateOf(room) === 'closed') return `Closed ${closedText(l, closed)}`
  return then || 'Empty'
}
/** Who waits for a room that has to be cleaned. */
export function whoOf(l: Look, j: Slot): string {
  if (!j.next && !l.guestIn(j.room.id)) return 'Nobody waiting'
  return `${tonightOf(l, j.room, j.next)}${j.late && j.next?.waitingSince === null ? ', too late' : ''}`
}
export function timeOf(j: Slot, planned = true): string {
  if (j.now) return planned ? `Now, until ${sayTime(j.to)}` : 'Now'
  if (!planned) return 'Nobody has it yet'
  if (j.over) return 'Not today any more'
  return j.still ? 'When they have left' : `${sayTime(j.from)} to ${sayTime(j.to)}`
}
/** Who cleans a room, and until when. */
const cleansOf = (j: Slot, staff: Staff | null) =>
  !staff ? 'Nobody has it yet' : j.now ? `${staff.name} cleans it now, until ${sayTime(j.to)}` : j.over ? `${staff.name} does not get to it today` : j.still ? `${staff.name} cleans it when they have left` : `${staff.name}, ${timeOf(j)}`
/** Everything about a room in one line, for the pointer. */
export const saysOf = (l: Look, j: Slot, staff: Staff | null) => `${j.room.number}, ${l.type(j.room.typeId).name}. ${cleansOf(j, staff)}. ${whoOf(l, j)}.`
/** What a bar on the hours leaves out, for whoever listens. The bar itself says the number, and who comes next at what time. */
export function restSays(l: Look, j: Slot, staff: Staff | null): string {
  const who = whoOf(l, j)
  const seen = j.next && who === `${l.name(j.next)}, ${comesShort(l, j.next)}`
  return `${cleansOf(j, staff)}.${seen ? '' : ` ${who}.`}`
}
/** "6 rooms, until 3:40 pm" */
export function loadOf(lane: Lane): string {
  const { slots } = lane
  if (!slots.length) return 'Nothing to clean'
  // They go on a list by themselves when the guests are checked out.
  if (!lane.staff) return slots.every(j => j.inside) ? `${rooms(slots.length)}, given out when guests leave` : rooms(slots.length)
  const over = slots.filter(j => j.over).length
  if (over) return `${rooms(slots.length)}, ${over === slots.length ? 'none of them today' : `${over} not today`}`
  return `${rooms(slots.length)}, until ${sayTime(Math.max(...slots.map(j => j.to)))}`
}

/** Guests of today whose room is not ready when they come. */
export const lateGuests = (l: Look): Booking[] => [...comingInto(l).values()].filter(b => l.lateFor(b))
export function titleOf(l: Look, lanes: readonly Lane[]): string {
  const all = slotsOf(lanes).length
  // Without anybody who cleans no room has an hour, so nobody can say what is late.
  if (all && !hasCleaners(l)) return `${rooms(all)} to clean`
  const late = lateGuests(l).length
  if (late) return `${rooms(late)} will be late`
  return !all ? 'Every room is clean' : l.cleaningHours ? 'Every room is on time' : `${rooms(all)} left for tomorrow`
}
export const hasCleaners = (l: Look) => l.h.all('staff').some(x => x.active && x.role === 'cleaner')

/** What the page says when nothing needs a decision. */
export function restOf(l: Look, lanes: readonly Lane[]): string {
  const all = slotsOf(lanes)
  if (!all.length) {
    const b = l.leaving().find(x => l.roomOf(x))
    if (b) return `Next: ${l.roomOf(b)!.number}, when ${l.person(b, true)} leaves${l.tooLate(b) ? '' : ` by ${sayTime(l.leavesBy(b))}`}.`
    const tomorrow = l.staying().filter(x => x.to === l.today + 1).length
    return tomorrow ? `Tomorrow ${count(tomorrow, 'guest')} ${tomorrow === 1 ? 'leaves' : 'leave'}.` : 'Nobody leaves today or tomorrow.'
  }
  if (!hasCleaners(l)) return 'Nobody cleans here yet. A colleague who does gets a list of their own, and every room its time.'
  const { cleanUntil } = l.hotel
  if (!l.cleaningHours) return `Cleaning ended at ${sayTime(cleanUntil)}. ${lateGuests(l).length ? `${rooms(all.length)} ${all.length === 1 ? 'is' : 'are'} left, and shared out again in the morning.` : `${all.length === 1 ? 'It goes' : 'They go'} on new lists in the morning.`}`
  const planned = all.filter(j => j.to > 0 && !j.over)
  const free = all.filter(j => !j.next && !j.service).length
  const over = all.filter(j => j.over).length
  const ends = planned.length ? `The last one is ready about ${sayTime(Math.max(...planned.map(j => j.to)))}` : ''
  const nobody = free === all.length ? 'Nobody waits for them today.' : free ? `Nobody waits for ${free} of them.` : ''
  return [`${rooms(all.length)} to clean.`, over ? `${over} of them will not be done by ${sayTime(cleanUntil)}.` : ends && `${ends}.`, nobody].filter(Boolean).join(' ')
}

// ---- moving a room to another list, or to the front
export interface Place {
  /** null: on nobody's list. */
  staff: Id | null
  /** Before everything that has not begun. */
  first: boolean
}
/** What brings a room there, the best way first. The next one counts when one is not possible. */
export function waysTo(room: Room, { staff, first }: Place): Step[][] {
  const give = step('cleaner', { room: room.id, staff })
  const next = step('cleanFirst', { room: room.id })
  if (room.cleanerId === staff) return first && staff ? [[next]] : []
  return staff && first ? [[give, next], [give]] : [[give]]
}
const jobIn = (l: Look, room: Id) => {
  const r = l.room(room)
  return r?.cleanerId ? l.plan(r.cleanerId).find(j => j.room.id === room) : undefined
}
/** What it means when a room goes there: when it is ready then, for whom, and who would have to wait because of it. */
export function meansOf(was: Look, then: Look, room: Room): string {
  const j = jobIn(then, room.id)
  const next = comingInto(then).get(room.id)
  const comes = !next ? '' : next.waitingSince !== null ? `${then.name(next)} is waiting for it.` : `${then.name(next)} comes at ${sayTime(expected(then, next))}.`
  const staff = then.cleanerOf(then.room(room.id)!)
  const known = new Set(lateGuests(was).map(b => b.id))
  const worse = lateGuests(then).filter(b => !known.has(b.id) && b.id !== next?.id)
  const others = worse.length ? `${list(worse.slice(0, 2).map(b => then.roomOf(b)!.number))}${worse.length > 2 ? ` and ${worse.length - 2} more` : ''} would then be too late.` : ''
  const ready = !staff || !j ? 'Nobody cleans it then.' : j.over ? `${staff.name} does not get to it before ${sayTime(then.hotel.cleanUntil)}.` : j.late ? `${staff.name} cleans it when they have left.` : `${room.number} is then ready at ${sayTime(j.to)}.`
  return [ready, comes, others].filter(Boolean).join(' ')
}
/** Every room that nobody has goes to whoever is done first. */
export function shareOut(l: Look, lanes: readonly Lane[]): Step[] {
  const loose = lanes.find(x => !x.staff)?.slots.filter(j => !j.now) ?? []
  const ends = l.cleaners.map(x => ({ id: x.id, end: Math.max(l.time, l.hotel.cleanFrom, ...l.plan(x.id).map(j => j.to)) }))
  if (!ends.length) return []
  return loose.map(({ room }) => {
    const who = ends.reduce((a, b) => (b.end < a.end ? b : a))
    who.end += l.takes(room)
    return step('cleaner', { room: room.id, staff: who.id })
  })
}
/** The next step of a room on the lists: it is clean, or it comes next. Where nobody has a list, whoever cleaned it says so. null: its guest has to leave first. */
export function nextStep(l: Look, j: Slot): { text: string; steps: Step[] } | null {
  const clean = { text: 'It is clean', steps: [step('clean', { room: j.room.id, to: 'clean' })] }
  if (j.now) return clean
  if (l.cleaners.length) return { text: 'Do next', steps: [step('cleanFirst', { room: j.room.id })] }
  return j.inside ? null : clean
}

// ---- the table
export interface Line {
  room: Room
  next: Booking | null
}
export function linesOf(l: Look, tab: Tab, lanes: readonly Lane[]): Line[] {
  const coming = comingInto(l)
  const todo = new Set(slotsOf(lanes).map(j => j.room.id))
  const own = (r: Room) => tab === 'all' || (tab === 'todo' ? todo.has(r.id) : !todo.has(r.id) && r.clean === tab)
  return l.rooms.filter(own).map(room => ({ room, next: coming.get(room.id) ?? null }))
}
/** How many rooms each list has. Hotels without a second look never hear about it. */
export function countsOf(l: Look, lanes: readonly Lane[]): { key: Tab; text: string; count: number }[] {
  const todo = new Set(slotsOf(lanes).map(j => j.room.id))
  const n = { clean: 0, checked: 0 }
  for (const r of l.rooms) if (!todo.has(r.id) && (r.clean === 'clean' || r.clean === 'checked')) n[r.clean]++
  return [
    { key: 'todo', text: 'To clean', count: todo.size },
    { key: 'clean', text: 'Clean', count: n.clean },
    ...(l.hotel.secondLook || n.checked ? [{ key: 'checked' as const, text: 'Checked', count: n.checked }] : []),
    { key: 'all', text: 'All rooms', count: l.rooms.length },
  ]
}
export const STATES = Object.keys(CLEAN) as Clean[]
/** Why a room cannot be marked like that now. '': it can. */
export const whyNot = (l: Look, room: Room, to: Clean, by: Actor) => JOBS.clean.check(l, { room: room.id, to }, by)
export const whyNotGive = (l: Look, room: Room, staff: Id | null, by: Actor) => JOBS.cleaner.check(l, { room: room.id, staff }, by)

/** The same for several rooms: what can be done, and why the others stay as they are. */
export function forAll(all: readonly Room[], why: (r: Room) => string, how: (r: Room) => Step): { steps: Step[]; left: string } {
  const no = all.map(why)
  const steps = all.filter((_, i) => !no[i]).map(how)
  const left = no.filter(Boolean)
  if (!left.length) return { steps, left: '' }
  if (left.length === 1) return { steps, left: left[0]! }
  const same = left.every(x => / is already /.test(x)) ? 'They are already like that.' : left.every(x => / is not on a cleaning list/.test(x)) ? 'They are on no list.' : left[0]!
  return { steps, left: steps.length ? `${left.length} of them stay as they are.` : same }
}

// ---- what was seen in the rooms
export interface Seen {
  notice: Notice
  room: Room
}
export const reported = (l: Look): Seen[] =>
  l.notices().flatMap(notice => {
    const room = l.room(notice.roomId)
    return room && !room.retired ? [{ notice, room }] : []
  })
/** Rooms where nobody goes in, because the guest does not want it. */
export const shut = (l: Look): Room[] => l.rooms.filter(r => r.dnd && l.guestIn(r.id))

// ---- on the phone of somebody who cleans. They see no names.
export interface Mine {
  slot: Slot
  /** Who waits, or what is special about it. */
  says: string
  more: string
  /** What comes now. null: somebody else has to do something first. */
  go: { text: string; to: 'cleaning' | 'clean' } | null
  /** The guest was not checked out yet, but nobody is in there any more. */
  empty: boolean
}
export function mineOf(l: Look, me: Actor): { mine: Mine | null; then: Slot[] } {
  const [first, ...then] = lanesOf(l).find(x => x.staff?.id === me.id)?.slots ?? []
  if (!first) return { mine: null, then: [] }
  const { room, inside, next } = first
  const n = room.number
  const guest = l.guestIn(room.id)
  const waits = next?.waitingSince != null ? next : guest?.waitingSince != null ? guest : null
  const says = waits ? `A guest is waiting since ${sayTime(l.clock(waits.waitingSince!).minutes)}, ${party(waits)}.`
    : inside ? (first.still ? `The guest ${l.shouldHaveLeft(inside)}.` : `The guest leaves by ${sayTime(l.leavesBy(inside))}.`)
    : first.service ? 'The guest stays. Only freshen it up.'
    : next ? nextSays(l, next, 'The next guest')
    : 'Nobody waits for it today.'
  const more = inside && next && !waits ? nextSays(l, next, 'Then a guest') : ''
  return { mine: { slot: first, says, more, go: inside ? null : first.now ? { text: `${n} is clean`, to: 'clean' } : { text: `Start ${n}`, to: 'cleaning' }, empty: !!inside }, then }
}
/** "2 people", never on two lines */
const party = (b: Booking) => people(b.people).replace(' ', '\u00a0')
const nextSays = (l: Look, b: Booking, who: string) => (b.from < l.today || expected(l, b) <= l.time ? `${who} can come at any moment, ${party(b)}.` : `${who} comes at ${sayTime(expected(l, b))}, ${party(b)}.`)
/** One of the rooms after it, without names. */
export function thenOf(l: Look, j: Slot): string {
  if (j.service) return 'The guest stays'
  if (j.next) return j.next.waitingSince !== null ? 'A guest is waiting' : `A guest comes at ${sayTime(expected(l, j.next))}`
  return j.inside ? (j.still ? 'The guest is still there' : `The guest leaves by ${sayTime(l.leavesBy(j.inside))}`) : 'Nobody waits for it'
}
/** Somebody else was faster. It is worked out from the hotel as it is now, so it is right as soon as that has arrived. */
export function lostTo(l: Look, id: Id, me: Actor): string {
  const r = l.room(id)
  if (!r) return ''
  const who = (x: Id | null) => l.h.get('staff', x)?.name ?? 'Somebody'
  if (r.clean === 'cleaning' && r.cleanerId !== me.id) return `${who(r.cleanerId)} has already started ${r.number}.`
  if (r.clean === 'clean' || r.clean === 'checked') return `${r.cleanedBy && r.cleanedBy !== me.id ? who(r.cleanedBy) : 'Somebody'} marked ${r.number} as clean before you.`
  return `${r.number} was changed by somebody else a moment ago.`
}
/** Clean rooms that need the eyes of a second person. */
export const toCheck = (l: Look, me: Actor): Room[] => (l.hotel.secondLook ? l.rooms.filter(r => r.clean === 'clean' && !l.guestIn(r.id) && l.stateOf(r) !== 'closed' && !JOBS.clean.check(l, { room: r.id, to: 'checked' }, me)) : [])
