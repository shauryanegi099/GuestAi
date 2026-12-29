// The papers of the hotel: their sums are those of the bill, whatever was done to a booking before.
import { describe, expect, it } from 'vitest'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { entriesOf, FOR_ALL, FOR_ONE, sheetOf, type ListPaper, type OnePaper, type SheetAsk } from '@/core/sheets'
import type { HotelState } from '@/core/state'
import { demo, doOne, LENA, lively, must, NOW } from './kit'
import { anyStep, dice } from './play'

const ONE = Object.keys(FOR_ONE) as OnePaper[]
const ALL = Object.keys(FOR_ALL) as ListPaper[]

function wrong(h: HotelState, now = NOW): string {
  const l = Look.at(h, now)
  const asks: SheetAsk[] = [...l.h.all('bookings').flatMap(b => ONE.map(kind => ({ kind, booking: b.id }))), ...ALL.map(kind => ({ kind })), { kind: 'arrivals', day: l.today + 1 }, { kind: 'departures', day: l.today + 1 }]
  for (const ask of asks) {
    const s = sheetOf(l, ask)
    const said = JSON.stringify(s)
    if (!s || /undefined|NaN|\[object/.test(said)) return `${JSON.stringify(ask)}: ${said}`
    if (s.table && s.table.rows.some(r => r.length !== s.table!.head.length)) return `${ask.kind} has rows of another width`
    if (!s.table && !s.none && 'day' in ask) return `${ask.kind} is empty and does not say so`
  }
  for (const b of l.h.all('bookings')) {
    const all = entriesOf(l, b)
    const { charged, paid } = l.bill(b)
    const sum = (of: 'charge' | 'paid') => all.reduce((n, e) => n + (e[of] ?? 0), 0)
    if (sum('charge') !== charged || sum('paid') !== paid) return `folio of ${b.ref}: ${sum('charge')} and ${sum('paid')}, the bill says ${charged} and ${paid}`
    if (all.some((e, i) => i && e.day < all[i - 1]!.day)) return `folio of ${b.ref} is not in order`
  }
  return ''
}

describe('papers', () => {
  it('add up for every booking of the two hotels', () => {
    expect(wrong(demo())).toBe('')
    expect(wrong(lively())).toBe('')
  })
  it('add up with taxes on top, in the price', () => {
    const { today } = Look.at(demo(), NOW)
    let h = must(doOne(demo(), 'setTax', { name: 'State tax', per: 'percent', amount: 9000, from: today } as never)).state
    h = must(doOne(h, 'setTax', { name: 'City', per: 'night', amount: 200, included: true, from: today } as never)).state
    expect(wrong(h)).toBe('')
    const l = Look.at(h, NOW)
    const b = l.arriving()[0]!
    const has = (h: HotelState) => entriesOf(Look.at(h, NOW), b).some(e => e.what === 'State tax')
    expect(has(h)).toBe(l.bill(b).charged > 0 && l.taxesOfNight(b, 0, l.bill(b).nights[0]!.cents).all.some(c => c.tax.name === 'State tax'))
  })
  it('add up after anything that can be done', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = dice(seed)
      let h = lively()
      for (let i = 0; i < 40; i++) {
        const o = run(h, [anyStep(Look.at(h, NOW), d)], { now: NOW, by: LENA, seed: `${seed} ${i}`, via: 'hand' })
        if (o.ok) h = o.state
      }
      expect(wrong(h), `seed ${seed}`).toBe('')
    }
  }, 60_000)
  it('are made out to somebody else, and are gone with the booking', () => {
    const l = Look.at(demo(), NOW)
    const b = l.staying()[0]!
    const s = sheetOf(l, { kind: 'invoice', booking: b.id, to: 'North Road Ltd\n1 Hill St' })!
    expect([s.name, s.under.at(-1)]).toEqual(['North Road Ltd', '1 Hill St'])
    expect(sheetOf(l, { kind: 'folio', booking: 'nobody' })).toBeNull()
  })
  it('of somebody else keep every row as wide as the head, with numbers at the right', () => {
    const s = sheetOf(Look.at(demo(), NOW), { kind: 'own', title: 'Offer', head: ['Room', 'Price'], rows: [['King', '$98.00'], ['Total', '−$1,200.50'], ['Extra']] })!
    expect(s.table).toEqual({ head: ['Room', 'Price'], right: [1], rows: [['King', '$98.00'], ['Total', '−$1,200.50'], ['Extra', '']] })
  })
})
