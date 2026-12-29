import { describe, expect, it } from 'vitest'
import { step } from '@/core/jobs'
import { isLive, Look } from '@/core/look'
import { report, totals } from '@/core/report'
import { book, demo, doAll, doOne, must, NOW, tiny } from './kit'

const HOUR = 3_600_000

describe('the numbers', () => {
  it('of a small hotel', () => {
    let h = tiny()
    const today = Look.at(h, NOW).today
    const ann = book(h, 'Ann Lee', 'a', today, today + 3, { room: 'r1', source: 'Phone' })
    h = ann.h
    const bo = book(h, 'Bo Ek', 'b', today + 1, today + 2, { source: 'Expedia' })
    h = bo.h
    h = book(h, 'Cy Oz', 'b', today, today + 1).h
    h = must(doOne(h, 'cancel', { booking: h.all('bookings').at(-1)!.id })).state
    h = must(doOne(h, 'block', { room: 'r3', from: today, to: today + 1, why: 'Paint' })).state
    h = must(doAll(h, [step('charge', { booking: ann.id, text: 'Minibar', cents: 12_00 }), step('pay', { booking: ann.id, cents: 100_00, how: 'card' }), step('pay', { booking: ann.id, cents: 50_00, how: 'cash' })])).state
    h = must(doAll(h, [step('refund', { booking: ann.id, cents: 20_00, why: 'noise' })])).state
    const r = report(Look.at(h, NOW), today, today + 3)
    expect(r.days).toEqual([
      { day: today, rooms: 4, sold: 1, closed: 1, room: 100_00, unused: 0, other: 12_00 - 20_00, taxes: 0, received: 130_00 },
      { day: today + 1, rooms: 4, sold: 2, closed: 0, room: 250_00, unused: 0, other: 0, taxes: 0, received: 0 },
      { day: today + 2, rooms: 4, sold: 1, closed: 0, room: 100_00, unused: 0, other: 0, taxes: 0, received: 0 },
    ])
    expect(r.sources).toEqual([{ key: 'Phone', nights: 3, cents: 300_00, unused: 0 }, { key: 'Expedia', nights: 1, cents: 150_00, unused: 0 }])
    expect(r.types).toEqual([{ key: 'a', nights: 3, cents: 300_00, unused: 0 }, { key: 'b', nights: 1, cents: 150_00, unused: 0 }])
    expect(r.money).toEqual([{ text: 'Paid by card', cents: 100_00, count: 1 }, { text: 'Paid in cash', cents: 50_00, count: 1 }, { text: 'Refunds', cents: -20_00, count: 1 }])
    expect(totals(r.days)).toEqual({ rooms: 12, sold: 4, closed: 1, room: 450_00, unused: 0, other: -8_00, taxes: 0, received: 130_00, full: 4 / 11, perSold: 112_50, perRoom: Math.round(450_00 / 11) })
  })
  it('a payment that was taken back does not count, and somebody who leaves early still pays', () => {
    let h = tiny()
    const today = Look.at(h, NOW).today
    const { h: a, id } = book(h, 'Ann Lee', 'a', today, today + 3, { room: 'r1' })
    h = must(doAll(a, [step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id }), step('pay', { booking: id, cents: 100_00, how: 'cash' })])).state
    h = must(doOne(h, 'voidLine', { line: h.all('lines')[0]!.id })).state
    h = must(doAll(h, [step('pay', { booking: id, cents: 300_00, how: 'card' }), step('checkOut', { booking: id })], { now: NOW + 24 * HOUR })).state
    const r = report(Look.at(h, NOW + 24 * HOUR), today, today + 3)
    expect(r.days.map(d => [d.sold, d.room, d.received])).toEqual([[1, 100_00, 0], [0, 100_00, 300_00], [0, 100_00, 0]])
    expect(r.money).toEqual([{ text: 'Paid by card', cents: 300_00, count: 1 }])
  })
  it('the night after midnight belongs to the day before', () => {
    let h = tiny()
    const l = Look.at(h, NOW)
    const { h: a, id } = book(h, 'Ann Lee', 'a', l.today, l.today + 1)
    // 1 am.
    h = must(doOne(a, 'pay', { booking: id, cents: 100_00, how: 'cash' }, { now: NOW + 14 * HOUR })).state
    expect(report(Look.at(h, NOW), l.today, l.today + 2).days.map(d => d.received)).toEqual([100_00, 0])
  })
  it('add up to the bills of the demo hotel', () => {
    const l = Look.at(demo(), NOW)
    const [from, to] = [l.today - 80, l.today + 80]
    const r = report(l, from, to)
    const all = l.h.all('bookings').filter(isLive)
    expect(totals(r.days).room).toBe(all.reduce((n, b) => n + l.bill(b).room, 0))
    const paid = l.h.all('lines').filter(x => (x.kind === 'payment' || x.kind === 'refund') && l.clock(x.at).day >= from).reduce((n, x) => n - x.cents, 0)
    expect(totals(r.days).received).toBe(paid)
    expect(totals(report(l, l.today - 400, to).days).received).toBe(l.h.all('bookings').reduce((n, b) => n + l.bill(b).paid, 0))
    for (const d of r.days) {
      const night = l.night(d.day)
      if (d.day >= l.today) expect([d.sold, d.closed, d.rooms], `day ${d.day - l.today}`).toEqual([night.sold, night.closed, night.total])
      expect(d.sold).toBeLessThanOrEqual(d.rooms)
    }
    expect(r.sources.reduce((n, s) => n + s.cents, 0)).toBe(totals(r.days).room)
    expect(r.types.reduce((n, s) => n + s.nights, 0)).toBe(totals(r.days).sold)
  })
})
