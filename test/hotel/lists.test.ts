// The lists of Today and the day of a room: what has to be true for every hotel, at every hour, whatever was done in it before.
import { describe, expect, it } from 'vitest'
import { Look } from '@/core/look'
import { step } from '@/core/jobs'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import { guestsOf, isDone, leftOf, lineOf, listsOn, ordered, TILES, type Lists } from '@/hotel/screens/today/board'
import { emptyText, listOf, roomsOn, sizes, type Tab } from '@/hotel/screens/today/lists'
import { roomDay, scaleEnd } from '@/hotel/parts/day'
import { canCheckIn, checkIn, duration, missing, money, readyText, sentence } from '@/hotel/parts/guest'
import { book, demo, doAll, doOne, LENA, lively, must, NOW, tiny } from '../core/kit'
import { anyStep, dice } from '../core/play'

const TABS: Tab[] = ['arriving', 'missed', 'leaving', 'staying', 'new', 'unplaced', 'cancelled']
const HOUR = 3_600_000
/** Early, now, afternoon, late, and after midnight, when the day of the hotel still goes on. */
const HOURS = [-5, 0, 4, 9, 13.5]

/** '' when everything about this hotel holds. */
function wrong(h: HotelState, now: number): string {
  const l = Look.at(h, now)
  const to = scaleEnd(l)
  if (to < l.time + 60 || to > 28 * 60 || (to % 60 && to !== l.time + 60)) return `the scale ends at ${to}`
  const many = sizes(l)
  // The lists ask once when a day begins. The clock has to say the same about every booking.
  const [fresh, off] = [l.h.all('bookings').filter(b => b.status !== 'cancelled' && b.status !== 'noshow' && l.clock(b.madeAt).day >= l.today - 1), l.h.by('bookings', 'status', 'cancelled').filter(b => b.endedAt !== null && l.clock(b.endedAt).day === l.today)]
  if (fresh.length !== many.new || off.length !== many.cancelled) return `${fresh.length} new and ${off.length} cancelled by the clock, ${many.new} and ${many.cancelled} in the lists`
  for (const tab of TABS) {
    const rows = listOf(l, tab, to)
    if (rows.length !== many[tab]) return `${tab} says ${many[tab]} and shows ${rows.length}`
    if (new Set(rows.map(r => r.id)).size !== rows.length) return `${tab} has somebody twice`
    for (const r of rows) {
      const said = [r.name, r.at, r.room, r.more, r.words, r.ready, r.open, r.act?.text ?? ''].join('|')
      if (/undefined|null|NaN|\[object| {2}|, ,|, \|/.test(said) || !r.name || !r.at) return `${tab}: ${said}`
      if (!r.act) continue
      const o = run(h, r.act.steps, { now, by: LENA, seed: 'x', via: 'hand' })
      if (!o.ok) return `${tab}, ${r.name}: "${r.act.text}" answers "${o.error}"`
    }
  }
  for (const r of l.rooms) {
    const day = roomDay(l, r.id, to)
    let was = l.time
    for (const p of day.parts) {
      if (p.from < was || p.to <= p.from || p.to > to) return `${r.number}: ${JSON.stringify(day.parts)} from ${l.time} to ${to}`
      was = p.to
    }
    if (day.comes !== null && (day.comes < l.time || day.comes > to)) return `${r.number}: they come at ${day.comes}`
    const ready = readyText(l, r)
    if (!/^(ready|not yet|\d{1,2}(:\d\d)?( [ap]m)?.*)$/.test(ready)) return `${r.number} is ready "${ready}"`
  }
  for (const day of [l.today - 20, l.today - 1, l.today, l.today + 1, l.today + 9]) {
    if (Object.keys(roomsOn(l, day)).length < l.rooms.length) return `${day} forgets a room`
    const lists = listsOn(l, day)
    if (day === l.today) {
      if (leftOf('arriving', lists.arriving) !== many.arriving || leftOf('leaving', lists.leaving) !== many.leaving) return 'the numbers say something else than the lists'
      for (const tab of ['missed', 'unplaced', 'cancelled'] as const) if (lists[tab].length !== many[tab]) return `${tab}: ${lists[tab].length} and ${many[tab]}`
    }
    for (const { key } of TILES) {
      const list = lists[key]
      if (new Set(list.map(b => b.id)).size !== list.length) return `${key} has somebody twice on ${day}`
      for (const by of ['time', 'name', 'room'] as const) if (ordered(l, list, by).length !== list.length) return `${key} loses somebody by ${by}`
      for (const b of list) {
        const line = lineOf(l, key, b)
        if (/undefined|null|NaN|\[object| {2}/.test([line.name, line.type, line.dates, line.status, line.act?.text ?? '', line.clean?.text ?? ''].join('|')) || !line.name || !line.type) return `${key}: ${JSON.stringify(line)}`
        if (!line.act?.steps) continue
        const o = run(h, line.act.steps, { now, by: LENA, seed: 'x', via: 'hand' })
        if (!o.ok) return `${key}, ${line.name}: "${line.act.text}" answers "${o.error}"`
      }
    }
  }
  for (const b of l.h.all('bookings')) {
    const said = [missing(l, b), money(l, b), sentence(l, b)].join('|')
    if (/undefined|null|NaN|\[object| {2}/.test(said)) return `${b.ref}: ${said}`
    if (!canCheckIn(l, b)) continue
    const o = run(h, checkIn(l, b).steps, { now, by: LENA, seed: 'x', via: 'hand' })
    if (!o.ok) return `${b.ref} could check in, but "${o.error}"`
  }
  return ''
}

describe('the lists of Today', () => {
  it.each([['tiny', tiny], ['demo', demo], ['lively', lively]] as const)('hold in the hotel "%s" at every hour', (_, make) => {
    const h = make()
    for (const hours of HOURS) expect(wrong(h, NOW + hours * HOUR), `${hours} hours later`).toBe('')
  })
  it.each([1, 2, 3, 4, 5, 6])('hold after any 60 steps, play %i', seed => {
    const d = dice(seed)
    let h = seed % 2 ? demo() : lively()
    for (let i = 1; i <= 60; i++) {
      const o = doAll(h, [anyStep(Look.at(h, NOW), d)])
      if (o.ok) h = o.state
      if (i % 15 === 0) expect(wrong(h, NOW + d.one(HOURS) * HOUR), `after ${i} steps`).toBe('')
    }
  })

  it('begins with whoever waits at the desk', () => {
    const { today } = Look.at(tiny(), NOW)
    const { h: one } = book(tiny(), 'Ann Lee', 'a', today, today + 2)
    const { h: two, id } = book(one, 'Bob Ray', 'b', today, today + 1, { eta: 23 * 60 })
    const h = must(doOne(two, 'waits', { booking: id, on: true })).state
    const l = Look.at(h, NOW)
    const rows = listOf(l, 'arriving', scaleEnd(l))
    expect(rows[0]).toMatchObject({ name: 'Bob Ray', at: 'Here', now: true, more: 'here since 11:20 am' })
    expect(l.name(listsOn(l, l.today).arriving[0]!)).toBe('Bob Ray')
  })
  it('says that everybody has come or left only when somebody was expected', () => {
    let h = tiny()
    const says = () => (['arriving', 'leaving'] as const).map(tab => emptyText(Look.at(h, NOW), tab))
    expect(says()).toEqual(['Nobody is expected today.', 'Nobody leaves today.'])
    const { today } = Look.at(h, NOW)
    const made = book(h, 'Ana Lopez', 'a', today, today + 1)
    h = must(doAll(made.h, [step('moveGuest', { booking: made.id, room: 'r1', price: 'keep' }), step('seeId', { booking: made.id, seen: true }), step('checkIn', { booking: made.id })])).state
    expect(says()).toEqual(['Everyone expected today has arrived.', 'Nobody leaves today.'])
    h = must(doOne(h, 'checkOut', { booking: made.id, unused: 'off' })).state
    expect(says()).toEqual(['Everyone expected today has arrived.', 'Everyone leaving today has checked out.'])
  })
  it('sorts numbers as people read them, and rooms before those without one', () => {
    const b = (name: string, room: string) => ({ name, room }) as never
    const look = { name: (x: { name: string }) => x.name, roomOf: (x: { room: string }) => (x.room ? { number: x.room } : null) } as unknown as Look
    const names = (by: 'time' | 'name' | 'room') => ordered(look, [b('Zoe', '101'), b('Émile', '9'), b('adam', '')], by).map(x => (x as unknown as { name: string }).name)
    expect([names('time'), names('room'), names('name')]).toEqual([['Zoe', 'Émile', 'adam'], ['Émile', 'Zoe', 'adam'], ['adam', 'Émile', 'Zoe']])
  })
  it('keeps whoever has arrived or left in the number of the day, and says how many are still to do', () => {
    const { today } = Look.at(tiny(), NOW)
    const one = book(tiny(), 'Ana Lopez', 'a', today, today + 1)
    const two = book(one.h, 'Bob Ray', 'b', today, today + 2)
    const told = (h: HotelState, day = today) => {
      const lists: Lists = listsOn(Look.at(h, NOW), day)
      return { all: lists.arriving.length, left: leftOf('arriving', lists.arriving), house: guestsOf(lists.house), gone: lists.leaving.filter(b => isDone('leaving', b)).length, leaving: lists.leaving.length }
    }
    const before = told(two.h)
    expect(before).toMatchObject({ all: 2, left: 2, house: 0, leaving: 0 })
    const l = Look.at(two.h, NOW)
    let h = must(doAll(two.h, [step('moveGuest', { booking: one.id, room: 'r1', price: 'keep' }), step('seeId', { booking: one.id, seen: true }), step('checkIn', { booking: one.id })])).state
    expect(told(h)).toMatchObject({ all: 2, left: 1, house: l.booking(one.id)!.people, leaving: 0 })
    expect(told(h, today + 1)).toMatchObject({ all: 0, leaving: 1 })
    h = must(doOne(h, 'checkOut', { booking: one.id, unused: 'off' })).state
    expect(told(h)).toMatchObject({ left: 1, house: 0, leaving: 1, gone: 1 })
  })
  it('says how long in words', () => {
    expect([0, 1, 30, 60, 61, 125].map(duration)).toEqual(['0 minutes', '1 minute', '30 minutes', '1 hour', '1 hour and 1 minute', '2 hours and 5 minutes'])
  })
})
