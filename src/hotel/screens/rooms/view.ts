// What the Rooms page shows, as plain data: the view, the floor, the night, the rooms that are meant, and what is said about them. Pure.
import { fromIso, isWeekend, iso, longDay, monthName, partsOf, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { Actor, Booking, Id, Room, RoomState } from '@/core/types'
import { count, natural } from '@/core/words'
import type { Shot } from '@/stage/types'
import { noNight } from '../../parts/moving'
import type { Params } from '../../place'
import { situation } from '../../open/room/state'

/** So many nights back, and ahead. */
export const BEFORE = 7
export const AHEAD = 31

export const KINDS = [
  { key: 'building', text: 'Building' },
  { key: 'all', text: 'All rooms' },
  { key: 'list', text: 'List' },
] as const
export type Kind = (typeof KINDS)[number]['key']
export interface View {
  kind: Kind
  /** One floor of the building, or of the list. */
  floor: number | null
  /** Only the rooms in this state keep their colour. */
  state: RoomState | null
  /** null: right now. */
  night: Day | null
}
/** docs/LOOK.md, "Words". */
export const STATES: readonly { state: RoomState; long: string; slim: string; means: string }[] = [
  { state: 'occupied', long: 'occupied', slim: 'occupied', means: 'Full of light. Someone is staying.' },
  { state: 'available', long: 'available', slim: 'available', means: 'Clear and empty. Ready to sell.' },
  { state: 'service', long: 'being prepared', slim: 'preparing', means: 'Half full. Being prepared.' },
  { state: 'closed', long: 'closed', slim: 'closed', means: 'Only a frame. Out of use.' },
]

/** The first night the slider knows. A hotel that began yesterday has no week before that. */
export const firstNight = (l: Look): Day => Math.max(l.today - BEFORE, l.h.all('rooms').reduce((first, r) => Math.min(first, r.since), l.today))
export const lastNight = (l: Look): Day => l.today + AHEAD

/** Floors that have rooms, the highest one first, as they lie in the building. */
export const floorsOf = (l: Look): number[] => [...new Set(l.rooms.map(r => r.floor))].sort((a, b) => b - a)

/** From the address of the page. Whatever makes no sense is left out. */
export function readView(p: Params, l: Look): View {
  const kind = KINDS.find(k => k.key === p.view)?.key ?? 'building'
  const floor = kind !== 'all' && l.rooms.some(r => String(r.floor) === String(p.floor)) ? Number(p.floor) : null
  const day = typeof p.night === 'string' ? fromIso(p.night) : null
  const night = day !== null && day !== l.today && day >= firstNight(l) && day <= lastNight(l) ? day : null
  return { kind, floor, state: STATES.find(s => s.state === p.state)?.state ?? null, night }
}
export const nightParam = (l: Look, night: Day | null) => (night === null || night === l.today ? null : iso(night))

const dayOf = (l: Look, v: View) => v.night ?? l.today
/** The rooms of this view, whatever their state is. */
export const roomsIn = (l: Look, v: Pick<View, 'floor' | 'night'>): Room[] => l.roomsOn(v.night ?? l.today).filter(r => v.floor === null || r.floor === v.floor)
export function countsIn(l: Look, v: Pick<View, 'floor' | 'night'>): Record<RoomState, number> {
  const n = { occupied: 0, available: 0, service: 0, closed: 0 }
  for (const r of roomsIn(l, v)) n[l.stateOn(r, v.night ?? l.today)]++
  return n
}
/** Only these keep their colour. null: all of them. There is never a building without any colour. */
export function onlyIn(l: Look, v: View): Id[] | null {
  if (!v.state && !(v.kind === 'list' && v.floor !== null)) return null
  const day = dayOf(l, v)
  const ids = roomsIn(l, v).filter(r => !v.state || l.stateOn(r, day) === v.state).map(r => r.id)
  return ids.length ? ids : null
}
/** In a closed building most rooms are behind others. Whoever looks for some of them sees it opened. */
export function shotOf(v: View): Shot {
  if (v.kind === 'list') return { kind: 'mini' }
  if (v.kind === 'all') return { kind: 'board' }
  if (v.floor !== null) return { kind: 'floor', floor: v.floor }
  return { kind: v.state ? 'floors' : 'building' }
}

// ---- words
export const titleOf = (l: Look, v: View): string => (v.night !== null ? longDay(v.night) : v.floor !== null ? `Floor ${v.floor}` : 'The hotel right now')
/** One sentence under the title. moves: they may take a guest to another room here. */
export function underOf(l: Look, v: View, moves: boolean): string {
  if (v.state) return STATES.find(s => s.state === v.state)!.means
  if (v.night !== null) return v.floor === null ? comings(l, v.night) : `Floor ${v.floor}`
  if (v.kind === 'list') return 'Press a room to open it.'
  if (v.kind === 'building' && v.floor === null) return `Press ${floorsOf(l).length > 1 ? 'a floor' : 'the building'}, then a room.`
  return moves && roomsIn(l, v).some(r => l.guestIn(r.id)) ? 'Press a room, or pull a guest to another one.' : 'Press a room to open it.'
}
/** The numbers of a night stand in the picture already. This is what they do not say: "12 arrive, 9 leave, 1 needs a room" */
export function comings(l: Look, night: Day): string {
  const gone = night < l.today
  const here = (gone ? (['in', 'out'] as const) : (['booked', 'in'] as const)).flatMap(status => l.h.by('bookings', 'status', status))
  const [come, go] = [here.filter(b => b.from === night).length, here.filter(b => b.to === night && b.from < night).length]
  const without = gone ? 0 : l.unplaced().filter(b => b.from <= night && night < b.to).length
  const say = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  return [
    come || go ? (gone ? `${come} arrived, ${go} left` : `${say(come, 'arrives', 'arrive')}, ${say(go, 'leaves', 'leave')}`) : gone ? 'Nobody came or left' : 'Nobody comes or leaves',
    ...(without ? [say(without, 'needs a room', 'need a room')] : []),
  ].join(', ')
}
/** Nobody wants to see a building in white. */
export function noneSays(l: Look, v: View, state: RoomState): string {
  const word = STATES.find(s => s.state === state)!.long
  return `No room${v.floor === null ? '' : ` on floor ${v.floor}`} is ${word}${v.night === null ? '' : ` on ${l.day(v.night)}`}.`
}
/** "Floor 2: 17 occupied, 8 available, 3 closed" */
export function floorSays(l: Look, floor: number, night: Day | null): string {
  const n = countsIn(l, { floor, night })
  const parts = STATES.filter(s => n[s.state]).map(s => `${n[s.state]} ${s.long}`)
  return `Floor ${floor}${parts.length ? `: ${parts.join(', ')}` : ''}`
}

// ---- the nights at the bottom
export interface OneNight {
  day: Day
  date: number
  /** Stands above the first night of a month, and above the first one of all. */
  month: string
  weekend: boolean
  /** 0 to 1: how much of the hotel is sold, and how much is closed. */
  sold: number
  closed: number
}
export function nightsOf(l: Look): OneNight[] {
  const first = firstNight(l)
  return Array.from({ length: lastNight(l) - first + 1 }, (_, i) => {
    const day = first + i
    const { date } = partsOf(day)
    const n = l.night(day)
    const all = Math.max(1, n.total)
    // Two names next to each other would lie on one another.
    const month = date === 1 || (i === 0 && date < 26) ? monthName(day) : ''
    return { day, date, month, weekend: isWeekend(day), sold: Math.min(1, n.sold / all), closed: Math.min(1, n.closed / all) }
  })
}
export function nightText(l: Look, night: Day | null): string {
  const n = l.night(night ?? l.today)
  return `${night === null ? 'Right now' : longDay(night)}. ${n.sold} sold, ${n.free} free, ${n.closed} closed`
}

// ---- guests who can be taken to another room
/** Whoever has this room in the night that is shown, and may get another one here. */
export function guestIn(l: Look, room: Id, night: Day | null): Booking | null {
  if (night !== null && night < l.today) return null
  const b = night === null ? l.guestIn(room) : l.hadOn(room, night)
  return b && (b.status === 'in' || b.status === 'booked') && l.roomOf(b)?.id === room ? b : null
}
export const staysPut = noNight

// ---- the list
export interface Row {
  key: string
  /** The name of a floor between the rooms. */
  head?: string
  room?: Room
}
export function rowsOf(l: Look, v: View): Row[] {
  const day = dayOf(l, v)
  const rooms = roomsIn(l, v).filter(r => !v.state || l.stateOn(r, day) === v.state)
  const floors = [...new Set(rooms.map(r => r.floor))].sort((a, b) => a - b)
  return floors.flatMap(floor => {
    const here = rooms.filter(r => r.floor === floor).sort((a, b) => natural(a.number, b.number))
    return [...(floors.length > 1 ? [{ key: `floor ${floor}`, head: `Floor ${floor}` }] : []), ...here.map(room => ({ key: room.id, room }))]
  })
}
export interface RowText {
  says: string
  more: string
}
/** What a line of the list says about a room. */
export function rowSays(l: Look, room: Room, night: Day | null, by: Actor): RowText {
  if (night === null) {
    const { says, more } = situation(l, room, by)
    // The number stands in front of it already.
    return { says: says.replace(/^It is (\w)/, (_, c: string) => c.toUpperCase()), more }
  }
  const b = l.hadOn(room.id, night)
  if (b) return { says: by.role === 'cleaner' ? 'A guest is here.' : `${l.name(b)}${night < l.today ? ' was here' : ''}`, more: by.role === 'cleaner' ? '' : `${count(b.to - b.from, 'night')} from ${l.day(b.from)}` }
  if (b === null) {
    const s = l.stayOn(room.id, night)
    return { says: 'Closed', more: s?.reason ? s.reason : '' }
  }
  return { says: night < l.today ? 'Nobody was here' : 'Free', more: '' }
}
