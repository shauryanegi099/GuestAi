// "That does not work" is never the end: what would work instead?
import { describe, expect, it } from 'vitest'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import { waysFor } from '@/core/ways'
import { Desk } from './front'
import { book, demo, doAll, doOne, inspect, LENA, must, NOW, refusal, tiny, worked } from './kit'

const DAY = 86_400_000
const today = Look.at(tiny(), NOW).today
const why = (h: HotelState, s: Step, now = NOW) => refusal(doAll(h, [s], { now }))
/** What the buttons say. Each one is tried here once more, and the hotel has to be right afterwards. */
function ways(h: HotelState, s: Step, now = NOW) {
  expect(why(h, s, now)).not.toMatch(/^\(it was done/)
  const all = waysFor(h, s, { now, by: LENA })
  for (const w of all) {
    const o = must(run(h, w.steps, { now, by: LENA, seed: 'w' }))
    expect(inspect(o.state, now, h), w.text).toBe('')
  }
  return all.map(w => w.text)
}
const inside = (h: HotelState, name: string, room: string, nights: number, now = NOW) => {
  const from = Look.at(h, now).today
  const b = book(h, name, h.get('rooms', room)!.typeId, from, from + nights, { room }, { now })
  return { id: b.id, h: must(doAll(b.h, [step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id })], { now })).state }
}

describe('checking in', () => {
  it('without the ID, in a dirty room, without a room', () => {
    const b = book(tiny(), 'Ann Lee', 'a', today, today + 2, { room: 'r1' })
    const enter = step('checkIn', { booking: b.id })
    expect(ways(b.h, enter)[0]).toBe('ID seen, check in to 1')
    const seen = must(doOne(b.h, 'seeId', { booking: b.id, seen: true })).state
    const dirty = must(doOne(seen, 'clean', { room: 'r1', to: 'dirty' })).state
    expect(ways(dirty, enter)).toEqual(['Give them 2 and check in', 'Give them 3 and check in', 'They wait for 1'])
    const none = book(tiny(), 'Ann Lee', 'a', today, today + 2)
    expect(ways(none.h, step('checkIn', { booking: none.id })).slice(0, 2)).toEqual(['Give them 1', 'Give them 2'])
  })
  it('on another day', () => {
    const b = book(tiny(), 'Ann Lee', 'a', today + 1, today + 2, { room: 'r1' })
    expect(ways(b.h, step('checkIn', { booking: b.id }))).toEqual(['Arrive today, 1 night, in 1', 'Arrive today, 1 night, in 2', 'Arrive today, 2 nights, in 1, $100.00 more'])
    // One night, a day late: new dates, the same length, in one press.
    expect(ways(b.h, step('checkIn', { booking: b.id }), NOW + 3 * DAY)).toEqual(['Let their nights begin today, in 1', 'Let their nights begin today, in 2', 'Let their nights begin today, in 3'])
  })
  it('when the hotel wants a second look', () => {
    const h = must(doOne(tiny(), 'setHotel', { secondLook: true })).state
    const b = book(h, 'Ann Lee', 'a', today, today + 1, { room: 'r1' })
    const seen = must(doOne(b.h, 'seeId', { booking: b.id, seen: true })).state
    expect(ways(seen, step('checkIn', { booking: b.id }))[0]).toBe('1 is checked, check in')
  })
})

describe('one more night', () => {
  it('when somebody else has the room next', () => {
    const a = inside(tiny(), 'Ann Lee', 'r1', 1)
    const h = book(a.h, 'Bo Ek', 'a', today + 1, today + 3, { room: 'r1' }).h
    const s = step('changeDates', { booking: a.id, to: today + 2 })
    expect(why(h, s)).toBe('1 is taken by Bo Ek from Fri 25 Dec. Move one of them first.')
    expect(ways(h, s)).toEqual(['Bo Ek gets room 2, Ann Lee stays in 1', '1 until Fri 25 Dec, then 2', 'Move them to 2 now'])
    // On the day itself the room has to be free of its guest first, so they change now.
    expect(ways(h, s, NOW + DAY)[0]).toBe('Bo Ek gets room 2, Ann Lee stays in 1')
  })
  it('never moves somebody who has gone to bed', () => {
    const a = inside(tiny(), 'Ann Lee', 'r1', 2)
    const b = inside(a.h, 'Bo Ek', 'r2', 2)
    const s = step('moveGuest', { booking: a.id, room: 'r2' })
    expect(why(b.h, s)).toMatch(/^2 is taken by Bo Ek|^Bo Ek/)
    for (const w of waysFor(b.h, s, { now: NOW, by: LENA })) for (const x of w.steps) expect(JSON.stringify(x.args)).not.toContain(b.id)
  })
  it('leaving today is a check-out', () => {
    const a = inside(tiny(), 'Ann Lee', 'r1', 3)
    const paid = must(doOne(a.h, 'pay', { booking: a.id, cents: 300_00 })).state
    expect(ways(paid, step('changeDates', { booking: a.id, to: today + 1 }), NOW + DAY)).toEqual(['Check out, and take off 2 nights', 'Check out, the bill stays the same'])
  })
  it('that is too short for the season', () => {
    const h = must(doOne(tiny(), 'minStay', { types: ['a'], days: [today + 5], nights: 3 })).state
    const b = book(h, 'Ann Lee', 'a', today + 1, today + 2, { room: 'r1' })
    const s = step('changeDates', { booking: b.id, from: today + 5, to: today + 6 })
    expect(why(b.h, s)).toBe('Small needs at least 3 nights from Tue 29 Dec.')
    expect(ways(b.h, s)[0]).toBe('Until Fri 1 Jan, 3 nights')
  })
})

describe('a booking that does not fit', () => {
  const ask = { name: 'Cy Oz', type: 'a', from: today, to: today + 2, people: 1 }
  it('gets a room that is made free, another type, or two rooms one after the other', () => {
    const one = book(tiny(), 'Ann Lee', 'a', today, today + 1, { room: 'r1' }).h
    const bo = book(one, 'Bo Ek', 'a', today + 1, today + 2, { room: 'r2' })
    const s = step('newBooking', ask)
    expect(why(bo.h, s)).toBe('No room of the type Small is free for all those nights.')
    expect(ways(bo.h, s)).toEqual(['2 for all nights, Bo Ek gets room 1', 'Big, $300', '2 until Fri 25 Dec, then 1'])
    // Somebody with a note keeps their room: it may say why they have this one.
    const noted = must(doOne(bo.h, 'note', { booking: bo.id, text: 'Ground floor' })).state
    expect(ways(noted, s)).toEqual(['Big, $300', '2 until Fri 25 Dec, then 1', 'Only until Fri 25 Dec'])
  })
  it('of people who do not fit into one room', () => {
    expect(ways(tiny(), step('newBooking', { ...ask, people: 3 }))).toEqual(['Big, $300', '2 × Small, $400'])
    expect(ways(tiny(), step('newBooking', { ...ask, type: 'b', people: 5 }))).toEqual(['2 × Big, $600'])
  })
  it('in a room that is taken', () => {
    const h = book(tiny(), 'Ann Lee', 'a', today, today + 1, { room: 'r1' }).h
    expect(ways(h, step('newBooking', { ...ask, room: 'r1' }))[0]).toBe('2 instead')
  })
  it('for a day that is over', () => {
    expect(ways(tiny(), step('newBooking', { ...ask, from: today - 3, to: today - 1 }))).toEqual(['From today'])
  })
})

describe('closing a room', () => {
  it('that somebody has booked, or lives in', () => {
    const b = book(tiny(), 'Ann Lee', 'a', today + 1, today + 2, { room: 'r1' })
    const s = step('block', { room: 'r1', from: today, to: today + 3, why: 'Leak' })
    expect(ways(b.h, s)[0]).toBe('Ann Lee gets room 2, then close 1')
    const a = inside(tiny(), 'Ann Lee', 'r1', 2)
    expect(ways(a.h, step('block', { room: 'r1', from: today, to: today + 4, why: 'Leak' }))).toEqual(['Move Ann Lee to 2 now, then close 1', 'Move Ann Lee to 3 now, then close 1', 'Close it from Sat 26 Dec, when Ann Lee has left'])
  })
  it('for longer', () => {
    const h = must(doOne(tiny(), 'block', { room: 'r1', from: today, to: today + 2, why: 'Leak' })).state
    expect(ways(h, step('block', { room: 'r1', from: today + 1, to: today + 5, why: 'Leak' }))).toEqual(['Keep it closed until Tue 29 Dec'])
  })
})

describe('when somebody finds no room already', () => {
  it('it is enough when one guest moves', () => {
    // Ann should have left 1 yesterday and is still there, and Dee has 2 tonight. So no small room is free for both nights of Kira.
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.book('Dee Ott', 'r2', 2, 1)
    d.book('Bo Ek', 'r2', 3, 2)
    d.book('Kira Oz', null, 2, 2)
    d.time(2, 9)
    const shut = { room: 'r2', from: today + 3, to: today + 4, why: 'Paint' }
    // Room 1 is the last small one that night, and Kira waits for one. Bo can have it when Kira gets a big room. Or Bo gets a big room, and that is all.
    expect(d.texts('block', shut)).toEqual(['2 guests get other rooms, then close 2', 'Bo Ek gets room 3, then close 2', 'Bo Ek gets room 4, then close 2'])
  })
})

describe('in the demo hotel', () => {
  it('every way that is shown really works, whatever was refused', () => {
    const h = demo()
    const l = Look.at(h, NOW)
    let shown = 0
    const wanted: Step[] = [
      ...l.arriving().map(b => step('checkIn', { booking: b.id })),
      ...l.leaving().map(b => step('changeDates', { booking: b.id, to: l.today + 2 })),
      ...l.h.by('bookings', 'status', 'in').slice(0, 20).map((b, i) => step('moveGuest', { booking: b.id, room: l.rooms[(i * 7) % l.rooms.length]!.id })),
      ...l.rooms.slice(0, 30).map(r => step('block', { room: r.id, from: l.today, to: l.today + 4, why: 'Works' })),
      ...l.types.map(t => step('newBooking', { name: 'Cy Oz', type: t.id, from: l.today, to: l.today + 7, people: t.sleeps + 1 })),
    ]
    for (const s of wanted) {
      if (run(h, [s], { now: NOW, by: LENA, seed: 'x' }).ok) continue
      const t = worked()
      const all = waysFor(h, s, { now: NOW, by: LENA })
      expect(worked() - t, JSON.stringify(s)).toBeLessThan(250)
      expect(all.length).toBeLessThanOrEqual(3)
      shown += all.length
      for (const w of all) expect(inspect(must(run(h, w.steps, { now: NOW, by: LENA, seed: 'y' })).state, NOW, h), w.text).toBe('')
    }
    expect(shown).toBeGreaterThan(30)
  })
})
