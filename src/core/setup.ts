// A new hotel, from the answers somebody gives when they register. The browser shows the hotel while they answer, and the server makes it with the same function.
import { z } from 'zod'
import type { Building } from './building'
import { step } from './jobs'
import { FIRST_REF } from './jobs/hotel'
import { zText } from './jobs/kit'
import { momentAt } from './look'
import { readBuilding } from './plan'
import { readEmail, readName } from './read'
import { run } from './run'
import { HotelState } from './state'
import type { HotelData, Id } from './types'

/** Only whether this is what our page sends. What is wrong with an answer is said by newHotel, which also knows where. */
export const zSetup = z.object({
  name: zText,
  timezone: zText,
  currency: zText,
  checkInFrom: z.number(),
  checkOutBy: z.number(),
  building: z.custom<Building>(b => typeof b === 'object' && b !== null),
  types: z.array(z.object({ name: zText, beds: zText, sleeps: z.number(), price: z.number(), cleanMinutes: z.number() })),
  /** type is the place in the list of types. */
  rooms: z.array(z.object({ number: zText, type: z.number(), wing: zText, floor: z.number(), side: z.enum(['north', 'south', 'east', 'west']), slot: z.number() })),
  owner: zText,
  email: zText,
})
export type Setup = z.output<typeof zSetup>
/** field: the answer that is wrong. at: which one of the room types, counted from 0. */
export type Made = { ok: true; value: { data: HotelData; manager: Id } } | { ok: false; error: string; field: keyof Setup; at?: number }

/** What a hotel is before anything is known about it. */
const blank = (id: Id): HotelData => ({
  hotel: [{ id, name: '', timezone: 'UTC', currency: 'USD', checkInFrom: 900, checkOutBy: 660, cleanFrom: 480, cleanUntil: 1020, dayStarts: 240, building: { floors: 1, wings: [] }, rules: {}, facts: {}, taxes: [], extras: [], contact: {}, openDay: 0, serviceEvery: 1, secondLook: false, clockShift: 0, demo: false, nextRef: FIRST_REF }],
  types: [], rooms: [], staff: [], guests: [], bookings: [], stays: [], lines: [], notes: [], notices: [], threads: [], messages: [], rates: [],
})

/** The same jobs that change a hotel later also make it, so a new hotel obeys the same rules. manager: the id of the person who registered. */
export function newHotel(id: Id, a: Setup, now: number): Made {
  const no = (field: keyof Setup, error: string, at?: number): Made => ({ ok: false, error, field, ...(at !== undefined && { at }) })
  if (a.types.length > 40) return no('types', 'A new hotel starts with at most 40 room types. Add the others later.')
  const by = { id: 'owner', name: a.owner, role: 'manager' } as const
  const start = HotelState.from(blank(id), 1)
  const first = { name: a.name, timezone: a.timezone, currency: a.currency, checkInFrom: a.checkInFrom, checkOutBy: a.checkOutBy }
  const one = run(start, [step('setHotel', first), step('addStaff', { name: a.owner, role: 'manager', email: a.email }), ...a.types.map(t => step('addType', t))], { now, by, seed: 'n' })
  if (!one.ok && one.at === 0) {
    // The answer that is refused for the same reason when it is the only one.
    const alone = (k: keyof typeof first) => run(start, [step('setHotel', { [k]: a[k] })], { now, by, seed: 'n' })
    return no((Object.keys(first) as (keyof typeof first)[]).find(k => (o => !o.ok && o.error === one.error)(alone(k))) ?? 'name', one.error)
  }
  const [owner, email, building] = [readName(a.owner, 'Your name'), readEmail(a.email, { needed: true }), readBuilding(a.building)]
  if (!owner.ok) return no('owner', owner.error)
  if (!email.ok) return no('email', email.error)
  if (!a.types.length) return no('types', 'A hotel needs at least one room type.')
  if (!one.ok) return no('types', one.error, one.at - 2)
  if (!building.ok) return no('building', building.error)
  const [, person, ...types] = one.done.map(d => d.made)
  const two = run(one.state, [step('setBuilding', { building: a.building, rooms: a.rooms.map(r => ({ ...r, type: types[r.type] ?? '?' })) })], { now, by, seed: 'r' })
  if (!two.ok) return no('rooms', two.error)
  const data = two.state.data()
  const hotel = data.hotel[0]!
  data.hotel = [{ ...hotel, openDay: momentAt(hotel, now).today }]
  return { ok: true, value: { data, manager: person! } }
}
