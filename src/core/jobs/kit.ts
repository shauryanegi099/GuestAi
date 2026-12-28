// What a job is, and the notebook it writes its changes in.
import { z } from 'zod'
import { weekday, weekdayName, type Day } from '../days'
import { Look, standing } from '../look'
import { mostOf } from '../money'
import type { HotelState } from '../state'
import type { Actor, Change, Id, Role, Room, Rule, Table, Tables } from '../types'
import { count, list } from '../words'

export type Group = 'Guests' | 'Money' | 'Rooms' | 'Messages' | 'Prices' | 'Hotel'

export interface Job<S extends z.ZodType = z.ZodType> {
  /** Shown to people: "Check a guest in" */
  name: string
  group: Group
  /** What Guest AI does unless a manager changes it. */
  rule: Rule
  /** Can be made stricter, never looser than "ask". */
  locked?: boolean
  /** Guest AI can never do this, whatever the rules say. */
  personOnly?: boolean
  /** Why it cannot be undone. Without it, it can. */
  final?: string
  who: readonly Role[]
  /** What it needs to know, for people. */
  needs: string
  /** What it does and when to use it, for the AI. */
  help: string
  args: S
  /** Why it cannot be done, in one plain sentence. Empty when it can. by: who wants it, where that matters. */
  check(l: Look, a: z.output<S>, by?: Actor): string
  /** Why somebody should look twice, whoever does it. */
  unusual?(l: Look, a: z.output<S>): string
  /** True when Guest AI has to ask even though its rule says "do". */
  asks?(l: Look, a: z.output<S>): boolean
  /** What it will do, and what it did. by: who does it, where that matters. */
  say(l: Look, a: z.output<S>, by?: Actor): readonly [now: string, past: string]
  /** May return the id of what it made. */
  run(w: Work, a: z.output<S>, l: Look): Id | void
}
export const job = <S extends z.ZodType>(j: Job<S>): Job<S> => j

export const EVERYONE: readonly Role[] = ['manager', 'desk', 'cleaner']
export const DESK: readonly Role[] = ['manager', 'desk']
export const MANAGER: readonly Role[] = ['manager']

export const zId = z.string().min(1).max(80)
export const zDay = z.number().int().min(0).max(100_000).describe('Whole days since 1 January 1970, in the hotel calendar')
export const zCents = z.number().int().min(1, 'Enter an amount above zero.').max(2_000_000_000, 'That amount is too large.').describe('Whole smallest units: 1250 means 12.50')

/** What somebody types. The reader of each text says how long it may be, so this only stops what no person would write. */
export const zText = z.string().max(20_000, 'That text is too long.')

/** What somebody types too much of is refused with the limit, which depends on the currency. */
export const tooMuch = (l: Look, cents: number) => (cents > mostOf(l.hotel.currency) ? `The most is ${l.money(mostOf(l.hotel.currency))}.` : '')

/** Equal in content. The order of the fields does not count, because the database gives them back in its own, and a field that is not there is the same as an empty one. */
export function same(a: unknown, b: unknown): boolean {
  const [p, q] = [a ?? null, b ?? null]
  if (p === q) return true
  if (typeof p !== 'object' || typeof q !== 'object' || !p || !q || Array.isArray(p) !== Array.isArray(q)) return false
  if (Array.isArray(p) && Array.isArray(q) && p.length !== q.length) return false
  const [x, y] = [p as Record<string, unknown>, q as Record<string, unknown>]
  return Object.keys({ ...x, ...y }).every(k => same(x[k], y[k]))
}

/** One change per row: the first "before" and the last "after". Rows that end as they began are left out. */
export function squash(changes: readonly Change[]): Change[] {
  const rows = new Map<string, Change>()
  for (const c of changes) {
    const key = `${c.t} ${c.id}`
    const old = rows.get(key)
    rows.set(key, old ? ({ ...c, was: old.was } as Change) : c)
  }
  return [...rows.values()].filter(c => !same(c.was, c.now))
}

export class Work {
  private made = 0
  private list: Change[] = []

  constructor(
    readonly state: HotelState,
    readonly now: number,
    readonly by: Actor,
    /** Random text from the caller. The same seed makes the same ids, in the browser and on the server. */
    private seed: string,
  ) {}

  id(): Id {
    return `${this.seed}-${(++this.made).toString(36)}`
  }
  add<T extends Table>(t: T, row: Tables[T]) {
    this.write(t, row.id, row)
  }
  set<T extends Table>(t: T, id: Id, patch: Partial<Tables[T]>) {
    const old = this.state.get(t, id)
    if (!old) throw new Error(`No ${t} with id ${id}`)
    // A detail that was left open stays as it was.
    this.write(t, id, { ...old, ...(Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<Tables[T]>) })
  }
  drop(t: Table, id: Id) {
    this.write(t, id, null)
  }
  private write<T extends Table>(t: T, id: Id, now: Tables[T] | null) {
    const was = this.state.get(t, id) ?? null
    this.state.put(t, id, now)
    // The record outlives the currency, so a price is written down with it.
    this.list.push({ t, id, was, now, ...((t === 'types' || t === 'rates') && { currency: this.state.hotel.currency }) } as Change)
  }
  /** The changes since the last call. */
  take(): Change[] {
    const l = squash(this.list)
    this.list = []
    return l
  }
}

/** The end of a cleaner's list. */
const nextPlace = (w: Work, staff: Id | null) => Math.max(0, ...w.state.by('rooms', 'cleaner', staff).map(r => r.cleanOrder)) + 1
export const putOnList = (w: Work, room: Id, staff: Id) => w.set('rooms', room, { cleanerId: staff, cleanOrder: nextPlace(w, staff) })
/** Between two rooms that come first there is space for others, so no room has to move when a guest begins to wait for another one. */
const SPACE = 65_536
/** Makes a room that is on a list the next one there. */
export const putFirst = (w: Work, room: Id) => w.set('rooms', room, { cleanOrder: Math.min(0, ...w.state.by('rooms', 'cleaner', w.state.get('rooms', room)!.cleanerId).map(r => r.cleanOrder)) - SPACE })
/** After a step that changed who waits for which room. A room somebody waits for comes before what was put first earlier, and behind the rooms of those who wait longer. Nobody waits for it any more: its place is given back. */
export function serveWaiting(w: Work, was: Look) {
  const wanted = (l: Look) => l.atTheDesk().flatMap(b => l.theirs(b) ?? [])
  const before = new Map(wanted(was).map(r => [r.id, r]))
  const now = wanted(Look.at(w.state, w.now)).map(r => r.id)
  const get = (id: Id) => w.state.get('rooms', id)!
  for (const id of before.keys()) if (!now.includes(id) && w.state.get('rooms', id) && get(id).cleanOrder < 0) w.set('rooms', id, { cleanOrder: nextPlace(w, get(id).cleanerId) })
  for (const [i, id] of now.entries()) {
    const l = Look.at(w.state, w.now)
    if (get(id).clean === 'dirty' && !get(id).dnd && !l.closedOn(id)) giveToCleaner(w, l, get(id))
    const { cleanerId, clean } = get(id)
    if (!cleanerId || clean === 'cleaning' || before.get(id)?.cleanerId === cleanerId) continue
    const list = w.state.by('rooms', 'cleaner', cleanerId).filter(r => r.id !== id && r.clean !== 'cleaning')
    const longer = list.filter(r => now.indexOf(r.id) >= 0 && now.indexOf(r.id) < i)
    // Without a number of its own a room comes behind those that have one, by the time at which its guest came.
    if (longer.some(r => r.cleanOrder >= 0)) continue
    const place = Math.max(-Infinity, ...longer.map(r => r.cleanOrder))
    const behind = list.map(r => r.cleanOrder).filter(n => n < 0 && n > place)
    if (!behind.length) continue
    if (!longer.length) putFirst(w, id)
    else w.set('rooms', id, { cleanOrder: Math.floor((place + Math.min(...behind)) / 2) })
  }
}
/** The cleaner with the least work today, or null when nobody cleans. */
export const leastBusy = (l: Look, h: HotelState = l.h) =>
  l.cleaners.map(s => ({ s, work: h.by('rooms', 'cleaner', s.id).reduce((n, r) => n + l.takes(r), 0) })).sort((a, b) => a.work - b.work)[0]?.s ?? null
/** Puts a room at the end of the shortest cleaning list, if nobody has it yet. */
export function giveToCleaner(w: Work, l: Look, room: Room) {
  if (w.state.get('rooms', room.id)!.cleanerId) return
  const s = leastBusy(l, w.state)
  if (s) putOnList(w, room.id, s.id)
}
/** Every room that has to be cleaned today and is on nobody's list goes on one, the most urgent first. In the morning, and whenever somebody comes who cleans. */
export function giveOut(w: Work) {
  const l = Look.at(w.state, w.now)
  for (const r of l.withoutCleaner()) giveToCleaner(w, l, r)
}
/** What somebody who begins to clean takes from the others: every room that they can begin before whoever has it. So nothing is ready later than before. What is begun or was put first stays where it is. staff: null while they have no list yet. */
export function takesOver(l: Look, staff: Id | null): Room[] {
  const others = l.cleaners.filter(s => s.id !== staff)
  const busy = new Map(others.map(s => [s.id, 0]))
  let own = 0
  return others.flatMap(s => l.plan(s.id)).sort((a, b) => a.from - b.from).flatMap(({ room, to }) => {
    const theirs = busy.get(room.cleanerId!)!
    const takes = room.clean === 'cleaning' ? to - l.time : l.takes(room)
    if (room.clean === 'cleaning' || room.cleanOrder < 0 || own >= theirs) return (busy.set(room.cleanerId!, theirs + takes), [])
    own += takes
    return [room]
  })
}
/** ", with 3 rooms from Amira" */
export function andTakes(l: Look, staff: Id | null): string {
  const rooms = takesOver(l, staff)
  const from = [...new Set(rooms.map(r => l.cleanerOf(r)!.name))]
  return rooms.length ? `, with ${rooms.length > 4 ? count(rooms.length, 'room') : list(rooms.map(r => r.number))} from ${from.length > 2 ? 'the others' : list(from)}` : ''
}
/** Somebody begins to clean, for today or for good. l: the hotel before it. */
export function joins(w: Work, l: Look, staff: Id) {
  for (const r of takesOver(l, staff)) putOnList(w, r.id, staff)
  giveOut(w)
}
/** A room becomes one of another type. The nights that are over stay with the old one. */
export function retyped(l: Look, r: Room, typeId: Id): Partial<Room> {
  const earlier = r.earlier ?? []
  // After two changes on one day, nobody has slept in between. When the second one turns the first one back, nothing is left of either.
  const slept = typeId !== r.typeId && Math.max(r.since, ...earlier.map(e => e.until)) < l.today
  const back = earlier.at(-1)?.until === l.today && earlier.at(-1)!.typeId === typeId
  return { typeId, ...(slept && { earlier: [...earlier, { typeId: r.typeId, until: l.today }] }), ...(back && { earlier: earlier.length > 1 ? earlier.slice(0, -1) : null }) }
}
/** Somebody stops cleaning, for today or for good. Their rooms go to the others, and what they had begun begins again. */
export function shareOut(w: Work, l: Look, staff: Id) {
  const rooms = l.order(staff)
  for (const r of rooms) w.set('rooms', r.id, { cleanerId: null, cleanOrder: 0, ...(r.clean === 'cleaning' && { clean: 'dirty' as const, cleanSince: null }) })
  const others = l.cleaners.filter(s => s.id !== staff)
  rooms.forEach((r, i) => {
    const s = others[i % others.length]
    if (s) putOnList(w, r.id, s.id)
  })
}

/** Takes a line on a bill back, or puts it back when it was taken back already. Nothing is ever removed, so both are one more line. id: the line that was written first. */
export function turnLine(w: Work, id: Id): Id {
  const line = w.state.get('lines', id)!
  const { gone, last } = standing(w.state.by('lines', 'booking', line.bookingId)).find(r => r.line.id === id)!
  const next = w.id()
  w.add('lines', { ...line, id: next, text: `${gone ? 'Put back' : 'Taken back'}: ${line.text}`, cents: -w.state.get('lines', last)!.cents, at: w.now, by: w.by.name, voids: last, of: null })
  return next
}

/** Several sentences in a row, without the empty ones. */
export const sentences = (...parts: readonly string[]) => parts.filter(Boolean).join(' ')

/** "on Thu 24 Dec", "on Thu 24 Dec and Sat 26 Dec", "every night from Fri 25 Dec to Sat 2 Jan", "every Fri and Sat from Fri 25 Dec to Sat 30 Jan" */
export function onNights(l: Look, days: readonly Day[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b)
  if (d.length <= 3) return `on ${list(d.map(x => l.day(x)))}`
  const [first, last] = [d[0]!, d[d.length - 1]!]
  const span = `from ${l.day(first)} to ${l.day(last)}`
  if (last - first === d.length - 1) return `every night ${span}`
  const has = new Set(d.map(weekday))
  const whole = Array.from({ length: last - first + 1 }, (_, i) => first + i).filter(x => has.has(weekday(x))).length === d.length
  // Monday first, as people say it.
  const names = (l: readonly number[]) => list([...l].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(n => weekdayName(n + 3, true)))
  if (whole && has.size < 5) return `every ${names([...has])} ${span}`
  if (whole) return `every night but ${names([0, 1, 2, 3, 4, 5, 6].filter(n => !has.has(n)))} ${span}`
  return `on ${count(d.length, 'night')} between ${l.day(first)} and ${l.day(last)}`
}
