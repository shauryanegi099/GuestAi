// What Settings says, worked out without a browser.
import { placesOf, type RoomPlace } from '@/core/building'
import { sayTime, zones } from '@/core/days'
import { JOBS } from '@/core/jobs'
import { FACTS, placeKey } from '@/core/jobs/hotel'
import type { Look } from '@/core/look'
import { CURRENCIES, currencyNames } from '@/core/money'
import type { Actor, Hotel, Id, Role, Room, RoomType, Staff } from '@/core/types'
import { count, list, natural, upperFirst } from '@/core/words'
import { answersOf, buildingOf, differs, numbersText, roomsIn, type Answers, type Planned } from '../../building/plan'

export const PARTS = ['hotel', 'rooms', 'people', 'ai', 'you'] as const
export type Part = (typeof PARTS)[number]
export const PART: Record<Part, string> = { hotel: 'Hotel', rooms: 'Rooms', people: 'People', ai: 'Guest AI', you: 'You' }
/** building: the questions about the building. They belong to the rooms. */
export type Shown = Part | 'building'
export const shownIn = (params: Readonly<Record<string, string>>): Shown => [...PARTS, 'building' as const].find(p => p === params['part']) ?? 'hotel'

/** Who can do what this person cannot: "Only a manager can change this. Ask Lena Ortiz." */
export function askWhom(look: Look): string {
  const names = look.h.all('staff').filter(s => s.active && s.role === 'manager').map(s => s.name)
  return `Only a manager can change this.${names.length ? ` Ask ${names.length > 3 ? `${names.slice(0, 2).join(', ')} or another manager` : list(names).replace(/ and ([^,]*)$/, ' or $1')}.` : ''}`
}

// ---- the hotel
export const cleaningText = (h: Hotel) =>
  `${sayTime(h.cleanFrom)} to ${sayTime(h.cleanUntil)}, ${h.serviceEvery === 0 ? 'during a stay only when asked' : h.serviceEvery === 1 ? 'every day of a stay' : `every ${h.serviceEvery} days of a stay`}`
export const SERVICE = Array.from({ length: 15 }, (_, i) => (i + 1) % 15).map(n => ({ key: String(n), text: n === 0 ? 'Only when somebody asks' : n === 1 ? 'Every day' : `Every ${n} days` }))

const placeOf = (zone: string) => zone.split('/').pop()!.replaceAll('_', ' ')
export const zoneText = (look: Look) => `${placeOf(look.hotel.timezone)}, ${sayTime(look.time % 1440)} now`
export const zoneOptions = () => zones().map(key => ({ key, text: placeOf(key), second: key.includes('/') ? key.split('/').slice(0, -1).join(', ').replaceAll('_', ' ') : '' }))
export const currencyText = (h: Hotel) => upperFirst(currencyNames(h.currency))
export const currencyOptions = () => CURRENCIES.map(c => ({ key: c.code, text: upperFirst(currencyNames(c.code)), second: `${c.code}, ${c.symbol}` }))
/** Why the currency stays as it is, or empty. */
export const currencyStays = (look: Look, me: Actor) => {
  const other = CURRENCIES.find(c => c.code !== look.hotel.currency)!.code
  const why = JOBS.setHotel.check(look, { currency: other }, me)
  return /^The currency|^This hotel had/.test(why) ? why : ''
}

// ---- what guests ask
const SHORT: Record<string, string> = { breakfast: 'Breakfast', door: 'Front door', parking: 'Parking', wifi: 'Wifi', pets: 'Pets', luggage: 'Luggage', way: 'The way here' }
export interface Fact {
  key: string
  title: string
  question: string
  answer: string
}
export const factsOf = (h: Hotel): Fact[] => Object.entries(FACTS).map(([key, question]) => ({ key, title: SHORT[key] ?? question, question, answer: h.facts[key] ?? '' }))

// ---- rooms and their types
export interface TypeRow {
  type: RoomType
  rooms: Room[]
  text: string
}
export const typeRows = (look: Look): TypeRow[] =>
  look.types.map(type => {
    const rooms = look.rooms.filter(r => r.typeId === type.id)
    return { type, rooms, text: `${rooms.length ? count(rooms.length, 'room') : 'No rooms yet'}, ${look.money(type.price, true)} a night` }
  })

/** The rooms and what they are: "118, 120 and 122: King". */
export function chosenText(look: Look, rooms: readonly Room[]): string {
  const types = [...new Set(rooms.map(r => r.typeId))]
  const names = types.map(t => look.type(t).name)
  return `${numbersText(rooms.map(r => r.number))}: ${types.length > 3 ? count(types.length, 'type') : list(names)}`
}

export interface Placed {
  rooms: Planned[]
  /** The first number that has no place. */
  without: string | null
}
/** Where new rooms go: to the place that has this number by the usual way, or else to the next free one on the floor that the number names. */
export function placesFor(look: Look, numbers: readonly string[], type: Id): Placed {
  const { building } = look.hotel
  const taken = new Set(look.rooms.map(placeKey))
  const left = placesOf(building).filter(p => !taken.has(placeKey(p)))
  const floorOf = (n: string) => {
    const same = look.rooms.filter(r => r.number.length === n.length && r.number.slice(0, -2) === n.slice(0, -2))
    return same[0]?.floor ?? null
  }
  const usual = new Map(roomsIn(building, { ...building, wings: [] }, [], answersOf(building, plannedOf(look)).numbers, type).map(r => [r.number, placeKey(r)]))
  const rooms: Planned[] = []
  const take = (at: number, number: string) => {
    const [p] = left.splice(at, 1)
    const { wing, floor, side, slot } = p as RoomPlace
    rooms.push({ number, type, wing, floor, side, slot })
  }
  const later: string[] = []
  for (const n of numbers) {
    const at = left.findIndex(p => placeKey(p) === usual.get(n))
    if (at >= 0) take(at, n)
    else later.push(n)
  }
  for (const n of later) {
    const floor = floorOf(n)
    const at = left.findIndex(p => floor === null || p.floor === floor)
    if (at < 0) return { rooms, without: n }
    take(at, n)
  }
  return { rooms, without: null }
}

// ---- the building
export const plannedOf = (look: Look): Planned[] => look.rooms.map(r => ({ number: r.number, type: r.typeId, wing: r.wing, floor: r.floor, side: r.side, slot: r.slot }))
export const buildingText = (look: Look) => `${count(look.hotel.building.floors, 'floor')}, ${count(look.rooms.length, 'room')}`

export interface Plan {
  building: Hotel['building']
  rooms: Planned[]
  added: string[]
  gone: string[]
  /** Nothing is different from the hotel as it is. */
  same: boolean
}
export function planOf(look: Look, answers: Answers, type: Id): Plan {
  const now = plannedOf(look)
  const building = buildingOf(answers, look.hotel.building)
  const rooms = roomsIn(building, look.hotel.building, now, answers.numbers, type)
  return { building, rooms, ...differs(now, rooms), same: JSON.stringify(answers) === JSON.stringify(answersOf(look.hotel.building, now)) }
}
/** "3 floors, 84 rooms. 28 are new: 301 to 328." */
export function planSays(plan: Plan): string {
  const { added, gone, rooms, building } = plan
  const parts = [`${count(building.floors, 'floor')}, ${count(rooms.length, 'room')}.`]
  if (added.length) parts.push(`${added.length === rooms.length ? 'All of them are' : added.length === 1 ? '1 is' : `${added.length} are`} new: ${numbersText(added)}.`)
  if (gone.length) parts.push(`${numbersText(gone)} ${gone.length === 1 ? 'goes' : 'go'} away.`)
  return parts.join(' ')
}
/** Rooms of the plan under the names of the real ones, so that the hotel in 3D keeps what is in them. */
export function shownAs(look: Look, plan: Plan) {
  const real = new Map(look.rooms.map(r => [r.number, r]))
  const rooms = plan.rooms.map(({ number, wing, floor, side, slot }) => ({ id: real.get(number)?.id ?? `new ${number}`, number, wing, floor, side, slot }))
  return { building: plan.building, rooms, states: Object.fromEntries(rooms.map(r => [r.id, real.has(r.number) ? look.stateOf(real.get(r.number)!) : ('available' as const)])) }
}

// ---- people
export const ROLE_NAMES: Record<Role, string> = { manager: 'Manager', desk: 'Front desk', cleaner: 'Housekeeping' }
export const ROLE_SAYS: Record<Role, string> = { manager: 'Everything, also people and settings', desk: 'Guests, rooms, bookings and messages', cleaner: 'Only the rooms they clean' }
/** What GET /api/team says: who can sign in, who has a link they have not used, which managers have a recovery code. */
export interface Team {
  can: Id[]
  invited: Id[]
  code: Id[]
}
export function teamOf(look: Look, me: Actor): { here: Staff[]; gone: Staff[] } {
  const rank = (s: Staff) => (s.id === me.id ? -1 : ['manager', 'desk', 'cleaner'].indexOf(s.role))
  const all = [...look.h.all('staff')].sort((a, b) => rank(a) - rank(b) || natural(a.name, b.name))
  return { here: all.filter(s => s.active), gone: all.filter(s => !s.active) }
}
export function personText(s: Staff, me: Actor, team: Team | null): string {
  const way = s.id === me.id ? 'this is you' : !team ? '' : team.can.includes(s.id) ? '' : team.invited.includes(s.id) ? 'has a link and has not used it yet' : 'cannot sign in yet'
  return [ROLE_NAMES[s.role], way].filter(Boolean).join(', ')
}
/** Who needs a link next: somebody who works here and has no way in. */
export const nextToInvite = (look: Look, me: Actor, team: Team | null) =>
  team ? (teamOf(look, me).here.find(s => s.id !== me.id && !team.can.includes(s.id) && !team.invited.includes(s.id)) ?? null) : null
