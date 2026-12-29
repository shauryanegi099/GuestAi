// Taxes, fees and extras: what they do to a bill, to the cent, and that nothing changes what is over.
import { describe, expect, it } from 'vitest'
import type { ArgsOf } from '@/core/jobs'
import { Look } from '@/core/look'
import { report, taxesTogether, totals } from '@/core/report'
import type { HotelState } from '@/core/state'
import { extraRate, howMany, percentText, taxesOn, taxText } from '@/core/tax'
import type { Tax } from '@/core/types'
import { back, book, doOne, must, NOW, refusal, tiny } from './kit'

const DAY = 86_400_000
const at = (h: HotelState, now = NOW) => Look.at(h, now)
const T = at(tiny()).today
const tax = (more: Partial<Tax>): Tax => ({ id: 't', name: 'Tax', per: 'percent', amount: 6000, included: false, fee: false, rooms: true, extras: false, most: null, from: 0, until: null, ...more })
const add = (h: HotelState, a: Partial<ArgsOf<'setTax'>>, now = NOW) => must(doOne(h, 'setTax', { name: 'Sales tax', per: 'percent', amount: 6000, from: T, ...a }, { now })).state
const cents = (all: readonly { tax: Tax; cents: number }[]) => Object.fromEntries(all.map(c => [c.tax.name, c.cents]))

describe('what is in one price', () => {
  const night = { people: 2, place: 0 }
  it('comes on top, to the cent', () => {
    expect(taxesOn([tax({})], 98_50, T, night)[0]!.cents).toBe(5_91)
    expect(taxesOn([tax({ amount: 8875 })], 100_00, T, night)[0]!.cents).toBe(8_88)
    expect(cents(taxesOn([tax({ name: 'State' }), tax({ name: 'City', per: 'night', amount: 2_00 }), tax({ name: 'Person', per: 'person', amount: 1_50 }), tax({ name: 'Stay', per: 'stay', amount: 20_00 })], 100_00, T, night))).toEqual({ State: 6_00, City: 2_00, Person: 3_00, Stay: 20_00 })
  })
  it('is in the price already', () => {
    expect(taxesOn([tax({ amount: 7000, included: true })], 107_00, T, night)[0]!.cents).toBe(7_00)
    expect(cents(taxesOn([tax({ name: 'A', amount: 10_000, included: true }), tax({ name: 'B', amount: 10_000, included: true })], 120_00, T, night))).toEqual({ A: 10_00, B: 10_00 })
    // A sum that is larger than the price is only the price.
    expect(cents(taxesOn([tax({ name: 'A', per: 'night', amount: 50_00, included: true }), tax({ name: 'B', included: true })], 30_00, T, night))).toEqual({ A: 30_00, B: 0 })
  })
  it('taxes are charged on fees, whatever their order', () => {
    const [fee, t] = [tax({ name: 'Fee', per: 'night', amount: 15_00, fee: true }), tax({ name: 'Tax', amount: 10_000 })]
    for (const all of [[fee, t], [t, fee]]) expect(cents(taxesOn(all, 100_00, T, night))).toEqual({ Fee: 15_00, Tax: 11_50 })
    expect(cents(taxesOn([tax({ name: 'Service', amount: 10_000, fee: true, included: true }), tax({ name: 'VAT', amount: 7000, included: true })], 117_70, T, night))).toEqual({ Service: 10_00, VAT: 7_70 })
  })
  it('only counts where and when it should', () => {
    expect(taxesOn([tax({})], 0, T, night)).toEqual([])
    expect(taxesOn([tax({ per: 'night', amount: 5_00 })], 0, T, night)).toEqual([])
    expect(taxesOn([tax({ from: T + 1 })], 100_00, T, night)).toEqual([])
    expect(taxesOn([tax({ until: T })], 100_00, T, night)).toEqual([])
    expect(taxesOn([tax({ until: T + 1 })], 100_00, T, night)).toHaveLength(1)
    expect(taxesOn([tax({ most: 2 })], 100_00, T, { people: 1, place: 1 })).toHaveLength(1)
    expect(taxesOn([tax({ most: 2 })], 100_00, T, { people: 1, place: 2 })).toEqual([])
    expect(taxesOn([tax({ per: 'stay', amount: 5_00 })], 100_00, T, { people: 1, place: 1 })).toEqual([])
    // An extra: only a percentage that is for extras.
    expect(taxesOn([tax({}), tax({ rooms: false, extras: true }), tax({ per: 'night', amount: 1_00 })], 10_00, T, null)).toHaveLength(1)
  })
  it('is said in plain words', () => {
    expect([6000, 6250, 8875, 12_500, 100_000].map(percentText)).toEqual(['6%', '6.25%', '8.875%', '12.5%', '100%'])
    expect(taxText(tax({ name: 'City tax', per: 'person', amount: 2_00 }), 'USD')).toBe('City tax, $2.00 a person and night')
    expect(extraRate({ price: 14_00, per: 'both' }, 'USD')).toBe('$14.00 a person and night')
    expect((['once', 'night', 'person', 'both'] as const).map(per => howMany({ per }, 3, 2))).toEqual([1, 3, 2, 6])
  })
})

describe('a bill with taxes', () => {
  const h0 = add(add(tiny(), {}), { name: 'City tax', per: 'person', amount: 2_00 })
  const { h, id } = book(h0, 'Ann Lee', 'a', T, T + 3, { people: 2, room: 'r1' })
  const bill = (s: HotelState, now = NOW) => at(s, now).bill(at(s, now).booking(id)!)

  it('says what everything costs before anybody books', () => {
    expect(at(h0).quote('a', T, T + 3, 2)).toMatchObject({ room: 300_00, onTop: 30_00, total: 330_00 })
    expect(at(h0).costs('a', T, T + 3, 2)).toBe('$330.00 with taxes')
    expect(at(tiny()).costs('a', T, T + 3, 2)).toBe('$300.00')
    expect(must(doOne(h0, 'newBooking', { name: 'Bo Ek', type: 'a', from: T, to: T + 1, people: 1 })).done[0]!.past).toMatch(/\$108\.00 with taxes$/)
  })
  it('has the taxes of every night', () => {
    expect(bill(h)).toMatchObject({ room: 300_00, stay: 330_00, charged: 330_00, due: 330_00 })
    expect(bill(h).taxes.map(t => [t.tax.name, t.cents])).toEqual([['Sales tax', 18_00], ['City tax', 12_00]])
    // Everything can be paid, and not a cent more.
    expect(refusal(doOne(h, 'pay', { booking: id, cents: 330_01 }))).toBe('Ann Lee only owes $330.00.')
    expect(bill(must(doOne(h, 'pay', { booking: id, cents: 330_00 })).state).due).toBe(0)
  })
  it('follows the dates, the price and the people', () => {
    const longer = must(doOne(h, 'changeDates', { booking: id, to: T + 4 }))
    expect(longer.done[0]!.past).toMatch(/adds \$110\.00/)
    expect(bill(longer.state).due).toBe(440_00)
    const cheaper = must(doOne(h, 'agree', { booking: id, cents: 50_00 }))
    expect(cheaper.done[0]!.past).toMatch(/takes off \$159\.00/)
    expect(bill(must(doOne(h, 'editBooking', { booking: id, people: 1 })).state).due).toBe(324_00)
    // A free night has no taxes.
    expect(bill(must(doOne(h, 'agree', { booking: id, cents: 0 })).state).charged).toBe(0)
  })
  it('gives back exactly what was refunded, and says how much of the taxes is left', () => {
    const paid = must(doOne(h, 'pay', { booking: id, cents: 330_00 })).state
    const l = at(must(doOne(paid, 'refund', { booking: id, cents: 110_00, why: 'the noise' })).state)
    const now = l.bill(l.booking(id)!)
    expect(now).toMatchObject({ charged: 220_00, paid: 220_00, due: 0 })
    expect(l.taxShare(now)).toBeCloseTo(2 / 3)
    expect(l.taxShare(l.bill({ ...l.booking(id)! }))).toBeCloseTo(2 / 3)
  })
  it('is for nobody who pays no taxes, and fees stay', () => {
    const fee = add(h, { name: 'Resort fee', per: 'night', amount: 10_00, fee: true })
    expect(bill(fee).charged).toBe(300_00 + 30_00 + 19_80 + 12_00)
    const free = must(doOne(fee, 'exempt', { booking: id, why: 'School, certificate 12' }))
    expect(free.done[0]!.past).toBe('Charged Ann Lee no taxes, takes off $31.80: School, certificate 12')
    expect(bill(free.state).charged).toBe(330_00)
    expect(refusal(doOne(free.state, 'exempt', { booking: id, why: 'School, certificate 12' }))).toBe('Ann Lee pays no taxes already.')
    expect(bill(must(doOne(free.state, 'exempt', { booking: id, why: null })).state).charged).toBe(361_80)
    expect(refusal(doOne(tiny(), 'exempt', { booking: 'x', why: 'A' }))).toBe('I cannot find that booking.')
  })
  it('ends with the stay: whoever leaves early keeps the taxes of the time', () => {
    const inside = must(doOne(must(doOne(h, 'seeId', { booking: id, seen: true })).state, 'checkIn', { booking: id })).state
    const next = NOW + DAY
    // From tomorrow on there is another tax. It is for the nights that are still to come.
    const more = must(doOne(inside, 'setTax', { name: 'New tax', per: 'night', amount: 10_00, from: T + 1 })).state
    expect(bill(more).due).toBe(350_00)
    const paid = must(doOne(more, 'pay', { booking: id, cents: 110_00 }, { now: next })).state
    const off = must(doOne(paid, 'checkOut', { booking: id, unused: 'off' }, { now: next }))
    expect(off.done[0]!.past).toMatch(/The bill gets \$240\.00 smaller/)
    expect(bill(off.state, next)).toMatchObject({ charged: 110_00, due: 0 })
    // They keep the nights: those have the taxes of the last night they slept here, before and after a change of the taxes.
    const all = must(doOne(must(doOne(more, 'pay', { booking: id, cents: 330_00 }, { now: next })).state, 'checkOut', { booking: id, unused: 'keep' }, { now: next })).state
    expect(bill(all, next)).toMatchObject({ charged: 330_00, due: 0 })
    expect(bill(must(doOne(all, 'setTax', { name: 'Third tax', per: 'night', amount: 7_00, from: T + 1 }, { now: next })).state, next).due).toBe(0)
  })
  it('a cancelled booking has none, and keeps those of what was sold', () => {
    const listed = must(doOne(h, 'setExtra', { name: 'Breakfast', price: 10_00, per: 'both' }))
    const extra = listed.done[0]!.made!
    const sold = must(doOne(add(listed.state, { name: 'Food tax', amount: 10_000, rooms: false, extras: true }), 'sell', { booking: id, extra, count: 6 }))
    expect(sold.done[0]!.past).toBe('Added Breakfast, 6 × $10, $66.00 with taxes, to the bill of Ann Lee')
    expect(bill(sold.state)).toMatchObject({ stay: 330_00, charged: 396_00 })
    const gone = must(doOne(sold.state, 'cancel', { booking: id })).state
    expect(bill(gone)).toMatchObject({ stay: 0, charged: 66_00, due: 66_00 })
    // Letting them go without paying anything counts the taxes too.
    expect(bill(must(doOne(sold.state, 'cancel', { booking: id, fee: 0 })).state).charged).toBe(0)
    // Taking the line back takes its taxes along.
    expect(bill(must(doOne(gone, 'voidLine', { line: sold.done[0]!.made! })).state).charged).toBe(0)
  })
})

describe('changing taxes', () => {
  const h = add(tiny(), {})
  const taxes = (s: HotelState) => s.hotel.taxes.map(t => [t.name, t.amount, t.from - T, t.until === null ? null : t.until - T])
  const id = h.hotel.taxes[0]!.id
  const DAY3 = NOW + 3 * DAY

  it('says what it is', () => {
    expect(must(doOne(tiny(), 'setTax', { name: ' sales  tax', per: 'percent', amount: 8875, from: T })).done[0]!.past).toBe('Added sales tax 8.875% on top of the price of rooms, from tonight')
    expect(must(doOne(tiny(), 'setTax', { name: 'VAT', per: 'percent', amount: 7000, included: true, extras: true, from: T + 1 })).done[0]!.past).toMatch(/^Added VAT 7%, in the price of rooms and extras already, from \w+ \d+ \w+$/)
    expect(must(doOne(tiny(), 'setTax', { name: 'City tax', per: 'person', amount: 2_00, most: 7, from: T })).done[0]!.past).toBe('Added City tax, $2.00 a person and night, for the first 7 nights of a stay, from tonight')
  })
  it('a change from a later night on keeps the nights before it', () => {
    const later = must(doOne(h, 'setTax', { tax: id, name: 'Sales tax', per: 'percent', amount: 7000, from: T + 5 })).state
    expect(taxes(later)).toEqual([['Sales tax', 6000, 0, 5], ['Sales tax', 7000, 5, null]])
    expect(at(later).quote('a', T + 4, T + 6, 1).onTop).toBe(6_00 + 7_00)
    // On the same day it only changes, and so does a new name at any time.
    expect(taxes(must(doOne(h, 'setTax', { tax: id, name: 'Sales tax', per: 'percent', amount: 7000, from: T })).state)).toEqual([['Sales tax', 7000, 0, null]])
    expect(taxes(must(doOne(h, 'setTax', { tax: id, name: 'State tax', per: 'percent', amount: 6000, from: T + 3 }, { now: DAY3 })).state)).toEqual([['State tax', 6000, 0, null]])
    // It stops, or was never charged at all.
    expect(taxes(must(doOne(h, 'endTax', { tax: id, until: T + 3 }, { now: DAY3 })).state)).toEqual([['Sales tax', 6000, 0, 3]])
    expect(taxes(must(doOne(h, 'endTax', { tax: id, until: T })).state)).toEqual([])
  })
  it('refuses what makes no sense', () => {
    const ask = (a: Partial<ArgsOf<'setTax'>>, now = NOW) => refusal(doOne(h, 'setTax', { name: 'City tax', per: 'percent', amount: 5000, from: T, ...a }, { now }))
    expect(ask({ name: 'SALES TAX' })).toBe('There is already a tax called SALES TAX.')
    expect(ask({ name: ' ' })).toMatch(/name/)
    expect(ask({ amount: 100_001 })).toBe('The most is 100%.')
    expect(ask({ rooms: false })).toBe('Say whether it counts for rooms, for extras, or for both.')
    expect(ask({ from: T - 1 })).toBe('It can count from tonight on, or from a later night. Nights that are over stay as they were.')
    expect(ask({ tax: id, name: 'Sales tax', amount: 6000 })).toBe('Nothing changed.')
    expect(ask({ tax: 'nothing' })).toBe('I cannot find that tax.')
    expect(refusal(doOne(h, 'endTax', { tax: id, until: T + 1 }, { now: DAY3 }))).toMatch(/^It can stop from tonight on/)
  })
  it('says which bills it changes, and never makes one smaller than what was taken off', () => {
    const { h: one, id: guest } = book(h, 'Ann Lee', 'a', T, T + 2, { room: 'r1' })
    const o = doOne(one, 'setTax', { tax: id, name: 'Sales tax', per: 'percent', amount: 10_000, from: T })
    expect(must(o).done[0]).toMatchObject({ unusual: 'That changes the bill of 1 booking that is here already, $8.00 more in all.' })
    const off = must(doOne(one, 'discount', { booking: guest, cents: 212_00, why: 'the noise' })).state
    expect(refusal(doOne(off, 'endTax', { tax: id, until: T }))).toMatch(/Ann Lee/)
  })
  it('leaves everybody alone who has left', () => {
    const { h: one, id: guest } = book(h, 'Ann Lee', 'a', T, T + 3, { room: 'r1' })
    const inside = must(doOne(must(doOne(one, 'seeId', { booking: guest, seen: true })).state, 'checkIn', { booking: guest })).state
    const out = must(doOne(must(doOne(inside, 'pay', { booking: guest, cents: 318_00 }, { now: DAY3 })).state, 'checkOut', { booking: guest }, { now: DAY3 })).state
    const after = must(doOne(out, 'setTax', { tax: id, name: 'Sales tax', per: 'percent', amount: 20_000, from: T + 3 }, { now: DAY3 })).state
    expect(at(after, DAY3).bill(at(after, DAY3).booking(guest)!)).toMatchObject({ charged: 318_00, due: 0 })
  })
  it('can be undone', () => {
    const o = must(doOne(h, 'setTax', { name: 'City tax', per: 'night', amount: 1_00, from: T }))
    expect(must(back(o.state, o)).state.hotel.taxes).toEqual(h.hotel.taxes)
  })
  it('sums of money follow the currency, shares do not', () => {
    const two = add(must(doOne(h, 'setExtra', { name: 'Breakfast', price: 14_00 })).state, { name: 'City tax', per: 'night', amount: 2_00 })
    const yen = must(doOne(two, 'setHotel', { currency: 'JPY' })).state.hotel
    expect(yen.taxes.map(t => t.amount)).toEqual([6000, 2])
    expect(yen.extras[0]!.price).toBe(14)
  })
})

describe('the taxes of a time', () => {
  const inPrice = add(tiny(), { name: 'VAT', amount: 7000, included: true, extras: true })
  it('somebody who pays none does not pay the ones in the price either', () => {
    const { h, id } = book(inPrice, 'Ann Lee', 'a', T, T + 2)
    const o = must(doOne(h, 'exempt', { booking: id, why: 'Embassy' }))
    expect(o.done[0]!.past).toBe('Charged Ann Lee no taxes, takes off $13.08: Embassy')
    const l = at(o.state)
    expect(l.bill(l.booking(id)!)).toMatchObject({ room: 200_00, stay: 186_92, spared: 13_08, taxes: [], charged: 186_92 })
    const r = report(l, T, T + 2)
    expect(totals(r.days)).toMatchObject({ room: 186_92, taxes: 0, other: 0 })
    expect(r.free).toEqual({ nights: 2, cents: 186_92 })
    expect(r.taxes).toEqual([])
  })
  it('is what every bill says, with what was taken off', () => {
    const base = add(add(add(tiny(), { extras: true }), { name: 'City tax', per: 'person', amount: 2_00 }), { name: 'Resort fee', per: 'night', amount: 10_00, fee: true })
    const listed = must(doOne(base, 'setExtra', { name: 'Breakfast', price: 10_00, per: 'both' }))
    const { h, id } = book(listed.state, 'Ann Lee', 'a', T, T + 2, { people: 2 })
    const one = must(doOne(h, 'sell', { booking: id, extra: listed.done[0]!.made!, count: 4 })).state
    // 2 nights: 100 + 10 fee + 6.60 tax + 4 for the city. 4 breakfasts: 40 + 2.40.
    expect(at(one).bill(at(one).booking(id)!).charged).toBe(2 * 120_60 + 42_40)
    const r = report(at(one), T, T + 3)
    expect(totals(r.days)).toMatchObject({ room: 200_00, other: 20_00 + 40_00, taxes: 13_20 + 8_00 + 2_40 })
    expect(r.taxes.map(t => [t.name, t.rate, t.times, t.on, t.cents])).toEqual([['Sales tax', '6%', 3, 260_00, 15_60], ['City tax', '$2.00 a person and night', 2, 220_00, 8_00], ['Resort fee', '$10.00 a night', 2, 200_00, 20_00]])
    // Half of it is taken off, and so are half of the taxes. Everything together is still what is on the bill.
    const half = must(doOne(one, 'discount', { booking: id, cents: 141_80, why: 'the noise' })).state
    const less = totals(report(at(half), T, T + 3).days)
    expect(less.taxes).toBeCloseTo(23_60 / 2, -1)
    expect(less.room + less.other + less.taxes).toBe(141_80)
    // Two halves of the time are the whole.
    const parts = taxesTogether([report(at(one), T, T + 1), report(at(one), T + 1, T + 3)])
    expect(parts.taxes.map(t => t.cents)).toEqual(r.taxes.map(t => t.cents))
  })
})

describe('the list of extras', () => {
  const h = must(doOne(tiny(), 'setExtra', { name: 'Breakfast', price: 14_00, per: 'both', online: true })).state
  const { id } = h.hotel.extras[0]!
  it('changes, and what is on a bill stays', () => {
    const { h: one, id: guest } = book(h, 'Ann Lee', 'a', T, T + 2)
    const sold = must(doOne(one, 'sell', { booking: guest, extra: id })).state
    const dearer = must(doOne(sold, 'setExtra', { extra: id, name: 'Breakfast buffet', price: 16_00, per: 'both', online: true }))
    expect(dearer.done[0]!.past).toBe('Changed Breakfast: the name to Breakfast buffet and the price to $16.00 a person and night')
    const none = must(doOne(dearer.state, 'dropExtra', { extra: id })).state
    expect(none.hotel.extras).toEqual([])
    expect(at(none).bill(at(none).booking(guest)!)).toMatchObject({ charged: 214_00 })
    expect(refusal(doOne(none, 'sell', { booking: guest, extra: id }))).toBe('I cannot find that extra.')
  })
  it('refuses what makes no sense', () => {
    expect(refusal(doOne(h, 'setExtra', { name: 'breakfast', price: 1_00 }))).toBe('There is already an extra called breakfast.')
    expect(refusal(doOne(h, 'setExtra', { extra: id, name: 'Breakfast', price: 14_00, per: 'both', online: true }))).toBe('Nothing changed.')
    expect(refusal(doOne(h, 'setExtra', { name: 'Dog', price: 0 }))).toBeTruthy()
    expect(refusal(doOne(h, 'setExtra', { name: '', price: 1_00 }))).toMatch(/name/)
  })
})

describe('address and contact', () => {
  it('is tidied, and an empty one goes away', () => {
    const h = must(doOne(tiny(), 'setHotel', { contact: { address: '  1 Lake Road \n\n Erie  ', phone: '+1 814 555 0100', email: 'Desk@Example.com' } }))
    expect(h.done[0]!.past).toMatch(/the address/)
    expect(h.state.hotel.contact.address).toBe('1 Lake Road\nErie')
    const less = must(doOne(h.state, 'setHotel', { contact: { phone: '' } })).state.hotel.contact
    expect(Object.keys(less).sort()).toEqual(['address', 'email'])
    expect(refusal(doOne(h.state, 'setHotel', { contact: { email: 'desk' } }))).toBeTruthy()
    expect(refusal(doOne(h.state, 'setHotel', { contact: { address: '1 Lake Road\nErie' } }))).toBeTruthy()
  })
})
