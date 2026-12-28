// The rooms that somebody means when they write "118, 120-124", "floor 2" or "king" into a field, and how chosen rooms stand in such a field.
import { readRoomNumbers } from '@/core/read'
import type { Id, Room } from '@/core/types'
import { an, natural, sameName } from '@/core/words'

/** What has to be known about a room to find it. The rooms of a hotel have it, and those of a hotel that is only being planned. */
export interface Findable {
  id: Id
  number: string
  floor: number
  typeId: Id
}
export interface Finds<R extends Findable> {
  rooms: readonly R[]
  types: readonly { id: Id; name: string }[]
  roomNumbered(number: string): R | null
}
export interface Asked<R extends Findable = Room> {
  /** Rooms of the hotel, in the order of their numbers. */
  rooms: R[]
  /** Numbers that no room has yet. */
  fresh: string[]
  /** "10-11" can be one room or two. */
  perhaps: string[]
  error: string
}
const NOBODY = { rooms: [], fresh: [], perhaps: [], error: '' }
/** "all", "floor 2" and the name of a type are many rooms at once. null: it is nothing of that. */
function together<R extends Findable>(look: Finds<R>, word: string): { rooms: readonly R[]; error: string } | null {
  if (/^all( rooms)?$/i.test(word)) return { rooms: look.rooms, error: '' }
  const floor = /^(?:the )?floor ?(\d+)$/i.exec(word)?.[1]
  const type = floor ? undefined : look.types.find(t => sameName(t.name, word))
  if (!floor && !type) return null
  const rooms = look.rooms.filter(r => (type ? r.typeId === type.id : r.floor === Number(floor)))
  return { rooms, error: rooms.length ? '' : type ? `No room is ${an(type.name)} yet.` : `There is no floor ${floor}.` }
}
/** The rooms somebody has typed: "118, 120-124", "floor 2, king". one: numbers with a dash that are one room. two: they are several. */
export function askedFor<R extends Findable>(look: Finds<R>, typed: string, one: readonly string[] = [], two: readonly string[] = []): Asked<R> {
  if (!typed.trim()) return NOBODY
  const many: R[] = []
  const rest: string[] = []
  for (const part of typed.split(',')) {
    const word = part.trim()
    const all = look.roomNumbered(word) ? null : together(look, word)
    if (all?.error) return { ...NOBODY, error: all.error }
    if (all) many.push(...all.rooms)
    else if (word) rest.push(part)
  }
  const text = rest.join(',')
  if (!text) return { ...NOBODY, rooms: [...new Set(many)] }
  const first = readRoomNumbers(text, one)
  if (!first.ok) return { ...NOBODY, error: first.error }
  // A room that is there answers the question by itself.
  const here = first.value.perhaps.filter(n => look.roomNumbered(n))
  const read = here.length ? readRoomNumbers(text, [...one, ...here]) : first
  if (!read.ok) return { ...NOBODY, error: read.error }
  const [rooms, fresh]: [R[], string[]] = [[], []]
  for (const n of read.value.numbers) {
    const r = look.roomNumbered(n)
    if (r) rooms.push(r)
    else fresh.push(n)
  }
  const both = (n: string) => n.split('-').every(part => look.roomNumbered(part.trim()))
  return { rooms: [...new Set([...many, ...rooms])], fresh, perhaps: read.value.perhaps.filter(n => !two.includes(n) && !both(n)), error: '' }
}
/** How chosen rooms stand in the field, so that it can be read again: "101-110, 204". */
export function fieldText(numbers: readonly string[]): string {
  const out: string[][] = []
  for (const n of [...new Set(numbers)].sort(natural)) {
    const before = out.at(-1)?.at(-1)
    if (before && /^\d+$/.test(before) && /^\d+$/.test(n) && before.length === n.length && Number(n) === Number(before) + 1) out.at(-1)!.push(n)
    else out.push([n])
  }
  return out.flatMap(x => (x.length > 2 ? [`${x[0]}-${x.at(-1)}`] : x)).join(', ')
}
