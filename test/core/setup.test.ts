import { describe, expect, it } from 'vitest'
import { buildingFrom, FORMS, numberOf, placesOf, type Form } from '@/core/building'
import { step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { newHotel, zSetup, type Setup } from '@/core/setup'
import { HotelState } from '@/core/state'
import { inspect, NOW } from './kit'

const answers = (more: Partial<Setup> = {}, form: Form = 'straight', floors = 3, roomsPerFloor = 10): Setup => {
  const building = buildingFrom({ form, floors, roomsPerFloor, roof: 'pitched', shared: ['reception', 'pool'] })
  return {
    name: 'Hotel Sonne', timezone: 'Europe/Berlin', currency: 'EUR', checkInFrom: 900, checkOutBy: 660, building,
    types: [{ name: 'Single', beds: 'One bed', sleeps: 1, price: 80_00, cleanMinutes: 30 }, { name: 'Double', beds: 'One large bed', sleeps: 2, price: 120_00, cleanMinutes: 40 }],
    rooms: placesOf(building).map((p, i) => ({ number: numberOf(p), type: i % 3 ? 1 : 0, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })),
    owner: 'Jana Vogel', email: 'jana@example.com', ...more,
  }
}
const make = (a: Setup) => {
  const r = newHotel('hotel-1', a, NOW)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
/** What is wrong, and the field where the page shows it. */
const error = (a: Partial<Setup>) => {
  const r = newHotel('hotel-1', answers(a), NOW)
  return r.ok ? '(it was made)' : `${r.field}${r.at === undefined ? '' : ` ${r.at}`}: ${r.error}`
}

describe('a new hotel', () => {
  it.each(FORMS)('can be used at once: %s', form => {
    const { data, manager } = make(answers({}, form))
    const h = HotelState.from(data, 1)
    expect(inspect(h, NOW)).toBe('')
    expect(h.all('rooms')).toHaveLength(30)
    expect(h.hotel).toMatchObject({ name: 'Hotel Sonne', timezone: 'Europe/Berlin', currency: 'EUR', demo: false, nextRef: 1001, openDay: Look.at(h, NOW).today })
    expect(h.get('staff', manager)).toMatchObject({ name: 'Jana Vogel', role: 'manager', email: 'jana@example.com' })
    const l = Look.at(h, NOW)
    expect(l.counts()).toEqual({ occupied: 0, available: 30, service: 0, closed: 0 })
    const t = l.types.find(t => t.name === 'Double')!
    const o = run(h, [step('newBooking', { name: 'Ann Lee', type: t.id, from: l.today, to: l.today + 2, people: 2, room: l.pickRoom(t.id, l.today, l.today + 2)!.id })], { now: NOW, by: { id: manager, name: 'Jana Vogel', role: 'manager' }, seed: 'x' })
    expect(o.ok && o.done[0]!.past).toMatch(/^Booked Ann Lee, Double 1\d\d, Thu 24 Dec to Sat 26 Dec, 2 people, €240\.00$/)
  })
  it('says what is wrong with the answers', () => {
    expect(error({ name: ' ' })).toBe('name: The hotel name is missing.')
    expect(error({ timezone: 'Mars/Base' })).toBe('timezone: Choose a time zone from the list.')
    expect(error({ currency: 'XXX' })).toBe('currency: Choose a currency from the list.')
    expect(error({ checkInFrom: 1440 })).toBe('checkInFrom: Choose a time of the day.')
    expect(error({ checkOutBy: 1440 })).toBe('checkOutBy: Choose a time of the day.')
    expect(error({ owner: '' })).toBe('owner: Your name is missing.')
    expect(error({ email: '' })).toBe('email: Enter your email address.')
    expect(error({ email: 'jana@' })).toBe('email: The part after the @ is incomplete, for example hotel.com.')
    const type = answers().types[0]!
    expect(error({ types: [] })).toBe('types: A hotel needs at least one room type.')
    expect(error({ types: Array.from({ length: 41 }, (_, i) => ({ ...type, name: `Type ${i}` })) })).toBe('types: A new hotel starts with at most 40 room types. Add the others later.')
    expect(error({ types: [{ ...type, sleeps: 0 }] })).toBe('types 0: A room sleeps 1 to 20 people.')
    expect(error({ types: [type, { ...type, name: 'Suite', beds: 'x'.repeat(201) }] })).toBe('types 1: The description of the beds is too long. Keep it under 60 letters.')
    expect(error({ types: [type, { ...type, name: 'Suite', price: 0 }] })).toBe('types 1: Enter an amount above zero.')
    expect(error({ types: [{ ...type, name: 'A' }, { ...type, name: 'a' }] })).toBe('types 1: There is already a room type called a.')
    const rooms = answers().rooms
    expect(error({ rooms: [] })).toBe('rooms: A hotel needs at least one room.')
    expect(error({ rooms: [rooms[0]!, { ...rooms[1]!, number: rooms[0]!.number }] })).toBe('rooms: Two rooms have the number 101.')
    expect(error({ rooms: [rooms[0]!, { ...rooms[1]!, number: '1O1' }] })).toBe('rooms: The numbers 101 and 1O1 look the same. Give one of the rooms another one.')
    expect(error({ rooms: [rooms[0]!, { ...rooms[0]!, number: '7' }] })).toBe('rooms: Two rooms are at the place of 7.')
    expect(error({ rooms: [{ ...rooms[0]!, floor: 9 }] })).toBe('rooms: There is no place for 101 in the building.')
    expect(error({ rooms: [{ ...rooms[0]!, type: 9 }] })).toBe('rooms: Choose a room type for 101.')
    expect(error({ rooms: [rooms[0]!, { ...rooms[1]!, number: ' ' }] })).toBe('rooms: A room on floor 1 has no number.')
    expect(error({ rooms: [rooms[0]!, { ...rooms[1]!, number: 'The garden room 1 north' }] })).toBe('rooms: "The garden room 1 north" is no room number. A room number has up to 8 letters, digits, spaces or dashes.')
    expect(error({ building: { floors: 1, wings: [] } })).toBe('building: The building has no parts yet.')
  })
  it('does not trust what a browser sends', () => {
    for (const x of [null, {}, { ...answers(), building: 'x' }, { ...answers(), rooms: 'x' }, { ...answers(), types: [{}] }, { ...answers(), name: 5 }, { ...answers(), checkInFrom: '15:00' }]) expect(zSetup.safeParse(x).success).toBe(false)
    const { data } = make({ ...answers(), building: { ...answers().building, extra: 'x' } as never })
    expect(data.hotel[0]!.building).not.toHaveProperty('extra')
  })
  it('takes a large hotel in a moment', () => {
    const from = performance.now()
    const { data } = make(answers({}, 'tower', 30, 60))
    expect(data.rooms).toHaveLength(1800)
    expect(performance.now() - from).toBeLessThan(3000)
  })
})
