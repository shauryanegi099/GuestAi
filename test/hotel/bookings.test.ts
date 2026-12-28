// The list of all bookings: who is in it, in which order, what stands in the address, and what a line says.
import { describe, expect, it } from 'vitest'
import { fromIso, iso } from '@/core/days'
import { isOpen, Look } from '@/core/look'
import type { HotelState } from '@/core/state'
import { COLUMNS, isUsual, readFilter, STATES, toParams, usual, withColumn, withStatus, withTime, type Filter } from '@/hotel/screens/bookings/filter'
import { datesOf, listOf, monthsBefore, owedBy, sums, titleOf, wantsOlder, wordsOf, type Item } from '@/hotel/screens/bookings/list'
import { BACK } from '@/hotel/parts/past'
import { book, demo, doAll, lively, NOW, tiny } from '../core/kit'
import { anyStep, dice } from '../core/play'

const plain = readFilter({})
const all: Filter = { ...plain, time: 'all' }
const bookings = (items: readonly Item[]) => items.flatMap(x => (x.kind === 'booking' ? [x.b] : []))
const names = (l: Look, items: readonly Item[]) => bookings(items).map(b => l.name(b))
const at = (h: HotelState) => Look.at(h, NOW)
const l = at(demo())

describe('the address', () => {
  it('says the same after it was written and read', () => {
    for (const time of ['next', 'past', 'all', { from: 20800, to: 20810 }] as Filter['time'][])
      for (const status of [null, ...Object.keys(STATES)] as Filter['status'][])
        for (const by of COLUMNS)
          for (const down of [true, false]) {
            const f: Filter = { time, status, source: 'Müller & Söhne = 100 %', pay: down, sort: { by, down } }
            const q = new URLSearchParams(Object.entries(toParams(f)).flatMap(([k, v]) => (v === null || v === undefined ? [] : [[k, v === true ? '1' : String(v)]])))
            expect(readFilter(Object.fromEntries(q))).toEqual(f)
          }
  })
  it('is empty for the usual list', () => expect(Object.values(toParams(plain)).every(v => v === null)).toBe(true))
  it('takes nonsense for the usual list', () => {
    for (const p of [{ time: 'x' }, { status: 'constructor' }, { sort: '-' }, { sort: '--total' }, { from: '2026-02-31', to: '2026-03-01' }, { from: '2026-03-02', to: '2026-03-01' }, { from: '2026-03-02' }, { pay: 'yes' }] as Record<string, string>[]) expect(readFilter(p)).toEqual(plain)
  })
})

describe('choosing', () => {
  it('never asks for what cannot be there', () => {
    expect(withStatus(plain, 'out').time).toBe('past')
    expect(withStatus({ ...plain, time: 'past' }, 'in').time).toBe('next')
    expect(withStatus({ ...plain, time: 'all' }, 'out').time).toBe('all')
    expect(withTime({ ...plain, status: 'booked' }, 'past').status).toBeNull()
    expect(withTime({ ...plain, status: 'cancelled' }, 'past').status).toBe('cancelled')
  })
  it('lets the order follow the time only while nobody has chosen one', () => {
    expect(withTime(plain, 'past').sort).toEqual({ by: 'arrives', down: true })
    expect(withTime({ ...plain, sort: { by: 'guest', down: false } }, 'past').sort).toEqual({ by: 'guest', down: false })
    expect(isUsual(withStatus(plain, 'out'))).toBe(true)
  })
  it('turns the list over with a second press', () => {
    const once = withColumn(plain, 'total')
    expect(once.sort).toEqual({ by: 'total', down: true })
    expect(withColumn(once, 'total').sort.down).toBe(false)
    expect(withColumn(plain, 'guest').sort.down).toBe(false)
    expect(withColumn(once, 'arrives').sort).toEqual(usual('next'))
  })
})

describe('the list', () => {
  it('has everybody once, whatever the order, and every booking is ahead or past', () => {
    const every = l.h.all('bookings').length
    for (const by of COLUMNS)
      for (const down of [true, false]) {
        const got = listOf(l, { ...all, sort: { by, down } })
        expect(new Set(bookings(got.items)).size).toBe(every)
        expect(got.many).toBe(every)
      }
    const both = new Set([...bookings(listOf(l, plain).items), ...bookings(listOf(l, { ...plain, time: 'past', sort: usual('past') }).items)])
    expect(both.size).toBe(every)
  })
  it('begins with those who need something', () => {
    const { items } = listOf(l, plain)
    expect(items.slice(0, 3).map(x => (x.kind === 'head' ? `${x.text} ${x.n}` : x.kind === 'booking' ? l.name(x.b) : ''))).toEqual(['No room yet 2', 'Callum Reid', 'Nadia Petrov'])
    expect(items.flatMap(x => (x.kind === 'head' ? [x.text] : []))).toEqual(['No room yet', 'Still to pay', 'Everyone else'])
  })
  it('shows only a few of many who need something, and nobody is lost', () => {
    let h = tiny()
    const { today } = at(h)
    for (let i = 0; i < 9; i++) h = book(h, `Guest ${i}`, 'a', today + 3 + i * 2, today + 5 + i * 2).h
    const now = at(h)
    const { items, many } = listOf(now, plain)
    expect(many).toBe(9)
    expect(new Set(bookings(items)).size).toBe(9)
    expect(items.find(x => x.kind === 'more')).toMatchObject({ need: 'unplaced', n: 9 })
  })
  it('has no heads in another order or with a filter', () => {
    for (const f of [withColumn(plain, 'guest'), { ...plain, pay: true }, withStatus(plain, 'unplaced')]) expect(listOf(l, f).items.every(x => x.kind === 'booking')).toBe(true)
  })
  it('puts whoever has nothing to pay last, in both directions', () => {
    for (const down of [true, false]) {
      const due = bookings(listOf(l, { ...plain, sort: { by: 'pay', down } }).items).map(b => l.bill(b).due)
      const first = due.indexOf(0)
      expect(due.slice(first).every(d => d === 0)).toBe(true)
      expect(due.slice(0, first)).toEqual([...due.slice(0, first)].sort((a, b) => (down ? b - a : a - b)))
    }
  })
  it('filters by what is to pay, where it came from, and days', () => {
    const pay = listOf(l, { ...plain, pay: true })
    expect(bookings(pay.items).every(b => l.bill(b).due > 0)).toBe(true)
    expect(owedBy(l, pay.items)).toBe(l.h.all('bookings').reduce((n, b) => n + Math.max(0, l.bill(b).due), 0))
    expect(bookings(listOf(l, { ...all, source: 'Expedia' }).items).every(b => b.source === 'Expedia')).toBe(true)
    const day = l.today + 5
    const there = bookings(listOf(l, { ...plain, time: { from: day, to: day } }).items)
    expect(there.length).toBe(l.h.all('bookings').filter(b => b.from <= day && day <= b.to).length)
  })
  it('leaves out who came before the days that are here, but nobody who is still open', () => {
    const since = l.today - 10
    const got = bookings(listOf(l, all, since).items)
    expect(got.some(b => b.from < since && !isOpen(b) && l.bill(b).due === 0)).toBe(false)
    expect(got.length).toBe(l.h.all('bookings').filter(b => b.from >= since || isOpen(b) || l.bill(b).due !== 0).length)
  })
})

describe('older ones', () => {
  it('are asked for only where they can be in the list', () => {
    const past: Filter = { ...plain, time: 'past' }
    expect([plain, { ...past, pay: true }, { ...all, status: 'in' as const }, { ...plain, time: { from: l.today - BACK, to: l.today } }].map(f => wantsOlder(f, l.today))).toEqual([false, false, false, false])
    expect([past, all, { ...plain, time: { from: l.today - BACK - 1, to: l.today } }].map(f => wantsOlder(f, l.today))).toEqual([true, true, true])
  })
  it('go back by whole months', () => {
    const say = (day: string, n: number) => iso(monthsBefore(fromIso(day)!, n))
    expect([say('2026-10-26', 0), say('2026-10-01', 1), say('2027-01-31', 1), say('2026-03-15', 15)]).toEqual(['2026-10-01', '2026-09-01', '2026-12-01', '2024-12-01'])
  })
})

describe('words', () => {
  it('of the title and of the days', () => {
    expect([titleOf(plain, 0, true), titleOf(plain, 1, true), titleOf(plain, 5012, true), titleOf({ ...plain, time: 'past' }, 40, false)]).toEqual(['No bookings', '1 booking', '5,012 bookings', 'Past bookings'])
    const say = (a: string, b: string) => datesOf({ from: fromIso(a)!, to: fromIso(b)! }, l.today)
    expect([say('2027-01-08', '2027-01-08'), say('2027-01-08', '2027-01-10'), say('2026-12-28', '2027-01-03'), say('2024-12-28', '2025-01-03')]).toEqual(['Fri 8 Jan', '8 to 10 Jan', '28 Dec to 3 Jan', '28 Dec 2024 to 3 Jan 2025'])
  })
  it('hold after any number of strange days', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = dice(seed)
      let h = lively()
      for (let i = 0; i < 40; i++) {
        const o = doAll(h, [anyStep(at(h), d)])
        if (o.ok) h = o.state
      }
      const now = at(h)
      for (const x of listOf(now, all).items) {
        if (x.kind !== 'booking') continue
        const w = wordsOf(now, x.b)
        expect(JSON.stringify(w)).not.toMatch(/undefined|null|NaN|, ,/)
        expect(w.name && w.arrives.date && w.leaves.date && w.status).toBeTruthy()
        expect(sums(now, x.b).due).toBe(now.bill(x.b).due)
      }
      expect(names(now, listOf(now, all).items).length).toBe(h.all('bookings').length)
    }
  })
})
