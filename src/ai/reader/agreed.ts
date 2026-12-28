// The price that one guest pays for their nights. What the hotel asks from everybody else stays as it is.
import { step } from '@/core/jobs'
import { weekday, type Day } from '@/core/days'
import type { Cents } from '@/core/money'
import type { Booking } from '@/core/types'
import { count } from '@/core/words'
import type { Reply } from '../types'
import type { Fit } from './grammar'
import { about, bookingOf, cents, first, isLiveNow, plan, say, showing, stop, whose } from './help'
import { nightsIn } from './prices'
import { order, wish, type Rule } from './rule'
import { onlyRoom } from './slots'
import type { Talk } from './talk'

const daysOf = (b: Booking): Day[] => Array.from({ length: b.to - b.from }, (_, i) => b.from + i)

function bookingFor(t: Talk, f: Fit): Booking {
  const who = whose(f)
  // "The price of 109" is what its guest pays, because a room has no price of its own.
  if (onlyRoom(t, who)) t.guessed = true
  return bookingOf(t, who, isLiveNow)
}
/** The nights that were named, or all of them. */
function nightsFor(t: Talk, f: Fit, b: Booking): Day[] {
  const all = daysOf(b)
  const said = f.around(t)
  if (/ (last|final) night /.test(said)) return [lastNight(t, f, b)]
  if (/ first night /.test(said)) return all.slice(0, 1)
  if (/ from on /.test(said.replace(' now ', ' '))) return all.filter(d => d >= t.look.today)
  if (!f.get('NIGHTS')) return all
  const week = namedDays(t, f, all)
  if (week) return week
  const { days } = nightsIn(t, f, b.from)
  const inside = days.filter(d => d >= b.from && d < b.to)
  if (inside.length < days.length) t.guessed = true
  // None of them is a night of this booking. The hotel says so.
  return inside.length ? inside : days
}
/** "Thursday and Friday" are nights of this stay, even when Thursday was yesterday. null: more than names of days was said. */
function namedDays(t: Talk, f: Fit, all: readonly Day[]): Day[] | null {
  const parts = f.all('NIGHTS')
  if (parts.some(p => p.week || p.not.week.length || p.not.spans.length || p.spans.some(s => s.weekday === undefined))) return null
  const each = parts.flatMap(p => p.spans).map(s => all.filter(d => weekday(d) === s.weekday))
  if (each.some(days => !days.length)) return null
  // A stay of two weeks has two Fridays.
  if (each.some(days => days.length > 1)) t.guessed = true
  return each.map(days => days.find(d => d >= t.look.today) ?? days.at(-1)!).sort((x, y) => x - y)
}
/** "The last night" is the end of the stay. "Last night" was yesterday. */
function lastNight(t: Talk, f: Fit, b: Booking): Day {
  const end = b.to - 1
  const at = t.words.findIndex((w, i) => i >= f.from && (w.w === 'last' || w.w === 'final'))
  const before = t.words[at - 1]
  const own = before?.of || ['the', 'her', 'his', 'their'].includes(before?.w ?? '')
  const yesterday = t.look.leaveDay - 1
  if (own || yesterday < b.from || yesterday >= end) return end
  return stop('Which night?', { choose: [yesterday, end].map(d => ({ text: t.look.day(d), ask: t.swap(at, at + 2, `night of ${t.look.day(d)}`) })), ...showing(t, b, 'bill') })
}
/** A new price for each of these nights. A step knows only one price, so there is one step for each. */
function agree(t: Talk, b: Booking, nights: readonly Day[], price: (before: Cents, day: Day) => Cents, words = ''): Reply {
  const at = new Map<Cents, Day[]>()
  for (const d of nights) {
    const c = price(b.prices[d - b.from] ?? 0, d)
    at.set(c, [...(at.get(c) ?? []), d])
  }
  if (at.size > 6) return say('Those are too many different prices at once. Say it for fewer nights.')
  const whole = at.size === 1 && nights.length === b.to - b.from
  return plan(t, [...at].map(([cents, days]) => step('agree', { booking: b.id, cents, nights: whole ? null : days })), { say: words, ...showing(t, b, 'bill') })
}
/** One price for the whole stay. What does not divide goes on the last night. */
function inTotal(t: Talk, b: Booking, total: Cents): Reply {
  const all = daysOf(b)
  if (!all.length) return say(`There is no night in the booking of ${t.look.person(b)}.`)
  const each = Math.round(total / all.length)
  const last = total - each * (all.length - 1)
  return agree(t, b, all, (_, d) => (d === all.at(-1) ? last : each), `${t.look.money(total)} for ${count(all.length, 'night')}.`)
}

const PRICE = '([room|nightly] (price|rate)|price (per|a) night|rate (per|a) night)'
/** "Elena's price", "the rate for Elena", "the price of Elena's booking" */
const THEIR_PRICE = `(OWNER ${PRICE}|${PRICE} (of|for) (GUEST|OWNER (booking|stay|reservation)))`
const NIGHTLY = '((per|a|each|every|for every|for each|for one) night|nightly|(a|per) day)'
const WHEN = '[from on|[for|on|in] NIGHTS]'
const SET = '(change|set|make|fix|put|lower|raise|reduce|increase|drop)'
const TOTAL = '(in total|altogether|(for|in) (whole|entire|full) stay|for all nights|for (whole|entire) booking|for everything)'
const USUAL = '(normal|usual|regular|standard|full|list)'
const ONE = '((last|first|final) night|(night|nights) of NIGHTS|NIGHTS)'
const FREE = '(free|for free|free of charge|on house|for nothing)'
const PAYS = '(pays|pay|is paying|should pay|will pay|has to pay|only pays|only has to pay)'

export const agreedRules: Rule[] = [
  order(`
    ${SET} ${THEIR_PRICE} (to|at) AMOUNT ${TOTAL}
    GUEST ${PAYS} [only] AMOUNT ${TOTAL}
    (give|sell) GUEST room for AMOUNT ${TOTAL}
  `, (f, t) => inTotal(t, bookingFor(t, f), cents(f.the('AMOUNT')))),
  order(`
    ${SET} ${THEIR_PRICE} (to|at) AMOUNT [${NIGHTLY}] ${WHEN}
    ${SET} OWNER booking (to|at) AMOUNT ${NIGHTLY} ${WHEN}
    ${SET} GUEST (to|at) AMOUNT ${NIGHTLY} ${WHEN}
    GUEST ${PAYS} [only] AMOUNT [instead of AMOUNT] ${NIGHTLY} ${WHEN}
    GUEST ${PAYS} [only] AMOUNT ${NIGHTLY} instead of AMOUNT ${WHEN}
    GUEST [has] agreed (to|on) AMOUNT ${NIGHTLY} ${WHEN}
    GUEST [has] agreed (to|on) AMOUNT [for|on] NIGHTS
    GUEST ${PAYS} [only] AMOUNT for ${ONE}
    charge GUEST [only] AMOUNT ${NIGHTLY} ${WHEN}
    (give|sell|offer) GUEST room (for|at) AMOUNT [${NIGHTLY}] ${WHEN}
    GUEST (gets|has|can have) room (for|at) AMOUNT [${NIGHTLY}] ${WHEN}
    (let|allow) GUEST (stay|have room|stay here) (for|at) AMOUNT ${NIGHTLY} ${WHEN}
    make it AMOUNT ${NIGHTLY} for GUEST ${WHEN}
    AMOUNT ${NIGHTLY} for GUEST ${WHEN}
    (i|we) [have] agreed [on|to|about] AMOUNT ${NIGHTLY} (with|for) GUEST ${WHEN}
    (i|we) [have] agreed with GUEST [on|to|about] AMOUNT ${NIGHTLY} ${WHEN}
    agree [on] AMOUNT ${NIGHTLY} with GUEST ${WHEN}
    GUEST (has|gets) (price|rate) of AMOUNT [${NIGHTLY}] ${WHEN}
    ${THEIR_PRICE} (is|should be) [now] AMOUNT [${NIGHTLY}] ${WHEN}
  `, (f, t) => {
    const b = bookingFor(t, f)
    const amount = cents(f.the('AMOUNT'))
    return agree(t, b, nightsFor(t, f, b), () => amount)
  }),
  order(`
    (lower|reduce|drop|decrease|cut|raise|increase) ${THEIR_PRICE} by (AMOUNT|PERCENT) [${NIGHTLY}] ${WHEN}
    (give|offer) GUEST (AMOUNT|PERCENT) off ((every|each|per|a) night|all nights|room|${PRICE}|night) ${WHEN}
    GUEST gets (AMOUNT|PERCENT) off ((every|each|per|a) night|all nights|room|${PRICE}|night) ${WHEN}
    take (AMOUNT|PERCENT) off (every night|each night|all nights) (for|of) GUEST
  `, (f, t) => {
    const b = bookingFor(t, f)
    const amount = f.get('AMOUNT')
    const share = f.get('PERCENT')
    if (share?.wrong) return stop(share.wrong)
    const sign = f.said(t, 'raise', 'increase') ? 1 : -1
    const by = amount && cents(amount)
    return agree(t, b, nightsFor(t, f, b), p => Math.max(0, by !== undefined ? p + sign * by : Math.round(p * (1 + (sign * share!.percent) / 100))))
  }),
  order(`
    ${SET} ${THEIR_PRICE} [back] to ${USUAL} [price|rate] [again] ${WHEN}
    GUEST ${PAYS} ${USUAL} (price|rate) [again] ${WHEN}
  `, (f, t) => {
    const b = bookingFor(t, f)
    return agree(t, b, nightsFor(t, f, b), (_, d) => t.look.price(b.typeId, d))
  }),
  // With a booking open, "the price" could be the price of this guest or the one that everybody sees.
  order(`${SET} ${PRICE} (to|at) AMOUNT [${NIGHTLY}] [for] GUEST`, (f, t) => {
    const amount = cents(f.the('AMOUNT'))
    const b = bookingFor(t, f)
    return agree(t, b, daysOf(b), () => amount)
  }),
  order(`${SET} ${PRICE} (to|at) AMOUNT [${NIGHTLY}]`, (f, t) => {
    const b = t.context.booking && t.look.booking(t.context.booking)
    if (!b || !isLiveNow(b)) return null
    const amount = t.look.money(cents(f.the('AMOUNT')))
    return say('For this guest, or for all rooms?', { choose: [{ text: t.look.name(b), sub: about(t, b), ask: `change the price of booking ${b.ref} to ${amount} a night` }, { text: 'All rooms', sub: 'The next 30 nights', ask: `set all room prices to ${amount}` }], ...showing(t, b, 'bill') })
  }),

  // ---- nights that cost nothing
  order(`
    ${ONE} (is|are|was|will be|should be) ${FREE} for GUEST
    GUEST (gets|has|should get|can have) ${ONE} ${FREE}
    (give|offer) GUEST ${ONE} ${FREE}
    (give|offer) GUEST [one] free night NIGHTS
    GUEST (gets|should get|has|can have) [one] free night NIGHTS
    OWNER (last|first|final) night (is|was|will be) ${FREE}
    GUEST (does|do|did|should) not (pay|have to pay) for ${ONE}
    do not charge GUEST [anything] for ${ONE}
    (make|let) ${ONE} [be] ${FREE} for GUEST
  `, (f, t) => {
    const b = bookingFor(t, f)
    return agree(t, b, nightsFor(t, f, b), () => 0)
  }),
  wish('GUEST (stays|is staying|sleeps|will stay|can stay) [here] (for free|free of charge|on house|for nothing)', (f, t) => {
    const b = bookingFor(t, f)
    return agree(t, b, daysOf(b), () => 0)
  }),
  order(`
    (give|offer) GUEST [one] free night
    GUEST (gets|should get|has) [one] free night
  `, (f, t) => {
    const b = bookingFor(t, f)
    const l = t.look
    const left = daysOf(b).filter(d => d >= l.today && b.prices[d - b.from]! > 0)
    if (!left.length) return say(`${l.person(b)} has no night left that costs something.`, showing(t, b, 'bill'))
    const some = [...new Set([left[0]!, left.at(-1)!])]
    return say(`Which night is free for ${first(t, b)}?`, { choose: some.map(d => ({ text: l.day(d), sub: `Instead of ${l.money(b.prices[d - b.from]!)}`, ask: `the night of ${l.day(d)} is free for booking ${b.ref}` })), ...showing(t, b, 'bill') })
  }),
]
