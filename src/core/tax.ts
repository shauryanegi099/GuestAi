// Taxes, and the fees that every stay has. None of it is stored with a booking: what a bill says follows from its nights and extras, and from the taxes of that day.
import type { Day } from './days'
import { money, type Cents } from './money'
import type { Extra, Tax } from './types'

/** A percentage counts in thousandths, because there are taxes of 8.875%. This is 100%. */
export const WHOLE = 100_000
export interface Charge {
  tax: Tax
  cents: Cents
  /** What it was charged on: the price without what is in it, and the fees. */
  on: Cents
}
const NONE: readonly Charge[] = []
const share = (list: readonly Tax[]) => list.reduce((n, t) => n + (t.per === 'percent' ? t.amount : 0), 0) / WHOLE

/** A tax that is charged on this day. */
export const isOn = (t: Tax, day: Day) => t.from <= day && (t.until === null || day < t.until)
/** The taxes in one price, and the ones that come on top of it. night: for a night, how many people sleep there and how many nights of the stay came before it. null: for an extra. Whatever is free has no taxes. */
export function taxesOn(taxes: readonly Tax[], price: Cents, day: Day, night: { people: number; place: number } | null): readonly Charge[] {
  if (!taxes.length || price <= 0) return NONE
  const all = taxes.filter(t => isOn(t, day) && (night ? t.rooms && (t.per !== 'stay' || night.place === 0) && (t.most === null || night.place < t.most) : t.extras && t.per === 'percent'))
  if (!all.length) return NONE
  const sum = new Map<Tax, Cents>()
  const fixed = (t: Tax) => t.amount * (t.per === 'person' ? night!.people : 1)
  const [inside, onTop] = [all.filter(t => t.included), all.filter(t => !t.included)]
  // What is in the price already comes out of it: first the fixed sums, then the shares. Taxes are charged on the fees too.
  let rest = price
  for (const t of inside) {
    if (t.per === 'percent') continue
    const cents = Math.min(rest, fixed(t))
    sum.set(t, cents)
    rest -= cents
  }
  const fees = share(inside.filter(t => t.fee))
  const net = rest / (1 + fees) / (1 + share(inside.filter(t => !t.fee)))
  const bases = { inFee: Math.round(net), inTax: Math.round(net * (1 + fees)) }
  for (const t of inside) if (t.per === 'percent') sum.set(t, Math.round((net * (t.fee ? 1 : 1 + fees) * t.amount) / WHOLE))
  let base = price
  for (const t of onTop) {
    if (!t.fee) continue
    const cents = t.per === 'percent' ? Math.round((price * t.amount) / WHOLE) : fixed(t)
    sum.set(t, cents)
    base += cents
  }
  for (const t of onTop) if (!t.fee) sum.set(t, t.per === 'percent' ? Math.round((base * t.amount) / WHOLE) : fixed(t))
  return all.map(tax => ({ tax, cents: sum.get(tax)!, on: tax.included ? (tax.fee ? bases.inFee : bases.inTax) : tax.fee ? price : base }))
}
/** What comes with one price on a bill. */
export interface With {
  /** The taxes and fees that are charged. */
  all: readonly Charge[]
  /** What they add to the price. Below zero when somebody pays no taxes, and there are some in the price. */
  onTop: Cents
  /** What of the price itself is taxes and fees. */
  inside: Cents
}
export const NOTHING: With = { all: NONE, onTop: 0, inside: 0 }
/** free: somebody who pays no taxes. They still pay the fees of the hotel, and the taxes in the price come off it. */
export function chargedTo(all: readonly Charge[], free: boolean): With {
  if (!all.length) return NOTHING
  const inside = all.reduce((n, c) => n + (c.tax.included ? c.cents : 0), 0)
  if (!free) return { all, onTop: onTopOf(all), inside }
  return { all: all.filter(c => c.tax.fee), onTop: all.reduce((n, { tax, cents }) => n + (tax.fee === tax.included ? 0 : tax.fee ? cents : -cents), 0), inside }
}
/** The same tax of many nights is one line. In the order of the settings. */
export function sumUp(taxes: readonly Tax[], all: Iterable<readonly Charge[]>): Charge[] {
  const sums = new Map<Tax, Charge>()
  for (const some of all)
    for (const c of some) {
      const s = sums.get(c.tax) ?? { tax: c.tax, cents: 0, on: 0 }
      sums.set(c.tax, { ...s, cents: s.cents + c.cents, on: s.on + c.on })
    }
  return taxes.flatMap(t => sums.get(t) ?? [])
}
export const onTopOf = (all: readonly Charge[]): Cents => all.reduce((n, c) => n + (c.tax.included ? 0 : c.cents), 0)

/** "6%", "8.875%" */
export const percentText = (amount: number) => `${amount / 1000}%`
const PER = { night: 'a night', person: 'a person and night', stay: 'a stay' } as const
/** "6%", "$2.00 a person and night" */
export const taxRate = (t: Pick<Tax, 'per' | 'amount'>, currency: string) => (t.per === 'percent' ? percentText(t.amount) : `${money(t.amount, currency)} ${PER[t.per]}`)
/** "Sales tax 6%", "City tax, $2.00 a person and night" */
export const taxText = (t: Pick<Tax, 'name' | 'per' | 'amount'>, currency: string) => `${t.name}${t.per === 'percent' ? '' : ','} ${taxRate(t, currency)}`

export const EACH: Record<Extra['per'], string> = { once: 'once', night: 'a night', person: 'a person', both: 'a person and night' }
/** "$14.00 a person and night" */
export const extraRate = (x: Pick<Extra, 'price' | 'per'>, currency: string, short = false) => `${money(x.price, currency, short)}${x.per === 'once' ? '' : ` ${EACH[x.per]}`}`
/** How many of it a stay needs. */
export const howMany = (x: Pick<Extra, 'per'>, nights: number, people: number) => (x.per === 'once' ? 1 : x.per === 'night' ? nights : x.per === 'person' ? people : nights * people)
