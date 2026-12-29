// Orders and questions about what a hotel charges besides its rooms: extras from its own list, and taxes and fees.
import { step } from '@/core/jobs'
import { taxesNow, taxSays } from '@/core/jobs/costs'
import type { Day } from '@/core/days'
import { readRate } from '@/core/read'
import { extraRate, howMany } from '@/core/tax'
import type { Booking, Extra, Tax } from '@/core/types'
import { count, list, lowerFirst, people, plain, upperFirst } from '@/core/words'
import type { Choice, Reply } from '../types'
import { amountAt } from './amounts'
import { goodDay } from './dates'
import type { Fit } from './grammar'
import { bookingOf, cents, first, noted, onlyDesk, plan, rows, say, showing, stop, whose, withText } from './help'
import { order, question, type Rule } from './rule'
import { saysNothing } from './slots'
import { Talk, type Who } from './talk'
import { dayAt } from './when'
import { numberAt } from './words'

const place = (part: 'taxes' | 'extras') => ({ show: { screen: 'settings' as const, at: { part } } })
const BILL = '(bill|account|tab|booking|room|invoice)'

// ---- something from the list of extras
/** "Late check-out", "late checkouts" and "late check out" are one thing. */
const key = (text: string) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(w => !/^(an?|the|of|some|extra)$/.test(w)).map(w => (w.length > 3 ? w.replace(/(ses|ches|shes|xes)$/, m => m.slice(0, -2)).replace(/([^s])s$/, '$1') : w)).join('')
/** The words with every number as digits, in small letters. */
function digits(t: Talk, text: string): string {
  const { words } = new Talk(text, t)
  const out: string[] = []
  for (let i = 0; i < words.length; ) {
    const n = /^an?$/.test(words[i]!.w) ? null : numberAt(words, i)
    out.push(n ? String(n.n) : words[i]!.w)
    i = n ? n.to : i + 1
  }
  return out.join(' ')
}
export interface Wanted {
  extra: Extra
  /** How many of it a booking gets. null: nobody said it. */
  many(b: Booking): number | null
}
/** Nobody eats breakfast on the mornings that are over. */
const nightsLeft = (t: Talk, b: Booking) => Math.max(1, b.to - Math.max(b.from, t.look.today))
/** "2 breakfasts", "breakfast for 2 people for 3 nights", "parking for the whole stay". Null when the hotel has nothing of that name. */
export function extraIn(t: Talk, text: string): Wanted | null {
  const all = t.look.hotel.extras
  if (!all.length || text.length > 90) return null
  let s = digits(t, text).replace(/^(?:for )?(?:an? |the |some )?/, '')
  const take = (what: RegExp): string | null => {
    const m = what.exec(s)
    if (!m) return null
    s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.trim()
    return m[1] ?? ''
  }
  const whole = take(/(?:,? (?:for|on|during) )?(?:the )?(?:whole|entire|full) (?:stay|time)$|(?: for)? (?:all|every|each) (?:nights?|days?|mornings?)$| (?:every|each|per) (?:night|day|morning)$/)
  const persons = take(/ for (\d+) (?:people|persons?|guests?|adults)\b/)
  const nights = take(/ for (\d+) (?:nights?|days?|mornings?)\b/)
  const plainly = take(/ (?:for|x|times) ?(\d+)$/)
  const front = take(/^(\d+)(?: x| times)?(?: orders? of| portions? of)? /)
  const named = key(s)
  const extra = named ? all.find(x => key(x.name) === named) : undefined
  if (!extra) return null
  const { per } = extra
  return {
    extra,
    many(b) {
      const stay = nightsLeft(t, b)
      if (whole !== null) return howMany(extra, stay, persons ? Number(persons) : b.people)
      if (persons || nights) {
        const [p, n] = [persons ? Number(persons) : b.people, nights ? Number(nights) : 1]
        const each = per === 'both' ? p * n : per === 'night' ? n : per === 'person' ? p : persons ? p : n
        return front ? Number(front) * (nights ? n : 1) : each
      }
      return front ? Number(front) : plainly ? Number(plainly) : null
    },
  }
}
/** Puts something from the list on a bill, at the price of the list. */
export function sell(t: Talk, who: Who, { extra, many }: Wanted): Reply {
  const l = t.look
  const b = bookingOf(t, who, x => x.status !== 'cancelled' && x.status !== 'noshow')
  const said = many(b)
  const nights = nightsLeft(t, b)
  const stay = howMany(extra, nights, b.people)
  const n = said ?? stay
  const [one, sum] = [(k: number): string => l.money(extra.price * k), said === null && stay > 1]
  const ask = (k: number) => `add ${k} ${extra.name} to booking ${b.ref}'s bill`
  const choose: Choice[] = sum ? [...new Set([1, extra.per === 'both' ? b.people : 1])].filter(k => k < stay).map(k => ({ text: k === 1 ? 'Only one' : `Only ${k}, for one night`, sub: one(k), ask: ask(k) })) : []
  const each = [extra.per === 'both' || extra.per === 'person' ? people(b.people) : '', extra.per === 'both' || extra.per === 'night' ? count(nights, 'night') : ''].filter(Boolean)
  return plan(t, [step('sell', { booking: b.id, extra: extra.id, count: n })], { say: sum ? `That is for ${list(each)}.` : '', ...(choose.length && { choose }), ...showing(t, b, 'bill') })
}
const raw = (t: Talk, f: Fit, n = 0) => {
  const c = f.where('TEXT', n)
  return c ? t.raw(c.from, c.to) : ''
}
// ---- who pays no taxes
function exempt(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const c = f.where('TEXT')
  if (c && saysNothing(t, c)) return null
  const b = bookingOf(t, whose(f), x => x.status !== 'cancelled' && x.status !== 'noshow')
  const more = showing(t, b, 'bill')
  if (!l.hotel.taxes.some(x => !x.fee)) return say('This hotel has no taxes in its settings, so nobody pays any.', more)
  const why = (text: string) => plan(t, [step('exempt', { booking: b.id, why: noted(text.replace(/^(?:because(?: of)?|since|as|due to|for)\s+/i, '')) })], more)
  if (c) return why(t.raw(c.from, c.to))
  const front = `no taxes for booking ${b.ref} because`
  return withText(t, `Why does ${first(t, b)} pay no taxes? It is written on the bill.`, front, typed => why(typed.text), { choose: ['A school', 'A public office', 'A charity'].map(x => ({ text: x, ask: `${front} ${lowerFirst(x)}` })), ...more })
}

// ---- the taxes of the hotel
/** The words by which a name is known to be one of a tax. */
const KIND = '(tax|taxes|vat|gst|hst|levy|duty|fee|surcharge)'
const TAX = /\b(?:tax|taxes|vat|gst|hst|levy|duty|fee|surcharge)$/i
/** The rate of a tax for every person, every night, or once. */
const EACH: [RegExp, Tax['per']][] = [
  [/[\s,]*(?:(?:an?|per|each|every|for each|for every) (?:person|guest|head)(?: and| per|,)? ?(?:an?|per|each|every)? ?(?:night|day)|(?:an?|per|each|every|for each|for every) (?:night|day)(?: and| per|,)? ?(?:an?|per|each|every)? ?(?:person|guest|head))$/i, 'person'],
  [/[\s,]*(?:an?|per|each|every|for each|for every) (?:night|day)$/i, 'night'],
  [/[\s,]*(?:(?:an?|per|each|every|for each|for every) (?:stay|booking)|once(?: per stay| a stay)?)$/i, 'stay'],
]
/** The whole name, up to the word that makes it a tax: "city tax". */
function nameOf(t: Talk, f: Fit): string {
  const c = f.where('TEXT')
  const at = t.words.findIndex((x, i) => i >= (c?.to ?? f.from) && i < f.to && new RegExp(`^${KIND}$`).test(x.w))
  return at < 0 ? '' : t.raw(c?.from ?? at, at + 1).replace(/^(?:the|our|my|an?)\s+/i, '')
}
const theirs = (t: Talk, name: string): Tax | undefined => {
  const all = taxesNow(t.look)
  const bare = (text: string) => key(text.replace(/^(?:the|our|my)\s+/i, ''))
  const [k, one] = [bare(name), /^(?:the |our |my )?(?:tax|taxes)$/i.test(name.trim())]
  return all.find(x => bare(x.name) === k) ?? (one && all.length === 1 ? all[0] : undefined)
}
/** An amount that stands alone, in the money of this hotel. */
function moneyIn(t: Talk, text: string): number | null {
  const { words } = new Talk(text, t)
  const a = words.length ? amountAt(words, 0, words.length, t.look.hotel.currency) : null
  return a && a.to === words.length ? cents(a.value) : null
}
/** "…, from 1 January" at the end of an order. */
function fromDay(t: Talk, text: string): { text: string; day: Day | null } {
  const m = /[\s,]+(?:from|starting|beginning|since|as of)(?: on| with)? ([^,]+?)(?: on(?:wards?)?)?$/i.exec(text)
  if (!m) return { text, day: null }
  const { words } = new Talk(m[1]!, t)
  const d = dayAt({ words, end: words.length, today: t.look.today, past: false }, 0)
  return d && d.to === words.length ? { text: text.slice(0, m.index), day: goodDay(d.value) } : { text, day: null }
}
const setTax = (t: Talk, a: Omit<Tax, 'id' | 'until'>, tax: string | null) => plan(t, [step('setTax', { tax, ...a })], place('taxes'))
/** "A 6% sales tax", "sales tax of 6% on rooms and extras", "city tax, $2 a person and night, from 1 January" */
function newTax(t: Talk, text: string): Reply | null {
  const at = fromDay(t, text.trim())
  let s = at.text.replace(/^(?:an?|the|new)\s+/i, '')
  const take = (what: RegExp) => {
    const m = what.exec(s)
    if (m) s = s.slice(0, m.index) + s.slice(m.index + m[0].length)
    return m
  }
  const included = !!take(/[\s,]+(?:(?:which|that|it) )?(?:is |are )?(?:already )?(?:included(?: in (?:the |our )?prices?)?|in (?:the |our )?prices?)(?: already)?$/i)
  const on = take(/[\s,]+(?:on(?: top of)?|for) (?:the |all )?(?:prices? of )?(rooms and extras|extras and rooms|everything|rooms?|extras)$/i)?.[1]?.toLowerCase()
  const per = EACH.find(([what]) => take(what))?.[1]
  // The amount stands before the name or behind it.
  const [, before, name1] = /^((?:[$€£¥₹]\s?)?\d[\d.,]*\s?(?:%|percent|per cent|[$€£¥₹]|dollars?|euros?|pounds?)?)\s+(.+)$/i.exec(s) ?? []
  const [, name2, behind] = /^(.+?)(?:\s+(?:of|at|is|with)|,|:)?\s+((?:[$€£¥₹]\s?)?\d[\d.,]*\s?(?:%|percent|per cent|[$€£¥₹]|dollars?|euros?|pounds?)?)$/i.exec(s) ?? []
  const [name, amount] = [(name1 ?? name2)?.trim(), before ?? behind]
  if (!name || !amount) return TAX.test(s) && !/\d/.test(s) ? say(`How much is the ${lowerFirst(s.trim())}? Say for example: add a 6% ${lowerFirst(s.trim())}.`, place('taxes')) : null
  if (!TAX.test(name) || /\b(and|or|but|not|if)\b/i.test(name)) return null
  const more = { name: upperFirst(name), included, fee: /\b(?:fee|surcharge)$/i.test(name), most: null, from: at.day ?? t.look.today }
  if (/%|cent$/i.test(amount)) {
    const r = readRate(amount)
    if (!r.ok) return say(r.error, place('taxes'))
    if (per) return null
    return setTax(t, { ...more, per: 'percent', amount: r.value, rooms: on !== 'extras', extras: !!on && /extras|everything/.test(on) }, null)
  }
  const value = moneyIn(t, amount)
  if (value === null || on === 'extras') return null
  if (!per) {
    const front = `add a ${name} of ${t.look.money(value)}`
    return say(`Is the ${name} for every night, for every person, or once?`, { choose: [['A night', 'a night'], ['A person and night', 'a person and night'], ['Once for a stay', 'a stay']].map(([says, unit]) => ({ text: says!, ask: `${front} ${unit}${included ? ', included in the prices' : ''}` })), ...place('taxes') })
  }
  return setTax(t, { ...more, per, amount: value, rooms: true, extras: false }, null)
}
function changeTax(t: Talk, f: Fit): Reply | null {
  const old = theirs(t, nameOf(t, f))
  if (!old) return null
  const [share, money] = [f.where('PERCENT'), f.get('MONEY')]
  const d = f.get('DAY')
  const from = d ? goodDay(d) : Math.max(t.look.today, old.from)
  const { name, included, fee, rooms, extras, most } = old
  if (share) {
    const r = readRate(t.raw(share.from, share.to))
    return r.ok ? setTax(t, { name, per: 'percent', amount: r.value, included, fee, rooms, extras: old.per === 'percent' && extras, most, from }, old.id) : say(r.error, place('taxes'))
  }
  if (!money) return null
  if (old.per === 'percent') return stop(`${old.name} is a percentage. Say for example: set ${old.name} to 7%.`, place('taxes'))
  return setTax(t, { name, per: old.per, amount: cents(money), included, fee, rooms, extras, most, from }, old.id)
}
function endTax(t: Talk, f: Fit): Reply | null {
  const said = nameOf(t, f)
  const tax = theirs(t, said)
  // "Remove the fee" can also be about a bill.
  if (!tax) return /\b(?:fee|surcharge)$/i.test(said) || t.context.booking ? null : say(`There is no ${lowerFirst(said)} in the settings.`, place('taxes'))
  const d = f.get('DAY')
  return plan(t, [step('endTax', { tax: tax.id, until: d ? goodDay(d) : t.look.today })], place('taxes'))
}

// ---- the list of extras
const PER: [RegExp, Extra['per']][] = [[EACH[0]![0], 'both'], [EACH[1]![0], 'night'], [/[\s,]*(?:an?|per|each|every|for each|for every) (?:person|guest|head)$/i, 'person'], [/[\s,]*(?:once|each|a piece|per stay|a stay)$/i, 'once']]
/** "Bike hire, $12 a night", "bike hire for $12" */
function priced(t: Talk, text: string): { name: string; price: number; per: Extra['per'] | null } | null {
  let s: string = text.trim()
  let per: Extra['per'] | null = null
  for (const [what, is] of PER) {
    const m: RegExpExecArray | null = per ? null : what.exec(s)
    if (m) [s, per] = [s.slice(0, m.index), is]
  }
  const m: RegExpExecArray | null = /^(.+?)(?:\s+(?:for|at|costs?|is|of|to)|,|:)?\s+((?:[$€£¥₹]\s?)?\d[\d.,]*\s?(?:[$€£¥₹]|dollars?|euros?|pounds?)?)$/i.exec(s)
  const price = m ? moneyIn(t, m[2]!) : null
  const name = m?.[1]?.replace(/^(?:an?|the|new)\s+/i, '').replace(/[,:]$/, '').trim()
  return name && price !== null && !/\d|\b(and|or|if|not)\b/i.test(name) ? { name: upperFirst(name), price, per } : null
}
function newExtra(t: Talk, text: string): Reply | null {
  const x = priced(t, text)
  if (!x) {
    const name = text.trim().replace(/^(?:an?|the)\s+/i, '')
    return /\d/.test(name) || name.split(/\s+/).length > 4 ? null : say(`What does ${lowerFirst(name)} cost? Say for example: add an extra ${name}, ${t.look.money(1200, true)} a night.`, place('extras'))
  }
  return plan(t, [step('setExtra', { extra: null, name: x.name, price: x.price, per: x.per ?? 'once', taxed: true, online: false })], { say: x.per ? '' : 'It is charged once, not for every night.', ...place('extras') })
}
function changeExtra(t: Talk, f: Fit): Reply | null {
  const old = extraIn(t, raw(t, f))?.extra
  const money = f.get('MONEY') ?? f.get('AMOUNT')
  if (!old || !money) return null
  return plan(t, [step('setExtra', { extra: old.id, name: old.name, price: cents(money), per: old.per, taxed: old.taxed, online: old.online })], place('extras'))
}

/** What is left when no price was said: then it can only be something from the list. */
export const sellRules: Rule[] = [
  order(`
    (charge|bill) GUEST TEXT
    (put|add|charge|book|write) TEXT (on|onto|to) (OWNER ${BILL}|${BILL} (of|for) GUEST)
    (put|add|charge|book|write) TEXT (on|onto|to|for) GUEST
    sell (GUEST TEXT|TEXT to GUEST)
    GUEST (had|has had|took|has taken|ordered|has ordered|bought) TEXT
  `, (f, t) => {
    const x = extraIn(t, raw(t, f))
    return x && sell(t, whose(f), x)
  }),
]

export const costRules: Rule[] = [
  order(`
    [(charge|take)] no (tax|taxes|vat) (for|from) GUEST [TEXT]
    (charge|bill) GUEST no (tax|taxes|vat) [TEXT]
    GUEST (pays|has to pay|should pay|must pay) no (tax|taxes|vat) [TEXT]
    GUEST (does not|do not|need not|does not have to|do not have to|should not|must not) pay [any] (tax|taxes|vat) [TEXT]
    GUEST is (tax exempt|tax free|exempt from (tax|taxes|vat)|free of (tax|taxes|vat)) [TEXT]
    (take|remove) (tax|taxes|vat) (off|from) (OWNER ${BILL}|${BILL} (of|for) GUEST|GUEST) [TEXT]
  `, (f, t) => exempt(t, f)),
  order(`
    (charge|bill) GUEST (tax|taxes|vat) [again|after all]
    GUEST (pays|has to pay|must pay|should pay) (tax|taxes|vat) [again|after all]
    (add|put) (tax|taxes|vat) (back on|on|to) (OWNER ${BILL}|${BILL} (of|for) GUEST) [again]
  `, (f, t) => {
    const b = bookingOf(t, whose(f), x => !!x.taxFree)
    return plan(t, [step('exempt', { booking: b.id, why: null })], showing(t, b, 'bill'))
  }),
  order(`
    (add|create|introduce|set up|start|make|new) extra TEXT
    (add|put) TEXT to [list of] extras
    [we] [now] sell TEXT [as extra]
    [we] (rent|rent out|offer) TEXT as extra
  `, (f, t) => (f.said(t, 'sell') && !/\d/.test(raw(t, f)) ? null : newExtra(t, raw(t, f)))),
  order(`
    (add|create|introduce|set up|start|make|new|charge) [TEXT] ${KIND} [TEXT]
  `, (f, t) => newTax(t, t.raw(f.from, f.to).replace(/^\W*(?:please )?(?:add|create|introduce|set up|start|make|new|charge)\s+/i, ''))),
  order(`
    (change|set|raise|lower|increase|reduce|put) [TEXT] ${KIND} to (PERCENT|MONEY) [(from|starting|beginning) DAY]
    [TEXT] ${KIND} is [now] (PERCENT|MONEY) [(from|starting|beginning) DAY]
    [TEXT] ${KIND} (goes up|goes down|rises|falls|changes) to (PERCENT|MONEY) [(from|on) DAY]
  `, (f, t) => changeTax(t, f)),
  order(`
    (stop|end|abolish|drop|delete|remove|cancel) [TEXT] ${KIND} [(from|on|after|with) DAY]
    (do not|stop) (charge|charging|take|taking) [TEXT] ${KIND} [any more|anymore|any longer] [from DAY]
  `, (f, t) => endTax(t, f)),
  order(`
    (change|set|raise|lower|increase|reduce|put) [price (of|for)] TEXT to AMOUNT
    (change|set) [price (of|for)] TEXT [at|on] MONEY
    price (of|for) TEXT is [now] AMOUNT
  `, (f, t) => changeExtra(t, f)),
  order(`
    (take|remove|delete|drop) TEXT (off|from) [list of] extras
    (remove|delete|drop|stop) extra TEXT
    stop (selling|sell|offering|offer) TEXT [any more|anymore]
    [we] (do not|no longer) (sell|offer) TEXT [any more|anymore]
  `, (f, t) => {
    const x = extraIn(t, raw(t, f))
    if (x) return plan(t, [step('dropExtra', { extra: x.extra.id })], place('extras'))
    return f.said(t, 'extra', 'extras') ? say(`There is no "${raw(t, f)}" among the extras.`, place('extras')) : null
  }),
]

export const costQuestions: Rule[] = [
  question(`
    (which|what) [other] (taxes|fees|taxes and fees) [(do|must|should|have) (we|guests|people)] [to] [have|charge|take|pay|are there|are set] [here]
    [show|show me|list] [the|our|all] (taxes|taxes and fees|tax rates) [we (have|charge|take)]
    how (high|much) (is|are) [our|the] (tax|taxes|vat) [here|rate]
    [what is] [our] tax rate
    do we (charge|have|take) [any] (tax|taxes|vat)
  `, (_, t) => {
    onlyDesk(t)
    const all = taxesNow(t.look)
    return all.length ? say(`Guests pay ${count(all.length, 'tax or fee', 'taxes and fees')}.`, { ...rows(all, x => ({ text: x.name, sub: `${taxSays(t.look, x).slice(x.name.length).replace(/^,? /, '')}${x.from > t.look.today ? `, from ${t.look.day(x.from)}` : ''}` })), ...place('taxes') }) : say('No taxes are set up here. You can say, for example: add a 6% sales tax.', place('taxes'))
  }),
  question(`
    (which|what) extras [(do|can) (we|i|you|guests)] [have|sell|offer|book|add|are there] [here]
    (which|what) [else] (do|can) we (sell|charge) [besides rooms]
    [show|show me|list] [the|our|all] extras [we (have|sell|offer)]
  `, (_, t) => {
    onlyDesk(t)
    const { extras, currency } = t.look.hotel
    return extras.length ? say(`This hotel sells ${count(extras.length, 'extra')}.`, { ...rows(extras, x => ({ text: x.name, sub: extraRate(x, currency) })), ...place('extras') }) : say('There are no extras yet. You can say, for example: add an extra Breakfast, $14 a person and night.', place('extras'))
  }),
  question(`
    how much (is|are|does|do) TEXT [cost]
    what (does|do) TEXT cost
    (what is|show me) price (of|for) TEXT
  `, (f, t) => {
    const x = extraIn(t, raw(t, f))?.extra
    if (!x) return null
    onlyDesk(t)
    return say(`${x.name} costs ${extraRate(x, t.look.hotel.currency)}.`, place('extras'))
  }),
]
