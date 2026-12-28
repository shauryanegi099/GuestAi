// Prepared work about rooms: what somebody saw in one, who cleans, doors that stay shut, and prices.
import { sayTime } from '@/core/days'
import { step } from '@/core/jobs'
import type { Notice, NoticeKind, Room } from '@/core/types'
import { count, list, upperFirst } from '@/core/words'
import type { Prepared } from '../types'
import { isLeft, neededBy, numbers, reported } from './about-rooms'
import { type Card, comes, inTouch, isDaytime, MOST, showStay } from './card'
import { cut, onDay, refusal, works } from './help'
import { hello } from './letters'
import { Lists, MOST_ROOMS } from './lists'
import { firstName } from './names'
import { priceIdeas } from './prices'
import { awayFromTrouble, Chain, type Desk } from './repairs'

const ROOMS: Prepared['screens'] = ['today', 'rooms', 'housekeeping']

// ---- what somebody saw in a room
type Seen = (t: Desk, n: Notice, r: Room) => Card | null
const SEEN: Record<NoticeKind, Seen> = { broken, inside: somebodyInside, empty: looksEmpty, other: anythingElse }
/** One card for each room, about the newest report. */
export function reports(t: Desk): Card[] {
  const l = t.look
  const newest = l.notices().filter((n, i, all) => all.findIndex(x => x.roomId === n.roomId) === i)
  return newest.flatMap(n => {
    const room = l.room(n.roomId)
    return room && !room.retired && !l.closedOn(room.id) ? (SEEN[n.kind](t, n, room) ?? []) : []
  }).slice(0, MOST)
}
const cardFor = (n: Notice) => ({ id: `report:${n.id}`, when: 'today' as const, screens: ROOMS, show: { rooms: [n.roomId] } })
const dealtWith = (n: Notice) => [step('noticeDone', { notice: n.id, done: true })]

function broken(t: Desk, n: Notice, r: Room): Card | null {
  const l = t.look
  const why = reported(l, n)
  const inside = l.guestIn(r.id)
  const lives = inside && inside.to > l.today ? inside : null
  const b = lives ?? neededBy(l, r)
  if (b) {
    const card = { ...cardFor(n), when: 'now' as const, title: lives ? `${l.person(b)} has a problem in ${r.number}` : `Something is broken in ${r.number}`, why: lives ? why : `${why} ${upperFirst(comes(l, b, l.person(b)))}.`, show: showStay(l, b) }
    const away = awayFromTrouble(t, b, cut(n.text, 80))
    if (!away) return { ...card, offer: `${why} No other room is ready for them.`, button: 'Open the booking' }
    const offer = `${away.room.number} is ${l.stateOf(away.room) === 'available' ? 'clean and free now' : 'free'}${away.room.typeId === b.typeId ? '' : `. It is a ${l.type(away.room.typeId).name}, at the price they booked`}.`
    return { ...card, why: `${card.why} ${offer}`, offer: `${why} ${offer}`, steps: away.steps }
  }
  const day = l.clock(n.at).day
  // It was closed because of this, and now it is open again.
  if (l.h.by('stays', 'room', r.id).some(s => s.bookingId === null && s.to > day && s.to <= l.today)) return { ...cardFor(n), title: `${r.number} is open again`, why: `${why} Is that repaired?`, offer: 'If it is repaired, the report can go.', steps: dealtWith(n) }
  const steps = [step('block', { room: r.id, from: l.today, to: l.today + 1, why: cut(n.text, 80) })]
  // When the last free room of its type would be missing for somebody, a person has to decide.
  const no = refusal(t, steps)
  const card = { ...cardFor(n), title: `Something is broken in ${r.number}` }
  if (no) return { ...card, why, offer: `I cannot close it. ${no}`, button: `Open ${r.number}` }
  const offer = 'Nobody needs the room today, so it can be closed until tomorrow.'
  return { ...card, why: `${why} ${offer}`, offer, steps }
}
function somebodyInside(t: Desk, n: Notice, r: Room): Card | null {
  const l = t.look
  // Whoever should have left has a card of their own.
  if (l.guestIn(r.id)) return null
  const next = neededBy(l, r)
  const card = { ...cardFor(n), when: 'now' as const, title: `Somebody is in ${r.number}`, why: `${n.by} saw them ${l.when(n.at)}, and nobody is checked in there.${next ? ` ${upperFirst(comes(l, next, l.person(next)))}.` : ''}` }
  const other = next && l.roomsFor(next).slice(0, 8).find(x => works(t, [step('moveGuest', { booking: next.id, room: x.id })]))
  if (!other) return { ...card, offer: 'Somebody should look who it is.', button: `Open room ${r.number}` }
  const offer = `${other.number} is ${l.stateOf(other) === 'available' ? 'clean and free now' : 'free'}.`
  return { ...card, why: `${card.why} ${offer}`, offer: `${card.title}. ${offer}`, steps: [step('moveGuest', { booking: next.id, room: other.id })], show: showStay(l, next) }
}
function looksEmpty(t: Desk, n: Notice, r: Room): Card | null {
  const l = t.look
  const b = l.guestIn(r.id)
  if (!b) return null
  const { due } = l.bill(b)
  const card = { ...cardFor(n), title: `${r.number} looks empty`, why: `${n.by} saw it ${l.when(n.at)}. ${l.person(b)} is checked in there until ${b.to === l.today ? 'today' : l.day(b.to)}${due > 0 ? ` and has ${l.money(due)} to pay` : ''}.` }
  if (due > 0) return { ...card, offer: `${l.money(due)} is still to pay.`, show: { booking: b.id, part: 'bill' }, button: 'Open the bill' }
  if (b.to > l.today) return { ...card, offer: `They are booked until ${l.day(b.to)}. If they have left, check them out there.`, show: showStay(l, b), button: 'Open the booking' }
  return { ...card, offer: 'Everything is paid, so they can be checked out.', steps: [step('checkOut', { booking: b.id })], show: showStay(l, b) }
}
function anythingElse(t: Desk, n: Notice, r: Room): Card {
  return { ...cardFor(n), title: `${n.by} wrote something about ${r.number}`, why: `"${cut(n.text, 200)}"`, offer: 'When it is dealt with, the report can go.', steps: dealtWith(n) }
}

// ---- cleaning
/** Rooms that are on nobody's list, shared so that all lists end at about the same time. */
export function withoutCleaner(t: Desk): Card[] {
  const l = t.look
  // A room that somebody leaves today goes on a list by itself when they are checked out.
  const rooms = l.withoutCleaner().filter(r => !isLeft(l, r))
  if (!rooms.length || !l.cleaners.length || !l.cleaningHours) return []
  const lists = new Lists(l, l.cleaners)
  for (const r of rooms.slice(0, MOST_ROOMS)) lists.give(r, lists.byEnd()[0]!.id)
  const { steps } = lists
  const offer = 'Whoever has the least to do gets the next one.'
  return [{ id: `cleaning:${l.today}`, when: 'today', screens: ['housekeeping', 'today', 'rooms'], title: `${count(rooms.length, 'room')} to clean ${rooms.length === 1 ? 'has' : 'have'} no cleaner`, why: `${numbers(rooms)}. ${offer}`, offer, steps, show: { rooms: rooms.map(r => r.id) } }]
}
/** More rooms than somebody can clean today, while a colleague is done earlier. */
export function tooMuchForOne(t: Desk): Card[] {
  const l = t.look
  const over = l.cleaningHours && l.cleaners.length > 1 ? l.cleaners.flatMap(s => l.plan(s.id).filter(j => j.over && j.room.clean === 'dirty')) : []
  if (!over.length) return []
  const lists = new Lists(l, l.cleaners)
  lists.relieve()
  const { steps } = lists
  const chain = new Chain(t)
  if (!steps.length || chain.add(...steps)) return []
  const names = (rooms: readonly Room[]) => [...new Set(rooms.map(r => l.cleanerOf(r)!.name))]
  const moved = steps.flatMap(s => (s.job === 'cleaner' ? [l.room(s.args.room)!] : []))
  const help = [...new Set(moved.map(r => chain.look.cleanerOf(chain.look.room(r.id)!)!.name))]
  const [busy, left] = [names(over.map(j => j.room)), lists.over().length]
  const whose = busy.length > 2 ? 'Some lists are too long' : `${list(busy)} ${busy.length === 1 ? 'has' : 'have'} too much`
  const offer = `If ${help.length > 2 ? 'the others' : list(help)} ${help.length === 1 ? 'takes' : 'take'} ${moved.length > 4 ? count(moved.length, 'room') : numbers(moved)}, ${left ? `only ${left} ${left === 1 ? 'is' : 'are'} left` : `everything is done by ${sayTime(Math.max(...l.cleaners.map(s => lists.end(s.id))))}`}.`
  return [{ id: `long:${l.today}`, when: 'today', screens: ['housekeeping', 'today', 'rooms'], title: `${count(over.length, 'room')} will not be done today`, why: `${whose} for today. ${offer}`, offer, steps, show: { rooms: moved.map(r => r.id) } }]
}

/** Doors that nobody has opened for two days, because the guest does not want to be disturbed. */
export function shutDoors(t: Desk): Card[] {
  const l = t.look
  return l.quiet().flatMap((r): Card[] => {
    const b = l.guestIn(r.id)
    if (!b || !isDaytime(l) || inTouch(l, b)) return []
    const since = l.day(r.dndSince!)
    const steps = [step('message', { booking: b.id, text: hello(firstName(l.name(b)), `You asked us not to disturb you, so nobody has been in your room since ${since}. Is everything all right?`) })]
    const card = { id: `quiet:${r.id}:${r.dndSince}`, when: 'today' as const, screens: ROOMS, title: `Nobody has been in ${r.number} since ${since}`, show: showStay(l, b) }
    const write = works(t, steps)
    const offer = `${write ? 'A short message asks' : 'Somebody should ask'} if everything is all right.`
    return [{ ...card, why: `${l.person(b)} does not want to be disturbed. ${offer}`, offer, ...(write ? { steps } : { button: 'Open the booking' }) }]
  }).slice(0, 2)
}

// ---- prices
/** Nights on which few rooms of a type are left and the price is still the normal one. One type at a time. Lower prices are never pushed, only given when somebody asks. */
export function betterPrices(t: Desk): Card[] {
  const l = t.look
  const all = priceIdeas(t, Array.from({ length: 21 }, (_, i) => l.today + i)).filter(c => c.cents > l.price(c.type, c.day))
  const [first] = all
  if (!first) return []
  const ideas = all.filter(c => c.type === first.type)
  const more = ideas.length - 1
  const others = more ? `${more === 1 ? 'one more night gets' : `${more} more nights get`} a higher price` : ''
  return [{
    id: `prices:${first.type}:${l.today}`, when: 'soon', screens: ['prices', 'today'], title: `${l.type(first.type).name} could cost more on ${count(ideas.length, 'night')}`,
    why: `${upperFirst(first.why)} ${onDay(t, first.day)}.${more ? ` ${more === 1 ? 'Another night is' : `${more} more nights are`} nearly full too.` : ''}`,
    offer: `${upperFirst(onDay(t, first.day))} it would cost ${l.money(first.cents)} instead of ${l.money(l.price(first.type, first.day))}${others && `, and ${others}`}.`,
    steps: [step('setPrice', { cells: ideas.map(({ type, day, cents }) => ({ type, day, cents })) })], show: { from: first.day, to: ideas.at(-1)!.day + 1 }, button: more ? `Raise the ${ideas.length} prices` : 'Raise the price',
  }]
}
