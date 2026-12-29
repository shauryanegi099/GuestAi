// Reading the hotel at one moment: who is where, what is free, what it costs. Screens, jobs and Guest AI all ask here.
import { clockIn, sayTime, shortDay, type Day, type Minutes } from './days'
import { money, unitOf, type Cents } from './money'
import type { HotelState } from './state'
import { selling, sparing } from './place'
import { findIn } from './find'
import { roomsByNumber } from './read'
import { chargedTo, NOTHING, onTopOf, sumUp, taxesOn, type Charge, type With } from './tax'
import { STATUS, type Booking, type Guest, type Hotel, type Id, type Line, type Notice, type Room, type RoomState, type RoomType, type Staff, type Stay, type Tax, type Thread } from './types'
import { count, lowerFirst, nameKey, natural, sameName } from './words'

export interface Moment {
  /** Real time, milliseconds. */
  now: number
  /** The hotel day. At 1 am it is still yesterday. */
  today: Day
  /** Minutes after midnight of the hotel day, so 1 am at night is 1500. */
  time: Minutes
}
export function momentAt(hotel: Hotel, now: number): Moment {
  const c = clockIn(hotel.timezone, now + hotel.clockShift)
  return c.minutes < hotel.dayStarts ? { now, today: c.day - 1, time: c.minutes + 1440 } : { now, today: c.day, time: c.minutes }
}

/** gone: it was taken back. last: the line that has to be taken back to change that. */
export interface BillRow {
  line: Line
  gone: boolean
  last: Id
}
export interface Bill {
  /** The room for all nights. */
  room: Cents
  /** used false: the guest gave this night up, and it stays on the bill. onTop: what taxes and fees add to it. */
  nights: { day: Day; cents: Cents; onTop: Cents; used: boolean }[]
  /** The nights, with what comes on top of them. Everything else on the bill was sold or taken off by somebody. */
  stay: Cents
  /** Taxes and fees, in the order of the settings. Some of them are in the prices already. */
  taxes: Charge[]
  /** What comes off the prices because this guest pays no taxes, and there are some in them. */
  spared: Cents
  /** Everything else, oldest first. */
  rows: BillRow[]
  charged: Cents
  paid: Cents
  /** Above zero: the guest still owes it. Below zero: the hotel does. */
  due: Cents
}
export interface Night {
  sold: number
  closed: number
  free: number
  total: number
}
export interface Check {
  key: 'room' | 'clean' | 'report' | 'id' | 'pay' | 'owes'
  ok: boolean
  /** Not needed for check-in, only good to know. */
  soft: boolean
  text: string
}
export interface CleaningJob {
  room: Room
  from: Minutes
  to: Minutes
  /** The guest who has to leave first. */
  waitsFor: Booking | null
  /** The guest should have left by now, so nobody knows when it can begin. The times count from now. */
  late: boolean
  /** It would only be done after cleaning ends, so nobody promises it for today. */
  over: boolean
  /** Only a fresh up for a guest who stays. */
  service: boolean
}

export const isLive = (b: Booking) => b.status !== 'cancelled' && b.status !== 'noshow'
/** They are still to come, or here. */
export const isOpen = (b: Booking) => b.status === 'booked' || b.status === 'in'
export const nightsOf = (b: { from: Day; to: Day }) => b.to - b.from
/** The price of every night on the bill, starting with the first one. */
export const billed = (b: Booking): readonly Cents[] => (!isLive(b) ? [] : b.letOff ? b.prices.slice(0, Math.max(0, nightsOf(b))) : b.prices)
/** The entries on a bill as they stand now. */
export function standing(lines: readonly Line[]): BillRow[] {
  const next = new Map(lines.flatMap(x => (x.voids ? [[x.voids, x.id] as const] : [])))
  return lines.filter(x => !x.voids).map(line => {
    let [last, gone] = [line.id, false]
    for (let x = next.get(last); x; x = next.get(last)) [last, gone] = [x, !gone]
    return { line, gone, last }
  })
}
export const rateId = (typeId: Id, day: Day) => `${typeId}:${day}`
/** A sentence with one end, whatever somebody typed there. */
export const ended = (text: string) => (/[.!?…。！？]["'”’)]?$/u.test(text) ? text : `${text}.`)
const meets = (s: Stay, from: Day, to: Day) => s.from < s.to && s.from < to && from < s.to
/** The balance of a booking that is over. It only changes with one of its lines. */
const balances = new WeakMap<Booking, { lines: readonly Line[]; taxes: readonly Tax[]; due: Cents }>()
/** The hotel day on which something was written on a bill. Reading a clock takes a while. */
const written = new WeakMap<Line, Day>()
/** Most hotels change their taxes once a year, and every other change of the hotel brings the same ones again. */
export const sameTaxes = (a: readonly Tax[], b: readonly Tax[]) => a === b || (a.length === b.length && a.every((t, i) => t === b[i] || JSON.stringify(t) === JSON.stringify(b[i])))
/** " with taxes" behind a sum that has more in it than the price. */
const withWhat = (all: readonly Charge[]) => {
  const own = all.filter(c => !c.tax.included && c.cents)
  return !own.length ? '' : own.every(c => c.tax.fee) ? ' with fees' : own.some(c => c.tax.fee) ? ' with taxes and fees' : ' with taxes'
}

export class Look implements Moment {
  readonly now: number
  readonly today: Day
  readonly time: Minutes
  private inside: Map<Id, Booking> | null = null
  private byNight = new Map<Day, Map<Id, Night>>()
  private later: ReturnType<Look['nightsAhead']> | null = null
  private plans = new Map<Id, CleaningJob[]>()
  private waiting: Booking[] | null = null
  private begun: Booking[] | null = null
  private open: readonly Room[] | null = null
  private numbers: { get: (number: string) => Room | undefined } | null = null
  private coming: Map<Id, Minutes> | null = null
  private seen: Map<Id, Notice> | null = null
  private spared = new Map<string, (room: Room) => boolean>()

  constructor(
    readonly h: HotelState,
    moment: Moment,
  ) {
    this.now = moment.now
    this.today = moment.today
    this.time = moment.time
  }
  static at(h: HotelState, now: number) {
    return new Look(h, momentAt(h.hotel, now))
  }

  // ---- the basics
  get hotel() {
    return this.h.hotel
  }
  get types(): readonly RoomType[] {
    return this.h.all('types')
  }
  /** Rooms that are rented out, by floor and number. */
  get rooms(): readonly Room[] {
    return (this.open ??= this.h.all('rooms').filter(r => !r.retired))
  }
  /** Who cleans today. */
  get cleaners(): readonly Staff[] {
    return this.h.all('staff').filter(s => s.active && s.role === 'cleaner' && s.awayOn !== this.today)
  }
  /** Rooms the hotel had on a night. */
  roomsOn(day: Day): readonly Room[] {
    return day >= this.today ? this.rooms : this.h.all('rooms').filter(r => r.since <= day && (r.until === null || day < r.until))
  }
  room(id: Id | null | undefined): Room | null {
    return this.h.get('rooms', id) ?? null
  }
  /** The type a room had on a night. What was sold as one type stays there, whatever the room becomes later. */
  typeOn(room: Room, day: Day): Id {
    return room.earlier?.find(e => day < e.until)?.typeId ?? room.typeId
  }
  /** However it is written: "12 a" is 12A. */
  roomNumbered(number: string): Room | null {
    return (this.numbers ??= roomsByNumber(this.rooms)).get(number.trim()) ?? null
  }
  type(id: Id): RoomType {
    return this.h.get('types', id)!
  }
  booking(id: Id | null | undefined): Booking | null {
    return this.h.get('bookings', id) ?? null
  }
  /** By the number that guests and staff use: "4795" */
  bookingNumbered(ref: string | number | undefined): Booking | null {
    const n = Number(ref)
    // They are in the order of their numbers.
    const all = this.h.all('bookings')
    let [from, to] = [0, all.length]
    while (from < to) {
      const middle = (from + to) >> 1
      if (all[middle]!.ref < n) from = middle + 1
      else to = middle
    }
    return all[from]?.ref === n ? all[from]! : null
  }
  guest(b: Booking): Guest {
    return this.h.get('guests', b.guestId)!
  }
  name(b: Booking): string {
    return this.guest(b).name
  }
  /** The name, with what tells this booking from another one in the same name: "Anna Berg (room 2)". For every sentence somebody says yes to. said: the sentence names their room already. */
  who(b: Booking, said = false): string {
    const more = this.apart(b, said)
    return more ? `${this.name(b)} (${more})` : this.name(b)
  }
  /** "Ann Lee's", "Anna Berg's (room 2)". ended: the sentence tells already that this booking is over, so more is added only when another one like it is over too. */
  whose(b: Booking, ended = false): string {
    const more = ended && !this.alike(b).length ? '' : this.apart(b)
    return more ? `${this.name(b)}'s (${more})` : `${this.name(b)}'s`
  }
  /** The same where it is clear which booking is meant, or where only the person counts: more than the name only when somebody else has it too. */
  person(b: Booking, said = false): string {
    return this.namesake(this.guest(b)) ? this.who(b, said) : this.name(b)
  }
  /** A guest, named by the booking that is going on, or by the last one. */
  whoIs(g: Guest): string {
    if (!this.namesake(g)) return g.name
    const all = this.h.by('bookings', 'guest', g.id).filter(b => this.fresh(b))
    const b = all.find(b => b.status === 'in') ?? all.find(isOpen) ?? all.at(-1)
    return b ? this.who(b) : `${g.name} (an earlier guest)`
  }
  /** Somebody who wrote. Whoever has booked is named by their booking. */
  writer(t: Thread): string {
    const g = this.h.get('guests', t.guestId)
    if (g) return this.whoIs(g)
    const known = (x: Thread) => x.id !== t.id && !x.guestId && (x.open || this.now - x.at < 60 * 86_400_000) && sameName(x.name, t.name)
    if (t.forgotten || !(this.guestsNamed(t.name).some(g => this.current(g)) || this.h.all('threads').some(known))) return t.name
    const { today } = momentAt(this.hotel, t.at)
    return `${t.name} (wrote ${today === this.today ? '' : `on ${this.day(today)} `}at ${sayTime(this.clock(t.at).minutes)})`
  }
  /** Everybody who is called that, however it is written. */
  guestsNamed(name: string): readonly Guest[] {
    return this.h.by('guests', 'name', nameKey(name))
  }
  /** Somebody else has the same name, and is here, comes, or was here lately. */
  private namesake(g: Guest): boolean {
    return !g.forgotten && this.guestsNamed(g.name).some(x => x.id !== g.id && this.current(x))
  }
  private current(g: Guest): boolean {
    return this.h.by('bookings', 'guest', g.id).some(b => this.fresh(b))
  }
  /** A browser and the server do not have the same old bookings at hand. The ones of the last weeks both of them have. */
  private fresh(b: Booking): boolean {
    return isOpen(b) || b.to >= this.today - 60
  }
  /** Other bookings in the same name that go on as well, or are over as well. */
  private alike(b: Booking): Booking[] {
    return this.guestsNamed(this.name(b)).flatMap(g => this.h.by('bookings', 'guest', g.id)).filter(x => x.id !== b.id && isOpen(x) === isOpen(b) && this.fresh(x))
  }
  /** Without more, a name means the booking that is still going on. One that is over says how it ended, and its number where that is not enough. */
  private apart(b: Booking, said = false): string {
    const others = this.alike(b)
    if (!isOpen(b)) {
      const end = (x: Booking) => (x.status === 'out' ? `left ${this.day(x.to)}` : `${lowerFirst(STATUS[x.status])}, from ${this.day(x.from)}`)
      return this.fresh(b) && !others.some(x => end(x) === end(b)) ? end(b) : `booking ${b.ref}`
    }
    if (!others.length) return ''
    const tell = (x: Booking) => [this.roomOf(x) ? `room ${this.roomOf(x)!.number}` : '', `from ${this.day(x.from)}`, `until ${this.day(x.to)}`]
    const all = others.map(tell)
    const i = tell(b).findIndex((t, i) => t && all.every(x => x[i] !== t))
    return i === 0 && said ? '' : (tell(b)[i] ?? `booking ${b.ref}`)
  }
  money(cents: Cents, short = false) {
    return money(cents, this.hotel.currency, short)
  }
  /** "Thu 24 Dec" */
  day(day: Day) {
    return shortDay(day, this.today)
  }
  /** A stored moment as the hotel's wall clock shows it. */
  clock(at: number) {
    return clockIn(this.hotel.timezone, at + this.hotel.clockShift)
  }
  /** "at 3:00 pm", or the day when it was not today. */
  when(at: number) {
    const { today } = momentAt(this.hotel, at)
    return today === this.today ? `at ${sayTime(this.clock(at).minutes)}` : `on ${this.day(today)}`
  }
  /** The day on which somebody leaves who leaves now. After midnight the night has been slept. */
  get leaveDay(): Day {
    return this.time >= 1440 ? this.today + 1 : this.today
  }

  // ---- who is in which room
  stays(b: Booking): readonly Stay[] {
    return this.h.by('stays', 'booking', b.id)
  }
  /** The stay that counts now: tonight's for a guest in the house, the first one before they arrive, the last one afterwards. While a booking goes on, an empty stay only remembers a room that somebody else did not leave in time. */
  stayNow(b: Booking): Stay | null {
    const l = this.stays(b)
    if (!isOpen(b)) return l[l.length - 1] ?? null
    const at = Math.max(b.from, this.today)
    return l.findLast(s => s.from <= at && s.from < s.to) ?? l.find(s => s.from < s.to) ?? null
  }
  roomOf(b: Booking): Room | null {
    return this.room(this.stayNow(b)?.roomId)
  }
  /** The guest who has the key right now, even if they should have left. */
  guestIn(roomId: Id): Booking | null {
    this.inside ??= new Map(this.h.by('bookings', 'status', 'in').flatMap(b => {
      const s = this.stayNow(b)
      return s ? [[s.roomId, b] as const] : []
    }))
    return this.inside.get(roomId) ?? null
  }
  stayOn(roomId: Id, day: Day): Stay | null {
    return this.h.by('stays', 'room', roomId).find(s => s.from <= day && day < s.to) ?? null
  }
  /** What stands in the way of these nights in this room, other than this booking. */
  conflict(roomId: Id, from: Day, to: Day, except?: Id): Stay | null {
    return this.h.by('stays', 'room', roomId).find(s => meets(s, from, to) && (except === undefined || s.bookingId !== except)) ?? null
  }
  /** Who had a room on a night. null: it was closed. undefined: nobody. Somebody who stays too long has it, whoever else had booked it. */
  hadOn(roomId: Id, day: Day): Booking | null | undefined {
    const late = day <= this.today ? this.guestIn(roomId) : null
    if (late && late.to < this.leaveDay && day >= late.to) return late
    const s = this.stayOn(roomId, day)
    if (!s) return undefined
    if (s.bookingId === null) return null
    const b = this.booking(s.bookingId)
    return b && isLive(b) ? b : undefined
  }
  /** The same for several nights in a row, for the reports. */
  history(roomId: Id, from: Day, to: Day): (Booking | null | undefined)[] {
    const had = new Array<Booking | null | undefined>(Math.max(0, to - from)).fill(undefined)
    const put = (b: Booking | null, first: Day, end: Day) => {
      for (let d = Math.max(first, from); d < Math.min(end, to); d++) had[d - from] = b
    }
    for (const s of this.h.by('stays', 'room', roomId)) {
      const b = this.booking(s.bookingId)
      if (s.bookingId === null || (b && isLive(b))) put(b, s.from, s.to)
    }
    const late = this.guestIn(roomId)
    if (late && late.to < this.leaveDay) put(late, late.to, this.today + 1)
    return had
  }
  /** Closed now, or going to be. */
  closure(roomId: Id): Stay | null {
    return this.ahead(roomId).find(s => s.bookingId === null) ?? null
  }
  /** Closed on that night, also when somebody is still in it until the morning before. */
  closedOn(roomId: Id, day = this.today): boolean {
    return this.h.by('stays', 'room', roomId).some(s => s.bookingId === null && s.from <= day && day < s.to)
  }
  /** Everything planned for a room from tonight on. */
  ahead(roomId: Id): Stay[] {
    return this.h.by('stays', 'room', roomId).filter(s => s.from < s.to && s.to > this.today)
  }
  stateOf(room: Room): RoomState {
    if (this.guestIn(room.id)) return 'occupied'
    const s = this.stayOn(room.id, this.today)
    if (s && s.bookingId === null) return 'closed'
    return room.clean === 'dirty' || room.clean === 'cleaning' ? 'service' : 'available'
  }
  stateOn(room: Room, day: Day): RoomState {
    if (day === this.today) return this.stateOf(room)
    const b = this.hadOn(room.id, day)
    return b ? 'occupied' : b === null ? 'closed' : 'available'
  }
  counts(day = this.today): Record<RoomState, number> {
    const n = { occupied: 0, available: 0, service: 0, closed: 0 }
    for (const r of this.roomsOn(day)) n[this.stateOn(r, day)]++
    return n
  }

  // ---- what can be sold
  /** What is taken on the nights after this one, type by type: one more where a stay begins, one less where it ends. Every stay is looked at once, not once a night, because all of this is counted again after every single step. */
  private nightsAhead() {
    const first = this.today + 1
    const all = new Map(this.types.map(t => [t.id, { total: 0, sold: [] as number[], closed: [] as number[] }]))
    const add = (n: number[], from: Day, to: Day) => {
      const [a, b] = [Math.max(from - first, 0), to - first]
      if (b <= a) return
      while (n.length <= b) n.push(0)
      n[a]!++
      n[b]!--
    }
    for (const r of this.rooms) {
      const n = all.get(this.typeOn(r, first))!
      n.total++
      // Where two would be in one room, the first one counts.
      let until = first
      for (const s of this.h.by('stays', 'room', r.id)) {
        const b = this.booking(s.bookingId)
        if (s.bookingId === null || (b && isLive(b))) add(b ? n.sold : n.closed, Math.max(s.from, until), s.to)
        until = Math.max(until, s.to)
      }
    }
    for (const b of this.unplaced()) add(all.get(b.typeId)!.sold, b.from, b.to)
    for (const { sold, closed } of all.values()) for (const n of [sold, closed]) for (let i = 1; i < n.length; i++) n[i]! += n[i - 1]!
    return all
  }
  /** The rooms of one type on one night. */
  nightOf(typeId: Id, day: Day): Night | undefined {
    if (day <= this.today) return this.nightByType(day).get(typeId)
    const n = (this.later ??= this.nightsAhead()).get(typeId)
    const [sold, closed] = [n?.sold[day - this.today - 1] ?? 0, n?.closed[day - this.today - 1] ?? 0]
    return n && { sold, closed, free: n.total - sold - closed, total: n.total }
  }
  /** Tonight and the nights that are over. */
  private nightByType(day: Day): Map<Id, Night> {
    let m = this.byNight.get(day)
    if (m) return m
    m = new Map(this.types.map(t => [t.id, { sold: 0, closed: 0, free: 0, total: 0 }]))
    for (const r of this.roomsOn(day)) {
      const n = m.get(this.typeOn(r, day))!
      const b = this.hadOn(r.id, day)
      n.total++
      if (b) n.sold++
      else if (b === null) n.closed++
    }
    // Whoever never came had no room on the nights that are over.
    if (day === this.today) for (const b of this.unplaced()) if (b.from <= day && day < b.to) m.get(b.typeId)!.sold++
    for (const n of m.values()) n.free = n.total - n.sold - n.closed
    this.byNight.set(day, m)
    return m
  }
  /** Somebody who should have left on an earlier day still has the room. After midnight, one who should have left on this one too: they have it tonight. */
  overstays(roomId: Id): boolean {
    const b = this.guestIn(roomId)
    return !!b && b.to < this.leaveDay
  }
  /** Rooms of this type nobody has taken on that night. Bookings without a room count too. */
  left(typeId: Id, day: Day): number {
    return this.nightOf(typeId, day)?.free ?? 0
  }
  night(day: Day): Night {
    const all = { sold: 0, closed: 0, free: 0, total: 0 }
    for (const t of this.types) {
      const n = this.nightOf(t.id, day)!
      all.sold += n.sold
      all.closed += n.closed
      all.free += n.free
      all.total += n.total
    }
    return all
  }
  /** Rooms where one guest could stay all these nights. */
  freeRooms(typeId: Id | null, from: Day, to: Day, except?: Id): Room[] {
    return this.rooms.filter(r => (typeId === null || r.typeId === typeId) && !this.conflict(r.id, from, to, except) && !(from <= this.today && this.overstays(r.id)))
  }
  /** How many more bookings of this type fit. One room has to be free for the whole time, not only one each night, and nobody who waits for a room may lose theirs. */
  canSell(typeId: Id, from: Day, to: Day): number {
    let most = this.freeRooms(typeId, from, to).length
    for (let d = from; d < to && most > 0; d++) most = Math.min(most, this.left(typeId, d))
    if (most <= 0) return 0
    const fit = selling(this, typeId, { from, to })
    if (fit(most)) return most
    // Every question halves what is still possible.
    let n = 0
    while (most - n > 1) {
      const middle = (n + most) >> 1
      if (fit(middle)) n = middle
      else most = middle
    }
    return n
  }
  /** Giving this room away leaves enough for everybody who still waits for one. */
  spare(room: Room, from: Day, to: Day, except = ''): boolean {
    const key = `${room.typeId} ${from} ${to} ${except}`
    const known = this.spared.get(key) ?? sparing(this, room.typeId, { from, to }, except)
    this.spared.set(key, known)
    return known(room)
  }
  price(typeId: Id, day: Day): Cents {
    return this.h.get('rates', rateId(typeId, day))?.price ?? this.type(typeId).price
  }
  minStay(typeId: Id, day: Day): number {
    return this.h.get('rates', rateId(typeId, day))?.minStay ?? 1
  }
  prices(typeId: Id, from: Day, to: Day): Cents[] {
    return Array.from({ length: Math.max(0, to - from) }, (_, i) => this.price(typeId, from + i))
  }
  cost(typeId: Id, from: Day, to: Day): Cents {
    return this.prices(typeId, from, to).reduce((a, c) => a + c, 0)
  }

  // ---- the bill
  /** taxes: others than the ones of today, to see what they would do. */
  bill(b: Booking, taxes = this.hotel.taxes): Bill {
    const lines = this.h.by('lines', 'booking', b.id)
    const all: (readonly Charge[])[] = []
    /** Keeps them, and says how much of it is not in the price. */
    const count = (one: With) => {
      if (one.all.length) all.push(one.all)
      if (b.taxFree && one.inside) spared += one.all.reduce((n, c) => n - (c.tax.included ? c.cents : 0), one.inside)
      return one.onTop
    }
    let spared = 0
    const nights = billed(b).map((cents, i) => ({ day: b.from + i, cents, onTop: count(this.taxesOfNight(b, i, cents, taxes)), used: b.from + i < b.to }))
    const room = nights.reduce((n, x) => n + x.cents, 0)
    const stay = nights.reduce((n, x) => n + x.onTop, room)
    const rows = standing(lines)
    let charged = stay
    let paid = 0
    for (const l of lines) l.kind === 'payment' || l.kind === 'refund' ? (paid -= l.cents) : (charged += l.cents)
    if (taxes.length) for (const r of rows) if (!r.gone) charged += count(this.taxesOfLine(b, r.line, taxes))
    return { room, nights, stay, taxes: all.length ? sumUp(taxes, all) : [], spared, rows, charged, paid, due: charged - paid }
  }
  /** place: which night of the booking, counted from 0. Whoever has left pays what was charged when they were here, also for the nights they did not use. */
  taxesOfNight(b: Booking, place: number, cents: Cents, taxes = this.hotel.taxes): With {
    if (!taxes.length || place < b.taxedNights) return NOTHING
    const day = b.from + place
    return chargedTo(taxesOn(taxes, cents, b.status === 'out' ? Math.min(day, b.to - 1) : day, { people: b.people, place }), !!b.taxFree)
  }
  taxesOfLine(b: Booking, line: Line, taxes = this.hotel.taxes): With {
    if (!taxes.length || !line.taxed) return NOTHING
    let day = written.get(line)
    if (day === undefined) written.set(line, (day = momentAt(this.hotel, line.at).today))
    return chargedTo(taxesOn(taxes, line.cents, day, null), !!b.taxFree)
  }
  /** What of the taxes on a bill is left when money was taken off it: the same share as of everything else. */
  taxShare({ charged, rows }: Bill): number {
    const off = rows.reduce((n, r) => n + (r.gone || r.line.cents >= 0 || r.line.kind === 'payment' ? 0 : -r.line.cents), 0)
    return off ? Math.max(0, charged) / (Math.max(0, charged) + off) : 1
  }
  /** What nights cost somebody who has not booked them yet. */
  quote(typeId: Id, from: Day, to: Day, people: number): { room: Cents; onTop: Cents; total: Cents; taxes: Charge[] } {
    const prices = this.prices(typeId, from, to)
    const taxes = this.hotel.taxes.length ? sumUp(this.hotel.taxes, prices.map((cents, place) => taxesOn(this.hotel.taxes, cents, from + place, { people, place }))) : []
    const [room, onTop] = [prices.reduce((a, c) => a + c, 0), onTopOf(taxes)]
    return { room, onTop, total: room + onTop, taxes }
  }
  /** "$326.34 with taxes", or only the price where nothing comes on top. people null: nobody has said how many, so "$294.00 plus taxes". */
  costs(typeId: Id, from: Day, to: Day, people: number | null, short = false): string {
    const { room, total, taxes } = this.quote(typeId, from, to, people ?? 1)
    return people === null ? `${this.money(room, short)}${withWhat(taxes).replace(' with', ' plus')}` : `${this.money(total, short)}${withWhat(taxes)}`
  }
  /** "$326.34 with taxes", or "$294.00 in total" */
  inAll(typeId: Id, from: Day, to: Day, people: number | null, short = false): string {
    const text = this.costs(typeId, from, to, people, short)
    return text.includes(' ') ? text : `${text} in total`
  }
  /** What one night costs with everything that comes with it: the fee when somebody does not come. */
  firstNight(b: Booking): Cents {
    const [n] = this.bill(b).nights
    return n ? n.cents + n.onTop : (b.prices[0] ?? 0)
  }
  /** Bookings that are over but not settled: the guest still owes money, or the hotel does. The largest amounts first. */
  unsettled(): { booking: Booking; due: Cents }[] {
    const { taxes } = this.hotel
    return (['out', 'cancelled', 'noshow'] as const).flatMap(s => this.h.by('bookings', 'status', s)).flatMap(booking => {
      const lines = this.h.by('lines', 'booking', booking.id)
      let known = balances.get(booking)
      if (known?.lines !== lines || !sameTaxes(known.taxes, taxes)) balances.set(booking, (known = { lines, taxes, due: this.bill(booking).due }))
      return known.due ? [{ booking, due: known.due }] : []
    }).sort((a, b) => Math.abs(b.due) - Math.abs(a.due) || a.booking.ref - b.booking.ref)
  }

  /** "Ann Lee still owes $200.00 from Thu 24 Dec", for bookings that are over. Empty when there is nothing. */
  owed(g: Guest, name = this.whoIs(g)): string {
    const open = this.h.by('bookings', 'guest', g.id).filter(b => !isOpen(b)).map(b => ({ b, due: this.bill(b).due })).filter(x => x.due > 0)
    return !open.length ? '' : `${name} still owes ${this.money(open.reduce((n, x) => n + x.due, 0))} from ${open.length > 1 ? count(open.length, 'earlier booking') : this.day(open[0]!.b.from)}`
  }

  // ---- the day's lists
  private booked(): readonly Booking[] {
    return this.h.by('bookings', 'status', 'booked')
  }
  /** The few of them whose nights have begun. */
  private due(): readonly Booking[] {
    return (this.begun ??= this.booked().filter(b => b.from <= this.today))
  }
  private byEta = (a: Booking, b: Booking) => (a.eta ?? this.hotel.checkInFrom) - (b.eta ?? this.hotel.checkInFrom) || natural(this.name(a), this.name(b))
  arriving(day = this.today): Booking[] {
    return this.booked().filter(b => b.from === day).sort(this.byEta)
  }
  /** Expected on an earlier day and not here yet. */
  missed(): Booking[] {
    return this.due().filter(b => b.from < this.today).sort((a, b) => a.from - b.from)
  }
  leaving(): Booking[] {
    return this.h.by('bookings', 'status', 'in').filter(b => b.to <= this.today).sort((a, b) => a.to - b.to || natural(this.roomOf(a)?.number ?? '', this.roomOf(b)?.number ?? ''))
  }
  staying(): Booking[] {
    return this.h.by('bookings', 'status', 'in').filter(b => b.to > this.today).sort((a, b) => a.to - b.to || natural(this.name(a), this.name(b)))
  }
  /** Bookings that still need a room. */
  unplaced(): Booking[] {
    return (this.waiting ??= this.booked().filter(b => !this.stays(b).some(s => s.from < s.to)).sort((a, b) => a.from - b.from || a.ref - b.ref))
  }
  /** Guests who are at the hotel and cannot go into their room yet, the first one first. Whoever has no nights left does not wait for it any more. */
  atTheDesk(): Booking[] {
    return [...this.due(), ...this.h.by('bookings', 'status', 'in')].filter(b => b.waitingSince !== null && !this.tooLate(b)).sort((a, b) => a.waitingSince! - b.waitingSince! || a.ref - b.ref)
  }
  /** The room this booking has, if it is still part of the hotel. */
  theirs(b: Booking): Room | null {
    const room = this.roomOf(b)
    return room?.retired ? null : room
  }
  /** Guests who should have a room today, and somebody who should have left is still in it. */
  shutOut(): { booking: Booking; room: Room; inside: Booking }[] {
    return this.due().filter(b => b.to > this.today).flatMap(booking => {
      const room = this.roomOf(booking)
      const inside = room && this.guestIn(room.id)
      return room && inside && inside.guestId !== booking.guestId && this.tooLate(inside) ? [{ booking, room, inside }] : []
    }).sort((a, b) => a.booking.ref - b.booking.ref)
  }
  /** Rooms for tonight that nobody has booked. Whoever leaves in time leaves theirs, and whoever should have left already still has it. */
  beds(): Room[] {
    return this.rooms.filter(r => !this.conflict(r.id, this.today, this.today + 1) && !this.lateIn(r.id))
  }
  /** Guests who are booked for tonight and cannot go into their room, or have none yet. */
  needBed(): Booking[] {
    const out = new Set(this.shutOut().map(x => x.booking.id))
    return this.due().filter(b => b.to > this.today && (out.has(b.id) || !this.roomOf(b)))
  }
  /** The ones of them who would find no bed, because guests who should have left are still in their rooms. first: they choose before the others. */
  bedless(first: ReadonlySet<Id> = new Set()): Booking[] {
    if (!this.h.by('bookings', 'status', 'in').some(b => this.tooLate(b))) return []
    const beds = this.beds().map(r => this.type(r.typeId).sleeps).sort((a, b) => b - a)
    const need = this.needBed()
    const served: number[] = []
    return [...need.filter(b => first.has(b.id)), ...need.filter(b => !first.has(b.id))].filter(({ people }) => {
      // The largest groups take the largest rooms. When everybody fits like that, there is a room for each of them.
      const at = served.findIndex(n => n < people)
      const all = at < 0 ? [...served, people] : [...served.slice(0, at), people, ...served.slice(at)]
      if (all.some((n, i) => (beds[i] ?? 0) < n)) return true
      served.splice(0, served.length, ...all)
      return false
    })
  }
  /** The guest who should have left this room by now. */
  private lateIn(roomId: Id): Booking | null {
    const b = this.guestIn(roomId)
    return b && this.tooLate(b) ? b : null
  }
  /** "should have left at 11:00 am", "should have left on Thu 24 Dec" */
  shouldHaveLeft(b: Booking): string {
    return `should have left ${b.to === this.today ? `at ${sayTime(this.leavesBy(b))}` : `on ${this.day(b.to)}`}`
  }
  /** Why there is no room now for somebody who has none yet. Empty, when there is one or nobody knows. */
  noRoomNow(b: Booking): string {
    if (this.roomOf(b) || b.from > this.today || b.to <= this.today) return ''
    const fits = (r: Room) => this.type(r.typeId).sleeps >= b.people
    const own = this.rooms.filter(r => r.typeId === b.typeId)
    const late = [...own, ...this.rooms.filter(r => r.typeId !== b.typeId && fits(r))].flatMap(r => this.lateIn(r.id) ?? [])
    if (!late.length || this.freeRooms(null, this.today, b.to, b.id).some(r => fits(r) && !this.lateIn(r.id))) return ''
    const { name } = this.type(b.typeId)
    return [own.every(r => this.guestIn(r.id)) ? `Every ${name} still has a guest inside` : `No ${name} is free right now`, ...late.slice(0, 2).map(x => `${this.person(x, true)} ${this.shouldHaveLeft(x)}`)].join('. ')
  }
  /** When a guest leaves, on their last day. */
  leavesBy(b: Booking): Minutes {
    return b.leaveBy ?? this.hotel.checkOutBy
  }
  /** The last night of a booking is over, and so is the morning after it. */
  tooLate(b: Booking): boolean {
    return b.to < this.today || (b.to === this.today && this.time >= this.leavesBy(b))
  }

  // ---- housekeeping
  cleanerOf(room: Room): Staff | null {
    return this.h.get('staff', room.cleanerId) ?? null
  }
  /** This guest stays, and today is a day on which their room is cleaned. */
  serviceDue(b: Booking): boolean {
    const every = this.hotel.serviceEvery
    return every > 0 && b.from < this.today && (this.today - b.from) % every === 0
  }
  /** Somebody lives there and stays, so the room is only freshened up. Whoever waits outside until it is clean gets all of it done. */
  private staysIn(room: Room) {
    const b = this.guestIn(room.id)
    return !!b && b.to > this.today && b.waitingSince === null
  }
  /** Somebody is at work, or will be later today. */
  get cleaningHours(): boolean {
    return this.time < this.hotel.cleanUntil
  }
  /** When the next guest wants to go into a room today. Below zero: they are here already. Whoever has no nights left does not come for it any more. */
  private wantedAt(room: Room): Minutes | null {
    if (!this.coming) {
      this.coming = new Map()
      const note = (b: Booking, at: Minutes) => {
        const r = this.tooLate(b) ? null : this.roomOf(b)
        if (r && at < (this.coming!.get(r.id) ?? 1e9)) this.coming!.set(r.id, at)
      }
      this.atTheDesk().forEach((b, i, all) => note(b, i - all.length))
      for (const b of this.due()) if (b.waitingSince === null) note(b, b.from < this.today ? 0 : (b.eta ?? this.hotel.checkInFrom))
    }
    return this.coming.get(room.id) ?? null
  }
  /** Rooms that have to be cleaned today and are on nobody's list, the most urgent first: for whoever waits, by the time the next guest comes, the others, and at the end those of guests who stay. */
  withoutCleaner(): Room[] {
    const needed = (r: Room) => {
      if (r.cleanerId || this.closedOn(r.id)) return false
      const b = this.guestIn(r.id)
      // Whoever leaves today leaves a room to clean. Nobody disturbs a guest who stays and does not want it.
      return b && b.to <= this.today ? true : r.clean === 'dirty' && !(b && r.dnd)
    }
    return this.rooms.filter(needed).map(r => ({ r, at: this.staysIn(r) ? 3000 : (this.wantedAt(r) ?? 2000) })).sort((a, b) => a.at - b.at).map(x => x.r)
  }
  /** Minutes to clean a room. */
  takes(room: Room): Minutes {
    const all = this.type(room.typeId).cleanMinutes
    return this.staysIn(room) ? Math.min(all, Math.max(10, Math.round(all * 0.4))) : all
  }
  /** The rooms on a cleaner's list: the one they are in, what somebody put first, rooms for guests who are here, then by the time the next guest comes, empty rooms, and at the end rooms of guests who stay. */
  order(staffId: Id): Room[] {
    return this.inOrder(this.h.by('rooms', 'cleaner', staffId).filter(r => !r.retired))
  }
  private inOrder(rooms: readonly Room[]): Room[] {
    const rank = (r: Room) => (r.clean === 'cleaning' ? 0 : r.cleanOrder < 0 ? 1 : this.staysIn(r) ? 4 : this.wantedAt(r) !== null ? 2 : 3)
    return rooms.map(r => ({ r, rank: rank(r), at: this.wantedAt(r) ?? 0 }))
      .sort((a, b) => a.rank - b.rank || (a.rank === 2 ? a.at - b.at : 0) || a.r.cleanOrder - b.r.cleanOrder || natural(a.r.number, b.r.number)).map(x => x.r)
  }
  /** A cleaner's rooms with the times they will probably take. Nobody waits in front of a door while another room can be cleaned. */
  plan(staffId: Id): CleaningJob[] {
    const known = this.plans.get(staffId) ?? this.planFor(this.h.by('rooms', 'cleaner', staffId).filter(r => !r.retired))
    this.plans.set(staffId, known)
    return known
  }
  /** How the day would be with these rooms on one list. */
  planFor(rooms: readonly Room[]): CleaningJob[] {
    const plan: CleaningJob[] = []
    let t = Math.max(this.time, this.hotel.cleanFrom)
    const rest = this.inOrder(rooms).flatMap(room => {
      const takes = this.takes(room)
      const service = this.staysIn(room)
      if (room.clean === 'cleaning') {
        const gone = this.minutesIn(room)
        t = this.time + Math.max(5, takes - gone)
        plan.push({ room, from: this.time - gone, to: t, waitsFor: null, late: false, over: false, service })
        return []
      }
      const b = this.guestIn(room.id)
      const waitsFor = b && b.to <= this.today ? b : null
      const late = !!waitsFor && (waitsFor.to < this.today || this.time >= this.leavesBy(waitsFor))
      return [{ room, takes, service, waitsFor, late, opens: !waitsFor ? 0 : late ? 10_000 : this.leavesBy(waitsFor) }]
    })
    while (rest.length) {
      const first = Math.min(...rest.map(r => r.opens))
      const [next] = rest.splice(rest.findIndex(r => r.opens <= Math.max(t, first)), 1)
      const { room, takes, service, waitsFor, late, opens } = next!
      const from = late ? t : Math.max(t, opens)
      t = from + takes
      plan.push({ room, from, to: t, waitsFor, late, over: t > this.hotel.cleanUntil, service })
    }
    return plan
  }
  /** What its cleaner plans for this room. */
  private jobIn(room: Room): CleaningJob | undefined {
    return room.cleanerId ? this.plan(room.cleanerId).find(j => j.room.id === room.id) : undefined
  }
  private minutesIn(room: Room): Minutes {
    return room.cleanSince === null ? 0 : Math.max(0, Math.round((this.now - room.cleanSince) / 60_000))
  }
  /** When a new guest could have this room today. null: nobody knows, because nobody is on it or gets to it today, nobody has checked it, or the guest before should have left already. */
  readyAt(room: Room): Minutes | null {
    const guest = this.guestIn(room.id)
    // Whoever waits outside until their room is clean is not in anybody's way.
    const b = guest && guest.to > this.today && guest.waitingSince !== null ? null : guest
    if ((b && b.to > this.today) || (!guest && this.stateOf(room) === 'closed')) return null
    if (!b && (room.clean === 'clean' || room.clean === 'checked')) return this.isReady(room) ? this.time : null
    if (room.clean === 'cleaning' && !b) return this.time + Math.max(5, this.takes(room) - this.minutesIn(room))
    const job = this.cleaningHours ? this.jobIn(room) : undefined
    return job && !job.late && !job.over ? job.to : null
  }
  /** What somebody saw in a room and the front desk has not dealt with yet, newest first. */
  notices(roomId?: Id): Notice[] {
    return this.h.all('notices').filter(n => !n.done && (roomId === undefined || n.roomId === roomId)).sort((a, b) => b.at - a.at)
  }
  /** Why this room is a bad choice for a new guest: somebody may be in it, or something is broken. The newest report about it. */
  trouble(roomId: Id): Notice | null {
    if (!this.seen) {
      this.seen = new Map()
      for (const n of [...this.notices()].reverse()) if (n.kind === 'inside' || (n.kind === 'broken' && this.seen.get(n.roomId)?.kind !== 'inside')) this.seen.set(n.roomId, n)
    }
    return this.seen.get(roomId) ?? null
  }
  /** "Amira reported somebody in 118 at 3:00 pm." */
  troubleText(roomId: Id): string {
    const n = this.trouble(roomId)
    const number = this.room(roomId)?.number
    return !n ? '' : ended(n.kind === 'inside' ? `${n.by} reported somebody in ${number} ${this.when(n.at)}` : `${n.by} reported a problem in ${number} ${this.when(n.at)}: ${n.text}`)
  }
  /** Rooms nobody has gone into for two days, because the guest does not want to be disturbed. Somebody should look in. */
  quiet(): Room[] {
    return this.rooms.filter(r => r.dnd && r.dndSince !== null && this.today - r.dndSince >= 2)
  }
  /** When it could be ready at best, if whoever is in the way did their part right now. */
  private soonest(room: Room): Minutes {
    const guest = this.guestIn(room.id)
    const inside = guest?.waitingSince === null ? guest : null
    if (inside ? inside.to > this.today : !guest && this.stateOf(room) === 'closed') return Infinity
    // Only the second look is missing.
    if (!guest && room.clean === 'clean') return this.time + 5
    const job = this.jobIn(room)
    // Nobody is on it. Only when somebody still has to leave does it go on a list by itself.
    if (!job && !(inside && this.cleaners.length)) return Infinity
    const to = job?.to ?? Math.max(this.time, this.hotel.cleanFrom, this.leavesBy(inside!)) + this.takes(room)
    return this.cleaningHours && to <= this.hotel.cleanUntil ? to : Infinity
  }
  /** Set when the guest is here, or will be, before the room can be ready. at is null when nobody knows when that is. */
  lateFor(b: Booking): { at: Minutes | null } | null {
    const room = this.roomOf(b)
    if (!room || b.from > this.today || (b.status !== 'booked' && b.waitingSince === null)) return null
    const comes = b.waitingSince !== null || b.from < this.today ? this.time : Math.max(b.eta ?? this.hotel.checkInFrom, this.time)
    const at = this.readyAt(room)
    return (at ?? this.soonest(room)) > comes ? { at } : null
  }

  // ---- checking in
  /** Clean enough for a new guest. */
  isReady(room: Room): boolean {
    return room.clean === 'checked' || (room.clean === 'clean' && !this.hotel.secondLook)
  }
  /** Somebody could go in right now. */
  freeNow(room: Room): boolean {
    return this.isReady(room) && this.stateOf(room) === 'available'
  }
  /** The same guest is in the room already, and this booking follows the one that ends today. */
  staysOn(b: Booking): Booking | null {
    const room = this.roomOf(b)
    const old = room && b.status === 'booked' ? this.guestIn(room.id) : null
    return old && old.id !== b.id && old.guestId === b.guestId && old.to === this.today && b.from === this.today ? old : null
  }
  checklist(b: Booking): Check[] {
    const room = this.theirs(b)
    const before = this.staysOn(b)
    const inside = room && this.guestIn(room.id)
    const other = inside && inside.id !== b.id && !before ? inside : null
    const at = room && this.readyAt(room)
    const closed = !!room && this.stateOf(room) === 'closed'
    const owes = before ? this.bill(before).due : 0
    const clean = !!room && !other && !closed && (before ? owes <= 0 : this.isReady(room))
    const job = room && at === null ? this.jobIn(room) : undefined
    const end = this.hotel.cleanUntil
    const { due } = this.bill(b)
    const how = !room ? 'Room not ready'
      : before ? (owes > 0 ? `${this.person(b, true)} still has ${this.money(owes)} to pay for the nights until today` : `${this.person(b, true)} is in ${room.number} already`)
      : other ? `${this.person(other, true)} is still in ${room.number}`
      : closed ? `Room ${room.number} is closed`
      : clean ? `Room ${room.number} is clean`
      : room.clean === 'clean' ? `Somebody has to check ${room.number} first`
      : at !== null ? (this.hotel.secondLook ? `Room ${room.number} is clean at ${sayTime(at)}, and then somebody has to check it` : `Room ${room.number} is ready at ${sayTime(at)}`)
      : !this.cleaningHours ? `Room ${room.number} is not clean, and nobody cleans at this hour`
      : !job?.over ? `Nobody is cleaning ${room.number} yet`
      : job.from < end ? `Room ${room.number} would only be ${this.hotel.secondLook ? 'clean' : 'ready'} at ${sayTime(job.to)}, after cleaning ends at ${sayTime(end)}. Ask ${this.cleanerOf(room)!.name}`
      : `Nobody gets to ${room.number} before cleaning ends at ${sayTime(end)}`
    const seen = b.idSeen || !!before?.idSeen
    const trouble = room && !before ? this.troubleText(room.id) : ''
    const debt = this.owed(this.guest(b))
    return [
      { key: 'room', ok: !!room, soft: false, text: room ? `Room ${room.number} is theirs` : this.noRoomNow(b) || 'No room chosen yet' },
      { key: 'clean', ok: clean, soft: false, text: how },
      ...(trouble ? [{ key: 'report' as const, ok: false, soft: true, text: trouble.replace(/(?<!\.)\.$/, '') }] : []),
      { key: 'id', ok: seen, soft: false, text: seen ? 'ID seen' : 'Nobody has seen their ID' },
      { key: 'pay', ok: due <= 0, soft: true, text: due > 0 ? `${this.money(due)} to pay, now or on leaving` : 'Paid in full' },
      ...(debt ? [{ key: 'owes' as const, ok: false, soft: true, text: debt }] : []),
    ]
  }
  /** Rooms this booking could have for the rest of its nights, best first. */
  roomsFor(b: Booking, { floor, not = [] }: { floor?: number; not?: readonly Id[] } = {}): Room[] {
    const now = this.roomOf(b)
    return this.roomsThen(b, Math.max(b.from, this.today), b.to).filter(r => r.id !== now?.id && !not.includes(r.id) && (floor === undefined || r.floor === floor) && (b.status !== 'in' || this.freeNow(r)))
  }
  /** The same for any nights, and the room they have can be one of them. A room that somebody else still needs is never one. */
  roomsThen(b: Booking, from: Day, to: Day): Room[] {
    if (to <= from) return []
    const base = this.type(b.typeId).price
    return this.freeRooms(null, from, to, b.id)
      .filter(r => this.type(r.typeId).sleeps >= b.people && this.spare(r, from, to, b.id))
      .map(r => ({ r, bad: this.bad(r, from), same: r.typeId === b.typeId, gap: Math.abs(this.type(r.typeId).price - base), wait: this.wait(r, from), waste: this.waste(r.id, from, to, b.id) }))
      .sort((a, z) => a.bad - z.bad || Number(z.same) - Number(a.same) || a.gap - z.gap || a.wait - z.wait || a.waste - z.waste || a.r.floor - z.r.floor || natural(a.r.number, z.r.number))
      .map(x => x.r)
  }
  /** The hotel as if this room were taken in these nights already: by this booking, which has no other one then, or because it is closed. Whoever makes place first has to know that nobody can count on it any more. */
  ifTaken(room: Room, from: Day, to: Day, by: Booking | null = null): Look {
    const old = by ? this.stays(by).filter(s => s.to > this.today) : []
    const now: Stay = { id: `${room.id} ${from}`, roomId: room.id, bookingId: by?.id ?? null, from, to, reason: '' }
    return new Look(this.h.with([...old.map(was => ({ t: 'stays' as const, id: was.id, was, now: null })), { t: 'stays', id: now.id, was: null, now }]), this)
  }
  /** Reasons to give somebody any other room first: something was reported, or the guest before should have left and has not. */
  private bad(r: Room, from: Day): number {
    return (this.trouble(r.id) ? 2 : 0) + (from <= this.today && this.lateIn(r.id) ? 1 : 0)
  }
  /** Whoever comes today gets a room that is ready, then an empty one, and only then one that somebody still has to leave. */
  private wait(r: Room, from: Day): number {
    return from > this.today || this.freeNow(r) ? 0 : this.guestIn(r.id) ? 2 : 1
  }
  /** Nights left empty on both sides. Filling small gaps first keeps long ones free. */
  private waste(roomId: Id, from: Day, to: Day, except?: Id): number {
    let before = 30
    let after = 30
    for (const s of this.h.by('stays', 'room', roomId)) {
      if (s.from === s.to || (s.bookingId === except && except !== undefined)) continue
      if (s.to <= from) before = Math.min(before, from - s.to)
      if (s.from >= to) after = Math.min(after, s.from - to)
    }
    return before + after
  }
  /** The room to give a new booking of this type, or null. */
  pickRoom(typeId: Id, from: Day, to: Day): Room | null {
    return this.roomsToPick(typeId, from, to)[0] ?? null
  }
  /** All rooms that a new booking of this type can have, the best one first. */
  roomsToPick(typeId: Id, from: Day, to: Day): Room[] {
    return this.freeRooms(typeId, from, to).filter(r => this.spare(r, from, to)).sort((a, b) => this.bad(a, from) - this.bad(b, from) || this.wait(a, from) - this.wait(b, from) || this.waste(a.id, from, to) - this.waste(b.id, from, to) || natural(a.number, b.number))
  }

  // ---- prices
  /** Types that sell well on some night of the coming weeks. */
  private readonly sells = new Map<Id, boolean>()
  /** A better price for a night, with the reason. null: the price is right. An idea never works against somebody who set a price: it asks for more only when theirs is lower, and for less only where nobody chose one. An empty night says nothing about its price while no other night sells either, as in a hotel that has just opened. */
  priceIdea(typeId: Id, day: Day): { price: Cents; why: string } | null {
    if (day < this.today || day > this.today + 30) return null
    const n = this.nightOf(typeId, day)
    if (!n || !n.total || n.free <= 0) return null
    const share = n.free / n.total
    const [now, usual, unit] = [this.price(typeId, day), this.type(typeId).price, unitOf(this.hotel.currency)]
    const [more, less] = [1.15, 0.92].map(x => Math.round((usual * x) / unit) * unit) as [Cents, Cents]
    if (share <= 0.15 && more > now) return { price: more, why: `only ${n.free} of ${n.total} left` }
    const chosen = (this.h.get('rates', rateId(typeId, day))?.price ?? null) !== null
    if (share < 0.72 || chosen || less <= 0 || less >= now) return null
    let sells = this.sells.get(typeId)
    if (sells === undefined) {
      sells = Array.from({ length: 31 }, (_, i) => this.nightOf(typeId, this.today + i)).some(x => !!x?.total && x.sold / x.total >= 0.5)
      this.sells.set(typeId, sells)
    }
    return sells ? { price: less, why: `${n.free} of ${n.total} still empty` } : null
  }

  // ---- finding
  /** Rooms, bookings and people who wrote that match what was typed, best first. */
  find(text: string, most = 8) {
    return findIn(this, text, most)
  }
  /** "3 nights, Thu 24 Dec to Sun 27 Dec" */
  span(from: Day, to: Day) {
    return `${this.day(from)} to ${this.day(to)}`
  }
  nights(b: { from: Day; to: Day }) {
    return count(nightsOf(b), 'night')
  }
}
