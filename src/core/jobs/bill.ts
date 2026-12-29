import { z } from 'zod'
import { sayTime } from '../days'
import { isOpen, nightsOf, standing, type Look } from '../look'
import type { Cents } from '../money'
import { readReason } from '../read'
import { STATUS, type Booking, type Line } from '../types'
import { REMOVED } from './forget'
import { feesOf, moreOn, NO_BOOKING } from './guests'
import { DESK, job, onNights, sentences, tooMuch, turnLine, zCents, zDay, zId, zText } from './kit'

const HOW = { card: 'by card', cash: 'in cash', bank: 'by bank transfer', other: 'by other means' } as const
const text = (t: string, max: number) => {
  const r = readReason(t, max)
  return r.ok ? r.value : ''
}
const why = (t: string) => {
  const r = readReason(t, 120)
  return r.ok ? '' : r.error
}
const received = (l: Line) => l.kind === 'payment' || l.kind === 'refund'
/** How a line stands on its bill. undefined: there is no such line. A line that takes back another one belongs to that one. */
const rowOf = (l: Look, id: string) => {
  const line = l.h.get('lines', id)
  return line && standing(l.h.by('lines', 'booking', line.bookingId)).find(r => r.line.id === id)
}
/** What a refund took off the bill, if it still does. */
const alsoOf = (l: Look, line: Line) => standing(l.h.by('lines', 'booking', line.bookingId)).filter(r => r.line.of === line.id && !r.gone).map(r => r.line)
const billOf = (l: Look, b: Booking) => `the bill of ${l.who(b)}`

/** The same thing was written down a moment ago. Two people at one desk do that, and so does a double press. */
function twice(l: Look, booking: string, what: string, same: (x: Line) => boolean): string {
  const x = standing(l.h.by('lines', 'booking', booking)).findLast(r => !r.gone && same(r.line) && l.now - r.line.at < 600_000)?.line
  return x ? `${l.money(Math.abs(x.cents))} was already ${what} at ${sayTime(l.clock(x.at).minutes)}.` : ''
}

// Money never moves by itself here. These jobs write down what happened, so the bill is always right.
export const billJobs = {
  charge: job({
    name: 'Add to a bill', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, what it is for, and the amount',
    help: 'Adds something to the bill of a guest that is not in the list of extras, such as the minibar, or a fee after a booking was cancelled. taxed: the taxes on extras are charged on it.',
    args: z.object({ booking: zId, text: zText, cents: zCents, taxed: z.boolean().default(false) }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (l.guest(b).forgotten) return REMOVED
      if (!/[\p{L}\p{N}]/u.test(a.text)) return 'Write what it is for, for example breakfast.'
      const r = readReason(a.text, 80, 'That')
      return r.ok ? tooMuch(l, a.cents) : r.error
    },
    unusual(l, a) {
      const same = text(a.text, 80).toLowerCase()
      return sentences(
        twice(l, a.booking, 'added for the same thing', x => x.kind === 'extra' && x.cents === a.cents && x.text.toLowerCase() === same),
        a.cents > 20 * l.type(l.booking(a.booking)!.typeId).price ? `${l.money(a.cents)} is a lot for one charge.` : '',
      )
    },
    say(l, a) {
      const t = `${l.money(a.cents)} for ${text(a.text, 80)} to ${billOf(l, l.booking(a.booking)!)}`
      return [`Add ${t}`, `Added ${t}`]
    },
    run(w, a) {
      const id = w.id()
      w.add('lines', { id, bookingId: a.booking, kind: 'extra', text: text(a.text, 80), cents: a.cents, at: w.now, by: w.by.name, voids: null, of: null, taxed: a.taxed })
      return id
    },
  }),

  pay: job({
    name: 'Record a payment', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, the amount and how they paid',
    help: 'Writes down money the hotel has already received from a guest. It does not charge a card.',
    args: z.object({ booking: zId, cents: zCents, how: z.enum(['card', 'cash', 'bank', 'other']).default('card') }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      const { due } = l.bill(b)
      return due <= 0 ? `${l.person(b)} has nothing to pay.` : a.cents > due ? `${l.person(b)} only owes ${l.money(due)}.` : ''
    },
    unusual: (l, a) => twice(l, a.booking, 'recorded', x => x.kind === 'payment' && x.cents === -a.cents),
    say(l, a) {
      const t = `${l.money(a.cents)} from ${l.who(l.booking(a.booking)!)}, ${HOW[a.how]}`
      return [`Record ${t}`, `Recorded ${t}`]
    },
    run(w, a) {
      const id = w.id()
      w.add('lines', { id, bookingId: a.booking, kind: 'payment', text: `Paid ${HOW[a.how]}`, cents: -a.cents, at: w.now, by: w.by.name, voids: null, of: null, taxed: false })
      return id
    },
  }),

  refund: job({
    name: 'Refund a guest', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, the amount and the reason',
    help: 'Writes down money given back to a guest. Never more than they paid. If the hotel does not already owe it, the same amount is taken off the bill.',
    args: z.object({ booking: zId, cents: zCents, why: zText }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (l.guest(b).forgotten) return REMOVED
      const { paid } = l.bill(b)
      return paid <= 0 ? `${l.person(b)} has not paid anything yet.` : a.cents > paid ? `${l.person(b)} has only paid ${l.money(paid)}.` : why(a.why)
    },
    unusual: (l, a) => twice(l, a.booking, 'refunded', x => x.kind === 'refund' && x.cents === a.cents),
    say(l, a) {
      const b = l.booking(a.booking)!
      const { off } = takenOff(l, b, a.cents)
      const t = `${l.money(a.cents)} to ${l.who(b)}: ${text(a.why, 120)}${off ? `. The bill gets ${l.money(off)} smaller` : ''}`
      return [`Refund ${t}`, `Refunded ${t}`]
    },
    run(w, a, l) {
      const { off, fee } = takenOff(l, l.booking(a.booking)!, a.cents)
      const line = { bookingId: a.booking, at: w.now, by: w.by.name, voids: null, taxed: false }
      const id = w.id()
      w.add('lines', { ...line, id, kind: 'refund', text: `Refund: ${text(a.why, 120)}`, cents: a.cents, of: null })
      for (const [kind, cents] of [['fee', fee], ['discount', off - fee]] as const) if (cents) w.add('lines', { ...line, id: w.id(), kind, text: `Taken off: ${text(a.why, 120)}`, cents: -cents, of: id })
      return id
    },
  }),

  discount: job({
    name: 'Take money off a bill', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, the amount and the reason',
    help: 'Makes a bill smaller, for example to say sorry. Never more than the whole bill.',
    args: z.object({ booking: zId, cents: zCents, why: zText }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (l.guest(b).forgotten) return REMOVED
      const { charged } = l.bill(b)
      return a.cents > charged ? `The whole bill is only ${l.money(Math.max(0, charged))}.` : why(a.why)
    },
    unusual: (l, a) => twice(l, a.booking, 'taken off', x => x.kind !== 'refund' && x.kind !== 'payment' && x.of === null && x.cents === -a.cents),
    say(l, a) {
      const t = `${l.money(a.cents)} off ${billOf(l, l.booking(a.booking)!)}: ${text(a.why, 120)}`
      return [`Take ${t}`, `Took ${t}`]
    },
    run(w, a) {
      const id = w.id()
      w.add('lines', { id, bookingId: a.booking, kind: 'discount', text: `Taken off: ${text(a.why, 120)}`, cents: -a.cents, at: w.now, by: w.by.name, voids: null, of: null, taxed: false })
      return id
    },
  }),

  agree: job({
    name: 'Change the agreed price', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'a booking, the price of a night, and which nights',
    help: 'Changes what one guest pays for their nights. cents: the new price of each of these nights, 0 for a free night. nights: which ones, or null for all nights of the booking. The prices of the hotel stay as they are. To take a sum off the whole bill use discount.',
    args: z.object({ booking: zId, cents: z.number().int().min(0, 'A price cannot be below zero.').max(2_000_000_000, 'That amount is too large.').describe('Whole smallest units: 1250 means 12.50'), nights: z.array(zDay).min(1, 'No nights match that.').max(400).nullable().default(null) }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (!isOpen(b)) return `${l.person(b)} is marked "${STATUS[b.status].toLowerCase()}".`
      if (a.nights?.some(d => d < b.from || d >= b.to)) return `${l.whose(b)} booking is for ${l.span(b.from, b.to)}.`
      return tooMuch(l, a.cents) || (agreed(b, a).every((c, i) => c === b.prices[i]) ? 'That is already the agreed price.' : '')
    },
    unusual(l, a) {
      const { name, price } = l.type(l.booking(a.booking)!.typeId)
      return a.cents > 3 * price || a.cents * 3 < price ? `${l.money(a.cents, true)} is far from the usual ${l.money(price, true)} for ${name}.` : ''
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const prices = agreed(b, a)
      const diff = moreOn(l, b, { prices })
      const every = prices.slice(0, nightsOf(b)).every(c => c === a.cents)
      const t = `${l.whose(b)} price to ${l.money(a.cents)} ${every ? 'a night' : onNights(l, prices.flatMap((c, i) => (c === b.prices[i] ? [] : [b.from + i])))}, ${diff ? `${diff > 0 ? 'adds' : 'takes off'} ${l.money(Math.abs(diff))}` : 'the bill stays the same'}`
      return [`Change ${t}`, `Changed ${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      w.set('bookings', b.id, { prices: agreed(b, a) })
    },
  }),

  voidLine: job({
    name: 'Take back a line on a bill', group: 'Money', rule: 'ask', locked: true, who: DESK, needs: 'the line',
    help: 'Takes back one wrong charge, payment, refund or discount. The line stays visible as taken back.',
    args: z.object({ line: zId }),
    check(l, a) {
      const row = rowOf(l, a.line)
      if (!row) return 'I cannot find that line.'
      const { line } = row
      if (row.gone) return 'That line was already taken back.'
      if (line.of && !rowOf(l, line.of)?.gone) return 'That belongs to a refund. Take back the refund instead.'
      const { charged, paid } = l.bill(l.booking(line.bookingId)!)
      if (received(line)) return paid + line.cents < 0 ? 'Part of this payment was refunded. Take back the refund first.' : ''
      return charged - line.cents < 0 ? 'Money was taken off this bill. Take that back first.' : ''
    },
    say(l, a) {
      const line = l.h.get('lines', a.line)!
      const more = -alsoOf(l, line).reduce((n, x) => n + x.cents, 0)
      const t = `"${line.text}", ${l.money(Math.abs(line.cents))}, on ${billOf(l, l.booking(line.bookingId)!)}${more ? `. The bill gets ${l.money(more)} bigger` : ''}`
      return [`Take back ${t}`, `Took back ${t}`]
    },
    run(w, a, l) {
      const line = l.h.get('lines', a.line)!
      // What a refund took off the bill comes back with it.
      for (const x of [line, ...alsoOf(l, line)]) turnLine(w, x.id)
    },
  }),
}

/** Money the hotel owed anyway goes back first. Only the rest makes the bill smaller. fee: how much of that was only asked because the booking ended. It goes if the booking comes back, and so does this. */
function takenOff(l: Look, b: Booking, cents: Cents): { off: Cents; fee: Cents } {
  const off = Math.max(0, cents - Math.max(0, -l.bill(b).due))
  const asked = feesOf(l.h, b.id).reduce((n, x) => n + x.cents, 0)
  return { off, fee: Math.min(off, Math.max(0, asked)) }
}
/** The price of every night, with a new one for some or all of them. Nights that were given up keep theirs. */
const agreed = (b: Booking, a: { cents: Cents; nights: readonly number[] | null }) =>
  b.prices.map((c, i) => (b.from + i < b.to && (!a.nights || a.nights.includes(b.from + i)) ? a.cents : c))
