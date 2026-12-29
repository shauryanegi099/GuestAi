// Orders about money. All of them only write down what happened, and all of them wait for a yes.
import { step } from '@/core/jobs'
import type { Booking, Line } from '@/core/types'
import { lowerFirst } from '@/core/words'
import type { Choice, Reply } from '../types'
import type { Amount, Share } from './amounts'
import { extraIn, sell } from './costs'
import { isFiller, type Caught, type Fit } from './grammar'
import { bookingOf, cents, cut, first, noted, plan, say, showing, stop, unique, whose, withText } from './help'
import { unquoted } from './letters'
import { oneThing, order, wish, type Rule } from './rule'
import { catchers, holdsOrder, onlyRoom, saysNothing } from './slots'
import type { Talk, Who } from './talk'
import { fold, isNumber, numberAt } from './words'

const BILL = '(bill|account|tab|booking|room|invoice)'
/** Money that comes from the guest, or goes back. On a bill that is the opposite of a charge. */
const NO_CHARGE = ['refund', 'refunds', 'credit', 'credits', 'discount', 'discounts', 'payment', 'payments', 'prepayment', 'paid', 'back', 'off', 'compensation', 'voucher']
/** Words of somebody who is not sure, or who speaks about more than one thing. They are no part of what is written on a bill. */
const UNSURE = new Set('maybe perhaps if unless except instead later soon once twice think guess something kidding possible every each'.split(' '))
/** Somebody does something here, so it is no name of a thing on a bill. */
const SENTENCE = new Set('then not but too or when until before after without never no wait i we you she he they it is was are were would said says asks wants agrees least most half rather actually'.split(' '))
/** "2 beers", "breakfast for 2": this number counts something. Any other one could be a second amount or a room. */
function isCount(t: Talk, i: number, { from, to }: Caught): boolean {
  const next = i + 1 < to ? t.words[i + 1]!.w : ''
  if (!/^\d\d?$/.test(t.words[i]!.w) || t.words[i]!.after) return false
  return next ? /^\p{L}{3,}$/u.test(next) && (i === from || next.endsWith('s') || next === 'people') && !NO_REASON.has(next) && next !== 'for' : t.words[i - 1]?.w === 'for'
}
/** "Minibar and snacks": one more thing for the same amount, and not somebody else, a room or something to do. */
const addsAThing = (t: Talk, i: number, { to }: Caught) => i < to && !NO_REASON.has(t.words[i]!.w) && !t.words.slice(i, to).some(x => /^(me|us|him|her|them)$/.test(x.w)) && ![catchers.GUEST, catchers.STAFF, catchers.ROOM].some(at => at(t, i, to).length > 0)
/** "For 2 nights" says enough on a bill, although a length alone says nothing elsewhere. */
function isLength(t: Talk, c: Caught | undefined): boolean {
  const n = c && t.words[c.from - 1]?.w === 'for' ? numberAt(t.words, c.from) : null
  return !!n && n.to === c!.to - 1 && /^(nights?|days?|weeks?|hours?|minutes)$/.test(t.words[n.to]!.w)
}
/** Free words between other things must not hide a second amount, another room or an order. */
function plainWords(t: Talk, f: Fit, n = 0): string | null {
  const c = f.where('TEXT', n)
  if (!c) return null
  const words = t.words.slice(c.from, c.to)
  // These sound like something to do, and are things on a bill.
  const known = /^(?:for\s+)?(?:an?\s+|the\s+)?((?:early|late)\s+(?:check[\s-]?in|check[\s-]?out|arrival|departure)|no[\s-]?show)(\s+fee)?$/i.exec(t.raw(c.from, c.to).trim())
  if (known) return noted(known[1]! + (known[2] ?? ''))
  if (words.some((w, i) => (/\d/.test(w.w) && !isCount(t, c.from + i, c)) || (w.w === 'and' && !addsAThing(t, c.from + i + 1, c)) || NO_CHARGE.includes(w.w)) || holdsOrder(t, c) || NO_REASON.has(words.at(-1)!.w)) return null
  const text = t.raw(c.from, c.to).replace(/^((for|of|some|a|an|the|one)\s+)+/i, '')
  if (/\b(per|each|every|a) (day|night|person|morning|week)\b|\b(nightly|daily|each)\b/i.test(text)) return stop('One line on the bill has one amount. Say the whole amount, and what it is for.')
  if (words.some(w => UNSURE.has(w.w) || SENTENCE.has(w.w))) return null
  return noted(text)
}
/** A reason never begins with one of these: "refund Elena 24 on Friday". */
const NO_REASON = new Set('and or but not on off from to until at in by with per each every then'.split(' '))
/** The reason, in the person's own words. Here "and" is fine: "for the noise and the broken shower". Null when it is not clear. */
function reason(t: Talk, f: Fit): string | null {
  const c = f.where('TEXT')
  // There is one, but it could not be read.
  if (!c) return ['because', 'since', 'due', 'as', 'for'].includes(t.words[f.to]?.w ?? '') ? null : ''
  if (saysNothing(t, c, true)) return ''
  if (saysNothing(t, c) || holdsOrder(t, c)) return null
  const words = t.words.slice(c.from, c.to)
  // "for 2 nights" could be about the amount. "because room 110 was loud" is not.
  const clear = ['because', 'due', 'since'].some(w => t.words[c.from - 1]?.w === w || t.words[c.from - 2]?.w === w)
  if (words.some(w => (isNumber(w.w) && !clear) || /[$€£¥₹%]/.test(w.w) || UNSURE.has(w.w)) || NO_REASON.has(words[0]!.w)) return null
  return noted(t.raw(c.from, c.to).replace(/^(for|because of|because|due to|as)\s+/i, '').replace(/^(the|an?)\s+/i, ''))
}
/** Who can still get something on the bill. */
const open = (b: Booking) => b.status !== 'cancelled' && b.status !== 'noshow'
/** An amount and a guest, but not what it is for. */
function whatFor(t: Talk, f: Fit, amount: number): Reply {
  const b = bookingOf(t, whose(f), open)
  const paid = t.look.money(amount)
  const front = `charge booking ${b.ref} ${paid} for`
  return withText(t, `What are the ${paid} for?`, front, typed => charge(t, f, amount, noted(unquoted(typed.text)))!, { choose: ['Breakfast', 'Minibar', 'Parking'].map(x => ({ text: x, ask: `${front} ${lowerFirst(x)}` })), ...showing(t, b, 'bill') })
}

/** "Charge Elena for the minibar": only the price is missing. What the same thing cost others is a good first idea. */
function howMuch(t: Talk, who: Who, text: string): Reply {
  const l = t.look
  const b = bookingOf(t, who, open)
  const same = [...l.h.all('lines')].reverse().find(x => x.kind === 'extra' && !x.voids && fold(x.text) === fold(text))
  return say(/^\d/.test(text) ? `How much are the ${text} together?` : `How much is the ${lowerFirst(text)}?`, { choose: same ? [{ text: l.money(same.cents), sub: 'Like last time', ask: `charge booking ${b.ref} ${l.money(same.cents)} for ${lowerFirst(text)}` }] : undefined, ...showing(t, b, 'bill') })
}
function charge(t: Talk, f: Fit, amount: number, text: string | null): Reply | null {
  if (!text) return null
  const b = bookingOf(t, whose(f), open)
  // A deposit is money that comes in. On the bill as a charge it would be the opposite.
  if (/\bdeposit\b/i.test(text)) {
    const paid = `booking ${b.ref} paid ${t.look.money(amount)}`
    return say(`Has ${first(t, b)} paid it? Then I write it down as a payment.`, { choose: [{ text: 'Yes, by card', ask: `${paid} by card` }, { text: 'Yes, in cash', ask: `${paid} in cash` }], ...showing(t, b, 'bill') })
  }
  return plan(t, [step('charge', { booking: b.id, text, cents: amount })], showing(t, b, 'bill'))
}
/** How it was paid, or null when nobody said so. */
const how = (f: Fit, t: Talk) => (f.said(t, 'cash') ? 'cash' : f.said(t, 'bank', 'transfer', 'wire', 'transferred', 'wired') ? 'bank' : f.said(t, 'cheque', 'check', 'voucher', 'paypal') ? 'other' : f.said(t, 'card', 'visa', 'mastercard', 'amex') ? 'card' : null)
/** What a guest paid. Without an amount it is everything that was open. */
function pay(t: Talk, f: Fit, amount: Amount | null): Reply {
  const l = t.look
  const b = bookingOf(t, whose(f), b => l.bill(b).due > 0)
  const { due } = l.bill(b)
  const paid = amount ? cents(amount) : part(due, f.get('PERCENT'), f.said(t, 'half'))
  const more = showing(t, b, 'bill')
  if (due > 0 && paid > due) return say(`${l.person(b)} only owes ${l.money(due)}. Put what is missing on the bill first.`, { choose: [{ text: `Record ${l.money(due)}`, ask: `booking ${b.ref} paid ${l.money(due)} ${how(f, t) === 'cash' ? 'in cash' : 'by card'}` }], ...more })
  if (due <= 0) return say(`${l.person(b)} has nothing to pay.`, more)
  const way = how(f, t)
  const other = (words: string): Choice => ({ text: `Paid ${words}`, ask: `booking ${b.ref} paid ${l.money(paid)} ${words}` })
  return plan(t, [step('pay', { booking: b.id, cents: paid, how: way ?? 'card' })], { ...(!way && { choose: [other('in cash'), other('by bank transfer')] }), ...more })
}
/** One guest takes over the bill of another. What one pays less, the other pays more, so the numbers of the hotel stay right. */
function onto(t: Talk, from: Who, to: Who): Reply | null {
  const l = t.look
  const owes = bookingOf(t, from, b => l.bill(b).due > 0)
  const takes = bookingOf(t, to, open)
  if (owes.id === takes.id) return null
  const { due } = l.bill(owes)
  if (due <= 0) return say(`${l.person(owes)} has nothing to pay.`, showing(t, owes, 'bill'))
  return plan(t, [step('charge', { booking: takes.id, text: cut(`Bill of ${l.name(owes)}`, 60), cents: due }), step('discount', { booking: owes.id, cents: due, why: cut(`Paid by ${l.name(takes)}`, 60) })], showing(t, takes, 'bill'))
}
/** "Tomas pays for Elena": now at the desk, or later with his own bill? */
function paysFor(t: Talk, payer: Who, other: Who): Reply | null {
  const l = t.look
  const [takes, owes] = [bookingOf(t, payer, open), bookingOf(t, other, b => l.bill(b).due > 0)]
  if (owes.id === takes.id) return null
  const { due } = l.bill(owes)
  if (due <= 0) return say(`${l.person(owes)} has nothing to pay.`, showing(t, owes, 'bill'))
  const now = `booking ${owes.ref} paid ${l.money(due)}`
  return say(`${l.person(owes)} owes ${l.money(due)}. When does ${first(t, takes)} pay it?`, { choose: [{ text: 'Later, with their own bill', ask: `put booking ${owes.ref}'s bill on booking ${takes.ref}'s bill` }, { text: 'Now, by card', ask: `${now} by card` }, { text: 'Now, in cash', ask: `${now} in cash` }], ...showing(t, owes, 'bill') })
}
/** Two of them want to pay. There is one bill, and each payment is written down on its own. */
function split(t: Talk, who: Who): Reply {
  const l = t.look
  const b = bookingOf(t, who, x => l.bill(x).due > 0)
  const { due } = l.bill(b)
  if (due <= 0) return say(`${l.person(b)} has nothing to pay.`, showing(t, b, 'bill'))
  return say(`One booking has one bill, but several people can pay a part of it. ${l.money(due)} is open.`, { choose: [['by card', 'Half by card'], ['in cash', 'Half in cash']].map(([way, text]) => ({ text: text!, sub: l.money(part(due, undefined, true)), ask: `booking ${b.ref} paid half ${way}` })), ...showing(t, b, 'bill') })
}
const part = (whole: number, share: Share | undefined, half: boolean) => (half ? Math.round(whole / 2) : share ? (share.wrong ? stop(share.wrong) : Math.round((whole * share.percent) / 100)) : whole)

function refund(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const why = reason(t, f)
  if (why === null) return null
  const b = bookingOf(t, whose(f), b => l.bill(b).paid > 0)
  const { paid, due } = l.bill(b)
  const more = showing(t, b, 'bill')
  if (paid <= 0) return say(`${l.person(b)} has not paid anything yet, so there is nothing to refund.`, { ...more, choose: [{ text: 'Take money off the bill', ask: `give booking ${b.ref} 10% off` }] })
  const amount = f.get('AMOUNT') ?? f.get('MONEY')
  const share = f.get('PERCENT')
  const half = f.said(t, 'half')
  const everything = f.said(t, 'everything', 'all', 'full')
  if (!amount && !share && !half && !everything) {
    const ask = (words: string) => `refund booking ${b.ref} ${words}${why ? ` for ${why}` : ''}`
    const choose: Choice[] = [{ text: 'All of it', sub: l.money(paid), ask: ask('everything') }, { text: 'Half', sub: l.money(Math.round(paid / 2)), ask: ask('half') }]
    if (due < 0 && -due < paid) choose.unshift({ text: 'What the hotel owes', sub: l.money(-due), ask: ask(l.money(-due)) })
    return say(`How much? ${first(t, b)} has paid ${l.money(paid)}.`, { choose, ...more })
  }
  const value = amount ? cents(amount) : part(paid, share, half)
  const words = [why || b.status === 'cancelled' ? '' : 'No reason was given, so the bill will say goodwill.', f.said(t, ...CASH.match(/\w+/g)!) ? 'How it is paid back is not on the bill.' : ''].filter(Boolean).join(' ')
  return plan(t, [step('refund', { booking: b.id, cents: value, why: why || (b.status === 'cancelled' ? 'Cancelled booking' : 'Goodwill') })], { say: words, ...more })
}
function discount(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const why = reason(t, f)
  if (why === null) return null
  const b = bookingOf(t, whose(f), open)
  const amount = f.get('AMOUNT') ?? f.get('MONEY')
  const share = f.get('PERCENT')
  const { charged } = l.bill(b)
  const value = amount ? cents(amount) : part(charged, share, f.said(t, 'half'))
  // "Give Elena 20 off" could mean 20%.
  const c = f.where('AMOUNT')
  const number = c && !amount?.clear ? Number(t.raw(c.from, c.to)) : 0
  const choose = c && number > 0 && number <= 100 ? [{ text: `${number}% instead`, ask: t.swap(c.from, c.to, `${number}%`) }] : undefined
  return plan(t, [step('discount', { booking: b.id, cents: value, why: why || 'Goodwill' })], { say: [share ? `${share.percent}% of ${l.money(charged)}.` : '', why ? '' : 'No reason was given, so the bill will say goodwill.'].filter(Boolean).join(' '), ...(choose && { choose }), ...showing(t, b, 'bill') })
}
/** "Give Elena a discount" */
function howMuchOff(f: Fit, t: Talk): Reply | null {
  const why = reason(t, f)
  if (why === null) return null
  const b = bookingOf(t, whose(f), open)
  const { charged } = t.look.bill(b)
  const choose = [5, 10, 20].map((n): Choice => ({ text: `${n}%`, sub: t.look.money(Math.round((charged * n) / 100)), ask: `discount booking ${b.ref} ${n}%${why && ` for ${why}`}` }))
  return say(`How much should ${first(t, b)} get off? The bill is ${t.look.money(charged)}.`, { ...(charged > 0 && { choose }), ...showing(t, b, 'bill') })
}

const KINDS: Record<string, Line['kind'][]> = { charge: ['extra', 'fee'], extra: ['extra'], fee: ['fee'], payment: ['payment'], refund: ['refund'], discount: ['discount'], line: ['extra', 'fee', 'payment', 'refund', 'discount'], entry: ['extra', 'fee', 'payment', 'refund', 'discount'] }
/** Takes back one line of a bill: the last one, or the one with these words or this amount. */
function takeBack(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const c = f.where('TEXT')
  const words = c ? t.words.slice(c.from, c.to).map(w => w.w).filter(w => !['the', 'a', 'an', 'for', 'of'].includes(w)) : []
  const b = bookingOf(t, whose(f), b => l.bill(b).rows.some(r => !r.gone))
  const amount = f.get('MONEY') ?? f.get('AMOUNT')
  const kind = f.said(t, 'paid', 'pay') ? 'payment' : Object.keys(KINDS).find(k => f.said(t, k) || words.includes(k))
  const lines = l.bill(b).rows.filter(r => !r.gone).map(r => r.line)
  const named = words.filter(w => !Object.hasOwn(KINDS, w) && w !== 'last' && w !== 'wrong')
  const last = f.said(t, 'last') || words.includes('last')
  let found = lines.filter(x => (!amount || Math.abs(x.cents) === cents(amount)) && (!kind || KINDS[kind]!.includes(x.kind)) && named.every(w => fold(x.text).includes(w.replace(/s$/, ''))))
  if (!found.length) return say(named.length && !kind && !amount ? `There is no "${named.join(' ')}" on the bill of ${l.person(b)}.` : `There is nothing like that on the bill of ${l.person(b)}.`, showing(t, b, 'bill'))
  if (last) found = [[...found].sort((x, y) => y.at - x.at)[0]!]
  // The same thing twice: it does not matter which of them goes.
  const alike = found.every(x => x.text === found[0]!.text && x.cents === found[0]!.cents)
  if (found.length > 1 && !alike) return say('Which line do you mean?', { choose: found.slice(-4).reverse().map(x => ({ text: x.text, sub: `${l.money(Math.abs(x.cents))}, ${l.day(l.clock(x.at).day)}`, ask: `take back the ${l.money(Math.abs(x.cents))} ${lowerFirst(x.text).replace(/[^\p{L}\p{N}\s]/gu, '')} from booking ${b.ref}'s bill` })), ...showing(t, b, 'bill') })
  return plan(t, [step('voidLine', { line: found[found.length - 1]!.id })], showing(t, b, 'bill'))
}
/** "Delete the last charge": the newest one on the bill that is open, or in the whole hotel. */
function lastLine(t: Talk, f: Fit): Reply {
  const l = t.look
  const kind = ['charge', 'payment', 'refund', 'discount'].find(k => f.said(t, k))!
  const gone = new Set(l.h.all('lines').flatMap(x => x.voids ?? []))
  const open = l.booking(t.context.booking)
  const all = (open ? l.h.by('lines', 'booking', open.id) : l.h.all('lines')).filter(x => KINDS[kind]!.includes(x.kind) && !x.voids && !gone.has(x.id))
  if (!all.length) return say(open ? `There is no ${kind} on the bill of ${l.person(open)}.` : `There is no ${kind} on any bill.`)
  const line = all.reduce((a, b) => (b.at >= a.at ? b : a))
  return plan(t, [step('voidLine', { line: line.id })], showing(t, l.booking(line.bookingId)!, 'bill'))
}
/** What hotels write on a bill every day. "Elena minibar 12" needs no verb. */
const EXTRAS = '[NUMBER] (breakfast|breakfasts|brunch|lunch|lunches|dinner|dinners|minibar|parking|laundry|spa|sauna|massage|bar|drink|drinks|wine|wines|beer|beers|coffee|coffees|snack|snacks|restaurant|taxi|room service|extra bed|bike|bikes)'
const HARM = ['broke', 'lost', 'damaged', 'spilled', 'stained', 'burned', 'burnt', 'smoked']
const CASH = '(cash|card|credit card|debit card|visa|mastercard|amex|bank transfer|bank|transfer|cheque|check|voucher|paypal|wire)'
const PAID_BY = `[in|by|with|via|on] ${CASH}`
const WHY = '[(for|because of|because|since|due to|as) TEXT]'
const BACK = `(refund|reimburse|pay back|give back|return)`

const ITS_BILL = '(bill|account|tab|invoice)'
/** The people of a sentence, in the order in which they were named. */
const twoOf = (f: Fit) => f.caught.filter(c => c.slot === 'GUEST' || c.slot === 'OWNER').map(c => c.value as Who)

export const billRules: Rule[] = [
  // ---- two guests and one bill, before "put 12 on Elena's bill"
  order(`
    (put|move|transfer|add|charge|book) OWNER ${ITS_BILL} (on|onto|to) (GUEST|OWNER ${ITS_BILL}|${ITS_BILL} (of|for) GUEST)
    (put|move|transfer|add|charge|book) ${ITS_BILL} (of|for) GUEST (on|onto|to) (GUEST|OWNER ${ITS_BILL}|${ITS_BILL} (of|for) GUEST)
  `, (f, t) => {
    const [from, to] = twoOf(f)
    return from && to ? onto(t, from, to) : null
  }),
  // "Put 109 on Elena's bill" is more likely about money than about the guest in 109.
  order(`(put|add|charge) GUEST (on|onto) (OWNER ${ITS_BILL}|${ITS_BILL} (of|for) GUEST)`, (f, t) => {
    const [from, to] = twoOf(f)
    return from && to && !onlyRoom(t, from) ? onto(t, from, to) : null
  }),
  wish(`
    GUEST (pays|is paying|will pay|wants to pay|would like to pay) (for GUEST|OWNER (room|stay|${ITS_BILL})|(room|stay|${ITS_BILL}) (of|for) GUEST)
  `, (f, t) => {
    // "Tomas pays his bill" is only about himself.
    const own = f.get('OWNER')?.kind === 'pronoun'
    const [payer, other] = twoOf(f)
    return payer && other && !own ? paysFor(t, payer, other) : null
  }),
  order(`
    (split|share|divide) (OWNER ${ITS_BILL}|${ITS_BILL} (of|for) GUEST) [(in|into) (two|half|halves|NUMBER)]
    GUEST (want|wants|would like|needs|need) to (split|share|divide) [her|his|their] ${ITS_BILL}
    GUEST (want|wants|would like|needs|need) (two|separate|NUMBER) (bills|invoices|accounts)
    (two|separate) (bills|invoices) for GUEST
  `, (f, t) => split(t, whose(f))),

  // ---- refunds first: "pay Elena back $20" is not a charge
  order(`
    ${BACK} GUEST AMOUNT [${PAID_BY}] ${WHY}
    ${BACK} GUEST AMOUNT TEXT
    ${BACK} GUEST (half|everything|all of it|all|in full|full amount|PERCENT) [of it|of bill] ${WHY}
    ${BACK} GUEST ${WHY}
    ${BACK} (AMOUNT|half|everything|PERCENT) to GUEST ${WHY}
    ${BACK} OWNER (payment|money|deposit|bill) ${WHY}
    (pay|give) GUEST back (AMOUNT|half|everything|PERCENT) ${WHY}
    (pay|give) GUEST (AMOUNT|half|everything|PERCENT) back [${PAID_BY}] ${WHY}
    (pay|give) GUEST [a] refund [of (AMOUNT|PERCENT)] ${WHY}
    (pay|give) GUEST [a] AMOUNT refund ${WHY}
    (pay|give) back (AMOUNT|half|everything|PERCENT) to GUEST ${WHY}
    [make|book|add|record|put] refund [of] AMOUNT (to|for|on) GUEST ${WHY}
    [make|book|add|record|put] refund [of] AMOUNT (to|for|on|onto) OWNER ${BILL} ${WHY}
    (make|book|add|record|put) AMOUNT refund (to|for|on) GUEST ${WHY}
    (make|book|add|record|put) AMOUNT refund (to|for|on|onto) OWNER ${BILL} ${WHY}
    (give|pay|send) (money|payment|deposit) back to GUEST ${WHY}
    (give|pay|send) back (money|payment|deposit) (to|of) GUEST ${WHY}
    (give|pay|send) GUEST (his|her|their|) (money|payment|deposit) back ${WHY}
    ${BACK} (money|payment|deposit) (of|to|from) GUEST ${WHY}
  `, (f, t) => refund(t, f)),
  order(`
    give GUEST (PERCENT|AMOUNT) (off|discount) [on (his|her|their) ${BILL}] ${WHY}
    give GUEST discount [of] (PERCENT|AMOUNT) ${WHY}
    (add|give|put) (PERCENT|MONEY) discount (to|for|on) GUEST ${WHY}
    (add|give|put) (PERCENT|MONEY) discount (to|for|on) OWNER ${BILL} ${WHY}
    (add|give|put) discount [of] (PERCENT|AMOUNT) (to|for|on) GUEST ${WHY}
    (add|give|put) discount [of] (PERCENT|AMOUNT) (to|for|on) OWNER ${BILL} ${WHY}
    (take|knock|get|cut) (PERCENT|AMOUNT) (off|from) OWNER ${BILL} ${WHY}
    (take|knock|get|cut) (PERCENT|AMOUNT) (off|from) (${BILL} (of|for)|) GUEST ${WHY}
    (reduce|lower|cut) OWNER ${BILL} by (PERCENT|AMOUNT|half) ${WHY}
    (reduce|lower|cut) ${BILL} (of|for) GUEST by (PERCENT|AMOUNT|half) ${WHY}
    [add|give|put|book] AMOUNT credit (to|for|on|onto) (GUEST|OWNER ${BILL}) ${WHY}
    [add|give|put|book] credit [of] AMOUNT (to|for|on|onto) (GUEST|OWNER ${BILL}) ${WHY}
    give GUEST AMOUNT credit ${WHY}
    give GUEST credit [of] AMOUNT ${WHY}
    credit GUEST [with] AMOUNT ${WHY}
    credit AMOUNT to (GUEST|OWNER ${BILL}) ${WHY}
    credit OWNER ${BILL} [(with|by)] AMOUNT ${WHY}
    discount GUEST [by] (PERCENT|AMOUNT) [off] ${WHY}
    discount OWNER ${BILL} [by] (PERCENT|AMOUNT) ${WHY}
    [give|add] discount (for|to|on) GUEST [of|by] (PERCENT|AMOUNT) ${WHY}
    (PERCENT|AMOUNT) (off|discount) for GUEST ${WHY}
  `, (f, t) => discount(t, f)),
  // "10% off breakfast" is not 10% off everything, but "10% off, noisy room" says why.
  order(`
    discount GUEST [by] (PERCENT|AMOUNT) [off] TEXT
    give GUEST (PERCENT|MONEY) (off|discount) TEXT
  `, (f, t) => (t.words[f.where('TEXT')!.from - 1]!.after === ',' ? discount(t, f) : null)),
  order(`
    [give|add] discount (for|to|on) GUEST ${WHY}
    [give|add] discount (for|to|on) OWNER ${BILL} ${WHY}
    give GUEST discount ${WHY}
    discount GUEST ${WHY}
    GUEST (wants|asks for|would like|gets|should get) discount ${WHY}
  `, howMuchOff),
  wish(`
    give GUEST PERCENT ${WHY}
    GUEST (wants|asks for|would like|gets|should get) (AMOUNT|PERCENT) (off|discount) ${WHY}
    GUEST (gets|should get) discount of (AMOUNT|PERCENT) ${WHY}
  `, (f, t) => discount(t, f)),
  wish(`
    GUEST (wants|would like|gets|should get) (AMOUNT|half|PERCENT) back ${WHY}
    GUEST (wants|asks for|would like|gets|should get) refund [of (AMOUNT|PERCENT)] ${WHY}
    (we|hotel) (owes|owe) GUEST AMOUNT ${WHY}
  `, (f, t) => refund(t, f)),

  // ---- payments
  order(`
    GUEST [has|have] paid AMOUNT [${PAID_BY}] [today]
    GUEST [has|have] paid ${PAID_BY} AMOUNT
    GUEST [has|have] (transferred|wired) [us] AMOUNT
    GUEST (pays|is paying) AMOUNT [${PAID_BY}]
    GUEST gave [me|us] AMOUNT [${PAID_BY}]
    (record|add|book|note|enter|take) [${CASH}] payment [of] AMOUNT (from|by|for|of) GUEST [${PAID_BY}]
    (record|add|book|note|enter|take) [${CASH}] payment (from|by|for) GUEST [of] AMOUNT [${PAID_BY}]
    (record|enter|note) AMOUNT [${CASH}] (from|by|for) GUEST [${PAID_BY}]
    (record|book|enter|got|received|took) AMOUNT (from|by) GUEST [${PAID_BY}]
    (i|we) (got|received|took) AMOUNT from GUEST [${PAID_BY}]
    MONEY [${CASH}] from GUEST [${PAID_BY}]
    (payment|cash|card) [of] AMOUNT from GUEST [${PAID_BY}]
    (add|put|book|record|enter) (AMOUNT payment|payment of AMOUNT) (to|on|onto) OWNER ${BILL} [${PAID_BY}]
    GUEST [has|have] (paid|left|made) (deposit|prepayment) of AMOUNT [${PAID_BY}]
    GUEST [has|have] (paid|left|made) AMOUNT deposit [${PAID_BY}]
    (take|took|record|book|add|enter) (deposit|prepayment) of AMOUNT from GUEST [${PAID_BY}]
    (take|took|record|book|add|enter) AMOUNT deposit from GUEST [${PAID_BY}]
  `, (f, t) => pay(t, f, f.get('AMOUNT') ?? f.the('MONEY'))),
  order(`
    GUEST [has|have] paid (everything|all|in full|the rest|rest|bill|whole bill|(his|her|their) bill|full amount) [${PAID_BY}]
    GUEST [has|have] paid (half|PERCENT) [of (it|bill|(his|her|their) bill)] [${PAID_BY}]
    GUEST [has|have] paid ${PAID_BY}
    GUEST [has|have] paid (his|her|their|) (bill|invoice) [${PAID_BY}]
    GUEST [is|has] settled [(his|her|their|) bill] [${PAID_BY}]
    GUEST [has|have] (transferred|wired) (everything|all|rest|the money|money)
    (settle|close) OWNER bill [${PAID_BY}]
    (settle|close) bill (of|for) GUEST [${PAID_BY}]
    OWNER bill is (paid|settled) [${PAID_BY}]
    (mark|set) OWNER bill as paid [${PAID_BY}]
    (mark|set) GUEST as paid [${PAID_BY}]
  `, (f, t) => pay(t, f, null)),
  // "Elena paid" could also be a question or only a part of it. "She pays cash" may be said too early.
  wish(`
    GUEST [has|have] paid
    GUEST (pays|is paying) [now] [(everything|all|rest|bill|(his|her|their) bill)] ${PAID_BY} [now]
    GUEST (pays|is paying) (now|everything|all|rest|bill|(his|her|their) bill)
  `, (f, t) => pay(t, f, null)),
  // The payment itself happens at the desk. This is the line for it.
  wish(`
    GUEST (want|wants|would like|needs|need) to (pay|settle) [now|today] [(everything|all|rest|bill|(his|her|their) bill|half)] [${PAID_BY}] [now|today]
    GUEST (want|wants|would like|needs|need) to pay AMOUNT [${PAID_BY}] [now|today]
  `, (f, t) => {
    const r = pay(t, f, f.get('AMOUNT') ?? null)
    return r.steps ? { ...r, say: 'Take the payment first. This only writes it down.' } : r
  }),
  // "100 from Elena". When 100 is a room, it could be something else.
  wish(`AMOUNT [${CASH}] from GUEST [${PAID_BY}]`, (f, t) => (t.look.roomNumbered(t.raw(f.where('AMOUNT')!.from, f.where('AMOUNT')!.to)) ? null : pay(t, f, f.the('AMOUNT')))),
  // The machine at the desk takes the money. Here it is only written down.
  wish(`
    (take|charge) AMOUNT (from|to|on) OWNER (card|credit card)
    charge OWNER (card|credit card) [with] AMOUNT
  `, (f, t) => pay(t, f, f.the('AMOUNT'))),
  order(`
    GUEST [has|have] paid AMOUNT too much
    GUEST [has|have] paid (too much|twice|double)
    GUEST [has|have] overpaid [by] [AMOUNT]
  `, (f, t) => {
    const l = t.look
    const b = bookingOf(t, f.the('GUEST'), b => l.bill(b).paid > 0)
    const amount = f.get('AMOUNT')
    const back = amount ? cents(amount) : -l.bill(b).due
    if (back <= 0) return say(`On the bill, ${l.person(b)} has not paid too much.`, showing(t, b, 'bill'))
    return say(`${l.money(back)} can go back to ${first(t, b)} as a refund.`, { choose: [{ text: `Refund ${l.money(back)}`, ask: `refund booking ${b.ref} ${l.money(back)} for paying too much` }], ...showing(t, b, 'bill') })
  }),

  // Money for a guest is a refund or a discount. Which one makes a difference.
  order(`
    (give|pay|send) GUEST AMOUNT
    (give|pay|send) AMOUNT to GUEST
  `, (f, t) => {
    const l = t.look
    const b = bookingOf(t, f.the('GUEST'), open)
    const amount = l.money(cents(f.the('AMOUNT')))
    const back = l.bill(b).paid > 0 ? [{ text: `Refund ${amount}`, sub: 'The money goes back', ask: `refund booking ${b.ref} ${amount}` }] : []
    return say(`Should ${first(t, b)} get money back, or pay less?`, { choose: [...back, { text: `${amount} off the bill`, sub: 'There is less to pay', ask: `take ${amount} off booking ${b.ref}'s bill` }], ...showing(t, b, 'bill') })
  }),

  // ---- taking back a line
  order(`
    (take back|remove|delete|void|undo|cancel|take off|reverse) TEXT (from|on|off|of) OWNER ${BILL}
    (take back|remove|delete|void|undo|cancel|take off|reverse) TEXT (from|on|off) (bill|account|tab) (of|for) GUEST
    (take back|remove|void|reverse) TEXT (from|on|off) GUEST
    (take back|remove|delete|void|undo|cancel|take off|reverse) [the] [last] MONEY [TEXT] (from|on|off|of) OWNER ${BILL}
    (take back|remove|delete|void|undo|cancel|take off|reverse) MONEY [TEXT] (from|on|off) GUEST
    (take back|remove|delete|void|cancel|reverse) last (charge|payment|refund|discount|line|entry|extra) (of|for|from|on) GUEST
    (take back|remove|delete|void|undo|cancel|reverse) OWNER last (charge|payment|refund|discount|line|entry|extra)
    (take back|remove|delete|void|undo|cancel|reverse) OWNER (charge|payment|refund|discount|minibar|breakfast|dinner|lunch|laundry|parking)
    take TEXT off OWNER ${BILL}
    take TEXT off (bill|account|tab) (of|for) GUEST
    [that|this] (charge|payment|refund|discount) [of AMOUNT] (of|for|by|from|to) GUEST (is|was) (wrong|mistake|by mistake|error)
    OWNER [last] (charge|payment|refund|discount) [of AMOUNT] (is|was) (wrong|mistake|by mistake|error)
    GUEST (never paid|did not pay) (that|MONEY)
  `, (f, t) => {
    // "take Elena off the list" and "remove do not disturb from 109" are about something else.
    if (f.said(t, 'take') && f.said(t, 'off') && !f.said(t, 'bill', 'account', 'tab', 'invoice')) return null
    if (f.get('TEXT')?.toLowerCase().includes('disturb')) return null
    return takeBack(t, f)
  }),
  // What a guest says was never theirs. If it is not on the bill, that is the answer.
  wish(`
    GUEST (did not have|did not take|did not order|did not use|did not drink|did not eat|did not buy|never had|never took|never ordered|never used) [any|anything from] TEXT
    GUEST (had|took|used) nothing from TEXT
  `, (f, t) => {
    const c = f.where('TEXT')!
    // "Elena did not have a room" is not about her bill.
    return !new RegExp(`\\b${EXTRAS.slice(EXTRAS.indexOf('('))}\\b`).test(t.words.slice(c.from, c.to).map(x => x.w).join(' ')) ? null : takeBack(t, f)
  }),
  wish('(delete|remove|take back|void|cancel) last (charge|payment|refund|discount)', (f, t) => lastLine(t, f)),
  // "take back the move of Elena" is not about her bill.
  order('take back TEXT of GUEST', (f, t) => {
    const r = takeBack(t, f)
    return r?.steps || r?.choose ? r : null
  }),

  // ---- charges
  // What happened, and what it costs, in one breath.
  oneThing(`
    GUEST (${HARM.join('|')}|used|had|took|ordered|bought|ate|drank) TEXT [and|so] (charge|bill) (him|her|them) AMOUNT [for it]
    GUEST (used|had|took|ordered|bought|ate|drank) TEXT MONEY
    GUEST (${HARM.join('|')}) TEXT MONEY
  `, (f, t) => {
    // "Broke a glass" needs its verb on the bill. "Had breakfast" does not.
    const harm = f.said(t, ...HARM)
    const text = plainWords(t, f)
    return charge(t, f, cents(f.get('MONEY') ?? f.the('AMOUNT')), text && (harm ? noted(t.raw(f.where('GUEST')!.to, f.where('TEXT')!.to)) : text))
  }),
  order(`
    (charge|bill) GUESTS (AMOUNT|MONEY) each [for] TEXT
    (charge|bill) GUESTS (AMOUNT|MONEY) for TEXT each
  `, (f, t) => {
    const who = f.the('GUESTS')
    const text = plainWords(t, f)
    if (who.length < 2 || !text) return null
    const all = unique(who.map(w => bookingOf(t, w, open)))
    const amount = cents(f.get('AMOUNT') ?? f.the('MONEY'))
    return plan(t, all.map(b => step('charge', { booking: b.id, text, cents: amount })), showing(t, all[0]!, 'bill'))
  }),
  order(`
    (add|charge|put|book|bill) NUMBER TEXT (at|for) MONEY each (to|on|onto|for) OWNER ${BILL}
    (add|charge|put|book|bill) NUMBER TEXT (at|for) MONEY each (to|on|onto|for) GUEST
    (charge|bill) GUEST [for] NUMBER TEXT (at|for) MONEY [each]
    GUEST (had|bought|took|ordered) NUMBER TEXT (at|for) MONEY each
  `, (f, t) => {
    const n = f.the('NUMBER')
    const text = plainWords(t, f)
    // "3 waters for $9": the price is for all of them, unless "each" was said.
    const each = f.said(t, 'each') ? n : 1
    return n < 1 || n > 1000 || !text ? null : charge(t, f, cents(f.the('MONEY')) * each, n > 1 ? `${n} ${lowerFirst(text)}` : text)
  }),
  order(`
    (add|put|book|charge|bill) MONEY [for] TEXT (to|on|onto) OWNER ${BILL}
    (add|put|book|charge|bill) MONEY [for] TEXT (to|on|onto) (bill|account|tab|booking|room) [of|for] GUEST
    (add|put|book|charge|bill) MONEY [for] TEXT (to|on|onto|for) GUEST
    (add|put|book|charge|bill) (MONEY|AMOUNT) (to|on|onto) OWNER ${BILL} for TEXT
    (add|put|book|charge|bill) (MONEY|AMOUNT) (to|on|onto) GUEST for TEXT
    (add|put|charge|bill) AMOUNT for TEXT (to|on|onto) OWNER ${BILL}
    (add|put|charge|bill) AMOUNT for TEXT (to|on|onto) GUEST
    (charge|bill) GUEST MONEY [for] TEXT
    (charge|bill) GUEST AMOUNT for TEXT
    (charge|bill) GUEST for TEXT MONEY
    (charge|bill) GUEST TEXT MONEY
    (add|put|book) TEXT (for|at|of) MONEY (to|on|onto|for) GUEST
    (add|put|book) TEXT (for|at|of) MONEY (to|on|onto|for) OWNER ${BILL}
    (add|put|book) TEXT MONEY (to|on|onto|for) GUEST
    (add|put|book) TEXT MONEY (to|on|onto|for) OWNER ${BILL}
    (add|put|book) TEXT (to|on|onto) OWNER ${BILL} (for|at) MONEY
    (add|put|book) TEXT (to|on|onto) GUEST (for|at) MONEY
    (add|put|book) TEXT (to|on|onto) GUEST MONEY
    GUEST (had|bought|took|ordered|used) TEXT (for|at) MONEY
  `, (f, t) => {
    const amount = cents(f.get('MONEY') ?? f.the('AMOUNT'))
    const c = f.where('TEXT')
    return saysNothing(t, c) && !isLength(t, c) ? whatFor(t, f, amount) : charge(t, f, amount, plainWords(t, f))
  }),
  order(`
    (charge|bill) GUEST for TEXT
    (add|put|book) TEXT (to|on|onto) OWNER (bill|account|tab)
    (add|put|book) TEXT (to|on|onto) (bill|account|tab) (of|for) GUEST
    (charge|bill) TEXT to GUEST
  `, (f, t) => {
    // What stands on the list of extras has a price already.
    const c = f.where('TEXT')!
    const known = extraIn(t, t.raw(c.from, c.to))
    if (known) return sell(t, whose(f), known)
    const text = plainWords(t, f)
    return text ? howMuch(t, whose(f), text) : null
  }),
  // "Add breakfast 15 to Elena": the number can only be the price, unless it belongs to the word before it.
  order(`
    (add|put|book) TEXT AMOUNT (to|on|onto|for) GUEST
    (add|put|book) TEXT AMOUNT (to|on|onto|for) OWNER ${BILL}
    (charge|bill) GUEST TEXT AMOUNT
  `, (f, t) => (['room', 'floor', 'number', 'no', 'until', 'at', 'by', 'from', 'on', 'in', 'to'].includes(t.words[f.where('TEXT')!.to - 1]!.w) ? null : charge(t, f, cents(f.the('AMOUNT')), plainWords(t, f)))),
  wish(`
    [(charge|bill|add|put|book)] GUEST ${EXTRAS} (AMOUNT|MONEY)
    [(charge|bill|add|put|book)] ${EXTRAS} (AMOUNT|MONEY) (for|to|on) (GUEST|OWNER ${BILL})
  `, (f, t) => {
    const who = f.where('GUEST')
    const to = (f.where('AMOUNT') ?? f.where('MONEY')!).from
    let from = who && who.from < to ? who.to : f.from
    while (isFiller(t.words[from]!.w) || /^(charge|bill|add|put|book)$/.test(t.words[from]!.w)) from++
    return charge(t, f, cents(f.get('AMOUNT') ?? f.the('MONEY')), noted(t.raw(from, to)))
  }),
  order('(charge|bill) GUEST AMOUNT TEXT', (f, t) => (t.words[f.where('TEXT')!.from - 1]!.after === ',' ? charge(t, f, cents(f.the('AMOUNT')), plainWords(t, f)) : null)),
  order(`
    (charge|bill) GUEST AMOUNT
    (add|put) AMOUNT (to|on|onto) OWNER ${BILL}
    (add|put) AMOUNT (to|on|onto) GUEST
  `, (f, t) => whatFor(t, f, cents(f.the('AMOUNT')))),
  order(`
    charge GUEST [(something|${EXTRAS})]
    (add|put|charge) something (to|on|onto) (OWNER ${BILL}|${BILL} (of|for) GUEST)
  `, (f, t) => {
    const who = f.where('GUEST')
    const thing = who && t.raw(who.to, f.to).replace(/^(the|a|an|some)\s+/i, '')
    const known = thing && extraIn(t, thing)
    if (known) return sell(t, f.the('GUEST'), known)
    if (thing && !f.said(t, 'something')) return howMuch(t, f.the('GUEST'), noted(thing))
    const b = bookingOf(t, whose(f), open)
    return say(`What should I add to the bill of ${t.look.person(b)}, and how much is it?`, showing(t, b, 'bill'))
  }),
]

