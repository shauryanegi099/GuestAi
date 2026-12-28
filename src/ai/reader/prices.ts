// Orders about prices and the shortest stay. Bookings that exist keep their price, whatever happens here.
import { step } from '@/core/jobs'
import type { Day } from '@/core/days'
import { rateId } from '@/core/look'
import { currencyNames, rounded, unitOf, type Cents } from '@/core/money'
import type { RoomType } from '@/core/types'
import { count, list, upperFirst } from '@/core/words'
import type { Choice, Reply } from '../types'
import type { Fit } from './grammar'
import { plan, say, stop, typeIn } from './help'
import { order, wish, type Rule } from './rule'
import type { Talk } from './talk'
import { nightList } from './when'
import { numberAt } from './words'

const P = '(price|prices|rate|rates)'
const UP = '(raise|increase|put up|lift|bump up|bump|up|push up)'
const DOWN = '(lower|reduce|decrease|drop|cut|put down|bring down|push down)'
const SET = '(set|change|adjust)'
const FIRST_WORDS = new RegExp(`^(${UP}|${DOWN}|${SET})\\s+`, 'i')
/** What gets another price: types, nights, or both, in any order. */
const ITEM = `([all] [room] ${P} [(of|for|on|in)] [all] TYPES|[all] [room] ${P}|TYPES [NIGHTS] [room] ${P}|NIGHTS [room] ${P} [(of|for)] TYPES|NIGHTS [TYPES] [room] ${P}|${P} NIGHTS|TYPES|everything|all (rooms|types|room types))`
const NIGHT = '[per night|a night|each night|per room]'
const LIMIT = '[but] ((never|not) [go|be|get] (above|over|more than|higher than|below|under|less than|lower than) AMOUNT|(up to|at most|maximum|max|at least|minimum|min|no more than|no less than) AMOUNT|with (maximum|minimum) of AMOUNT)'

/** The types that were named, or all of them. */
const typesOf = (t: Talk, f: Fit): readonly RoomType[] => {
  const said = f.get('TYPES')
  return said ? [...new Set(said.map(k => typeIn(t, k)))] : t.look.types
}
/** The nights that were named, from today on or from another day. Without any, the next 30, and that is said. */
export function nightsIn(t: Talk, f: Fit, since = t.look.today): { days: Day[]; open: boolean } {
  const parts = f.all('NIGHTS')
  const wrong = parts.find(p => p.wrong)?.wrong
  if (wrong) return stop(wrong)
  if (parts.some(p => p.spans.some(s => s.guess))) t.guessed = true
  const n = nightList(parts, t.look.today, since)
  if (n.clash) return stop('I read two different times, so I am not sure which nights you mean. Say it once more with one of them.', { lost: true })
  if (!n.days.length) return stop('No nights match that. Past nights cannot change.')
  return n
}
const SHARES = ['5%', '10%', '15%']
const OPEN = 'No dates were given, so this is for the next 30 nights.'
const showNights = (days: readonly Day[]) => ({ show: { from: days[0]!, to: days[days.length - 1]! + 1 } })

interface Cell {
  type: string
  day: Day
  cents: Cents
}
/** Sets a price for each of these nights. Nights that would not change are left out. */
function setCells(t: Talk, f: Fit, price: (now: Cents) => Cents, words: (cells: readonly Cell[]) => string = () => ''): Reply {
  const l = t.look
  const { days, open } = nightsIn(t, f)
  const types = typesOf(t, f)
  if (types.length * days.length > 40_000) return say('That is too much at once. Choose fewer nights or room types.')
  const cells = types.flatMap(type => days.map(day => ({ type: type.id, day, cents: price(l.price(type.id, day)) }))).filter(c => c.cents !== l.price(c.type, c.day))
  if (cells.length > 8000) return say('That is too much at once. Choose fewer nights or room types.')
  if (!cells.length) return say(`${words(cells) || 'Those are already the prices.'}`, showNights(days))
  return plan(t, [step('setPrice', { cells })], { say: [open ? OPEN : '', words(cells)].filter(Boolean).join(' '), ...showNights(days) })
}
/** Back to what the room type usually costs, also when that changes one day. Only nights with a price of their own are named. */
function usualPrice(t: Talk, f: Fit): Reply {
  const l = t.look
  const { days, open } = nightsIn(t, f)
  const own = (type: string, day: Day) => (l.h.get('rates', rateId(type, day))?.price ?? null) !== null
  const cells = typesOf(t, f).flatMap(type => days.filter(day => own(type.id, day)).map(day => ({ type: type.id, day, cents: null })))
  if (!cells.length) return say(`${open ? 'The next 30 nights' : 'Those nights'} already have the usual price.`, showNights(days))
  return plan(t, [step('setPrice', { cells })], { say: open ? OPEN : '', ...showNights(days) })
}
function change(t: Talk, f: Fit, up: boolean): Reply {
  const l = t.look
  const share = f.get('PERCENT')
  const amounts = f.all('AMOUNT')
  // "Raise prices by $10, never above $140": the first amount is the step, the next one the limit.
  const by = share ? undefined : amounts[0]
  const limit = amounts[share ? 0 : 1]
  for (const a of amounts) if (a.wrong) return stop(a.wrong)
  if (share?.wrong) return stop(share.wrong)
  if (by && !by.clear) {
    const c = f.where('AMOUNT')!
    const [percent, amount] = [`${t.raw(c.from, c.to)}%`, l.money(by.cents, true)]
    const choice = (text: string, sub: string): Choice => ({ text, sub, ask: t.swap(c.from, c.to, text) })
    return say(`${percent} or ${amount}?`, { choose: [choice(percent, 'Percent'), choice(amount, upperFirst(currencyNames(l.hotel.currency)))] })
  }
  const code = l.hotel.currency
  const atLeast = limit && isLeast(t, f.where('AMOUNT', share ? 0 : 1)!.from)
  let held = 0
  let pulled = 0
  const next = (now: Cents) => {
    const moved = share ? rounded(now * (1 + ((up ? 1 : -1) * share.percent) / 100), code) : Math.max(unitOf(code), now + (up ? 1 : -1) * by!.cents)
    if (!limit) return moved
    const inside = atLeast ? Math.max(moved, limit.cents) : Math.min(moved, limit.cents)
    // A limit never turns a rise into a fall: a night that is above it already stays as it is.
    const kept = up ? Math.max(now, inside) : Math.min(now, inside)
    if (kept === now) held++
    else if (kept !== moved && atLeast === up) pulled++
    return kept
  }
  const words = (cells: readonly Cell[]) => {
    if (!limit || (!held && !pulled)) return ''
    const to = l.money(limit.cents, true)
    if (pulled) return `${count(pulled, 'price')} ${pulled === 1 ? 'goes' : 'go'} to ${to}, because of your limit.`
    const where = up ? 'at or above' : 'at or below'
    return cells.length ? `${count(held, 'price')} already ${where} ${to} ${held === 1 ? 'stays' : 'stay'}.` : `Those prices are already ${where} ${to}.`
  }
  return setCells(t, f, next, words)
}
const CEILING = ['above', 'over', 'more', 'higher', 'to', 'most', 'maximum', 'max']
const FLOOR = ['below', 'under', 'less', 'lower', 'least', 'minimum', 'min']
/** Whether the limit before this amount is a lowest price ("at least $100") and not a highest one ("never above $140"). */
function isLeast(t: Talk, i: number): boolean {
  const near = t.words.slice(Math.max(0, i - 4), i).map(x => x.w).reverse().find(x => CEILING.includes(x) || FLOOR.includes(x))
  return !!near && FLOOR.includes(near)
}
const setTo = (f: Fit, t: Talk): Reply => {
  const a = f.the('AMOUNT')
  return a.wrong ? stop(a.wrong) : setCells(t, f, () => a.cents)
}

function shortest(t: Talk, f: Fit, nights: number): Reply | null {
  // "Minimum stay 3 nights 2 nights on Saturday": one of the two is too much.
  const twice = f.caught.some(c => c.slot === 'NIGHTS' && t.words.slice(c.from, c.to).some((x, i) => {
    const n = numberAt(t.words, c.from + i)
    return n && /^nights?$/.test(t.words[n.to]?.w ?? '') && !['next', 'coming'].includes(t.words[c.from + i - 1]?.w ?? '')
  }))
  if (twice) return null
  const { days, open } = nightsIn(t, f)
  const types = typesOf(t, f)
  return plan(t, [step('minStay', { types: types.map(x => x.id), days, nights })], { say: open ? OPEN : '', ...showNights(days) })
}

/** Ideas for the next 30 nights that are worth a look. */
export function priceIdeas(t: Pick<Talk, 'look'>, days: readonly Day[], types: readonly RoomType[] = t.look.types): (Cell & { why: string })[] {
  return days.flatMap(day => types.flatMap(type => {
    const idea = t.look.priceIdea(type.id, day)
    return idea ? [{ type: type.id, day, cents: idea.price, why: idea.why }] : []
  }))
}

/** One thing is missing: how much. The sentence is asked again with it. */
function howMuch(words: string, up: string[], down: string[] = []): Reply {
  const what = words.replace(/[.?!,\s]+$/, '')
  return say('By how much?', { choose: [...up.map((x): Choice => ({ text: `${x} more`, ask: `raise ${what} by ${x}` })), ...down.map((x): Choice => ({ text: `${x} less`, ask: `lower ${what} by ${x}` }))] })
}
/** "Set the price of King for Friday": to what? For several types only a step makes sense. */
function whatPrice(t: Talk, f: Fit, what: string): Reply {
  const l = t.look
  const r = howMuch(what, ['5%', '10%'], ['5%', '10%'])
  const [type, ...others] = typesOf(t, f)
  if (!type || others.length) return r
  const { days, open } = nightsIn(t, f)
  const now = days.map(d => l.price(type.id, d)).sort((a, b) => a - b)
  const [low, high] = [now[0]!, now[now.length - 1]!].map(c => l.money(c))
  const when = open ? 'in the next 30 nights' : days.length === 1 ? `on ${l.day(days[0]!)}` : 'on those nights'
  return { ...r, say: `What is the new price? ${type.name} costs ${low === high ? low : `${low} to ${high}`} ${when}.`, ...showNights(days) }
}
/** "Change the price of King by 10%" */
function moreOrLess(t: Talk, f: Fit): Reply {
  const c = (f.where('PERCENT') ?? f.where('AMOUNT'))!
  const by = t.raw(c.from, c.to)
  return say('More or less?', { choose: ['more', 'less'].map(x => ({ text: `${by} ${x}`, ask: t.swap(c.from, c.to, `${by} ${x}`) })) })
}

export const priceRules: Rule[] = [
  order(`
    ${UP} ${ITEM} [NIGHTS] [by] (PERCENT|AMOUNT) [NIGHTS] [${LIMIT}] [NIGHTS]
    put ${ITEM} up [by] (PERCENT|AMOUNT) [NIGHTS] [${LIMIT}]
    make (${ITEM} [NIGHTS]|NIGHTS) (PERCENT|AMOUNT) (higher|more expensive) [NIGHTS] [${LIMIT}]
    ${ITEM} (PERCENT|AMOUNT) (up|higher) [NIGHTS] [${LIMIT}]
    ${ITEM} [NIGHTS] up [by] (PERCENT|AMOUNT) [NIGHTS] [${LIMIT}]
    (add|put) (PERCENT|AMOUNT) (to|on) ${ITEM} [NIGHTS] [${LIMIT}]
    PERCENT more for ${ITEM} [NIGHTS] [${LIMIT}]
  `, (f, t) => change(t, f, true)),
  // "Raise the weekend by 10%" can only mean its prices, but nobody has said so.
  wish(`${UP} NIGHTS [by] (PERCENT|AMOUNT) [${LIMIT}]`, (f, t) => change(t, f, true)),
  wish(`${DOWN} NIGHTS [by] (PERCENT|AMOUNT) [${LIMIT}]`, (f, t) => change(t, f, false)),
  // "Saturday" alone after it can only mean the prices, but nobody has said so.
  wish(`
    (PERCENT|AMOUNT) more (NIGHTS|for NIGHTS)
    (PERCENT|AMOUNT) (up|higher) NIGHTS
  `, (f, t) => change(t, f, true)),
  wish(`
    (PERCENT|AMOUNT) less (NIGHTS|for NIGHTS)
    (PERCENT|AMOUNT) (down|lower) NIGHTS
  `, (f, t) => change(t, f, false)),
  // Why the price should move comes first: "Friday is almost full, raise the price".
  wish(`
    NIGHTS (is|are|looks|look) [still|almost|nearly|quite|very|so|too|pretty|half|really|completely] (empty|full|quiet|busy|booked|sold out) [so|and|then] (${UP}|${DOWN}) ${P} [by (PERCENT|AMOUNT)]
  `, (f, t) => {
    const up = f.said(t, 'raise', 'increase', 'lift', 'bump', 'up')
    if (f.get('PERCENT') || f.get('AMOUNT')) return change(t, f, up)
    const c = f.where('NIGHTS')!
    return howMuch(`the prices for ${t.raw(c.from, c.to)}`, up ? SHARES : [], up ? [] : SHARES)
  }),
  wish(`
    make (${ITEM} [NIGHTS]|NIGHTS) [a bit|a little|slightly|much] (higher|more expensive|dearer|lower|cheaper|less expensive) [NIGHTS]
    (${ITEM} [NIGHTS]|NIGHTS) (should be|must be|has to be|needs to be|could be) [a bit|a little|slightly|much] (higher|more expensive|dearer|lower|cheaper|less expensive)
  `, (f, t) => {
    const what = ['TYPES', 'NIGHTS'].flatMap(slot => f.caught.filter(c => c.slot === slot)).map(c => t.raw(c.from, c.to)).join(' ')
    if (!what) return null
    const up = f.said(t, 'higher', 'dearer') || (f.said(t, 'more') && !f.said(t, 'less'))
    return howMuch(`the prices for ${what}`, up ? SHARES : [], up ? [] : SHARES)
  }),
  order(`
    ${DOWN} ${ITEM} [NIGHTS] [by] (PERCENT|AMOUNT) [NIGHTS] [${LIMIT}] [NIGHTS]
    put ${ITEM} down [by] (PERCENT|AMOUNT) [NIGHTS] [${LIMIT}]
    make (${ITEM} [NIGHTS]|NIGHTS) (PERCENT|AMOUNT) (lower|cheaper) [NIGHTS] [${LIMIT}]
    ${ITEM} (PERCENT|AMOUNT) (down|lower|off) [NIGHTS] [${LIMIT}]
    ${ITEM} [NIGHTS] down [by] (PERCENT|AMOUNT) [NIGHTS] [${LIMIT}]
    (take|knock) (PERCENT|AMOUNT) off ${ITEM} [NIGHTS] [${LIMIT}]
    (PERCENT|AMOUNT) off [on] ${ITEM} NIGHTS
    PERCENT less for ${ITEM} [NIGHTS] [${LIMIT}]
  `, (f, t) => change(t, f, false)),
  order(`
    (set|change|put|raise|increase|lower|reduce|drop|make) ${ITEM} [NIGHTS] (to|at) AMOUNT ${NIGHT} [NIGHTS]
    (set|make) [NIGHTS] TYPES [NIGHTS] AMOUNT ${NIGHT} [NIGHTS]
    [NIGHTS] TYPES [NIGHTS] (is|are|costs|cost|should cost|should be|will cost) [now] AMOUNT ${NIGHT} [NIGHTS]
    ${P} (of|for) TYPES [NIGHTS] (is|are|should be) [now] AMOUNT ${NIGHT} [NIGHTS]
    (sell|offer) TYPES (for|at) AMOUNT ${NIGHT} [NIGHTS]
    (ask|take|charge) AMOUNT for TYPES ${NIGHT} [NIGHTS]
    new price (of|for) TYPES [NIGHTS] [is] AMOUNT ${NIGHT} [NIGHTS]
    price TYPES at AMOUNT ${NIGHT} [NIGHTS]
    (set|make) price [of] AMOUNT ${NIGHT} for TYPES [NIGHTS]
  `, setTo),
  // What somebody types when they were asked for the new price: "$150", "10% more".
  wish(`${SET} ${ITEM} [NIGHTS] [to|by] (PERCENT|AMOUNT) (more|higher|up|less|lower|down|off|cheaper) [NIGHTS]`, (f, t) => change(t, f, f.said(t, 'more', 'higher', 'up'))),
  wish(`${SET} ${ITEM} [NIGHTS] [by] (PERCENT|AMOUNT) ${NIGHT} [NIGHTS]`, (f, t) => (typesOf(t, f).length === 1 && f.get('AMOUNT') && !f.said(t, 'by') ? setTo(f, t) : moreOrLess(t, f))),
  // "King 105 tonight": it could also be room 105.
  wish('TYPES AMOUNT NIGHTS', (f, t) => {
    const c = f.where('AMOUNT')!
    const room = t.look.roomNumbered(t.raw(c.from, c.to))
    if (!room) return setTo(f, t)
    const amount = t.look.money(f.the('AMOUNT').cents, true)
    return say(`Do you mean the price ${amount} or room ${room.number}?`, { choose: [{ text: `Price ${amount}`, ask: `set ${t.swap(c.from, c.to, amount)}` }, { text: `Room ${room.number}`, ask: `room ${room.number}` }] })
  }),
  order(`
    (reset|restore|normalise|normalize) ${ITEM} [NIGHTS]
    (put|set|bring|change) ${ITEM} [NIGHTS] [back] to (normal|usual|normal price|usual price|standard) [NIGHTS]
    [back] to (normal|usual|standard) (price|prices) [(for|of) TYPES] [NIGHTS]
    (normal|usual|standard) (price|prices) again [(for|of) TYPES] [NIGHTS]
    (normal|usual|standard) (price|prices) (for|of) TYPES [NIGHTS] again [NIGHTS]
    ${ITEM} back to (normal|usual|standard) [price|prices|rate] [NIGHTS]
    ${ITEM} [NIGHTS] (costs|cost|gets|get|has|have|is|are) [again] [(at|back to|back at)] (normal|usual|standard) [price|prices|rate] [again] [NIGHTS]
    (remove|clear|cancel|undo) (special|changed|extra) prices [(for|of) TYPES] [NIGHTS]
    (put|set|bring|change) ${ITEM} [NIGHTS] back [NIGHTS]
  `, (f, t) => usualPrice(t, f)),
  // "The usual price tomorrow" is a question.
  wish(`
    (normal|usual|standard) (prices|rates) NIGHTS
    (normal|usual|standard) (price|rate) for NIGHTS
  `, (f, t) => (f.get('NIGHTS') && !f.said(t, 'prices', 'rates') && nightList(f.all('NIGHTS'), t.look.today).days.length < 2 ? null : usualPrice(t, f))),
  order(`
    (apply|use|accept|take|follow|do) [all] [your] [price] (ideas|idea|suggestions|suggestion|tips) [(for|on) [prices]] [TYPES] [NIGHTS]
    (apply|use|accept|take|follow) [your] (suggested|recommended|proposed) ${P} [(for|on) TYPES] [NIGHTS]
    (raise|lower|set|change|bring) ${ITEM} [NIGHTS] to (suggested|recommended|proposed) [price|prices|level] [NIGHTS]
    (improve|optimise|optimize|fix|update) [our|my] ${P} [(of|for) TYPES] [NIGHTS]
  `, (f, t) => {
    const l = t.look
    const { days, open } = nightsIn(t, f)
    const ideas = priceIdeas(t, days, typesOf(t, f))
    if (!ideas.length) return say(`The prices look right. There is nothing I would change ${open ? 'in the next 30 nights' : 'there'}.`, { show: { screen: 'prices' } })
    const cells = ideas.map(({ type, day, cents }) => ({ type, day, cents }))
    const up = ideas.filter(c => c.cents > l.price(c.type, c.day)).length
    const down = ideas.length - up
    const parts = [up ? `${count(up, 'price')} ${up === 1 ? 'goes' : 'go'} up because few rooms are left` : '', down ? `${count(down, 'price')} ${down === 1 ? 'goes' : 'go'} down because many rooms are empty` : ''].filter(Boolean)
    return plan(t, [step('setPrice', { cells })], { say: `${list(parts)}.`, ...showNights(cells.map(c => c.day).sort((a, b) => a - b)) })
  }),

  // ---- the shortest stay
  order(`
    [set|make|add] [a] LENGTH minimum [stay] [for TYPES] [NIGHTS] [for TYPES]
    [set|make|change|add|put] (minimum|shortest|min) [stay] [(of|for) TYPES] [NIGHTS] [to|is|of|at|at least] LENGTH [NIGHTS] [for TYPES] [NIGHTS]
    [set|make|change] (minimum|shortest|min) stay [(of|for) TYPES] [NIGHTS] [to|is|of|at] NUMBER [NIGHTS] [for TYPES] [NIGHTS]
    (minimum|at least) LENGTH [for TYPES] NIGHTS [for TYPES]
    (guests|people) (must|have to|should|need to) stay [for] at least LENGTH [for TYPES] [NIGHTS] [for TYPES]
    (only sell|only book|only take bookings of|only accept bookings of|only accept) [at least] LENGTH [or more|and more] [for TYPES] NIGHTS [for TYPES]
    no (stays|bookings|arrivals) (under|below|shorter than|less than) LENGTH [for TYPES] NIGHTS [for TYPES]
    NIGHTS (needs|need|requires|require|has|have) [at least|minimum of] LENGTH [minimum]
    only (bookings|stays|guests) (with|of|for|from) [at least] LENGTH [or more|and more] [for TYPES] NIGHTS [for TYPES]
  `, (f, t) => shortest(t, f, f.get('LENGTH') ?? f.the('NUMBER'))),
  order(`
    no (minimum|shortest|min) stay [anymore|any more] [for TYPES] [NIGHTS] [for TYPES] [anymore|any more]
    one night (stays|stay|bookings) (is|are) (ok|fine|allowed|possible) [again] [for TYPES] [NIGHTS]
    (remove|delete|drop|cancel|lift|clear|end) (minimum|shortest|min) stay [for TYPES] [NIGHTS] [for TYPES]
  `, (f, t) => {
    const l = t.look
    const { days } = nightsIn(t, f)
    const types = typesOf(t, f).filter(x => days.some(d => l.minStay(x.id, d) > 1))
    if (!types.length) return say('There is no shortest stay on those nights.', showNights(days))
    const some = days.filter(d => types.some(x => l.minStay(x.id, d) > 1))
    return plan(t, [step('minStay', { types: types.map(x => x.id), days: some, nights: 1 })], showNights(some))
  }),
  wish(`
    ${ITEM} (is|are) too (low|cheap|high|expensive) [NIGHTS]
  `, (f, t) => {
    const what = t.raw(f.from, f.to).replace(/\s+(is|are)\s+too\s+\S+/i, '')
    return f.said(t, 'low', 'cheap') ? howMuch(what, SHARES) : howMuch(what, [], SHARES)
  }),
  order('new price (of|for) TYPES [NIGHTS]', (f, t) => whatPrice(t, f, t.raw(f.from + 1, f.to))),
  order(`(${UP}|${DOWN}|${SET}) ${ITEM} [NIGHTS] [(a bit|bit|a little|little|slightly|some)] [NIGHTS]`, (f, t) => {
    const items = ['TYPES', 'NIGHTS'].flatMap(slot => f.caught.filter(c => c.slot === slot))
    // "Set tomorrow" could be anything.
    if (!items.some(c => c.slot === 'TYPES') && !f.said(t, 'price', 'prices', 'rate', 'rates')) return null
    const what = t.raw(f.from, f.to).replace(FIRST_WORDS, '').replace(/\s+(a )?(bit|little|slightly|some)\b/i, '')
    if (f.said(t, 'set', 'change', 'adjust')) return whatPrice(t, f, what)
    return f.said(t, ...DOWN.match(/[a-z]+/g)!) && !f.said(t, 'up') ? howMuch(what, [], SHARES) : howMuch(what, SHARES)
  }),
]
