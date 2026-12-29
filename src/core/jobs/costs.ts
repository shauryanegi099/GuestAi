// What a hotel charges besides its rooms: taxes and fees that come with every stay, and extras that somebody asks for.
import { z } from 'zod'
import { isOpen, type Look } from '../look'
import type { Cents } from '../money'
import { readName, readReason } from '../read'
import { extraRate, isOn, taxText, WHOLE } from '../tax'
import { HORIZON, type Booking, type Extra, type Tax } from '../types'
import { count, list, sameName } from '../words'
import { REMOVED } from './forget'
import { moreOn, NO_BOOKING } from './guests'
import { DESK, job, MANAGER, same, sentences, tooMuch, zCents, zDay, zId, zText } from './kit'

export const taxName = (text: string) => readName(text, 'The name of the tax', 40, { numbers: true })
export const extraName = (text: string) => readName(text, 'The name of the extra', 40, { numbers: true })
const named = (r: ReturnType<typeof taxName>) => (r.ok ? r.value : '')
const NO_TAX = 'I cannot find that tax.'
const NO_EXTRA = 'I cannot find that extra.'
const [MOST_TAXES, MOST_EXTRAS] = [20, 60]

/** Taxes of today and of later on. The ones that have ended only stand on old bills. */
export const taxesNow = (l: Look) => l.hotel.taxes.filter(t => t.until === null || t.until > l.today)
const since = (l: Look, day: number) => (day === l.today ? 'from tonight' : `from ${l.day(day)}`)
/** "Sales tax 6% on top of the price of rooms" */
export function taxSays(l: Look, t: Tax): string {
  const on = t.rooms && t.extras ? 'rooms and extras' : t.rooms ? 'rooms' : 'extras'
  const where = t.per === 'percent' ? (t.included ? `, in the price of ${on} already` : ` on top of the price of ${on}`) : t.included ? ', in the price already' : ''
  return `${taxText(t, l.hotel.currency)}${where}${t.most === null ? '' : `, for the first ${count(t.most, 'night')} of a stay`}`
}
/** What other taxes do to the bills of everybody who is here or still to come. */
export function movesBills(l: Look, taxes: readonly Tax[]): { bookings: number; cents: Cents } {
  let [bookings, cents] = [0, 0]
  for (const b of [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')]) {
    const more = l.bill(b, taxes).charged - l.bill(b).charged
    if (!more) continue
    bookings++
    cents += more
  }
  return { bookings, cents }
}
const bills = (l: Look, taxes: readonly Tax[]) => {
  const { bookings: n, cents } = movesBills(l, taxes)
  return n ? `That changes the ${n === 1 ? 'bill of 1 booking that is' : `bills of ${n} bookings that are`} here already, ${l.money(Math.abs(cents))} ${cents < 0 ? 'less' : 'more'} in all.` : ''
}

const zTax = z.object({
  tax: zId.nullable().default(null).describe('The tax to change, or null for a new one'),
  name: zText,
  per: z.enum(['percent', 'night', 'person', 'stay']).describe('person: for every person and night'),
  amount: z.number().int().min(1, 'Enter an amount above zero.').max(2_000_000_000, 'That amount is too large.').describe('percent: thousandths, so 6000 is 6% and 8875 is 8.875%. Otherwise money in whole smallest units'),
  included: z.boolean().default(false).describe('It is in the prices already'),
  fee: z.boolean().default(false).describe('The hotel keeps it'),
  rooms: z.boolean().default(true).describe('Only for percent: charged on rooms'),
  extras: z.boolean().default(false).describe('Only for percent: charged on extras'),
  most: z.number().int().min(1, 'It counts for at least one night.').max(365, 'A stay has up to 365 nights.').nullable().default(null).describe('Only the first so many nights of a stay, or null for all of them'),
  from: zDay,
})
type TaxArgs = z.output<typeof zTax>
/** The tax as it will be. A sum for each night says nothing about a breakfast. */
const taxOf = (l: Look, a: TaxArgs, id: string): Tax => {
  const percent = a.per === 'percent'
  return { id, name: named(taxName(a.name)), per: a.per, amount: a.amount, included: a.included, fee: a.fee, rooms: percent ? a.rooms : true, extras: percent && a.extras, most: a.per === 'stay' ? null : a.most, from: a.from, until: l.hotel.taxes.find(t => t.id === a.tax)?.until ?? null }
}
const but = (t: Tax, ...keys: (keyof Tax)[]) => Object.fromEntries(Object.entries(t).filter(([k]) => !keys.includes(k as keyof Tax)))
/** Every tax of the hotel after this change. The nights before it keep the old one. */
function taxesAfter(l: Look, a: TaxArgs, id: string): Tax[] {
  const old = l.hotel.taxes.find(t => t.id === a.tax)
  const next = taxOf(l, a, id)
  if (!old) return [...l.hotel.taxes, next]
  if (same(but(next, 'id', 'name', 'from'), but(old, 'id', 'name', 'from')) && a.from >= old.from && a.from <= Math.max(l.today, old.from)) return l.hotel.taxes.map(t => (t === old ? { ...old, name: next.name } : t))
  if (old.from >= a.from) return l.hotel.taxes.map(t => (t === old ? { ...next, id: old.id } : t))
  return l.hotel.taxes.flatMap(t => (t === old ? [{ ...old, until: a.from }, next] : [t]))
}
const taxesWithout = (l: Look, id: string, until: number) => l.hotel.taxes.flatMap(t => (t.id !== id ? [t] : t.from >= until ? [] : [{ ...t, until }]))

const zExtra = z.object({
  extra: zId.nullable().default(null).describe('The extra to change, or null for a new one'),
  name: zText,
  price: zCents,
  per: z.enum(['once', 'night', 'person', 'both']).default('once').describe('both: for every person and night'),
  taxed: z.boolean().default(true),
  online: z.boolean().default(false),
})
const extraOf = (a: z.output<typeof zExtra>, id: string): Extra => ({ id, name: named(extraName(a.name)), price: a.price, per: a.per, taxed: a.taxed, online: a.online })
const findExtra = (l: Look, id: string | null) => l.hotel.extras.find(x => x.id === id)
/** Extras can only have taxes where a tax is for extras. */
export const taxesExtras = (l: Look) => l.hotel.taxes.some(t => t.extras && isOn(t, l.today))
/** What so many of it cost, with the taxes that come on top. */
export const extraCosts = (l: Look, b: Booking, x: Extra, many: number): Cents => {
  const cents = x.price * many
  return cents + l.taxesOfLine(b, { id: '', bookingId: b.id, kind: 'extra', text: '', cents, at: l.now, by: '', voids: null, of: null, taxed: x.taxed }).onTop
}

export const costJobs = {
  sell: job({
    name: 'Add an extra to a bill', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, which extra, and how many',
    help: 'Adds something from the list of extras of the hotel to a bill, at its price. count: how many. Breakfast for 2 people and 3 nights is 6. For anything that is not on that list use charge.',
    args: z.object({ booking: zId, extra: zId, count: z.number().int().min(1, 'At least one.').max(9999, 'That is too many.').default(1).describe('How many') }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (l.guest(b).forgotten) return REMOVED
      const x = findExtra(l, a.extra)
      return x ? tooMuch(l, x.price * a.count) : NO_EXTRA
    },
    unusual(l, a) {
      const [b, x] = [l.booking(a.booking)!, findExtra(l, a.extra)!]
      const again = l.bill(b).rows.some(r => !r.gone && r.line.kind === 'extra' && r.line.cents === x.price * a.count && r.line.text.startsWith(x.name) && l.now - r.line.at < 600_000)
      return sentences(again ? `The same was added a moment ago.` : '', x.price * a.count > 20 * l.type(b.typeId).price ? `${l.money(x.price * a.count)} is a lot for extras.` : '')
    },
    say(l, a) {
      const [b, x] = [l.booking(a.booking)!, findExtra(l, a.extra)!]
      const [cents, all] = [x.price * a.count, extraCosts(l, b, x, a.count)]
      const t = `${soldAs(l, x, a.count)}, ${l.money(all)}${all > cents ? ' with taxes' : ''}, to the bill of ${l.who(b)}`
      return [`Add ${t}`, `Added ${t}`]
    },
    run(w, a, l) {
      const x = findExtra(l, a.extra)!
      const id = w.id()
      w.add('lines', { id, bookingId: a.booking, kind: 'extra', text: soldAs(l, x, a.count), cents: x.price * a.count, at: w.now, by: w.by.name, voids: null, of: null, taxed: x.taxed })
      return id
    },
  }),

  exempt: job({
    name: 'No taxes for a guest', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, and why they pay no taxes',
    help: 'Takes the taxes off the bill of somebody who does not have to pay them, for example a school or an office with a certificate. Taxes that are in the prices come off too. why: the reason, or null to charge them again. Fees of the hotel stay.',
    args: z.object({ booking: zId, why: zText.nullable() }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (l.guest(b).forgotten) return REMOVED
      if (!isOpen(b) && b.status !== 'out') return `The booking of ${l.person(b)} is over.`
      if (a.why === null) return b.taxFree ? '' : `${l.person(b)} pays taxes already.`
      const r = readReason(a.why, 120)
      if (!r.ok) return r.error
      if (!l.hotel.taxes.some(t => !t.fee)) return 'This hotel has no taxes in its settings.'
      return r.value === b.taxFree ? `${l.person(b)} pays no taxes already.` : ''
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const r = a.why === null ? null : readReason(a.why, 120)
      const more = moreOn(l, b, { taxFree: r?.ok ? r.value : '' })
      const bill = more ? `, ${more > 0 ? 'adds' : 'takes off'} ${l.money(Math.abs(more))}` : ''
      return r?.ok ? [`Charge ${l.who(b)} no taxes${bill}: ${r.value}`, `Charged ${l.who(b)} no taxes${bill}: ${r.value}`] : [`Charge ${l.who(b)} taxes again${bill}`, `Charged ${l.who(b)} taxes again${bill}`]
    },
    run(w, a) {
      const r = a.why === null ? null : readReason(a.why, 120)
      w.set('bookings', a.booking, { taxFree: r?.ok ? r.value : '' })
    },
  }),

  setTax: job({
    name: 'Add or change a tax', group: 'Prices', rule: 'ask', locked: true, who: MANAGER, needs: 'the name, how much it is, and from which night it counts',
    help: 'Adds a tax or a fee that comes with every stay, or changes one. per: percent of the price, or money for every night, every person and night, or once for a stay. included: it is in the prices already. fee: the hotel keeps it, such as a resort fee; taxes are charged on it too. rooms, extras: what a percentage counts for. most: only the first so many nights. from: the first night with it, today or later. Nights before that keep the old one.',
    args: zTax,
    check(l, a) {
      const old = l.hotel.taxes.find(t => t.id === a.tax)
      if (a.tax !== null && !old) return NO_TAX
      const n = taxName(a.name)
      if (!n.ok) return n.error
      if (a.per === 'percent' ? a.amount > WHOLE : tooMuch(l, a.amount)) return a.per === 'percent' ? 'The most is 100%.' : tooMuch(l, a.amount)
      if (a.per === 'percent' && !a.rooms && !a.extras) return 'Say whether it counts for rooms, for extras, or for both.'
      if (old && old.until !== null && old.until <= Math.max(l.today, a.from)) return `${old.name} ends before that.`
      if (l.hotel.taxes.some(t => t !== old && (t.until === null || t.until > a.from) && sameName(t.name, n.value))) return `There is already a tax called ${n.value}.`
      const after = taxesAfter(l, a, '?')
      if (same(after, l.hotel.taxes)) return 'Nothing changed.'
      const quiet = same(after.map(t => but(t, 'name')), l.hotel.taxes.map(t => but(t, 'name')))
      if (!quiet && a.from < l.today) return 'It can count from tonight on, or from a later night. Nights that are over stay as they were.'
      if (a.from > l.today + HORIZON) return `Rooms are sold up to ${l.day(l.today + HORIZON)}.`
      return !old && taxesNow(l).length >= MOST_TAXES ? `A hotel can have up to ${MOST_TAXES} taxes.` : ''
    },
    unusual: (l, a) => bills(l, taxesAfter(l, a, '?')),
    say(l, a) {
      const old = l.hotel.taxes.find(t => t.id === a.tax)
      const next = taxOf(l, a, '?')
      if (!old) return [`Add ${taxSays(l, next)}, ${since(l, a.from)}`, `Added ${taxSays(l, next)}, ${since(l, a.from)}`]
      const after = taxesAfter(l, a, '?')
      const t = after.length === l.hotel.taxes.length && same(after.map(x => but(x, 'name')), l.hotel.taxes.map(x => but(x, 'name'))) ? `the name of ${old.name} to ${next.name}` : `${taxText(old, l.hotel.currency)} to ${taxSays(l, next)}, ${since(l, a.from)}`
      return [`Change ${t}`, `Changed ${t}`]
    },
    run(w, a, l) {
      const id = w.id()
      w.set('hotel', l.hotel.id, { taxes: taxesAfter(l, a, id) })
      return id
    },
  }),

  endTax: job({
    name: 'Stop a tax', group: 'Prices', rule: 'ask', locked: true, who: MANAGER, needs: 'which tax, and from which night on',
    help: 'Stops a tax or a fee. until: the first night without it, today or later. Nights before that keep it.',
    args: z.object({ tax: zId, until: zDay }),
    check(l, a) {
      const t = l.hotel.taxes.find(x => x.id === a.tax)
      if (!t) return NO_TAX
      if (a.until < l.today) return 'It can stop from tonight on, or from a later night. Nights that are over stay as they were.'
      return t.until !== null && t.until <= a.until ? `${t.name} stops before that.` : ''
    },
    unusual: (l, a) => bills(l, taxesWithout(l, a.tax, a.until)),
    say(l, a) {
      const t = l.hotel.taxes.find(x => x.id === a.tax)!
      const text = taxText(t, l.hotel.currency)
      return t.from >= a.until ? [`Remove ${text}`, `Removed ${text}`] : [`Stop ${text} ${since(l, a.until)}`, `Stopped ${text} ${since(l, a.until)}`]
    },
    run: (w, a, l) => void w.set('hotel', l.hotel.id, { taxes: taxesWithout(l, a.tax, a.until) }),
  }),

  setExtra: job({
    name: 'Add or change an extra', group: 'Prices', rule: 'ask', locked: true, who: MANAGER, needs: 'the name and the price',
    help: 'Adds something the hotel sells besides rooms, such as breakfast or parking, or changes it. per: once, for each night, for each person, or for each person and night. taxed: taxes on extras are charged on it. online: guests can choose it when they book by themselves. What stands on bills already stays.',
    args: zExtra,
    check(l, a) {
      const old = findExtra(l, a.extra)
      if (a.extra !== null && !old) return NO_EXTRA
      const n = extraName(a.name)
      if (!n.ok) return n.error
      if (l.hotel.extras.some(x => x !== old && sameName(x.name, n.value))) return `There is already an extra called ${n.value}.`
      if (tooMuch(l, a.price)) return tooMuch(l, a.price)
      if (old && same(extraOf(a, old.id), old)) return 'Nothing changed.'
      return !old && l.hotel.extras.length >= MOST_EXTRAS ? `A hotel can have up to ${MOST_EXTRAS} extras.` : ''
    },
    say(l, a) {
      const old = findExtra(l, a.extra)
      const x = extraOf(a, '')
      const { currency } = l.hotel
      if (!old) return [`Add ${x.name} to the extras, ${extraRate(x, currency)}`, `Added ${x.name} to the extras, ${extraRate(x, currency)}`]
      const parts = [
        x.name === old.name ? '' : `the name to ${x.name}`,
        x.price === old.price && x.per === old.per ? '' : `the price to ${extraRate(x, currency)}`,
        x.taxed === old.taxed ? '' : `taxes on it to ${x.taxed ? 'yes' : 'no'}`,
        x.online === old.online ? '' : `whether guests can choose it online to ${x.online ? 'yes' : 'no'}`,
      ].filter(Boolean)
      return [`Change ${old.name}: ${list(parts)}`, `Changed ${old.name}: ${list(parts)}`]
    },
    run(w, a, l) {
      const old = findExtra(l, a.extra)
      const id = old?.id ?? w.id()
      const x = extraOf(a, id)
      w.set('hotel', l.hotel.id, { extras: old ? l.hotel.extras.map(e => (e === old ? x : e)) : [...l.hotel.extras, x] })
      return id
    },
  }),

  dropExtra: job({
    name: 'Remove an extra', group: 'Prices', rule: 'ask', locked: true, who: MANAGER, needs: 'which extra',
    help: 'Takes something off the list of extras. What stands on bills already stays.',
    args: z.object({ extra: zId }),
    check: (l, a) => (findExtra(l, a.extra) ? '' : NO_EXTRA),
    say: (l, a) => [`Remove ${findExtra(l, a.extra)!.name} from the extras`, `Removed ${findExtra(l, a.extra)!.name} from the extras`],
    run: (w, a, l) => void w.set('hotel', l.hotel.id, { extras: l.hotel.extras.filter(x => x.id !== a.extra) }),
  }),
}

/** "Breakfast", "Breakfast, 6 × $14.00" */
export const soldAs = (l: Look, x: Extra, many: number) => (many === 1 ? x.name : `${x.name}, ${many} × ${l.money(x.price, true)}`)
