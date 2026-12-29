// A bill as it goes to the guest: everything that counts, in the order of a paper. What was taken back is not on it. Pure, so that the browser, the server and the tests all have the same one.
import { fullDay, type Day } from './days'
import { isOpen, type Look } from './look'
import type { Cents } from './money'
import { taxRate } from './tax'
import type { Booking } from './types'
import { count, people } from './words'

export interface PaperRow {
  key: string
  text: string
  /** In smaller letters behind it. */
  more: string
  cents: Cents
}
export interface Paper {
  hotel: { name: string; address: string[]; reach: string; taxNumber: string }
  number: number
  day: Day
  stay: string
  /** Nights, extras, and what was taken off. */
  rows: PaperRow[]
  sum: Cents
  /** What comes on top of them. */
  onTop: PaperRow[]
  total: Cents
  paid: PaperRow[]
  due: Cents
  /** Taxes that are in the prices already, for whoever has to write them down. */
  inside: PaperRow[]
}

/** Nights in a row that cost the same are one line. */
export interface Nights {
  from: Day
  /** The day after the last one. */
  to: Day
  cents: Cents
  used: boolean
}
export function nightsOn(l: Look, b: Booking): Nights[] {
  const out: Nights[] = []
  for (const n of l.bill(b).nights) {
    const last = out.at(-1)
    if (last && last.cents === n.cents && last.used === n.used && last.to === n.day) last.to = n.day + 1
    else out.push({ from: n.day, to: n.day + 1, cents: n.cents, used: n.used })
  }
  return out
}

export function paperOf(l: Look, b: Booking): Paper {
  const { hotel } = l
  const bill = l.bill(b)
  const { address = '', phone, email, taxNumber = '' } = hotel.contact
  const row = (key: string, text: string, more: string, cents: Cents): PaperRow => ({ key, text, more, cents })
  const rows = bill.rows.filter(r => !r.gone).map(r => r.line)
  const isPaid = (kind: string) => kind === 'payment' || kind === 'refund'
  const taxRow = ({ tax, cents, on }: (typeof bill.taxes)[number]) => row(tax.id, tax.name, tax.per === 'percent' ? `${taxRate(tax, hotel.currency)} of ${l.money(on)}` : taxRate(tax, hotel.currency), cents)
  const what = [
    ...nightsOn(l, b).map(n => row(`n${n.from}`, `${count(n.to - n.from, 'night')}${n.used ? '' : ' not used'}`, n.to - n.from > 1 ? `${l.span(n.from, n.to - 1)}, ${l.money(n.cents)} each` : l.day(n.from), n.cents * (n.to - n.from))),
    ...rows.filter(x => !isPaid(x.kind)).map(x => row(x.id, x.text, '', x.cents)),
  ]
  const room = l.roomOf(b)
  const slept = b.status === 'cancelled' || b.status === 'noshow' ? 'cancelled' : `${count(b.to - b.from, 'night')}, ${room ? `room ${room.number}, ` : ''}${l.type(room?.typeId ?? b.typeId).name}, ${people(b.people)}`
  return {
    hotel: { name: hotel.name, address: address.split('\n').filter(Boolean), reach: [phone, email].filter(Boolean).join(', '), taxNumber },
    number: b.ref,
    day: isOpen(b) || b.outAt === null ? l.today : l.clock(b.outAt).day,
    stay: `${fullDay(b.from)} to ${fullDay(b.to)}, ${slept}`,
    rows: what,
    sum: what.reduce((n, r) => n + r.cents, 0),
    onTop: [
      ...(bill.spared ? [row('spared', 'Taxes in the prices', 'not charged', -bill.spared)] : []),
      ...bill.taxes.filter(c => !c.tax.included).map(taxRow),
      ...(b.taxFree ? [row('free', 'No taxes', b.taxFree, 0)] : []),
    ],
    total: bill.charged,
    paid: rows.filter(x => isPaid(x.kind)).map(x => row(x.id, x.text, l.day(l.clock(x.at).day), x.cents)),
    due: bill.due,
    inside: bill.taxes.filter(c => c.tax.included).map(taxRow),
  }
}
