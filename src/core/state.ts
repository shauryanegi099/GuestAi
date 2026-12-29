// The whole hotel at one moment. Never changed in place: a change makes a fork, and the old one stays as it was.
import { Shelf, type Keys } from './shelf'
import { TABLES, type Blocked, type Change, type HotelData, type Id, type Table, type Tables } from './types'
import { nameKey, natural } from './words'

const keys: { [T in Table]?: Keys<Tables[T]> } = {
  guests: { name: g => nameKey(g.name) },
  rooms: { type: r => r.typeId, cleaner: r => r.cleanerId },
  bookings: { guest: b => b.guestId, status: b => b.status, lead: b => b.leadId, outside: b => b.outside },
  stays: { room: s => s.roomId, booking: s => s.bookingId },
  lines: { booking: l => l.bookingId },
  notes: { booking: n => n.bookingId },
  notices: { room: n => n.roomId },
  threads: { guest: t => t.guestId },
  messages: { thread: m => m.threadId },
  rates: { type: r => r.typeId },
}
/** What points to what. No row may ever point to something that is gone. */
const links: [from: Table, field: string, to: Table][] = [
  ['rooms', 'typeId', 'types'],
  ['rooms', 'cleanerId', 'staff'],
  ['rooms', 'cleanedBy', 'staff'],
  ['bookings', 'guestId', 'guests'],
  ['bookings', 'typeId', 'types'],
  ['bookings', 'leadId', 'bookings'],
  ['stays', 'roomId', 'rooms'],
  ['stays', 'bookingId', 'bookings'],
  ['lines', 'bookingId', 'bookings'],
  ['notes', 'bookingId', 'bookings'],
  ['notices', 'roomId', 'rooms'],
  ['threads', 'guestId', 'guests'],
  ['messages', 'threadId', 'threads'],
  ['rates', 'typeId', 'types'],
]
const byId = (a: { id: Id }, b: { id: Id }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const byTime = (a: { at: number; id: Id }, b: { at: number; id: Id }) => a.at - b.at || byId(a, b)
// Every table has exactly one order. The browser and the server must never disagree about which row comes first.
const order: { [T in Table]: (a: Tables[T], b: Tables[T]) => number } = {
  hotel: byId,
  types: (a, b) => a.position - b.position || byId(a, b),
  rooms: (a, b) => a.floor - b.floor || natural(a.number, b.number) || byId(a, b),
  staff: (a, b) => natural(a.name, b.name) || byId(a, b),
  guests: byId,
  bookings: (a, b) => a.ref - b.ref || byId(a, b),
  stays: (a, b) => a.from - b.from || a.to - b.to || byId(a, b),
  lines: byTime,
  notes: byTime,
  notices: byTime,
  threads: byTime,
  messages: byTime,
  rates: byId,
}

type Shelves = { [T in Table]: Shelf<Tables[T]> }

export class HotelState {
  /** Tables that nobody else holds. The others are shared until the first change, so what one state has grouped once, all of them know. */
  private readonly own = new Set<Table>()
  private constructor(
    private shelves: Shelves,
    /** Goes up by one with every recorded change. */
    readonly version: number,
  ) {}

  static from(data: HotelData, version: number): HotelState {
    const make = <T extends Table>(t: T) => Shelf.of<Tables[T]>(data[t], (keys[t] ?? {}) as Keys<Tables[T]>, order[t] as (a: Tables[T], b: Tables[T]) => number)
    return new HotelState(Object.fromEntries(TABLES.map(t => [t, make(t)])) as unknown as Shelves, version)
  }

  get hotel() {
    return this.shelves.hotel.all()[0]!
  }
  get<T extends Table>(t: T, id: Id | null | undefined): Tables[T] | undefined {
    return this.shelves[t].get(id)
  }
  all<T extends Table>(t: T): readonly Tables[T][] {
    return this.shelves[t].all()
  }
  by<T extends Table>(t: T, group: string, key: Id | null | undefined): readonly Tables[T][] {
    return this.shelves[t].by(group, key)
  }

  fork(version = this.version): HotelState {
    this.own.clear() // from now on both sides copy before they change anything
    return new HotelState({ ...this.shelves }, version)
  }
  /** Only on a fresh fork. Everywhere else, use a job. */
  put<T extends Table>(t: T, id: Id, row: Tables[T] | null) {
    if (!this.own.has(t)) {
      this.shelves[t] = this.shelves[t].fork() as Shelves[T]
      this.own.add(t)
    }
    this.shelves[t].put(id, row)
  }
  /** A new state with these changes in it. */
  with(changes: readonly Change[], version = this.version): HotelState {
    const s = this.fork(version)
    for (const c of changes) s.put(c.t, c.id, c.now as Tables[typeof c.t] | null)
    return s
  }
  /** The row that is in the way of these changes: something they need is gone, or something still points to what they removed. null: everything they touched fits. */
  torn(changes: readonly Change[]): Blocked | null {
    const to = (row: unknown, field: string) => (row as Record<string, Id | null | undefined>)[field] ?? null
    for (const c of changes)
      for (const [from, field, t] of links) {
        const needs = c.now && from === c.t ? to(c.now, field) : null
        if (needs !== null && !this.get(t, needs)) return { t, id: needs }
        const row = !c.now && t === c.t && this.all(from).find(x => to(x, field) === c.id)
        if (row) return { t: from, id: row.id, key: field, booking: to(row, 'bookingId') ?? undefined }
      }
    return null
  }
  /** All rows. Every row of a table has the same fields, so that they can be sent as one table. */
  data(): HotelData {
    const all = Object.fromEntries(TABLES.map(t => [t, [...this.shelves[t].all()]])) as unknown as HotelData
    return { ...all, rooms: all.rooms.map(r => ({ ...r, earlier: r.earlier ?? null })) }
  }
}
