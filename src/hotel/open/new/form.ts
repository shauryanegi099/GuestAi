// A booking while somebody takes it down on the phone. What was typed or chosen by hand counts first, then what the sentence says, then what the form began with, then what the hotel proposes. Pure.
import type { Found } from '@/ai/reader'
import type { Draft } from '@/ai/types'
import { fromIso, type Day, type Minutes } from '@/core/days'
import type { ArgsOf, Step } from '@/core/jobs'
import { datesError } from '@/core/jobs/guests'
import { isOpen, type Look } from '@/core/look'
import type { Cents } from '@/core/money'
import { emailHint, readCount, readEmail, readName, readPhone, readText } from '@/core/read'
import { run } from '@/core/run'
import { makeRoom, type Shuffle } from '@/core/shuffle'
import { HORIZON, SOURCES, type Actor, type Booking, type Guest, type Id, type Room, type RoomType } from '@/core/types'
import { waysFor } from '@/core/ways'
import { count, list, people as persons, sameName, searchKey } from '@/core/words'
import { span } from '../booking/lines'

/** What somebody has put in by hand. A sentence never writes over it. */
export interface Hand {
  from?: Day | null
  to?: Day | null
  /** As it stands in the field. */
  people?: string
  type?: Id
  /** null: the room is chosen later. */
  room?: Id | null
  /** Somebody who was here before. null: somebody new. */
  guest?: Id | null
  name?: string
  email?: string
  phone?: string
  source?: string
  eta?: Minutes | null
  note?: string
}
export interface Begun {
  /** The sentence, as it stands in its field. */
  said: string
  /** What was there when the form opened: the nights that were pressed in the calendar, a room, a guest, or what Guest AI had understood before. */
  start: Hand
  hand: Hand
  /** The conversation in which they asked for it. */
  thread: Id | null
}
export const NOTHING: Begun = { said: '', start: {}, hand: {}, thread: null }
/** Nothing of it would be missed. first: what the form began with is there again as soon as it opens. */
export const isEmpty = (b: Begun, first: Begun = NOTHING) =>
  !b.said.trim() && b.thread === first.thread && ![...Object.values(b.hand), ...(sameHand(b.start, first.start) ? [] : Object.values(b.start))].some(v => v !== undefined && v !== '')
const sameHand = (a: Hand, b: Hand) => [...new Set([...Object.keys(a), ...Object.keys(b)] as (keyof Hand)[])].every(k => a[k] === b[k])
/** Under this name an unfinished booking waits for whoever was called away. */
export const keyOf = (what: string) => (what === '1' ? 'new booking' : `new booking ${what}`)

/** what: "1" for an empty form, "b4795" for the guest of that booking once more, "r204" for that room, "t" and a conversation for whoever asks for a room in it, "n2027-01-08.2.204" for two nights in it from 8 January on. */
export function beginWith(l: Look, what: string): Begun {
  const [, first = '', many = '', number = ''] = /^n(\d{4}-\d\d-\d\d)\.(\d{1,3})\.(.+)$/.exec(what) ?? []
  const [day, place] = [first ? fromIso(first) : null, l.roomNumbered(number)]
  // An old address can speak of nights that are over by now.
  if (day !== null && day >= l.today && place && Number(many) > 0) return { ...NOTHING, start: { from: day, to: Math.min(day + Number(many), l.today + HORIZON), room: place.id } }
  const old = /^b\d+$/.test(what) ? l.bookingNumbered(what.slice(1)) : null
  if (old && !l.guest(old).forgotten) return { ...NOTHING, start: { guest: old.guestId, people: String(old.people) } }
  const asks = what.startsWith('t') ? l.h.get('threads', what.slice(1)) : undefined
  if (asks && !asks.forgotten) {
    const e = asks.enquiry
    // Nights that are over by now are asked for again.
    const start = { name: asks.guestId ? undefined : asks.name, guest: asks.guestId ?? undefined, source: SOURCES.find(s => s === asks.via), ...(e && { people: String(e.people) }), ...(e && e.from >= l.today && { from: e.from, to: e.to }) }
    return { ...NOTHING, start: Object.fromEntries(Object.entries(start).filter(([, v]) => v !== undefined)), thread: asks.id }
  }
  const room = what.startsWith('r') ? l.roomNumbered(what.slice(1)) : null
  // Whoever asks for this very room stands in front of the desk.
  return room ? { ...NOTHING, start: { room: room.id, source: 'Walk-in' } } : NOTHING
}
/** What Guest AI has understood in a sentence that was said somewhere else. */
export function fromDraft(d: Draft): Begun {
  const { from, to, people, type, room, guest, name, email, phone, note } = d
  return {
    ...NOTHING,
    start: {
      ...(from !== null && { from, to: to ?? from + 1 }),
      ...(people !== null && { people: String(people) }),
      ...(type !== null && { type }),
      ...(room !== null && { room }),
      ...(guest !== null && { guest }),
      ...(name && { name }),
      ...(email && { email }),
      ...(phone && { phone }),
      ...(note && { note }),
    },
  }
}

export interface TypeLine {
  type: RoomType
  /** So many are left for the whole stay. */
  left: number
  /** For the whole stay, with taxes. null: the days are not known yet. */
  cost: Cents | null
  /** Taxes or fees come on top of the price of a night. */
  plus: boolean
  /** What one of several nights costs. null: they do not all cost the same. */
  each: Cents | null
  /** Why it does not work: "None left", "Sleeps 2", "At least 2 nights". */
  why: string | null
  /** A room is free every night, but none for all of them. When these guests change theirs, one is. */
  shuffle: Shuffle | null
}
/** The parts of the form, in the order of the call. */
export type Where = 'dates' | 'people' | 'type' | 'name' | 'email' | 'phone' | 'note'

export interface Form {
  /** What cannot be in the sentence, such as 31 February. '': nothing, or the days were given by hand since then. */
  impossible: string
  /** What comes from somewhere else than the sentence, in a sentence. */
  besides: string
  from: Day | null
  to: Day | null
  /** As it stands in the field. */
  people: string
  types: TypeLine[]
  type: RoomType | null
  /** The room they get. null: none yet. */
  room: Room | null
  /** Rooms of this type that are free for the whole stay. */
  free: Room[]
  /** The room that was asked for is not free then. */
  taken: string
  later: boolean
  guest: Guest | null
  name: string
  email: string
  /** "dana@gmail.com" for "dana@gmial.com" */
  meant: string | null
  phone: string
  source: string
  eta: Minutes | null
  note: string
  cost: Cents | null
  /** What is missing or cannot be, the first thing first. */
  wrong: { where: Where; error: string }[]
  /** The stay as it is wanted, with or without a name. null: the days or the type are not known. */
  stay: Step<'newBooking'> | null
  /** Why this stay is not possible. */
  no: string
  /** The booking. null: something is still missing. */
  step: Step<'newBooking'> | null
  /** Who gets another room first, so that this one is free for the whole stay. */
  moves: Step[]
}

const MOST_PEOPLE = 99
const book = (args: ArgsOf<'newBooking'>): Step<'newBooking'> => ({ job: 'newBooking', args })
/** Stands for a name that is not there yet, while the hotel says whether the stay is possible. */
const SOMEBODY = 'Somebody'

export function formOf(l: Look, by: Actor, { said, start, hand, thread }: Begun, found: Found | null): Form {
  const d = said.trim() ? found?.draft : undefined
  const more = said.trim() ? found : null

  // ---- when
  // The sentence says no dates, so the reader has taken those of their message. Nights that were pressed in the calendar count more.
  const wanted = more?.thread && more.datesFromMessage ? (l.h.get('threads', more.thread)?.enquiry ?? null) : null
  const days = wanted && start.from ? null : d
  const from = hand.from !== undefined ? hand.from : (days?.from ?? more?.day ?? start.from ?? l.today)
  // Who moves the first day still wants as many nights.
  const long = more?.nights ?? (start.from && start.to ? start.to - start.from : null)
  const told = hand.to !== undefined ? hand.to : (days?.to ?? (from !== null && long ? from + long : null))
  const to = hand.to === null ? null : from === null ? told : told !== null && (told > from || hand.to !== undefined) ? told : from + 1
  const nights = from !== null && to !== null && to > from ? to - from : null

  // ---- how many, and in what
  const kinds = l.types.filter(t => l.rooms.some(r => r.typeId === t.id))
  const most = Math.max(1, ...kinds.map(t => t.sleeps))
  const kind = hand.type ?? d?.type
  const began = l.room(start.room ?? null)
  // The room with which it began, as long as nobody asks for another type.
  const here = began && (!kind || kind === began.typeId) ? began : undefined
  const wish = hand.room !== undefined ? l.room(hand.room) : hand.type === undefined && d?.room ? l.room(d.room) : here
  const asked = kinds.find(t => t.id === (hand.type ?? wish?.typeId ?? kind ?? start.type)) ?? null
  const people = hand.people ?? String(d?.people ?? start.people ?? Math.min(2, asked?.sleeps ?? most))
  const many = readCount(people, 1, MOST_PEOPLE, 'People')
  const n = many.ok ? many.value : null
  const types = kinds.map((type): TypeLine => {
    if (nights === null || from === null || to === null) return { type, left: 0, cost: null, plus: false, each: null, why: n !== null && n > type.sleeps ? `Sleeps ${type.sleeps}` : null, shuffle: null }
    const least = l.minStay(type.id, from)
    const small = n !== null && n > type.sleeps
    const free = l.canSell(type.id, from, to)
    const shuffle = free < 1 && !small && nights >= least ? makeRoom(l, type.id, from, to) : null
    const left = shuffle ? 1 : free
    const why = small ? `Sleeps ${type.sleeps}` : left < 1 ? 'None left' : nights < least ? `At least ${count(least, 'night')}` : null
    const prices = l.prices(type.id, from, to)
    return { type, left, ...(q => ({ cost: q.total, plus: q.onTop > 0 }))(l.quote(type.id, from, to, n ?? 1)), each: nights > 1 && prices.every(p => p === prices[0]) ? prices[0]! : null, why, shuffle }
  })
  const works = types.filter(t => !t.why)
  // Nobody has to change rooms as long as there is another type.
  const best = [...works].sort((a, b) => Number(!!a.shuffle) - Number(!!b.shuffle) || (a.cost ?? a.type.price) - (b.cost ?? b.type.price))[0]
  const type = asked ?? best?.type ?? null
  const line = types.find(t => t.type === type)

  // ---- which room
  const shuffle = line?.shuffle ?? null
  // Without a room of their own, nobody would keep this one free for them.
  const later = hand.room === null && !shuffle
  const free = shuffle ? [shuffle.room] : type && from !== null && to !== null && line && !line.why ? l.freeRooms(type.id, from, to).filter(r => l.spare(r, from, to)) : []
  const mine = wish && free.find(r => r.id === wish.id)
  const room = later || !type || from === null || to === null || !free.length ? null : (shuffle?.room ?? mine ?? l.pickRoom(type.id, from, to))
  const taken = wish && !mine && room && nights ? `${wish.number} is not free ${nights === 1 ? 'that night' : 'for all those nights'}.${shuffle ? '' : ` ${room.number} is.`}` : ''

  // ---- who
  // Whoever names somebody else does not mean the guest with whom it began.
  const they = d?.guest || d?.name ? d : start
  const known = hand.guest !== undefined ? hand.guest : (they.guest ?? null)
  const old = known ? l.h.get('guests', known) : undefined
  const name = hand.name ?? (old?.name || (they.name ?? ''))
  // Another name is another guest.
  const guest = old && !old.forgotten && sameName(old.name, name) ? old : null
  const email = hand.email ?? (guest?.email || d?.email || they.email || '')
  const phone = hand.phone ?? (guest?.phone || d?.phone || they.phone || '')
  const note = hand.note ?? (d?.note || start.note || '')
  const source = hand.source ?? (SOURCES as readonly string[]).find(s => s === more?.source) ?? start.source ?? 'Phone'
  const eta = hand.eta !== undefined ? hand.eta : (more?.eta ?? start.eta ?? null)

  // ---- what is missing, in the order of the call
  const wrong: Form['wrong'] = []
  const say = (where: Where, error: string) => void wrong.push({ where, error })
  const impossible = hand.from === undefined && hand.to === undefined ? (more?.wrong ?? '') : ''
  if (impossible) say('dates', impossible)
  if (from === null || to === null) say('dates', from === null ? 'When do they arrive?' : 'When do they leave?')
  const never = from !== null && to !== null ? datesError(l, from, to) : ''
  if (never) say('dates', never)
  if (!many.ok) say('people', people.trim() ? many.error : 'How many people are coming?')
  const chosen = type ?? kinds.find(t => t.sleeps === most)
  const args = { guest: guest?.id ?? null, type: chosen?.id ?? '', from: from ?? 0, to: to ?? 0, people: n ?? 0, room: room?.id ?? null, source, eta, thread: thread ?? more?.thread ?? null }
  const stay = chosen && nights && n !== null && !never ? book({ ...args, name: guest?.name ?? SOMEBODY, email: '', phone: '', note: '' }) : null
  const moves = shuffle?.steps ?? []
  const tried = stay && run(l.h, [...moves, stay], { now: l.now, by, seed: 'form', via: 'hand' })
  let no = tried && !tried.ok ? tried.error : ''
  // Nobody asked for a certain type, so it is not about one type.
  const past = from !== null && from < l.today
  if (no && !past && !asked && from !== null && n !== null && n <= most) {
    const short = types.filter(t => t.left > 0 && t.type.sleeps >= n).map(t => l.minStay(t.type.id, from))
    no = short.length ? `From ${l.day(from)}, a stay is at least ${count(Math.min(...short), 'night')}.` : `No room${n > 1 ? ` for ${persons(n)}` : ''} is free ${nights === 1 ? 'that night' : 'for all those nights'}.`
  }
  if (no) say(past ? 'dates' : 'type', no)
  else if (!chosen) say('type', 'This hotel has no rooms yet.')
  const [called, mail, call, words] = [readName(name, 'The name'), readEmail(email), readPhone(phone), note.trim() ? readText(note, 500, 'The note') : null]
  if (!called.ok) say('name', name.trim() ? called.error : 'Who is it for?')
  if (!mail.ok) say('email', mail.error)
  if (!call.ok) say('phone', call.error)
  if (words && !words.ok) say('note', words.error)
  return {
    impossible, from, to, people, types, type, room, free, taken, later, guest, name, email, phone, source, eta, note, wrong, stay, no, moves,
    meant: mail.ok && email.trim() ? emailHint(email) : null,
    besides: wanted && (from !== wanted.from || to !== wanted.to) ? `In their message they ask for ${span(l, wanted.from, wanted.to)}.` : (more?.from ?? ''),
    cost: line?.cost ?? null,
    step: stay && !wrong.length ? book({ ...args, name, email, phone, note }) : null,
  }
}

/** What the calendar shows of it before it is booked: whose room it would be, and who would get another one. */
export function planOf(f: Form): Step[] {
  if (!f.stay || f.no) return []
  const name = f.guest ? null : readName(f.name, 'The name')
  return [...f.moves, book({ ...f.stay.args, ...(name && { name: name.ok ? name.value : 'New booking' }) })]
}

/** Who gets another room for this booking: "Ann Lee has it from Sat 9 Jan and gets 106 instead." */
export function movedText(l: Look, f: Form): string {
  const shuffle = f.types.find(t => t.type === f.type)?.shuffle
  const all = shuffle?.moves.map(m => ({ b: l.booking(m.booking)!, room: l.room(m.room)! })) ?? []
  const [one] = all
  if (!one || f.from === null) return ''
  // Somebody may get this very room, for nights in which nobody else has it.
  const when = (b: Booking) => (b.to <= f.from! ? ' before that' : ' after that')
  if (all.length === 1) return `${l.person(one.b)} has it from ${l.day(one.b.from)} and gets ${one.room.number} instead.`
  return `${count(all.length, 'guest')} who are not here yet change rooms: ${list(all.map(m => `${l.name(m.b)} ${m.room.number}${m.room.id === shuffle!.room.id ? when(m.b) : ''}`))}.`
}

/** The closest thing that works, when the wish does not. */
export interface Idea {
  text: string
  /** What it changes in the form. */
  hand?: Hand
  /** More than one booking. It needs a name first, and is then done at once. null: there is no name yet. */
  steps?: Step[] | null
}
/** So far away somebody would still change their plans. */
const NEAR = 21
export function ideasFor(l: Look, by: Actor, f: Form): Idea[] {
  const { from, to, type, stay } = f
  if (!f.no || !stay || from === null || to === null) return []
  const nights = to - from
  const n = stay.args.people
  const ideas: Idea[] = []
  const fits = f.types.filter(t => t.type.sleeps >= n && (!type || t.type.id === type.id)).map(t => t.type)
  const works = (t: RoomType, a: Day, b: Day) => a >= l.today && b <= l.today + HORIZON && b - a >= l.minStay(t.id, a) && l.canSell(t.id, a, b) > 0
  const words = (t: RoomType, a: Day, b: Day) => `${t.name}, ${span(l, a, b)}, ${l.costs(t.id, a, b, n)}`
  for (const t of fits) {
    const least = l.minStay(t.id, from)
    if (nights < least && works(t, from, from + least))
      ideas.push({ text: `Add ${least - nights === 1 ? 'a night' : count(least - nights, 'night')}, ${l.money(l.quote(t.id, from, from + least, n).total - l.quote(t.id, from, to, n).total)}`, hand: { from, to: from + least, type: t.id } })
  }
  // The same stay on other days, as near as possible.
  const other = (way: 1 | -1) => {
    for (let by = 1; by <= NEAR; by++) {
      const a = from + by * way
      if (a < l.today) return null
      const t = fits.filter(t => works(t, a, a + nights)).sort((x, y) => l.cost(x.id, a, a + nights) - l.cost(y.id, a, a + nights))[0]
      if (t) return { by, idea: { text: words(t, a, a + nights), hand: { from: a, to: a + nights, type: t.id } } }
    }
    return null
  }
  if (!ideas.length) ideas.push(...[other(-1), other(1)].filter(x => x !== null).sort((x, y) => x.by - y.by).map(x => x.idea))
  // One change of rooms on the way, a shorter stay, or two rooms for more people than one room has beds for.
  for (const w of waysFor(l.h, stay, { now: l.now, by, via: 'hand' }, 5)) {
    const [first, ...rest] = w.steps
    if (!first || w.steps.some(s => s.job !== 'newBooking')) continue
    const a = first.args as Step<'newBooking'>['args']
    // Other types stand in the list above, with their price.
    if (!rest.length && a.type !== stay.args.type) continue
    if (ideas.some(i => i.hand?.from === a.from && i.hand.to === a.to && !rest.length)) continue
    ideas.push(rest.length ? { text: w.text, steps: named(f, w.steps) } : { text: w.text, hand: { from: a.from, to: a.to, type: a.type } })
  }
  return ideas.slice(0, 3)
}

/** The same bookings for whoever stands in the form. */
function named({ name, email, phone, note, wrong }: Form, steps: readonly Step[]): Step[] | null {
  if (wrong.some(w => w.where !== 'type')) return null
  return steps.map((s, i) => book({ ...(s.args as ArgsOf<'newBooking'>), name, ...(i === 0 && { email, phone, note }) }))
}

export interface Known {
  guest: Guest
  /** "was here Tue 6 to Thu 8 Oct" */
  text: string
}
/** Guests from before with this name, while it is typed. */
export function knownFor(l: Look, f: Form): Known[] {
  const words = searchKey(f.name).split(' ').filter(Boolean)
  if (f.guest || words.join('').length < 2) return []
  const fits = (name: string) => {
    const own = searchKey(name).split(' ')
    return words.every(w => own.some(o => o.startsWith(w)))
  }
  const all = new Map<Id, Guest>()
  for (const b of l.find(f.name, 24).bookings) {
    const g = l.guest(b)
    if (!g.forgotten && fits(g.name)) all.set(g.id, g)
  }
  return [...all.values()].slice(0, 3).map(guest => ({ guest, text: [lastStay(l, guest), guest.email || guest.phone].filter(Boolean).join(', ') }))
}
/** When a guest was here, is here or comes. */
export function lastStay(l: Look, g: Guest): string {
  const all = [...l.h.by('bookings', 'guest', g.id)].filter(b => isOpen(b) || b.status === 'out').sort((a, b) => a.from - b.from)
  const here = all.find(b => b.status === 'in')
  const room = here && l.roomOf(here)
  if (here) return `is here now${room ? `, in ${room.number}` : ''}`
  const next = all.find(b => b.status === 'booked')
  if (next) return `comes ${span(l, next.from, next.to)}`
  const last = all.at(-1)
  return last ? `was here ${span(l, last.from, last.to)}` : ''
}
