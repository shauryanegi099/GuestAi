// The lists of Today and the day of a room: what has to be true for every hotel, at every hour, whatever was done in it before.
import { describe, expect, it } from 'vitest'
import { Look } from '@/core/look'
import { step } from '@/core/jobs'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import { emptyText, listOf, nights, roomsOn, sizes, sorted, type Row, type Tab } from '@/hotel/screens/today/lists'
import { roomDay, scaleEnd } from '@/hotel/parts/day'
import { canCheckIn, checkIn, duration, missing, money, readyText, sentence } from '@/hotel/parts/guest'
import { book, demo, doAll, doOne, LENA, lively, must, NOW, tiny } from '../core/kit'
import { anyStep, dice } from '../core/play'

const TABS: Exclude<Tab, 'nights'>[] = ['arriving', 'missed', 'leaving', 'staying', 'new', 'unplaced', 'cancelled']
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
    for (const by of ['time', 'name', 'room'] as const) if (sorted(rows, by).length !== rows.length) return `${tab} loses somebody by ${by}`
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
  for (const n of nights(l)) {
    if (n.sold + n.closed + n.free !== n.total || Math.min(n.sold, n.closed, n.free) < 0) return `${n.at}: ${JSON.stringify(n)}`
    if (Object.keys(roomsOn(l, n.day)).length < l.rooms.length) return `${n.at} forgets a room`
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

  const names = (rows: readonly Row[]) => rows.map(r => r.name)
  it('begins with whoever waits at the desk', () => {
    const { today } = Look.at(tiny(), NOW)
    const { h: one } = book(tiny(), 'Ann Lee', 'a', today, today + 2)
    const { h: two, id } = book(one, 'Bob Ray', 'b', today, today + 1, { eta: 23 * 60 })
    const h = must(doOne(two, 'waits', { booking: id, on: true })).state
    const l = Look.at(h, NOW)
    const rows = listOf(l, 'arriving', scaleEnd(l))
    expect(rows[0]).toMatchObject({ name: 'Bob Ray', at: 'Here', now: true, more: 'here since 11:20 am' })
    expect(names(sorted(rows, 'name'))[0]).toBe('Bob Ray')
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
    const r = (name: string, room: string, at = 'Today') => ({ name, room, at }) as Row
    const rows = [r('Zoe', '101'), r('Émile', '9'), r('adam', ''), r('Bea', '20', 'Here')]
    expect(names(sorted(rows, 'time'))).toEqual(['Zoe', 'Émile', 'adam', 'Bea'])
    expect(names(sorted(rows, 'room'))).toEqual(['Bea', 'Émile', 'Zoe', 'adam'])
    expect(names(sorted(rows, 'name'))).toEqual(['Bea', 'adam', 'Émile', 'Zoe'])
  })
  it('says how long in words', () => {
    expect([0, 1, 30, 60, 61, 125].map(duration)).toEqual(['0 minutes', '1 minute', '30 minutes', '1 hour', '1 hour and 1 minute', '2 hours and 5 minutes'])
  })
})
