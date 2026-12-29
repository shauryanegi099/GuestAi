// What happens to a bill, in numbers and in words, before anybody presses the button. Pure.
import { step, type Step } from '@/core/jobs'
import { leaving } from '@/core/jobs/guests'
import type { Look } from '@/core/look'
import type { Cents } from '@/core/money'
import { readMoney, readPercent, type Read } from '@/core/read'
import type { Booking } from '@/core/types'
import { count } from '@/core/words'

/** "24", "10%" or "half" of what is on the bill. */
export function readShare(text: string, whole: Cents, currency: string): Read<Cents> {
  const t = text.trim().toLowerCase()
  if (/^(a |the )?half$|^50 ?%$/.test(t)) return { ok: true, value: Math.round(whole / 2) }
  if (/%|percent|per cent/.test(t)) {
    const r = readPercent(text)
    return r.ok ? { ok: true, value: Math.round((whole * r.value) / 100) } : r
  }
  return readMoney(text, currency)
}

export interface Less {
  steps: Step[]
  /** The bill afterwards. */
  says: string
  button: string
}
/** Money comes off the bill. What they have already paid for it goes back to them. */
export function lessOf(l: Look, b: Booking, cents: Cents, why: string): Less {
  const { charged, due } = l.bill(b)
  const name = l.person(b)
  const steps: Step[] = [step('discount', { booking: b.id, cents, why })]
  const smaller = `The bill goes from ${l.money(charged)} to ${l.money(charged - cents)}.`
  if (due < 0) return { steps, says: `${smaller} The hotel then has ${l.money(cents - due)} to give back to ${name}.`, button: `Take ${l.money(cents)} off` }
  if (cents <= due) return { steps, says: `${smaller} ${name} then has ${due === cents ? 'nothing' : l.money(due - cents)} to pay.`, button: `Take ${l.money(cents)} off` }
  const back = cents - due
  if (due === 0) return { steps: [step('refund', { booking: b.id, cents, why })], says: `${smaller} The hotel gives back ${l.money(cents)}.`, button: `Refund ${l.money(cents)}` }
  return {
    steps: [...steps, step('refund', { booking: b.id, cents: back, why })],
    says: `${smaller} ${l.money(due)} of it was still to pay, ${l.money(back)} goes back to ${name}.`,
    button: `Take ${l.money(cents)} off and give back ${l.money(back)}`,
  }
}

export interface Early {
  /** Nights they have booked and will not use. 0: they leave when they were going to. */
  nights: number
  /** What those nights cost. 0: there is nothing to decide. */
  worth: Cents
}
export function earlyOf(l: Look, b: Booking): Early {
  const off = leaving(l, b, 'off')
  return { nights: Math.max(0, b.to - off.to), worth: off.off }
}

/** What to do with money when a booking ends without a stay. Only asked when something is paid. */
export type Keep = 'all' | 'night' | 'none'
export function keepWays(l: Look, b: Booking): { key: Keep; text: string; fee: Cents | undefined }[] {
  const { paid } = l.bill(b)
  const night = l.firstNight(b)
  return [
    { key: 'all', text: `Keep the ${l.money(paid)}`, fee: undefined },
    ...(night > 0 && night < paid ? [{ key: 'night' as const, text: `Keep one night, and give back ${l.money(paid - night)}`, fee: night }] : []),
    { key: 'none', text: `Give back the ${l.money(paid)}`, fee: 0 },
  ]
}

/** What this hotel adds to bills most often, and what it asked for it the last time. */
export function usuals(l: Look): { text: string; cents: Cents | null }[] {
  const many = new Map<string, { text: string; n: number; at: number; cents: Cents }>()
  for (const x of l.h.all('lines')) {
    if (x.kind !== 'extra' || x.cents <= 0 || x.voids) continue
    const key = x.text.toLowerCase()
    const old = many.get(key)
    if (!old) many.set(key, { text: x.text, n: 1, at: x.at, cents: x.cents })
    else {
      old.n++
      if (x.at >= old.at) Object.assign(old, { at: x.at, cents: x.cents })
    }
  }
  // What stands in the list of the hotel has its price there.
  const listed = new Set(l.hotel.extras.map(x => x.name.toLowerCase()))
  const is = (text: string) => listed.has(text.toLowerCase()) || l.hotel.extras.some(x => text.toLowerCase().startsWith(`${x.name.toLowerCase()}, `))
  const own = [...many.values()].filter(x => x.n > 1 && !is(x.text)).sort((a, b) => b.n - a.n || b.at - a.at)
  const first = ['Breakfast', 'Minibar', 'Parking', 'Late check-out'].filter(t => !is(t) && !own.some(x => x.text.toLowerCase() === t.toLowerCase())).map(text => ({ text, cents: many.get(text.toLowerCase())?.cents ?? null }))
  return [...own.map(({ text, cents }) => ({ text, cents })), ...first].slice(0, 4)
}
export const REASONS = ['Something was broken', 'Noise', 'Charged twice', 'To say sorry'] as const

/** "3 nights more" */
export const more = (nights: number) => `${count(nights, 'night')} more`
