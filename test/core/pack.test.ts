import { expect, it } from 'vitest'
import { step } from '@/core/jobs'
import { fits } from '@/core/fits'
import { Look } from '@/core/look'
import { pack, unpack } from '@/core/pack'
import { HotelState } from '@/core/state'
import { savedFor, dataFor } from '@/core/view'
import type { Saved } from '@/core/types'
import { demo, differ, doAll, inspect, must, NOW, text, tiny } from './kit'

it('a packed hotel is the same hotel', () => {
  for (const h of [demo(), tiny()]) {
    const packed = pack(h.data())
    expect(text(HotelState.from(unpack(packed), 1))).toBe(text(h))
    expect(packed.length).toBeLessThan(JSON.stringify(h.data()).length)
  }
})

it('changes fit only where their rows are', () => {
  const h = demo()
  const l = Look.at(h, NOW)
  const b = l.staying()[0]!
  const o = must(doAll(h, [step('note', { booking: b.id, text: 'x' }), step('changeDates', { booking: b.id, to: b.to + 0 || b.to })].slice(0, 1)))
  expect(fits(h, o.changes)).toBe(true)
  const without = HotelState.from({ ...h.data(), bookings: h.data().bookings.filter(x => x.id !== b.id) }, 1)
  expect(fits(without, o.changes)).toBe(false)
  expect(fits(tiny(), o.changes)).toBe(false)
  const made = must(doAll(h, [step('newBooking', { name: 'Ann Lee', type: 'king', from: l.today + 30, to: l.today + 31, people: 1, note: 'x' })]))
  expect(fits(h, made.changes)).toBe(true)
})

it('housekeeping sees no names, no contact details, no money and no messages', () => {
  const h = demo()
  const seen = dataFor('cleaner', h.data())
  const all = JSON.stringify(seen)
  for (const g of h.all('guests')) for (const secret of [g.name, g.email, g.phone]) expect(all.includes(`"${secret}"`), secret).toBe(false)
  expect([seen.lines, seen.notes, seen.messages, seen.threads, seen.rates].map(x => x.length)).toEqual([0, 0, 0, 0, 0])
  expect(seen.bookings.every(b => b.prices.every(c => c === 0))).toBe(true)
  expect(seen.types.every(t => t.price === 0)).toBe(true)
  const mine = HotelState.from(seen, 1)
  const [l, m] = [Look.at(h, NOW), Look.at(mine, NOW)]
  expect(m.counts()).toEqual(l.counts())
  for (const s of l.cleaners) expect(m.plan(s.id).map(j => [j.room.number, j.from, j.to])).toEqual(l.plan(s.id).map(j => [j.room.number, j.from, j.to]))
  // What they hear later says no more than that either, and leads to the same picture.
  const b = l.leaving()[0]!
  const o = must(doAll(h, [step('charge', { booking: b.id, text: 'Secret bar', cents: 1234 }), step('note', { booking: b.id, text: 'Secret note' }), step('newBooking', { name: 'Secret Guest', email: 'secret@example.org', type: 'king', from: l.today + 30, to: l.today + 31, people: 1 }), step('clean', { room: 'r118', to: 'clean' })]))
  const entry = { version: 2, at: NOW, by: 'Lena Ortiz', via: 'hand' as const, asked: 'for Secret Guest', undo: 'yes' as const, undoes: null }
  const saved: Saved = { version: 2, changes: o.changes, entries: [{ ...entry, id: 'a', lines: o.done.map(d => d.past), jobs: o.done.map(d => d.job) }, { ...entry, id: 'b', asked: '', lines: ['Marked 118 as "clean"'], jobs: ['clean'] }] }
  const heard = savedFor('cleaner', saved)
  expect(JSON.stringify(heard)).not.toMatch(/secret|1234/i)
  expect(heard.entries.map(e => e.id)).toEqual(['b'])
  expect(fits(mine, heard.changes)).toBe(true)
  expect(differ(mine.with(heard.changes), HotelState.from(dataFor('cleaner', o.state.data()), 1))).toEqual([])
  expect(savedFor('desk', saved)).toBe(saved)
  expect(inspect(o.state, NOW, h)).toBe('')
})
