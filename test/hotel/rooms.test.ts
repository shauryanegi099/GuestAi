// The Rooms page: what its address means, what it counts, what it says, and which guests can be taken along.
import { expect, test } from 'vitest'
import { iso } from '@/core/days'
import { Look } from '@/core/look'
import { AHEAD, BEFORE, countsIn, firstNight, floorSays, floorsOf, guestIn, lastNight, nightParam, nightsOf, nightText, noneSays, onlyIn, readView, rowSays, rowsOf, shotOf, STATES, titleOf, underOf, type View } from '@/hotel/screens/rooms/view'
import { AMIRA, demo, LENA, lively, NOW, tiny } from '../core/kit'

const l = Look.at(demo(), NOW)
const now: View = { kind: 'building', floor: null, state: null, night: null }

test('the address says what is seen, and nonsense in it changes nothing', () => {
  expect(readView({}, l)).toEqual(now)
  expect(readView({ view: 'list', floor: '2', state: 'available', night: iso(l.today + 3) }, l)).toEqual({ kind: 'list', floor: 2, state: 'available', night: l.today + 3 })
  // All rooms are all rooms.
  expect(readView({ view: 'all', floor: '2' }, l)).toEqual({ ...now, kind: 'all' })
  for (const bad of [{ view: 'x' }, { floor: '9' }, { floor: '-1' }, { floor: '2.5' }, { floor: '' }, { state: 'dirty' }, { night: 'soon' }, { night: '2026-13-40' }, { night: iso(l.today + AHEAD + 1) }, { night: iso(l.today - BEFORE - 1) }, { night: iso(l.today) }]) expect(readView(bad, l), JSON.stringify(bad)).toEqual(now)
  for (const night of [null, firstNight(l), l.today + 1, lastNight(l)]) expect(readView({ night: nightParam(l, night) ?? undefined }, l).night).toBe(night)
})

test('the four numbers are all rooms, on every floor and in every night', () => {
  const sum = (v: { floor: number | null; night: number | null }) => Object.values(countsIn(l, v)).reduce((a, b) => a + b, 0)
  for (const night of [null, firstNight(l), l.today + 1, lastNight(l)]) {
    expect(sum({ floor: null, night })).toBe(l.rooms.length)
    expect(floorsOf(l).reduce((n, floor) => n + sum({ floor, night }), 0)).toBe(l.rooms.length)
  }
  expect(countsIn(l, now)).toEqual(l.counts())
  const tomorrow = l.night(l.today + 1)
  const without = l.unplaced().filter(b => b.from <= l.today + 1 && l.today + 1 < b.to).length
  expect(countsIn(l, { floor: null, night: l.today + 1 })).toEqual({ occupied: tomorrow.sold - without, closed: tomorrow.closed, service: 0, available: tomorrow.free + without })
})

test('whoever looks for some rooms sees only those, in a building that has opened', () => {
  for (const { state } of STATES) {
    const only = onlyIn(l, { ...now, state })
    expect(only?.length ?? 0).toBe(l.counts()[state])
    expect(only?.every(id => l.stateOf(l.room(id)!) === state) ?? true).toBe(true)
  }
  expect(onlyIn(l, now)).toBe(null)
  expect(shotOf(now)).toEqual({ kind: 'building' })
  expect(shotOf({ ...now, state: 'available' })).toEqual({ kind: 'floors' })
  expect(shotOf({ ...now, floor: 2 })).toEqual({ kind: 'floor', floor: 2 })
  expect(shotOf({ ...now, kind: 'all', floor: 2 })).toEqual({ kind: 'board' })
  expect(shotOf({ ...now, kind: 'list' })).toEqual({ kind: 'mini' })
})

test('the words fit what is seen', () => {
  expect([titleOf(l, now), titleOf(l, { ...now, floor: 2 }), titleOf(l, { ...now, night: l.today + 1 })]).toEqual(['The hotel right now', 'Floor 2', 'Friday 25 December'])
  expect(underOf(l, now, false)).toBe('Press a floor, then a room.')
  const motel = tiny().fork()
  for (const r of motel.all('rooms')) motel.put('rooms', r.id, { ...r, floor: 1 })
  expect(underOf(Look.at(motel, NOW), now, false)).toBe('Press the building, then a room.')
  expect(underOf(l, { ...now, floor: 2 }, true)).toBe('Press a room, or pull a guest to another one.')
  expect(underOf(l, { ...now, floor: 2 }, false)).toBe('Press a room to open it.')
  expect(underOf(l, { ...now, night: l.today + 1, floor: 2 }, false)).toBe('Floor 2')
  for (let night = firstNight(l); night <= lastNight(l); night++)
    if (night !== l.today) expect(underOf(l, { ...now, night }, false)).toMatch(night < l.today ? /^(\d+ arrived, \d+ left|Nobody came or left)$/ : /^((1 arrives|(0|[2-9]|\d\d+) arrive), (1 leaves|(0|[2-9]|\d\d+) leave)|Nobody comes or leaves)(, (1 needs|\d+ need) a room)?$/)
  expect(noneSays(l, { ...now, floor: 1 }, 'closed')).toBe('No room on floor 1 is closed.')
  expect(noneSays(l, { ...now, night: l.today + 1 }, 'service')).toBe('No room is being prepared on Fri 25 Dec.')
  for (const floor of floorsOf(l)) expect(floorSays(l, floor, null)).toMatch(/^Floor \d+: \d+ occupied/)
  expect(nightText(l, null)).toMatch(/^Right now\. \d+ sold, \d+ free, \d+ closed$/)
})

test('the nights at the bottom: a week back, a month ahead, never before the hotel began', () => {
  const nights = nightsOf(l)
  expect(nights.map(n => n.day)).toEqual(Array.from({ length: lastNight(l) - firstNight(l) + 1 }, (_, i) => firstNight(l) + i))
  expect(nights.every(n => n.sold >= 0 && n.closed >= 0 && n.sold + n.closed <= 1.0001)).toBe(true)
  expect(nights.filter(n => n.date === 1).every(n => n.month)).toBe(true)
})

test('only a guest who has the room, and whose night is not over, can be taken along', () => {
  const inside = l.rooms.filter(r => l.stateOf(r) === 'occupied')
  expect(inside.length).toBeGreaterThan(10)
  for (const r of inside) expect(guestIn(l, r.id, null)?.id).toBe(l.guestIn(r.id)?.id)
  for (const r of l.rooms) {
    expect(guestIn(l, r.id, l.today - 1)).toBe(null)
    const b = guestIn(l, r.id, l.today + 2)
    if (b) expect([l.roomOf(b)?.id, ['in', 'booked'].includes(b.status)]).toEqual([r.id, true])
    if (l.stateOf(r) === 'closed') expect(guestIn(l, r.id, null)).toBe(null)
  }
})

test('the list: every room once under its floor, and housekeeping reads no names', () => {
  const rows = rowsOf(l, { ...now, kind: 'list' })
  expect(rows.flatMap(r => (r.room ? [r.room.id] : [])).sort()).toEqual(l.rooms.map(r => r.id).sort())
  expect(rows.filter(r => r.head).map(r => r.head)).toEqual([...floorsOf(l)].reverse().map(f => `Floor ${f}`))
  expect(new Set(rows.map(r => r.key)).size).toBe(rows.length)
  expect(rowsOf(l, { ...now, kind: 'list', floor: 2 }).every(r => r.room?.floor === 2)).toBe(true)
  const names = l.h.all('guests').map(g => g.name)
  const read: string[] = []
  for (const night of [null, l.today - 1, l.today + 1])
    for (const r of l.rooms) {
      const { says, more } = rowSays(l, r, night, AMIRA)
      expect(says).not.toBe('')
      read.push(says, more)
      expect(rowSays(l, r, night, LENA).says).not.toMatch(/^It is |undefined|null|NaN/)
    }
  const all = read.join('\n')
  expect(names.filter(name => all.includes(name))).toEqual([])
})

test('a small hotel that has just begun', () => {
  const small = Look.at(lively(), NOW)
  expect([firstNight(small) <= small.today, firstNight(small) >= small.today - BEFORE]).toEqual([true, true])
  expect(nightsOf(small)[0]!.day).toBe(firstNight(small))
  expect(floorsOf(small)).toEqual([...floorsOf(small)].sort((a, b) => b - a))
  expect(rowsOf(small, { ...now, kind: 'list' }).filter(r => r.room).length).toBe(small.rooms.length)
})
