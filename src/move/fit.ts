// Which room there is which room here. A hotel that was set up with their list has the same names, and otherwise a person says what belongs together.
import { iso, type Day } from '@/core/days'
import { bookingsIn, statusOf, type Moved } from '@/core/moved'
import { typeName } from '@/core/jobs/hotel'
import { readRoomNumber, roomsByNumber } from '@/core/read'
import type { Id, Room, RoomType } from '@/core/types'
import { nameKey, sameName, searchKey } from '@/core/words'

/** A room there can be called "Room 101", "DBL(1)" or "Deluxe King 204". Here a number has at most 8 letters. */
export function numberFrom(name: string): string | null {
  const bare = name.replace(/[()[\]{}#_]+/g, ' ')
  const digits = /(\d{3,5}\p{L}?)(?!.*\d)/u.exec(bare)?.[1]
  const letters = bare.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const short = /^(\p{L}{1,3})\p{L}*(?:\s\p{L}+)*\s?(\d{1,4}\p{L}?)$/u.exec(letters)
  for (const t of [name, bare, digits, short && `${short[1]}${short[2]}`, letters.slice(0, 8)]) {
    const r = t ? readRoomNumber(t) : null
    if (r?.ok) return r.value
  }
  return null
}

/** What their kind of room is called here. A name has at most 40 letters, and is cut where a word ends. */
export function kindFrom(name: string, most = 40): string {
  const all = [...name.replace(/[<>{}\\\ufffd]+/g, ' ').replace(/\s+/g, ' ').trim()]
  const short = all.slice(0, most).join('')
  const cut = all.length <= most || all[most] === ' ' ? short : (/^(.{12,})\s\S*$/su.exec(short)?.[1] ?? short)
  const r = [cut.replace(/[\s,&+/(-]+$/u, ''), `Type ${short}`.slice(0, most)].map(t => typeName(t)).find(r => r.ok)
  return r?.ok ? r.value : 'Room'
}
/** The same for a whole list of them, so that no two are alike. By their name there. */
export function kindsFrom(names: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  const taken = (name: string) => [...out.values()].some(o => sameName(o, name))
  for (const name of names) {
    if (out.has(name)) continue
    let here = kindFrom(name)
    for (let n = 2; taken(here); n++) here = `${kindFrom(name, 39 - String(n).length)} ${n}`
    out.set(name, here)
  }
  return out
}

const words = (name: string) => searchKey(name).split(' ').map(w => w.replace(/s$/, '')).filter(w => w && !/^(room|the|with|and|bed|a)$/.test(w))
/** The type here whose name has the most words in common. */
export function likely(name: string, types: readonly RoomType[]): RoomType | null {
  const said = words(name)
  const score = (t: RoomType) => (own => own.filter(w => said.includes(w)).length / Math.max(1, own.length) + own.filter(w => said.includes(w)).length)(words(t.name))
  const best = [...types].sort((a, b) => score(b) - score(a))[0]
  return best && score(best) > 0 ? best : null
}

export interface Here {
  rooms: readonly Room[]
  types: readonly RoomType[]
}
/** What a person has said about names that nobody here knows. */
export type Said = Readonly<Record<string, Id>>
export function fitter({ rooms, types }: Here, said: Said = {}) {
  const numbers = roomsByNumber(rooms)
  const names = new Map(types.map(t => [nameKey(t.name), t.id]))
  const known = new Map<string, Room | null>()
  const room = (name: string | null): Room | null => {
    if (name === null) return null
    if (!known.has(name)) known.set(name, (n => (n && numbers.get(n)) || null)(numberFrom(name)))
    return known.get(name)!
  }
  /** at: the room it is about, whose type says it when the name does not. */
  const type = (name: string, at: Room | null = null): Id | null => said[name] ?? names.get(nameKey(name)) ?? names.get(nameKey(kindFrom(name))) ?? at?.typeId ?? null
  return {
    room,
    type,
    /** The same booking with the ids of this hotel, or null while nobody has said which type is meant. any: a type for whichever nobody knows, where it does not matter. */
    booking(m: Moved, any: Id | null = null): Moved | null {
      const all = m.rooms.map(r => (at => ({ ...r, room: at?.id ?? null, type: type(r.type, at) ?? any }))(room(r.room)))
      return all.every(r => r.type !== null) ? { ...m, rooms: all as Moved['rooms'] } : null
    },
  }
}
export type Fitter = ReturnType<typeof fitter>

/** What their types are called here, learnt from the bookings that are here already: somebody can have given a type another name since. here: the type that each of them has, by its number over there. */
export function learnt(bookings: readonly Moved[], here: ReadonlyMap<string, Id>, now: Here): Said {
  const [seen, plain] = [new Map<string, Map<Id, number>>(), fitter(now)]
  for (const { id, rooms } of bookings) {
    const [type, name] = [here.get(id), rooms[0]!.type]
    if (!type || rooms.length > 1 || plain.type(name) !== null || !now.types.some(t => t.id === type)) continue
    const all = seen.get(name) ?? new Map<Id, number>()
    seen.set(name, all.set(type, (all.get(type) ?? 0) + 1))
  }
  // Some have moved to a better room meanwhile, but not most of them.
  return Object.fromEntries([...seen].map(([name, all]) => [name, [...all].sort((a, b) => b[1] - a[1])[0]![0]]))
}

export interface Unknown {
  name: string
  /** So many bookings are about it. */
  bookings: number
  /** So many guests are in one of them today. */
  now: number
}
/** Names that nobody here knows, the most used ones first. */
export function unknownIn(bookings: readonly Moved[], fit: Fitter): { types: Unknown[]; rooms: Unknown[] } {
  const [types, rooms] = [new Map<string, Unknown>(), new Map<string, Unknown>()]
  const note = (to: Map<string, Unknown>, name: string, inHouse: boolean) => {
    const u = to.get(name) ?? { name, bookings: 0, now: 0 }
    to.set(name, { name, bookings: u.bookings + 1, now: u.now + (inHouse ? 1 : 0) })
  }
  for (const m of bookings)
    for (const r of m.rooms) {
      const at = fit.room(r.room)
      if (r.room !== null && !at) note(rooms, r.room, r.status === 'in')
      if (fit.type(r.type, at) === null) note(types, r.type, r.status === 'in')
    }
  const most = (all: Map<string, Unknown>) => [...all.values()].sort((a, b) => b.now - a.now || b.bookings - a.bookings)
  return { types: most(types), rooms: most(rooms) }
}

/** The order in which they come over: whoever is in the house needs their room, then those who have one, then the others, and what is over last. */
export function inTurn(bookings: readonly Moved[]): Moved[] {
  const rank = (m: Moved) => (m.rooms.some(r => r.status === 'in') ? 0 : m.rooms.some(r => r.status === 'booked') ? (m.rooms.every(r => r.room !== null) ? 1 : 2) : 3)
  const from = (m: Moved) => Math.min(...m.rooms.map(r => r.from))
  return bookings.map(m => ({ m, rank: rank(m), from: from(m) })).sort((a, b) => a.rank - b.rank || (a.rank === 3 ? b.from - a.from : a.from - b.from)).map(x => x.m)
}

export interface Told {
  bookings: number
  guests: number
  /** In the house now, and still to come. */
  here: number
  coming: number
  from: string
  to: string
  /** Balances of stays that are over. */
  open: number
}
export function tellOf(bookings: readonly Moved[], today: Day): Told {
  const [guests, days] = [new Set<string>(), [Infinity, -Infinity] as [number, number]]
  const told = { here: 0, coming: 0, open: 0 }
  for (const m of bookings) {
    guests.add(`${nameKey(m.name)} ${m.email.toLowerCase() || m.phone}`)
    const all = bookingsIn(m).map(statusOf)
    const last = Math.max(...m.rooms.map(r => r.to))
    if (all.includes('in') && last >= today) told.here++
    else if (all.includes('booked') && last > today) told.coming++
    else if (!all.every(s => s === 'cancelled' || s === 'noshow') && m.total !== m.paid) told.open++
    days[0] = Math.min(days[0], ...m.rooms.map(r => r.from))
    days[1] = Math.max(days[1], last)
  }
  return { bookings: bookings.length, guests: guests.size, ...told, from: bookings.length ? iso(days[0]) : '', to: bookings.length ? iso(days[1]) : '' }
}
