// Questions about numbers: how full the hotel is, what it earns, where guests come from, and what a night costs.
import type { Day } from '@/core/days'
import { isLive, type Look } from '@/core/look'
import { report, shifted, taxesTogether, totals, type Report, type Slice } from '@/core/report'
import type { Booking, RoomType } from '@/core/types'
import { count, list, percent, upperFirst, whole } from '@/core/words'
import { homesOf } from '@/core/places'
import type { Reply } from '../types'
import { kinds } from './about-rooms'
import { forDesk, tooMany } from './ask-free'
import { EMPTY } from './booking'
import { homes } from './ask-home'
import type { Fit } from './grammar'
import { onlyDesk, roomIn, rows, say } from './help'
import { BACK, hasNights, inWords, named, NIGHT, nights, onScreen, PAST, tooOld, type Period } from './period'
import { priceIdeas } from './prices'
import { question, type Rule } from './rule'
import type { Talk } from './talk'
import { DATE_WORDS, nightList } from './when'

const inReports = (p: { from: Day; to: Day }, ...looked: string[]) => ({ show: { screen: 'reports' as const, from: p.from, to: p.to }, looked })

// ---- how full
interface Sold {
  day: Day
  sold: number
  /** Rooms that were not closed. */
  open: number
}
/** Rooms that are sold on each of these nights. Types only count from today on. */
function soldOn(l: Look, days: readonly Day[], types: readonly RoomType[] | null): Sold[] {
  const over = days.filter(d => d < l.today)
  const past = new Map(over.length ? report(l, over[0]!, over.at(-1)! + 1).days.map(d => [d.day, d]) : [])
  return days.map(day => {
    const d = past.get(day)
    if (d) return { day, sold: d.sold, open: d.rooms - d.closed }
    if (!types) {
      const n = l.night(day)
      return { day, sold: n.sold, open: n.total - n.closed }
    }
    const open = l.rooms.filter(r => types.some(x => x.id === r.typeId) && l.stayOn(r.id, day)?.bookingId !== null).length
    return { day, open, sold: open - types.reduce((n, x) => n + l.left(x.id, day), 0) }
  })
}
function full(t: Talk, f: Fit, p: Period = nights(t, f, true)): Reply {
  const l = t.look
  const old = tooOld(t, p)
  if (old) return old
  const types = f.get('TYPE') ? kinds(t, f) : null
  if (types && p.from < l.today) return say('I can only count single room types from today on. The reports show the rest.', inReports(p))
  const each = soldOn(l, p.days, types)
  const [sold, open] = [each.reduce((n, e) => n + e.sold, 0), each.reduce((n, e) => n + e.open, 0)]
  const share = (e: { sold: number; open: number }) => (e.open ? Math.min(1, e.sold / e.open) : 0)
  const over = p.to <= l.today
  const look = { show: { ...(forDesk(t) && (over || p.days.length > 1) && { screen: 'reports' as const }), from: p.from, to: p.to }, looked: ['Bookings', 'Closed rooms'] }
  if (each.length === 1) {
    const left = Math.max(0, open - sold)
    return say(`${percent(share(each[0]!))} full ${p.words}. ${sold} of ${count(open, 'room')} ${over ? 'were' : 'are'} taken${over || !left ? '' : `, ${left} ${left === 1 ? 'is' : 'are'} free`}.`, look)
  }
  const [is, what] = [over ? 'was' : 'is', types ? list(types.map(x => x.name)) : 'the hotel']
  const most = [...each].sort((a, b) => share(b) - share(a) || a.day - b.day)
  const [top, low] = [most[0]!, most.at(-1)!]
  if (!top.sold) return say(`No room ${over ? 'was' : 'is'} booked ${p.dates}${over ? '' : ' yet'}.`, look)
  const quiet = low.sold < top.sold ? ` The quietest ${is} ${l.day(low.day)}, with ${low.sold}.` : ''
  const all = f.said(t, 'many') ? `${whole(sold)} of ${count(open, 'night')} ${over ? 'were' : 'are'} sold ${p.dates}, ${percent(share({ sold, open }))}.` : `${upperFirst(p.dates)}, ${what} ${is} ${percent(share({ sold, open }))} full${over ? '' : ' so far'}.`
  const best = f.said(t, 'quiet', 'quietest', 'empty', 'emptiest', 'slowest') ? [...each].sort((a, b) => share(a) - share(b) || a.day - b.day) : most
  return say(`${all} The fullest night ${is} ${l.day(top.day)}, with ${top.sold} of ${top.open} rooms.${quiet}`, {
    ...rows(best.slice(0, 5), e => ({ text: l.day(e.day), sub: `${e.sold} of ${e.open} rooms, ${percent(share(e))}` })),
    ...look,
  })
}
/** What is still to come, when nobody said which nights. */
const next = (t: Talk, n: number): Period => ({ from: t.look.today, to: t.look.today + n, days: Array.from({ length: n }, (_, i) => t.look.today + i), words: `in the next ${n} nights`, dates: `in the next ${n} nights` })
/** And what is over. */
const before = (t: Talk, n: number): Period => ({ from: t.look.today - n, to: t.look.today, days: Array.from({ length: n }, (_, i) => t.look.today - n + i), words: `in the last ${n} nights`, dates: `in the last ${n} nights` })
/** The nights they name, or the ones on the screen, or else these. */
const asked = (t: Talk, f: Fit, whole: boolean, otherwise: Period): Period => (hasNights(f) ? nights(t, f, whole) : (onScreen(t, f, true) ?? otherwise))
/** Nights with nothing left to sell. Without a time, the next two months. */
function soldOut(t: Talk, f: Fit): Reply {
  const l = t.look
  const p = asked(t, f, false, next(t, 60))
  if (p.from < l.today) return full(t, f)
  const types = kinds(t, f)
  const name = f.get('TYPE') ? list(types.map(x => x.name)) : 'the hotel'
  const gone = p.days.filter(d => types.every(x => l.left(x.id, d) <= 0))
  const look = { show: { from: p.from, to: p.to }, looked: ['Bookings', 'Closed rooms'] }
  if (p.days.length === 1) {
    const left = types.reduce((n, x) => n + Math.max(0, l.left(x.id, p.from)), 0)
    return say(gone.length ? `Yes, ${name} is sold out ${p.words}.` : `No. ${count(left, 'room')} ${left === 1 ? 'is' : 'are'} still free ${p.words}.`, look)
  }
  const when = named(f, p).replace(/^on .* between/, 'between')
  return say(`${upperFirst(name)} is ${gone.length ? `sold out on ${count(gone.length, 'night')}` : 'not sold out on any night'} ${when}.`, { ...rows(gone, d => ({ text: l.day(d), sub: 'Sold out' })), ...look })
}

// ---- money
/** Exactly these nights. "Weekends in November" are many short times, and what is between them does not count. */
function counted(l: Look, p: Period): Report {
  const runs = p.days.filter((d, i) => p.days[i - 1] !== d - 1).map(from => report(l, from, p.days.find((d, i) => d >= from && p.days[i + 1] !== d + 1)! + 1))
  if (runs.length === 1) return runs[0]!
  const slices = (of: 'sources' | 'types') => {
    const all = new Map<string, Slice>()
    for (const s of runs.flatMap(r => r[of])) {
      const is = all.get(s.key)
      all.set(s.key, is ? { key: s.key, nights: is.nights + s.nights, cents: is.cents + s.cents, unused: is.unused + s.unused } : s)
    }
    return [...all.values()]
  }
  const money = new Map<string, Report['money'][number]>()
  for (const m of runs.flatMap(r => r.money)) {
    const is = money.get(m.text)
    money.set(m.text, is ? { text: m.text, cents: is.cents + m.cents, count: is.count + m.count } : m)
  }
  return { from: p.from, to: p.to, days: runs.flatMap(r => r.days), sources: slices('sources'), types: slices('types'), ...taxesTogether(runs), money: [...money.values()].sort((a, b) => b.cents - a.cents) }
}
function earned(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const p = nights(t, f, true)
  const old = tooOld(t, p)
  if (old) return old
  const r = counted(t.look, p)
  if (f.said(t, 'average', 'adr', 'revpar', 'rate', 'per')) return average(t, p, r)
  const paid = f.said(t, 'cash', 'card', 'bank', 'came', 'received', 'payments', 'refund', 'refunds', 'refunded', 'paid', 'taken')
  return paid ? received(t, f, p, r) : revenue(t, p, r)
}
function average(t: Talk, p: Period, r: Report): Reply {
  const { perSold, perRoom } = totals(r.days)
  return say(perSold === null ? `No room is sold ${p.dates}.` : `${t.look.money(perSold)} for a sold night on average, ${p.dates}. Counted over every room, it is ${t.look.money(perRoom ?? 0)}.`, inReports(p, 'Bookings'))
}
/** Money that changed hands, which is something else than what the nights cost. */
function received(t: Talk, f: Fit, p: Period, r: Report): Reply {
  const l = t.look
  const look = inReports(p, 'Bills')
  if (p.from > l.today) return say('That is still to come. Payments are only known once they are made.', look)
  const how = ['cash', 'card', 'bank'].find(w => f.said(t, w))
  const back = f.said(t, 'refund', 'refunds', 'refunded')
  const some = r.money.filter(m => (how ? m.text.toLowerCase().includes(how) : !back || /refund/i.test(m.text)))
  const sum = some.reduce((n, m) => n + m.cents, 0)
  const by = how === 'cash' ? ' in cash' : how === 'bank' ? ' by bank transfer' : how ? ` by ${how}` : ''
  if (back) return say(some.length ? `${l.money(Math.abs(sum))} was given back ${p.dates}.` : `No money was given back ${p.dates}.`, look)
  return say(some.length ? `${l.money(sum)}${by || ' came in'} ${p.dates}.` : `No money came in${by} ${p.dates}.`, { ...rows(how ? [] : some, m => ({ text: m.text, sub: `${l.money(m.cents)}, ${count(m.count, 'time')}` })), ...look })
}
function revenue(t: Talk, p: Period, r: Report): Reply {
  const l = t.look
  const x = totals(r.days)
  const text = `${l.money(x.room)} for rooms ${p.dates}${x.other ? `, and ${l.money(x.other)} for extras` : ''}${p.to <= l.today ? '' : ' so far'}.`
  return say(`${text}${p.from <= l.today && x.received ? ` ${l.money(x.received)} was paid in that time.` : ''}`, {
    rows: [{ text: 'Sold nights', sub: `${whole(x.sold)} of ${whole(x.rooms - x.closed)}, ${percent(x.full ?? 0)}` }, ...(x.perSold === null ? [] : [{ text: 'Average for a sold night', sub: l.money(x.perSold) }]), ...(x.unused ? [{ text: 'Paid for nights that nobody used', sub: l.money(x.unused) }] : [])],
    ...inReports(p, 'Bills', 'Bookings'),
  })
}
/** Which kind of room does best, or how one kind does. */
function byType(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = asked(t, f, true, before(t, 30))
  const old = tooOld(t, p)
  if (old) return old
  const look = inReports(p, 'Bookings', 'Bills')
  const all = counted(l, p).types.filter(s => s.nights > 0 || s.cents > 0)
  const name = (id: string) => l.types.find(x => x.id === id)?.name ?? 'A type that is gone'
  const about = (s: Slice) => `${count(s.nights, 'night')}, ${l.money(s.cents)}${s.nights ? `, ${l.money(Math.round((s.cents - s.unused) / s.nights))} on average` : ''}`
  const so = p.to > l.today && p.from < l.today ? ' so far' : ''
  if (f.get('TYPE')) {
    const some = kinds(t, f).flatMap(x => all.find(s => s.key === x.id) ?? { key: x.id, nights: 0, cents: 0, unused: 0 })
    const [one] = some
    if (some.length === 1) return say(one!.nights || one!.cents ? `${name(one!.key)}, ${p.dates}${so}: ${about(one!)}.` : `${name(one!.key)} was not sold ${p.dates}.`, look)
    return say(`${l.money(some.reduce((n, s) => n + s.cents, 0))} for ${count(some.reduce((n, s) => n + s.nights, 0), 'night')}, ${p.dates}${so}.`, { ...rows(some, s => ({ text: name(s.key), sub: about(s) })), ...look })
  }
  if (!all.length) return say(`No room was sold ${p.dates}.`, look)
  const money = f.said(t, 'earn', 'earns', 'earned', 'make', 'makes', 'made', 'bring', 'brings', 'brought', 'money', 'revenue')
  const [of, sum] = [(s: Slice) => (money ? s.cents : s.nights), all.reduce((n, s) => n + (money ? s.cents : s.nights), 0)]
  const least = f.said(t, 'worst', 'least')
  const order = [...all].sort((a, b) => (least ? of(a) - of(b) : of(b) - of(a)) || (name(a.key) < name(b.key) ? -1 : 1))
  const top = order[0]!
  return say(`${name(top.key)} ${money ? 'brought' : 'sold'} the ${least ? 'least' : 'most'} ${p.dates}${so}: ${money ? l.money(top.cents) : count(top.nights, 'night')}, ${percent(of(top) / sum)} of all.`, { ...rows(order, s => ({ text: name(s.key), sub: about(s) })), ...look })
}
/** What of all the money belongs to an office. The fees of the hotel are counted beside it. */
function taxesOf(t: Talk, f: Fit): Reply {
  const l = t.look
  if (!l.hotel.taxes.length) return say('Taxes are not set up here. All amounts are before tax.', { show: { screen: 'reports' } })
  const p = nights(t, f, true)
  const old = tooOld(t, p)
  if (old) return old
  const { taxes, free } = counted(l, p)
  const look = inReports(p, 'Bills')
  const sum = taxes.filter(x => !x.fee).reduce((n, x) => n + x.cents, 0)
  const without = free.nights ? ` ${count(free.nights, 'night')} had no taxes.` : ''
  return say(`${l.money(sum)} of taxes ${p.dates}${p.to > l.today && p.from < l.today ? ' so far' : ''}.${without}`, { ...rows(taxes, x => ({ text: `${x.name} ${x.rate}`, sub: `${l.money(x.cents)}${x.fee ? ', stays with the hotel' : ` on ${l.money(x.on)}`}` })), ...look })
}
/** Nobody writes the costs down here. */
function unknown(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  if (f.said(t, 'tax', 'taxes', 'vat')) return taxesOf(t, f)
  return say('Costs are not kept here, so nobody can see the profit. The reports show what the rooms brought.', { show: { screen: 'reports' } })
}
/** The files are made on the page. */
function file(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const p = hasNights(f) ? nights(t, f, true) : onScreen(t, f, true)
  return say('The page Reports makes files for a spreadsheet. Press "Save a file" above the picture.', { show: { screen: 'reports', ...(p && { from: p.from, to: p.to }) } })
}
/** The night that brought the most. */
function bestNight(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const worst = f.said(t, 'worst')
  const p = asked(t, f, true, before(t, 30))
  const old = tooOld(t, p)
  if (old) return old
  const days = report(l, p.from, Math.min(p.to, l.today + 1)).days.filter(d => p.days.includes(d.day) && d.sold > 0).sort((a, b) => (worst ? a.room - b.room : b.room - a.room) || a.day - b.day)
  const [best] = days
  if (!best) return say(`No room was sold ${p.dates}.`, inReports(p, 'Bookings'))
  return say(`The ${worst ? 'worst' : 'best'} night ${p.dates} was ${l.day(best.day)}: ${l.money(best.room)} for ${count(best.sold, 'room')}.`, { ...rows(days.slice(0, 5), d => ({ text: l.day(d.day), sub: `${l.money(d.room, true)}, ${count(d.sold, 'room')}` })), ...inReports(p, 'Bookings') })
}
/** How many nights a guest stays. */
function howLong(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = asked(t, f, true, before(t, 30))
  const old = tooOld(t, p)
  if (old) return old
  const came = l.h.all('bookings').filter(b => isLive(b) && p.days.includes(b.from))
  const look = { show: { screen: 'reports' as const, from: p.from, to: p.to }, looked: ['Bookings'] }
  if (!came.length) return say(`Nobody arrived ${p.dates}.`, look)
  const each = Math.round((came.reduce((n, b) => n + b.to - b.from, 0) / came.length) * 10) / 10
  return say(`${count(each, 'night')} on average. ${count(came.length, 'booking')} ${came.length === 1 ? 'begins' : 'begin'} ${p.dates}.`, look)
}
/** "Is this month better than last month?" Both times side by side. */
function compare(t: Talk, f: Fit): Reply | null {
  onlyDesk(t)
  const both = f.caught.filter(c => ['DAY', 'PASTDAY', 'NIGHTS', 'PASTNIGHTS', 'STAY'].includes(c.slot)).map(c => nights(t, f.with([c]), true))
  const seen = onScreen(t, f.with([]), true)
  if (f.said(t, 'before', 'previous')) {
    // "The month before" is the one before what they name, or before what the page shows.
    const first = both[0] ?? seen ?? before(t, 7)
    const { from, to } = shifted(first, -1)
    both.splice(0, both.length, first, inWords(t, Array.from({ length: to - from }, (_, i) => from + i)))
  }
  // "Are we better than last month" compares it with as many days until now.
  if (both.length === 1) both.unshift(seen ?? before(t, both[0]!.days.length))
  const [a, b] = both
  if (!a || !b) return null
  return tooOld(t, a) ?? tooOld(t, b) ?? side(t, a, b)
}
/** Two times side by side. */
function side(t: Talk, a: Period, b: Period): Reply {
  const l = t.look
  const [x, y] = [a, b].map(p => totals(counted(l, p).days))
  const so = (p: Period) => (p.to > l.today ? ' so far' : '')
  const row = (p: Period, s: typeof x) => ({ text: upperFirst(p.dates), sub: `${whole(s!.sold)} of ${count(s!.rooms - s!.closed, 'night')} sold, ${percent(s!.full ?? 0)}${s!.perSold === null ? '' : `, ${l.money(s!.perSold)} on average`}` })
  return say(`${l.money(x!.room)} for rooms ${a.dates}${so(a)}, and ${l.money(y!.room)} ${b.dates}${so(b)}.`, { rows: [row(a, x), row(b, y)], ...inReports({ from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) }, 'Bookings', 'Bills') })
}
/** "Why was it so quiet": the numbers are here, the reasons are not. */
function whySo(t: Talk, f: Fit): Reply | null {
  onlyDesk(t)
  const p = asked(t, f, true, before(t, 7))
  const { from, to } = shifted(p, -1)
  const old = tooOld(t, { from, to: p.to })
  if (old) return old
  const r = side(t, p, inWords(t, Array.from({ length: to - from }, (_, i) => from + i)))
  return { ...r, say: `I know the numbers, but not the reasons. ${r.say}` }
}
/** Who brought the most in the last two months. Older stays are only in the reports. */
function bestGuests(t: Talk): Reply {
  onlyDesk(t)
  const l = t.look
  const all = new Map<string, { b: Booking; cents: number; stays: number; nights: number }>()
  for (const b of l.h.all('bookings')) {
    if ((b.status !== 'in' && b.status !== 'out') || b.from <= l.today - BACK) continue
    const was = all.get(b.guestId)
    all.set(b.guestId, { b: was && was.b.from > b.from ? was.b : b, cents: (was?.cents ?? 0) + l.bill(b).charged, stays: (was?.stays ?? 0) + 1, nights: (was?.nights ?? 0) + b.to - b.from })
  }
  const best = [...all.values()].sort((a, b) => b.cents - a.cents || b.nights - a.nights)
  const [first] = best
  const look = { show: { screen: 'reports' as const }, looked: ['Bookings', 'Bills'] }
  if (!first) return say('Nobody has stayed here in the last two months.', look)
  return say(`${l.name(first.b)} spent the most in the last two months: ${l.money(first.cents)} for ${count(first.nights, 'night')}.`, { ...rows(best.slice(0, 5), x => ({ text: l.name(x.b), sub: `${l.money(x.cents, true)}, ${count(x.stays, 'stay')}, ${count(x.nights, 'night')}`, booking: x.b.id })), ...look })
}
/** Where the bookings come from, by nights. Without a time, the last 30 nights. */
function sources(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = asked(t, f, false, before(t, 30))
  const old = tooOld(t, p)
  if (old) return old
  // Guests come from a state or a country. Bookings come from a website.
  if (f.said(t, 'where') && f.said(t, 'guests')) {
    const there = l.h.all('bookings').filter(b => (b.status === 'in' || b.status === 'out') && b.from < p.to && b.to > p.from)
    if (homesOf(l, there).known) return { ...homes(t, there, p.dates), ...inReports(p, 'Guests') }
  }
  const all = [...counted(l, p).sources].sort((a, b) => b.nights - a.nights)
  const look = inReports(p, 'Bookings')
  const one = f.get('SOURCE')
  if (one) {
    const own = all.find(s => s.key === one)
    const made = l.h.all('bookings').filter(b => b.source === one && b.from >= p.from && b.from < p.to && (b.status === 'in' || b.status === 'out')).length
    return say(own ? `${count(made, 'guest')} from ${one} arrived ${p.dates}. ${count(own.nights, 'night')} came from ${one}, ${l.money(own.cents, true)}.` : `No night came from ${one} ${p.dates}.`, look)
  }
  const [best] = all
  if (!best) return say(`No nights were sold ${p.dates}.`, look)
  return say(`Most come from ${best.key}, ${percent(best.nights / all.reduce((n, s) => n + s.nights, 0))} of the nights ${p.dates}.`, { ...rows(all, s => ({ text: s.key, sub: `${count(s.nights, 'night')}, ${l.money(s.cents, true)}` })), ...look })
}

// ---- prices
const inPrices = (p: { from: Day; to: Day }, ...looked: string[]) => ({ show: { screen: 'prices' as const, from: p.from, to: p.to }, looked })
/** What a night in this type costs, or several, and all of them together. */
function costs(l: Look, x: RoomType, p: Period): string {
  const each = p.days.map(d => l.price(x.id, d))
  const [low, high] = [Math.min(...each), Math.max(...each)]
  if (each.length === 1) return l.costs(x.id, p.days[0]!, p.days[0]! + 1, null)
  const plus = l.costs(x.id, p.days[0]!, p.days[0]! + 1, null).split(' ').slice(1).join(' ')
  const together = `${p.days.length === p.to - p.from && p.days.length < 32 ? `, ${l.money(l.cost(x.id, p.from, p.to))} together` : ''}${plus && `, ${plus}`}`
  return `${low === high ? l.money(low) : `${l.money(low)} to ${l.money(high)}`} a night${together}`
}
function price(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = nights(t, f)
  if (p.from < l.today) return say('Prices of past nights are on the bills of the guests.', { show: { screen: 'prices' } })
  const room = f.get('ROOM')
  const guests = f.get('PEOPLE') ?? 1
  const all = room ? [l.type(roomIn(t, room).typeId)] : kinds(t, f)
  const types = all.filter(x => x.sleeps >= guests)
  if (!types.length) return all.length < l.types.length ? say(`${all.map(x => `${x.name} sleeps ${x.sleeps}`).join('. ')}.`) : tooMany(l, guests)
  const look = inPrices(p, 'Prices')
  if (types.length > 1) return say(`Prices ${named(f, p)}.`, { ...rows(types, x => ({ text: x.name, sub: costs(l, x, p), draft: { ...EMPTY, type: x.id, from: p.from, to: p.to } })), ...look })
  const x = types[0]!
  const least = l.minStay(x.id, p.from)
  const usual = p.days.length === 1 && l.price(x.id, p.from) !== x.price
  return say(`${x.name} costs ${costs(l, x, p)} ${named(f, p)}.${least > 1 ? ` The shortest stay is ${least} nights.` : ''}${usual ? ` The normal price is ${l.money(x.price)}.` : ''}`, look)
}
/** "The usual price for New Year": what each type normally costs, and what it costs then. */
function usually(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = nights(t, f)
  const day = Math.max(p.from, l.today)
  const costs = (x: RoomType) => `${l.money(x.price, true)}${l.price(x.id, day) === x.price ? '' : `, and ${l.money(l.price(x.id, day), true)} ${p.words}`}`
  return say('These are the usual prices.', { ...rows(l.types, x => ({ text: x.name, sub: costs(x) })), ...inPrices(p, 'Prices') })
}
/** Which prices could be better, or why one price is as it is. */
function ideas(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const parts = f.all('NIGHTS')
  const p = nights(t, f)
  const types = kinds(t, f)
  if (types.length === 1 && p.days.length === 1 && parts.length) return onePrice(t, types[0]!, p)
  if (f.said(t, 'expensive', 'cheap') && p.days.length === 1 && parts.length) return allPrices(t, types, p)
  const days = nightList(parts, l.today).days
  const all = priceIdeas(t, days, types)
  const look = { show: { screen: 'prices' as const, ...(days.length && { from: days[0]!, to: days.at(-1)! + 1 }) }, looked: ['Prices', 'Bookings'] }
  if (!all.length) return say(`The prices look right to me${parts.length ? ' for those nights' : ''}. I raise a price when few rooms are left, and lower it when most are empty.`, look)
  // The nights that are nearly full matter most.
  const up = (c: (typeof all)[number]) => Number(c.cents > l.price(c.type, c.day))
  const best = [...all].sort((a, b) => up(b) - up(a) || a.day - b.day)
  return say(`${count(all.length, 'price')} could be better. A price goes up when few rooms are left, and down when most are empty.`, {
    ...rows(best, c => ({ text: `${l.type(c.type).name}, ${l.day(c.day)}`, sub: `${l.money(l.price(c.type, c.day), true)} to ${l.money(c.cents, true)}: ${c.why}` })),
    choose: [{ text: 'Use these prices', ask: 'apply the price ideas' }],
    ...look,
  })
}
/** "Why is King so expensive on Saturday?" */
function onePrice(t: Talk, x: RoomType, p: Period): Reply {
  const l = t.look
  const [now, left] = [l.price(x.id, p.from), Math.max(0, l.left(x.id, p.from))]
  const [idea] = priceIdeas(t, [p.from], [x])
  const usual = now === x.price ? ', its normal price' : `. The normal price is ${l.money(x.price, true)}`
  const free = left ? `${left} of ${l.rooms.filter(r => r.typeId === x.id).length} ${left === 1 ? 'is' : 'are'} still free` : 'It is sold out'
  return say(`${x.name} costs ${l.money(now, true)} ${p.words}${usual}. ${free}${idea ? `, so I would ask ${l.money(idea.cents, true)}` : ''}.`, {
    ...(idea && { choose: [{ text: `Set it to ${l.money(idea.cents, true)}`, ask: `set ${x.name} to ${l.money(idea.cents)} on ${l.day(p.from)}` }] }),
    ...inPrices(p, 'Prices', 'Bookings'),
  })
}
/** "Why is Friday so expensive?" Every type against its normal price, and what is still free. */
function allPrices(t: Talk, types: readonly RoomType[], p: Period): Reply {
  const l = t.look
  const [day, more] = [p.from, (x: RoomType) => Math.sign(l.price(x.id, p.from) - x.price)]
  const { sold, total, closed } = l.night(day)
  const words = [['more', 1], ['less', -1]].flatMap(([word, sign]) => {
    const n = types.filter(x => more(x) === sign).length
    return n ? [`${n} of ${count(types.length, 'room type')} ${n === 1 ? 'costs' : 'cost'} ${word} than normal ${p.words}.`] : []
  })
  return say(`${words.join(' ') || `Every room type has its normal price ${p.words}.`} ${sold} of ${count(total - closed, 'room')} are taken.`, {
    ...rows(types, x => ({ text: x.name, sub: `${l.money(l.price(x.id, day), true)}${more(x) ? `, normally ${l.money(x.price, true)}` : ''}, ${Math.max(0, l.left(x.id, day))} free` })),
    ...inPrices(p, 'Prices', 'Bookings'),
  })
}
function least(t: Talk, f: Fit): Reply {
  const l = t.look
  const p = nights(t, f)
  const some = kinds(t, f).filter(x => p.days.some(d => d >= l.today && l.minStay(x.id, d) > 1))
  const words = (x: RoomType) => list([...new Set(p.days.map(d => l.minStay(x.id, d)))].sort((a, b) => a - b).map(n => count(n, 'night')))
  return say(some.length ? `${some.map(x => `${x.name}: ${words(x)}`).join('. ')}.` : `One night is enough ${p.words}.`, inPrices(p, 'Prices'))
}

const FOR = '[for PEOPLE]'
/** "Next week", "January" or "yesterday" alone. "2 nights" and "until Sunday" are only half of something. */
const isPeriod = (t: Talk) => t.words.every(({ w }) => ['this', 'next', 'last', 'the', 'coming'].includes(w) || DATE_WORDS.includes(w) || /^\d{4}$/.test(w))
const ONE_BEFORE = '[(previous|one)] (day|night|week|weeks|month|months|year|nights|period|time) before [that|it]|previous (day|night|week|weeks|month|months|year|nights|period|time)'
const BUSY = '(busiest|fullest|quietest|emptiest|busy|quiet|empty|slowest|full)'
export const numberQuestions: Rule[] = [
  question(`
    [(what is|what are|what was|show|show me)] [our] (usual|normal|standard|regular) (price|prices|rate|rates) [(for|on|in|)] ${NIGHT}
  `, (f, t) => usually(t, f)),
  // ---- how full
  question(`
    how (full|busy|booked) (are we|is it|is hotel|will we be|will it be|do we look) ${NIGHT}
    how (full|busy|booked) (were we|was it|was hotel) ${PAST}
    how (full|busy|booked) (is|are) (NIGHTS|DAY|STAY)
    how (full|busy|booked) (was|were) (PASTDAY|PASTNIGHTS)
    [what is [our|the]] occupancy [(in|on|for|of)] ${NIGHT}
    [what was [our|the]] occupancy [(in|on|for|of)] ${PAST}
    how many (rooms|TYPE|nights) (are|have we) [already] (sold|booked) ${NIGHT}
    how many (rooms|TYPE|nights) (were|have we|did we|have been) [already] (sold|sell|booked) ${PAST}
    how (does|do) (NIGHTS|DAY|STAY) look
    what (does|do|will) (NIGHTS|DAY|STAY) look like
    how (is|are|does|do) (NIGHTS|DAY|STAY) (look|looking|shaping up)
    (is|are|will) (it|we|hotel) [be] [very] (busy|quiet|empty) ${NIGHT}
    is (NIGHTS|DAY|STAY) [a|very] (busy|quiet|empty) [day|night|weekend|week]
    how many (rooms|TYPE) are [already] (taken|occupied) (NIGHTS|DAY|STAY)
    how [is|are|does|do] TYPE (selling|doing|booked) ${NIGHT}
  `, (f, t) => full(t, f)),
  question('NIGHTS', (f, t) => (isPeriod(t) && nights(t, f).to > t.look.today ? full(t, f) : null)),
  question(`
    (which|what) (night|nights|day|days) (is|are) [the] [our] ${BUSY} ${NIGHT}
    (which|what) (night|nights|day|days) (was|were) [the] [our] ${BUSY} ${PAST}
    (which|what) (is|are) [the|our] ${BUSY} (night|nights|day|days) ${NIGHT}
    (which|what) (was|were) [the|our] ${BUSY} (night|nights|day|days) ${PAST}
    [show] [me] [the|our] (busiest|fullest|quietest|emptiest) (night|nights|day|days) (PASTDAY|PASTNIGHTS)
    [show] [me] [the|our] (busiest|fullest|quietest|emptiest) (night|nights|day|days) ${NIGHT}
    when (is|are) (it|we|hotel) [the] ${BUSY} ${NIGHT}
  `, (f, t) => full(t, f, asked(t, f, f.said(t, 'was', 'were'), f.said(t, 'was', 'were') ? before(t, 30) : next(t, 30)))),
  question(`
    is there [a|any] (night|day) when (we are|hotel is|everything is) [completely] (sold out|full|fully booked|booked out) ${NIGHT}
    are we (sold out|fully booked|full|booked out|completely full) ${NIGHT}
    (is|are) (hotel|everything|TYPE|we|it) [already] (sold out|fully booked|full|booked out) ${NIGHT}
    (is|are) (NIGHTS|DAY|STAY) [already|completely] (sold out|fully booked|full|booked out) [for TYPE]
    (when|which nights|on which nights|which days|what nights) (are we|is hotel|is TYPE|are) [already] (sold out|full|fully booked|booked out) ${NIGHT}
  `, (f, t) => soldOut(t, f)),

  // ---- money
  question(`
    how much [money] (do|will|are) we (earn|make|take|sell|earning|making) ${NIGHT}
    how much [money] (did|have) we (earn|earned|make|made|take|taken|sell|sold) ${PAST}
    [what (is|are) [our|the]] [total] (revenue|turnover|sales|income|earnings|takings|numbers|adr|revpar) [(in|on|for|of|from)] ${NIGHT}
    [what (was|were) [our|the]] [total] (revenue|turnover|sales|income|earnings|takings|numbers|adr|revpar) [(in|on|for|of|from)] ${PAST}
    (give me|get me) [our] (numbers|figures) [(in|on|for|of|from)] (PASTDAY|PASTNIGHTS)
    what (did|have|do) we (earn|earned|make|made|take|taken) ${PAST}
    what (will|do) we (earn|make|take) ${NIGHT}
    how (did|do) we do ${PAST}
    how (are|were) we doing NIGHTS
    how (was|were) (PASTDAY|PASTNIGHTS)
    how much [money|cash] (came in|was paid|did we receive|has come in|was received) ${PAST}
    how much (cash|card) [money] (did we take|have we taken|came in|did we get) ${PAST}
    how much (did|have|do) we (take|taken|get|receive|received) (in|by) (cash|card|bank|bank transfer) ${PAST}
    how much [money] (was paid|came in|has come in|was received|did we receive) (by|in) (card|cash|bank|bank transfer) ${PAST}
    how much (did we refund|was refunded) ${PAST}
    [what is [our|the]] average (price|rate|room rate|room price) ${NIGHT}
    [what was [our|the]] average (price|rate|room rate|room price) ${PAST}
  `, (f, t) => earned(t, f)),
  question('(PASTDAY|PASTNIGHTS)', (f, t) => (isPeriod(t) ? earned(t, f) : null)),
  question(`
    where (do|did) [most|most of] [the|our] (bookings|guests|reservations) come from ${PAST}
    where are [most|most of] [the|our] (bookings|guests|reservations) (from|coming from) ${PAST}
    (which|what) (source|website|site|channel|portal) (is|brings|sends|gives us) [the] (best|most|most guests|most bookings) ${PAST}
    how many (bookings|nights|guests) [come|came|did we get|do we get|have we got] (from|through|via) SOURCE ${PAST}
    how (much|many bookings|many guests|many nights) (does|did) SOURCE (bring|bring us|send|send us) ${PAST}
  `, (f, t) => sources(t, f)),
  question(`
    (what|which) (was|is) [the|our] (best|worst) (day|night) ${PAST}
    (when|which day|which night) did we (earn|make|sell) [the] most ${PAST}
  `, (f, t) => bestNight(t, f)),
  question(`
    why (is|was|are|were) (it|we|hotel|house|business|NIGHTS|PASTNIGHTS|PASTDAY) [so|this|that|too] (quiet|slow|empty|bad|weak|full|busy|good|strong) [(in|on|over|)] ${PAST}
    why (did|do) we (sell|earn|make) so (little|few|much) [rooms|money] ${PAST}
    why (do|did) so few (people|guests) come ${PAST}
  `, (f, t) => whySo(t, f)),
  question(`
    (who|which guest|which guests) (is|are) [our] (best|most valuable) (guest|guests|customer|customers)
    [show|show me|list] [our] (best|most valuable|top) (guests|customers)
    (who|which guest|which guests) (spent|spends|spend|paid|pays|brought|brings) [us] most [money]
    (who|which guest|which guests) (comes|come|came|stays|stay|stayed) (most|most often|here most|longest)
  `, (_, t) => bestGuests(t)),
  question(`
    compare (NIGHTS|DAY|PASTNIGHTS|PASTDAY) (with|to|and|against) (PASTNIGHTS|PASTDAY|NIGHTS|DAY)
    (is|was|are|were|how is|how are|how was) (NIGHTS|DAY|PASTNIGHTS|PASTDAY) [doing] (better than|worse than|compared to|compared with|against) (PASTNIGHTS|PASTDAY)
    (are|is|was) (we|it|this|that|hotel|business) [doing] [any] (better|worse|more|less) than (PASTNIGHTS|PASTDAY)
    compare [(it|this|that|these|them)] (with|to|and|against) (PASTNIGHTS|PASTDAY)
    compare [(it|this|that|these|them|NIGHTS|PASTNIGHTS)] (with|to|and|against) (${ONE_BEFORE})
    (are|is|was) (we|it|this|that|NIGHTS|PASTNIGHTS) [doing] [any] (better|worse|more|less) than (${ONE_BEFORE})
    (how|and how|what about|and|and what about) [(was|were|about)] (${ONE_BEFORE})
  `, (f, t) => compare(t, f)),
  question(`
    (which|what) (room type|type|type of room|kind of room|types|room types) [of room] (sells|sell|sold|is selling|earns|earned|makes|made|brings|brought|does|did) [in] [us] [the] (best|most|worst|least) [money] ${PAST}
    [(what|which) (is|was|are|were)] [our] (best selling|bestselling|most popular|least popular|most booked|worst selling) (room type|type|type of room|kind of room|room|rooms|room types) ${PAST}
    how much [money] (did|do|have) we (earn|earned|make|made|take|taken|get) (with|from|on|for) [our|all] TYPE [rooms|room] ${PAST}
    how much [money] (did|do|does|have|has) [our] TYPE [rooms|room] (earn|earned|make|made|bring|brought|bring in|brought in) ${PAST}
    [what (is|was)] [our] (revenue|income|sales|turnover|earnings) (of|from|by|with|for|per) [our|all] (TYPE|room type|type|type of room) ${PAST}
    how many nights [of|in|for|with] TYPE (did we sell|were sold|have we sold) ${PAST}
    how many TYPE nights (did we sell|were sold|have we sold) ${PAST}
    how (did|does|do) TYPE [rooms] (do|sell) ${PAST}
  `, (f, t) => byType(t, f)),
  question(`
    how long (do|did) [our|most] (guests|people|they) [usually|normally] stay [on average] ${PAST}
    [what (is|was)] [our] average (stay|length of stay|length of stays) ${PAST}
    how many nights (do|did) [our|most] (guests|people|they) [usually|normally] stay [on average] ${PAST}
  `, (f, t) => howLong(t, f)),
  question(`
    [what (is|was)] [our] [net|gross|total] (profit|profits|margin) [(in|on|for|of|from)] ${PAST}
    how much (profit|tax|taxes|vat) (do|did|have|will) we (make|made|owe|pay|collect|collected) ${PAST}
    how much (is|was) [our] (profit|tax|vat) ${PAST}
    [what (is|are)] [our] (tax|taxes|vat) [(in|on|for|of|from)] ${PAST}
  `, (f, t) => unknown(t, f)),
  question(`
    [(can|could) (you|i)] (export|download|save|print) [(this|these|all|our|my)] [NIGHTS|PASTNIGHTS|DAY|PASTDAY] (report|reports|numbers|figures|statistics|nights|table) [(for|of|from) (NIGHTS|PASTNIGHTS|DAY|PASTDAY)] [(as|to|in|into) (csv|excel|spreadsheet|file|sheet|csv file|excel file|excel sheet)]
    [(can|could) (you|i)] (export|download|print) (it|this|that|these|them|everything)
    [(can|could) (you|i)] (export|download|save) [(it|this|that|these|them|everything)] [NIGHTS|PASTNIGHTS|DAY|PASTDAY] (as|to|in|into) (csv|excel|spreadsheet|file|sheet|csv file|excel file|excel sheet)
    [(can|could) (you|i)] (make|give|send|create|get) [me] (csv|excel|spreadsheet|csv file|excel file|excel sheet) [(of|from|with|for)] [(this|these|our)] [report|numbers|nights|NIGHTS|PASTNIGHTS|DAY|PASTDAY]
  `, (f, t) => file(t, f)),
  question(`
    how much (cash|money) (is|do we have|should be) in [the|our] (drawer|till|cash box|register|cash register|safe)
    (is|does) [the] (drawer|till|cash box|register|cash register) (right|correct|balance|balanced)
  `, (_, t) => {
    onlyDesk(t)
    const r = report(t.look, t.look.today, t.look.today + 1).money.find(m => /cash/i.test(m.text))
    return say(`${r ? `${t.look.money(r.cents)} was paid in cash today.` : 'Nothing was paid in cash today.'} What was in it before is not kept here.`, { looked: ['Bills'] })
  }),

  // ---- prices
  question(`
    how much (is|are|does|do|would|will) [a|the|our|all] (TYPE|ROOM|room|rooms) [cost|be] ${FOR} ${NIGHT} ${FOR}
    how much (is|are|does|do|would|will) [a|the] (night|nights) (cost|in) (TYPE|ROOM) ${NIGHT}
    what (does|do|is|are|would|will) [a|the|our|all] [price of|prices of|rate for|price for] (TYPE|ROOM|room|rooms) [cost|be] ${FOR} ${NIGHT} ${FOR}
    (what|how much) (does|do|would|will) (DAY|STAY|NIGHTS) cost ${FOR}
    (quote|offer|price|cost) for [a] (TYPE|room) ${FOR} (DAY|STAY|NIGHTS) ${FOR}
    (what|show|show me|what are|what is) [the] [normal|usual|standard] (price|prices|rate|rates) [(of|for|in|on)] (TYPE|ROOM|rooms|) ${NIGHT}
    [normal|usual|standard] (price|prices|rate|rates) [(of|for)] (TYPE|ROOM) ${NIGHT}
    TYPE (price|prices|rate|rates) ${NIGHT}
    (price|prices|rate|rates) NIGHTS
    what do we (charge|ask|take) for (TYPE|ROOM|room) ${NIGHT}
    how much (was|were) [a|the] (TYPE|ROOM|room|rooms) ${PAST}
    [what (was|were)] [the|our] (price|prices|rate|rates) [(of|for) (TYPE|ROOM|rooms)] (PASTDAY|PASTNIGHTS)
  `, (f, t) => (f.get('TYPE') || f.get('ROOM') || f.get('DAY') || f.get('STAY') || f.get('NIGHTS') || f.said(t, 'price', 'prices', 'rate', 'rates', 'cost') ? price(t, f) : null)),
  question(`
    [(what|which) [are]] [(do you have|are there|show|show me|give me|any|have you got)] [any|your|the] price (ideas|suggestions|tips|recommendations) [for TYPE] [NIGHTS]
    why [should|do|would] [we|i|you] (raise|lower|change|increase|suggest|reduce) [the|this|that|these|those] (price|prices|it|them) [(of|for) TYPE] [NIGHTS]
    why did you suggest [the|this|that|these|those] (price|prices|it|them) [(of|for) TYPE] [NIGHTS]
    why (that|this|these|those|the) (price|prices|idea|ideas|suggestion|suggestions) [for TYPE] [NIGHTS]
    why is TYPE [so] (expensive|cheap|AMOUNT) [NIGHTS]
    why (is|are) NIGHTS [so] (expensive|cheap)
    why (should|does|do|would|must) (it|they|that|this|TYPE|NIGHTS|TYPE NIGHTS) cost (more|less) [NIGHTS]
    (which|what) (nights|days|prices|rooms|types) (should|could|can|must) (cost more|cost less|be higher|be lower|be cheaper|be more expensive|go up|go down|change)
    (which|what) (nights|days|prices|rooms|types) are too (cheap|expensive|low|high)
    where (can|should|could) (we|i) (raise|lower|change) [our] prices
    why AMOUNT [for TYPE] [NIGHTS]
    is TYPE [much] (too cheap|too expensive|too low|too high|priced right) [NIGHTS]
    (should|can|could) (we|i) (raise|lower|change|increase|reduce) [the|our] (price|prices) [(of|for) TYPE] [NIGHTS]
    (are|is) [the|our] (price|prices) (right|ok|okay|good|fine|too low|too high) [for TYPE] [NIGHTS]
    what (should|would) TYPE cost [NIGHTS]
    what should (we|i) (ask|charge|take) for TYPE [NIGHTS]
  `, (f, t) => ideas(t, f)),
  question(`
    (what|how long) is [the] (minimum|shortest) stay [(for|of) TYPE] ${NIGHT}
    is there [a|any] minimum stay [for TYPE] ${NIGHT}
    (how many nights|how long) (must|do) (guests|people|you) [have to] stay [at least] ${NIGHT}
    minimum stay [for TYPE] ${NIGHT}
  `, (f, t) => least(t, f)),
]
