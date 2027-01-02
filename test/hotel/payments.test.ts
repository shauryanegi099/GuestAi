// The page Payments and the paper that a guest gets: which payments count on which day, who owes what, and that every sum adds up.
import { describe, expect, it } from 'vitest'
import { iso } from '@/core/days'
import { Look } from '@/core/look'
import { nightsOn, paperOf } from '@/core/paper'
import { paidIn, wayOf } from '@/core/report'
import type { HotelState } from '@/core/state'
import type { Line } from '@/core/types'
import { canGoOn, fileOf, inWords, itemsOf, nameOf, owingOf, paramsOf, readTimes, saysOf, sumOf, TIMES, timeOf, titleOf, waysOf, type Time } from '@/hotel/screens/payments/view'
import { back, book, demo, doOne, lively, must, NOW, tiny } from '../core/kit'

const DAY = 86_400_000
const at = (h: HotelState, now = NOW) => Look.at(h, now)
const T = at(tiny()).today
const line = (text: string, voids: string | null = null) => ({ text, voids }) as Line
const pay = (h: HotelState, booking: string, cents: number, more: object = {}, now = NOW) => must(doOne(h, 'pay', { booking, cents, ...more }, { now }))

describe('which days', () => {
  it('have names, and come back from the address as they were', () => {
    const l = at(tiny())
    for (const t of Object.keys(TIMES) as Time[]) {
      const p = timeOf(t, T)
      expect(readTimes({ show: t }, l)).toEqual({ ...p, time: t })
      if (p.to <= T + 1) expect(readTimes(paramsOf(p) as Record<string, string>, l), t).toEqual({ ...p, time: t })
    }
    expect(readTimes({ from: iso(T - 9), to: iso(T - 3) }, l)).toEqual({ from: T - 9, to: T - 2, time: null })
    // Whatever makes no sense is today.
    for (const p of [{}, { show: 'toString' }, { from: 'x', to: 'y' }, { from: iso(T), to: iso(T - 1) }, { from: iso(T + 1), to: iso(T + 2) }, { from: iso(T - 5000), to: iso(T) }]) expect(readTimes(p, l), JSON.stringify(p)).toEqual({ from: T, to: T + 1, time: 'today' })
  })
  it('are said in a sentence, and nobody goes on to tomorrow', () => {
    const l = at(tiny())
    expect(['today', 'yesterday', 'last7', 'month', 'before'].map(show => inWords(readTimes({ show }, l), T))).toEqual(['today', 'yesterday', 'in the last 7 days', 'this month', 'last month'])
    const own = readTimes({ from: iso(T - 9), to: iso(T - 3) }, l)
    expect(inWords(own, T)).toBe(`from ${nameOf(own, T)}`)
    expect(inWords(readTimes({ from: iso(T - 9), to: iso(T - 9) }, l), T)).toMatch(/^on /)
    expect([canGoOn(timeOf('today', T), T), canGoOn(timeOf('yesterday', T), T), canGoOn(timeOf('before', T), T)]).toEqual([false, true, true])
  })
})

describe('what came in', () => {
  it('is counted by how it was paid', () => {
    expect(['Paid by card', 'Paid in cash', 'Paid by bank transfer', 'Paid by other means', 'Deposit by card', 'Refund: noise', 'Paid before, in Cloudbeds'].map(t => wayOf(line(t)))).toEqual(['Card', 'Cash', 'Bank transfer', 'Other', 'Card', 'Given back', 'Paid before, in Cloudbeds'])
    expect([wayOf(line('Taken back: Paid by card', 'x')), wayOf(line('Put back: Taken back: Paid in cash', 'x'))]).toEqual(['Card', 'Cash'])
  })
  it('a payment that was taken back does not count, and on another day it goes out again', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', T, T + 3, { room: 'r1' })
    const paid = pay(h, id, 100_00)
    expect(paidIn(at(paid.state), T, T + 1).map(p => [p.cents, p.way, p.gone])).toEqual([[100_00, 'Card', false]])
    const soon = must(back(paid.state, paid, { now: NOW + 60_000 })).state
    const [p, ...rest] = paidIn(at(soon), T, T + 1)
    expect([p?.gone ?? true, rest.length, sumOf(paidIn(at(soon), T, T + 1))]).toEqual([true, 0, 0])
    const l = at(soon)
    expect([waysOf(paidIn(l, T, T + 1)), titleOf(l, paidIn(l, T, T + 1), readTimes({}, l))]).toEqual([[], 'No payments today yet'])
    const next = must(back(paid.state, paid, { now: NOW + DAY })).state
    expect([sumOf(paidIn(at(next, NOW + DAY), T, T + 1)), sumOf(paidIn(at(next, NOW + DAY), T + 1, T + 2)), sumOf(paidIn(at(next, NOW + DAY), T, T + 2))]).toEqual([100_00, -100_00, 0])
  })
  it('every day and every way adds up to the same sum', () => {
    const l = at(demo())
    const c = readTimes({ show: 'last7' }, l)
    const all = paidIn(l, c.from, c.to)
    expect(all.length).toBeGreaterThan(3)
    const items = itemsOf(l, all, c)
    expect(items.reduce((n, x) => n + (x.kind === 'head' ? x.cents : 0), 0)).toBe(sumOf(all))
    expect(items.filter(x => x.kind === 'paid')).toHaveLength(all.length)
    expect(waysOf(all).reduce((n, w) => n + w.cents, 0)).toBe(sumOf(all))
    expect(Array.from({ length: 7 }, (_, i) => sumOf(paidIn(l, c.from + i, c.from + i + 1))).reduce((a, b) => a + b, 0)).toBe(sumOf(all.filter(p => !p.gone)))
    // One day needs no heads.
    expect(itemsOf(l, paidIn(l, T, T + 1), readTimes({}, l)).some(x => x.kind === 'head')).toBe(false)
    // The file has the same rows, and one line above them.
    const file = fileOf(l, all, c)
    expect(file.name).toMatch(/payments.*\.csv$/)
    expect(file.text.trim().split(/\r?\n/)).toHaveLength(all.length + 1)
  })
  it('money that went out is said so', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', T, T + 3, { room: 'r1' })
    const given = must(doOne(pay(h, id, 300_00).state, 'refund', { booking: id, cents: 50_00, why: 'the noise' })).state
    const all = paidIn(at(given), T, T + 1)
    expect(all.map(saysOf).sort()).toEqual(['Card', expect.stringMatching(/^Given back.*the noise/)])
    expect(waysOf(all).map(w => [w.way, w.cents])).toEqual([['Card', 300_00], ['Given back', -50_00]])
    expect(titleOf(at(given), all, readTimes({}, at(given)))).toBe('$250 received today')
  })
})

describe('who still owes', () => {
  it('whoever leaves first stands first, and those of one day by their rooms', () => {
    const { now, back, later } = owingOf(at(demo()))
    const l = at(demo())
    expect(later.length).toBeGreaterThan(2)
    const rows = later.map(x => ({ to: x.b.to, room: Number(/\d+/.exec(l.roomOf(x.b)?.number ?? '')?.[0] ?? 0) }))
    expect(rows).toEqual([...rows].sort((a, b) => a.to - b.to || a.room - b.room))
    for (const x of [...now, ...later]) expect(x.due).toBe(l.bill(x.b).due)
    expect([now.every(x => x.due > 0), back.every(x => x.due < 0), later.every(x => x.due > 0 && x.b.to > l.today)]).toEqual([true, true, true])
    const all = [...now, ...back, ...later].map(x => x.b.id)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('the paper for a guest', () => {
  const taxed = (h: HotelState, more: object) => must(doOne(h, 'setTax', { name: 'Sales tax', per: 'percent', amount: 6000, from: T, ...more })).state
  /** Everything on it leads to the same sum as the bill. */
  const adds = (l: Look, id: string) => {
    const [p, bill] = [paperOf(l, l.booking(id)!), l.bill(l.booking(id)!)]
    const sum = (rows: { cents: number }[]) => rows.reduce((n, r) => n + r.cents, 0)
    expect([p.sum, p.total, p.due]).toEqual([sum(p.rows), bill.charged, bill.due])
    expect(p.sum + sum(p.onTop), 'the nights and what is on top').toBe(p.total)
    expect(p.total + sum(p.paid), 'after the payments').toBe(p.due)
    return p
  }
  it('has nights of the same price in one line', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', T, T + 4, { room: 'r1' })
    expect(nightsOn(at(h), at(h).booking(id)!)).toEqual([{ from: T, to: T + 4, cents: 100_00, used: true }])
    const other = must(doOne(tiny(), 'setPrice', { cells: [{ type: 'a', day: T + 1, cents: 130_00 }] })).state
    const b = book(other, 'Bo Ek', 'a', T, T + 4, { room: 'r1' })
    expect(nightsOn(at(b.h), at(b.h).booking(b.id)!).map(n => [n.from - T, n.to - T, n.cents])).toEqual([[0, 1, 100_00], [1, 2, 130_00], [2, 4, 100_00]])
    expect(adds(at(b.h), b.id).rows.map(r => r.text)).toEqual(['1 night', '1 night', '2 nights'])
  })
  it('adds up with taxes on top, in the prices, for somebody without taxes, and after a refund', () => {
    const two = taxed(taxed(tiny(), {}), { name: 'City tax', per: 'person', amount: 2_00, included: true })
    const { h, id } = book(two, 'Ann Lee', 'a', T, T + 3, { people: 2, room: 'r1' })
    const p = adds(at(h), id)
    expect([p.onTop.map(r => [r.text, r.cents]), p.inside.map(r => [r.text, r.cents])]).toEqual([[['Sales tax', 18_00]], [['City tax', 12_00]]])
    const free = must(doOne(h, 'exempt', { booking: id, why: 'School, certificate 12' })).state
    const q = adds(at(free), id)
    expect(q.onTop.map(r => [r.text, r.more, r.cents])).toEqual([['Taxes in the prices', 'not charged', -12_00], ['No taxes', 'School, certificate 12', 0]])
    expect(q.inside).toEqual([])
    const given = must(doOne(pay(h, id, 318_00).state, 'refund', { booking: id, cents: 18_00, why: 'the noise' })).state
    const paid = paperOf(at(given), at(given).booking(id)!)
    expect([paid.due, paid.paid.length]).toEqual([0, 2])
  })
  it('of every bill in a busy hotel adds up', () => {
    const l = at(lively())
    for (const b of l.h.all('bookings')) {
      const p = paperOf(l, b)
      expect([p.sum, p.total, p.due]).toEqual([p.rows.reduce((n, r) => n + r.cents, 0), l.bill(b).charged, l.bill(b).due])
      expect(p.total + p.paid.reduce((n, r) => n + r.cents, 0)).toBe(p.due)
    }
  })
})
