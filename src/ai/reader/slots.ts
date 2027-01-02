// What the CAPITALS in a shape can catch: a guest, a room, a day, an amount. Each catcher gives every way to read the words from one place on, the longest first.
import { readEmail, readPhone } from '@/core/read'
import type { Booking, Guest, Room } from '@/core/types'
import { homeFrom, placeCalled } from '@/core/places'
import { SOURCES } from '@/core/types'
import { amountAt, childrenAt, peopleAt, percentAt, type Amount, type Share } from './amounts'
import { familyAt, firstName, guestsAt, isRoomWord, roomAt, staffAt, threadsAt, TITLES, typesAt, type Hit } from './names'
import type { Colleague, Kind, Place, Talk, Who, Writer } from './talk'
import { dayAt, lengthAt, nightsAt, spansAt, timeAt, DATE_WORDS, type At, type Clock, type Nights, type OneDay, type Span } from './when'
import { fold, numberAt, VOCABULARY } from './words'

/** One of the FACTS of the core, such as "breakfast". */
type FactName = string

export interface Slots {
  /** One guest, or one booking. */
  GUEST: Who
  GUESTS: Who[]
  /** "Elena's", "her" */
  OWNER: Who
  /** Somebody who wrote: a guest, or a person who only asked. */
  WRITER: Writer
  /** "Elena to 210 and Nora to 211" */
  MOVES: [Who, Place][]
  ROOM: Place
  ROOMS: Place[]
  /** Numbers that no room here has yet. */
  NEWROOMS: string[]
  /** "floor 2", "the second floor", "the top floor" */
  FLOOR: number
  TYPE: Kind
  TYPES: Kind[]
  STAFF: Colleague
  /** "Joel's", "my" */
  CREW: Colleague
  DAY: OneDay
  /** A day in the past. */
  PASTDAY: OneDay
  /** Nights in a row. */
  STAY: Span
  /** Nights that may have gaps, for prices. */
  NIGHTS: Nights
  PASTNIGHTS: Nights
  /** "3 nights" */
  LENGTH: number
  TIME: Clock
  /** "$24", "24 dollars" */
  MONEY: Amount
  /** Also a plain "24". */
  AMOUNT: Amount
  PERCENT: Share
  /** "4 people" */
  PEOPLE: number
  CHILDREN: number
  NUMBER: number
  EMAIL: string
  PHONE: string
  FACT: FactName
  SOURCE: string
  /** A state or a country, as in core/places.ts. */
  HOME: string
  /** A new name. */
  NAME: string
  /** Any words, exactly as they were typed. */
  TEXT: string
}
type Catcher<T> = (t: Talk, i: number, end: number) => readonly Hit<T>[]

// Everyday words. A single one of them is not taken for a name, unless it is written like one.
const COMMON = new Set(
  `i you he she it we they me him her us them my your his its our their mine yours this that these those who whom whose which what when where why how
  and or but not no nor yes if then else than as at by for from in into of off on onto out over to up with without about after again all almost always am an any anybody anyone anything are around away back be because been before being below better between both came can come could did do does done down during each early either enough even ever every everybody everyone everything except far few first found get gets getting give given go goes going gone good got had has have having here himself herself hers just keep know last late later least left less let like little long look made make many may maybe might more most much must near need needs never new next nobody none nothing now often old once one only other others own part perhaps put quite rather really said same say says see seen send set shall should show since so some somebody someone something soon still such sure take taken tell ten the there though through till together too took toward twice under until upon use used very wait want wants was way well went were whatever while will would yet
  room rooms guest guests booking bookings bed beds floor hotel house desk key keys bill bills price prices rate rates night nights day days week weeks month months year today tomorrow tonight morning afternoon evening noon midnight time times o'clock clock phone number email message messages note notes money dollar cash card bank payment refund discount breakfast lunch dinner minibar water towel towels pillow bag bags luggage parking car taxi wifi password door window shower toilet bathroom heating light lights air ac tv pool bar restaurant kitchen garden stairs lift elevator
  manager plumber electrician police doctor driver cleaner housekeeper staff colleague team boss owner everybody lady man woman gentleman couple family people person child children kid kids friend wife husband son daughter mother father parents brother sister baby dog cat pet
  open close closed clean cleaned cleaning dirty ready busy free full empty broken wrong right fine great nice bad big small quiet loud cold warm hot high low higher lower cheaper bigger smaller another different second third zero two three four five six seven eight nine ten eleven twelve fifteen twenty thirty
  speak talk understand mean think believe play sing eat drink sleep work live like likes love loves hate hates prefer prefers snore snores smoke smokes
  arrive arrives arriving arrived arrival arrivals leave leaves leaving departure departures stay stays staying check checked checking pay pays paid paying owe owes cancel cancels book books booked booking move moves moved change changes changed add adds ask asks call calls called help thanks thank please hello hi hey ok okay
  fewer fewest best worst fastest quickest slowest busiest quieter busier earlier export print download regular loyal nearest closest`.split(/\s+/),
)
/** What somebody wants or says about themselves when they book. */
const WISHES = new Set('balcony terrace view views bath bathtub tub jacuzzi sauna gym spa pool fridge microwave fireplace crib cot highchair quiet smoking accessible wheelchair twin double single triple suite studio deluxe superior standard penthouse apartment connecting adjoining upgrade late early vegan vegetarian allergy allergic pregnant honeymoon anniversary birthday wedding'.split(' '))
export const isWish = (word: string) => WISHES.has(word)
const isWord = (w: string) => VOCABULARY.has(w) || COMMON.has(w) || WISHES.has(w) || DATE_WORDS.includes(w)
/** "May" in the middle of a sentence is a name, "may" is not. */
const writtenAsName = (t: Talk, i: number) => i > 0 && /^\p{Lu}\p{Ll}/u.test(t.words[i]!.raw)

const cached = <T>(name: string, f: Catcher<T>): Catcher<T> => (t, i, end) => {
  if (i >= end) return []
  const key = `${name} ${i} ${end}`
  let v = t.known.get(key) as readonly Hit<T>[] | undefined
  if (!v) t.known.set(key, (v = f(t, i, end)))
  return v
}
const one = <T>(h: Hit<T> | null): readonly Hit<T>[] => (h ? [h] : [])
const w = (t: Talk, i: number, end: number) => (i >= 0 && i < end ? t.words[i]!.w : '')

// ---- people
const SOMEBODY = ['guest', 'guests', 'lady', 'ladies', 'man', 'woman', 'gentleman', 'gentlemen', 'couple', 'family', 'people', 'person', 'party', 'visitor', 'visitors', 'guy', 'client', 'customer']
const BOOKING = ['booking', 'reservation', 'ref', 'reference', 'stay']
const HER = ['she', 'he', 'they', 'her', 'him', 'them']
const TELLS = new Set('tell ask text message email write inform remind note remember'.split(' '))
const bookingsOf = (t: Talk, list: readonly Guest[]) => list.flatMap(g => t.look.h.by('bookings', 'guest', g.id))
/** Whoever a room stands for: the guest in it, and the one who gets it today. */
function guestsOfRoom(t: Talk, roomId: string): Booking[] {
  const l = t.look
  const inside = l.guestIn(roomId)
  const next = l.booking(l.stayOn(roomId, l.today)?.bookingId)
  return [inside, next].filter((b, n, all): b is Booking => !!b && b.status !== 'out' && all.findIndex(x => x?.id === b.id) === n)
}
/** Whoever has this room next. */
const comesInto = (t: Talk, roomId: string): Booking[] => t.look.ahead(roomId).flatMap(s => t.look.booking(s.bookingId) ?? []).filter(b => b.status === 'booked').slice(0, 1)
/** Whom "her" means: the guest that was talked about last, whoever has the room that was, or the one who wrote. */
function her(t: Talk): Pick<Who, 'kind' | 'bookings' | 'full' | 'maybe'> {
  const l = t.look
  const [b, room, thread] = [l.booking(t.context.booking), l.room(t.context.room), l.h.get('threads', t.context.thread)]
  const inRoom = room ? guestsOfRoom(t, room.id) : []
  const wrote = thread?.guestId ? l.h.by('bookings', 'guest', thread.guestId) : []
  // Another room was talked about since then, or the room has two guests today. So somebody says yes first.
  const maybe = b ? inRoom.length > 0 && !!l.roomOf(b) && !inRoom.some(x => x.id === b.id) : inRoom.length > 1
  return { kind: 'pronoun', bookings: b ? [b] : room ? inRoom : wrote, full: true, ...(maybe && { maybe }) }
}

type Named = Who & { of: boolean }
/** A first name and a last name of this hotel in a row. */
const isMixed = (t: Talk, i: number) => {
  const called = (k: number, part: (name: string) => string) => guestsAt(t.look, t.words, k, k + 1).some(h => h.value.some(g => fold(part(g.name)) === t.words[k]!.w))
  return !t.words[i]!.after && !t.words[i]!.of && called(i, firstName) && (!isWord(w(t, i + 1, t.words.length)) || writtenAsName(t, i + 1)) && called(i + 1, name => name.trim().split(/\s+/).at(-1)!)
}
const person = cached<Named>('person', (t, i, end) => {
  const out: Hit<Named>[] = []
  const add = (to: number, who: Omit<Named, 'said' | 'from' | 'to' | 'of'>, of = t.words[to - 1]!.of) => out.push({ to, value: { said: t.raw(i, to), from: i, to, of, ...who } })
  const here = w(t, i, end)
  const the = ['the', 'this', 'that', 'my', 'our'].includes(here) ? i + 1 : i
  // "booking 4269"
  const label = BOOKING.includes(w(t, the, end)) ? the + 1 : the
  const mark = SIGNS.includes(w(t, label, end)) ? label + 1 : label
  if (mark > the) {
    const ref = /^\d{1,9}$/.test(w(t, mark, end)) ? Number(w(t, mark, end)) : null
    const b = ref === null ? null : t.look.bookingNumbered(ref)
    if (b) add(mark + 1, { kind: 'booking', bookings: [b], full: true })
    else if (ref !== null && label > the && t.names === 'strangers') add(mark + 1, { kind: 'nobody', bookings: [], full: true })
  }
  // "the booking of Elena"
  const whose = label > the && ['of', 'for'].includes(w(t, label, end)) ? label + 1 : 0
  // "the guest in 109", "the next guest for 109", "109"
  const next = ['next', 'new'].includes(w(t, the, end)) && SOMEBODY.includes(w(t, the + 1, end))
  const some = next ? the + 2 : SOMEBODY.includes(w(t, the, end)) ? the + 1 : the
  const later = next || w(t, some, end) === 'for'
  const link = whose || (some > the && ['in', 'from', 'of', 'at', 'staying', 'for'].includes(w(t, some, end)) ? (w(t, some, end) === 'staying' ? some + 2 : some + 1) : some)
  const door = roomNumber(t, link, end)
  if (door && some > the && !whose && later) add(door.to, { kind: 'room', bookings: comesInto(t, door.value.id), full: true, room: door.value })
  else if (door && (some === the && !whose ? the === i : true)) add(door.to, { kind: 'room', bookings: guestsOfRoom(t, door.value.id), full: true, room: door.value, ...(some > the && !whose && { inside: true }), ...(saysNo(t, link) && { maybe: true }) })
  // "her", "the guest", "this booking"
  // "Tell she can stay": here it only begins what should be told.
  if (HER.includes(here) && !(['she', 'he', 'they'].includes(here) && TELLS.has(w(t, i - 1, end)))) add(i + 1, her(t))
  else if (the > i && (some > the || label > the) && w(t, label, end) !== 'of') add(the + 1, her(t))
  else if (here === 'it' && (t.context.booking || t.implied === 'nobody')) add(i + 1, her(t))
  // "Elena", "Elena Ruiz", "the Ruiz family", "Elena in 109"
  if (t.by.role !== 'cleaner') {
    const start = whose || (TITLES.includes(here) ? i + 1 : the > i && here === 'the' ? the : i)
    const all = here === 'the' && the < end ? familyAt(t.look, t.words[the]!) : []
    if (all.length) add(the + 1, { kind: 'name', bookings: bookingsOf(t, all), full: false })
    for (const h of guestsAt(t.look, t.words, start, end)) {
      const maybe = h.to - start === 1 && isWord(t.words[start]!.w) && !writtenAsName(t, start)
      if (maybe && t.names === 'strict') continue
      const family = !whose && start > i && here === 'the'
      if (family && !['family', 'couple', 'booking', 'party'].includes(w(t, h.to, end))) continue
      const to = family ? h.to + 1 : h.to
      const bookings = bookingsOf(t, h.value)
      const full = h.to - start > 1 || h.value.every(g => !/\s/.test(g.name.trim()))
      add(to, { kind: 'name', bookings, full, maybe }, h.of)
      const at = !h.of && ['in', 'from', 'of'].includes(w(t, to, end)) ? roomNumber(t, to + 1, end) : null
      const there = at && bookings.filter(b => t.look.roomOf(b)?.id === at.value.id)
      if (there?.length) add(at!.to, { kind: 'name', bookings: there, full: true, maybe })
    }
  }
  // "Dalia Brandt": there is a Dalia, and there are Brandts, but nobody is called both. So it is not about Dalia.
  if (t.by.role !== 'cleaner' && i + 1 < end && !out.some(h => h.to > i + 1) && isMixed(t, i)) {
    out.length = 0
    if (t.names === 'strangers') add(i + 2, { kind: 'nobody', bookings: [], full: true })
  } else if (t.names === 'strangers' && !out.length && !['a', 'an', 'some', 'any', 'no', 'every', 'another'].includes(w(t, i - 1, end)) && t.words[i - 1]?.after !== ':') {
    // Somebody nobody here knows, at most three words. "Note: vegan" is about nobody.
    let to = i
    while (to < end && to < i + 3 && /^\p{L}[\p{L}.]*$/u.test(t.words[to]!.w) && !isWord(t.words[to]!.w)) {
      to++
      add(to, { kind: 'nobody', bookings: [], full: true })
      if (t.words[to - 1]!.after || t.words[to - 1]!.of) break
    }
    out.reverse()
    // "hola elena": what comes before a first name of this hotel is no part of the name.
    if (out[0] && Array.from({ length: out[0].to - i - 1 }, (_, n) => i + 1 + n).some(k => guestsAt(t.look, t.words, k, k + 1).some(h => h.value.some(g => fold(firstName(g.name)) === t.words[k]!.w)))) return []
  }
  return out
})
const guest: Catcher<Who> = cached('guest', (t, i, end) => person(t, i, end).filter(h => !h.value.of))
const owner: Catcher<Who> = cached('owner', (t, i, end) => {
  if (['her', 'his', 'their'].includes(w(t, i, end))) return [{ to: i + 1, value: { ...her(t), said: w(t, i, end), from: i, to: i + 1, of: true } }]
  return person(t, i, end).filter(h => h.value.of)
})

/** "a, b and c": every beginning of the list, the longest first. `close`: the next one may follow without a comma. */
function several<T>(each: Catcher<T>, close: (t: Talk, i: number, end: number) => boolean = () => false): Catcher<T[]> {
  return (t, i, end) => {
    const out: Hit<T[]>[] = []
    const start = ['both', 'all'].includes(w(t, i, end)) ? i + 1 : i
    const grow = (from: number, so: T[]) => {
      t.count()
      for (const h of each(t, from, end)) {
        const all = [...so, h.value]
        if (start === i || all.length > 1) out.push({ to: h.to, value: all })
        const next = ['and', '&', 'plus'].includes(w(t, h.to, end)) ? h.to + 1 : t.words[h.to - 1]!.after === ',' || close(t, h.to, end) ? h.to : -1
        if (next > 0 && next < end && all.length < 60) grow(next, all)
        // The longest name is the right one. Shorter ones only matter when nothing follows.
        if (next > 0) break
      }
    }
    grow(start, [])
    return out.sort((a, b) => b.to - a.to)
  }
}
// In "tell Elena, she can stay" there is one guest.
const guests: Catcher<Who[]> = cached('guests', (t, i, end) => several(guest)(t, i, end).filter(h => h.value.length < 2 || !h.value.some(g => g.kind === 'pronoun')))

// ---- rooms
const SIGNS = ['number', 'no', 'nr', '#']
const DOOR = ['room', 'rooms', 'rm', 'suite', 'apartment', 'cabin', 'villa', ...SIGNS]
/** "Close 104, no 105": here "no" is not short for "number", it takes back what was said. */
export const takesBack = (t: Talk, i: number) => t.words[i]?.w === 'no' && i > 0 && (!!t.words[i - 1]!.after || ['and', 'or', '&'].includes(t.words[i - 1]!.w))
/** "Close no 105" can also be a change of mind. "No. 105" and "room no 105" are numbers. */
const saysNo = (t: Talk, i: number) => t.words[i]?.w === 'no' && !t.words[i]!.after && !DOOR.includes(t.words[i - 1]?.w ?? '')
function roomNumber(t: Talk, i: number, end: number): Hit<Room> | null {
  if (i >= end) return null
  const door = DOOR.includes(w(t, i, end)) && !takesBack(t, i)
  // "Room no. 105"
  return roomAt(t.look, t.words, i, end) ?? (door ? roomAt(t.look, t.words, i + 1, end) ?? (SIGNS.includes(w(t, i + 1, end)) ? roomAt(t.look, t.words, i + 2, end) : null) : null)
}
/** The rooms that are named somewhere between these words. */
export const roomsNamed = (t: Talk, from: number, to: number) => [...new Set(Array.from({ length: to - from }, (_, i) => roomAt(t.look, t.words, from + i, to)?.value).filter(r => !!r))]
/** "Her old room": where somebody slept before the last move. */
export function roomBefore(t: Talk, b: Booking | null | undefined): Room | null {
  const l = t.look
  const now = b && l.stayNow(b)
  const before = now ? l.stays(b).findLast(s => s.to <= now.from && s.roomId !== now.roomId) : null
  return before ? l.room(before.roomId) : null
}
const room: Catcher<Place> = cached('room', (t, i, end) => {
  const out: Hit<Place>[] = []
  const add = (to: number, place: Partial<Place>) => out.push({ to, value: { room: null, said: t.raw(i, to), from: i, to, ...place } })
  const number = roomNumber(t, i, end)
  if (number) add(number.to, { room: number.value, ...(saysNo(t, i) && { maybe: true }) })
  // "Elena's room", "the room of Elena"
  for (const o of owner(t, i, end)) if (w(t, o.to, end) === 'room') add(o.to + 1, { of: o.value })
  const the = ['the', 'this', 'that'].includes(w(t, i, end)) ? i + 1 : i
  if (w(t, the, end) === 'room' && ['of', 'from'].includes(w(t, the + 1, end))) for (const g of guest(t, the + 2, end)) add(g.to, { of: g.value })
  const it = w(t, i, end) === 'it' ? i + 1 : the > i && ['room', 'one'].includes(w(t, the, end)) ? the + 1 : 0
  if (it) add(it, { room: t.look.room(t.context.room) })
  if (['the', 'her', 'his', 'their'].includes(w(t, i, end)) && w(t, i + 1, end) === 'old' && w(t, i + 2, end) === 'room') add(i + 3, { room: roomBefore(t, t.look.booking(t.context.booking)) })
  if (t.names === 'strangers' && !out.length) {
    const said = DOOR.includes(w(t, i, end)) && !takesBack(t, i) ? i + 1 : i
    if (/^[a-z]{0,2}\d{1,5}[a-z]?$/.test(w(t, said, end))) add(said + 1, { missing: true })
  }
  return out.sort((a, b) => b.to - a.to)
})
const rooms: Catcher<Place[]> = cached('rooms', (t, i, end) => {
  const start = ['rooms', 'both', 'all'].includes(w(t, i, end)) ? i + 1 : i
  // "105 109 and 110". In "open 122, it is clean" the "it" is no second room.
  const out = several(room, (t, k, end) => !!roomNumber(t, k, end) && /\d/.test(w(t, k, end)))(t, start, end)
    .filter(h => h.value.length < 2 || !h.value.some(p => p.said.toLowerCase() === 'it'))
  // "101 to 105": the rooms between them on that floor
  const first = roomNumber(t, start, end)
  const link = first && (t.words[first.to - 1]!.after === '-' ? first.to : ['to', 'through', 'thru'].includes(w(t, first.to, end)) ? first.to + 1 : 0)
  const last = link ? roomNumber(t, link, end) : null
  if (!first || !last || first.value.floor !== last.value.floor) return out
  const all = t.look.rooms
  const [a, b] = [all.indexOf(first.value), all.indexOf(last.value)]
  return a < b && b - a < 40 ? [{ to: last.to, value: all.slice(a, b + 1).map(r => ({ room: r, said: r.number, from: start, to: last.to })) }, ...out] : out
})
/** "130", "12b", "S-2", "Villa 4": a number for a room that is still to come. */
const newRoom: Catcher<string> = (t, i, end) => {
  const start = ['room', 'rooms', 'number'].includes(w(t, i, end)) ? i + 1 : i
  if (start >= end || roomNumber(t, start, end)) return []
  if (/^[a-z]{0,3}\d{1,5}[a-z]{0,2}$/.test(w(t, start, end))) return [{ to: start + 1, value: t.words[start]!.raw }]
  const mark = /^\d{1,5}[a-z]?$/.test(w(t, start + 1, end)) ? t.text.slice(t.words[start]!.to, t.words[start + 1]!.from) : ''
  const two = (mark === '-' && /^[a-z]{1,3}$/.test(w(t, start, end))) || (mark === ' ' && isRoomWord(t.look, w(t, start, end)))
  return two ? [{ to: start + 2, value: t.raw(start, start + 2) }] : []
}
/** "301, 302 and 303", "301 to 304" */
const newRooms: Catcher<string[]> = (t, i, end) => {
  const out = several(newRoom, () => true)(t, i, end)
  const [first] = newRoom(t, i, end)
  const link = first && (t.words[first.to - 1]!.after === '-' ? first.to : ['to', 'through', 'thru', 'until'].includes(w(t, first.to, end)) ? first.to + 1 : 0)
  const [last] = link ? newRoom(t, link, end) : []
  const [, before = '', a = ''] = /^(.*?)(\d+)$/.exec(first?.value ?? '') ?? []
  const [, same = '', b = ''] = /^(.*?)(\d+)$/.exec(last?.value ?? '') ?? []
  const many = Number(b) - Number(a) + 1
  if (!last || !a || !b || before.toLowerCase() !== same.toLowerCase() || many < 2 || many > 40) return out
  return [{ to: last.to, value: Array.from({ length: many }, (_, n) => before + String(Number(a) + n).padStart(a.length, '0')) }, ...out]
}
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
const floor: Catcher<number> = (t, i, end) => {
  if (w(t, i, end) === 'floor') {
    const n = numberAt(t.words.slice(0, end), i + 1)
    return n ? [{ to: n.to, value: n.n }] : []
  }
  if (w(t, i + 1, end) !== 'floor') return []
  const which = w(t, i, end)
  const floors = t.look.rooms.map(r => r.floor)
  const n = which === 'ground' ? Math.min(...floors) : ['top', 'highest'].includes(which) ? Math.max(...floors) : NTH.indexOf(which) + 1 || Number(/^(\d{1,2})(st|nd|rd|th)$/.exec(which)?.[1] ?? 0)
  return n ? [{ to: i + 2, value: n }] : []
}
const moves: Catcher<[Who, Place][]> = cached('moves', (t, i, end) => {
  const out: Hit<[Who, Place][]>[] = []
  const grow = (from: number, so: [Who, Place][]) => {
    for (const g of guest(t, from, end)) {
      const old = w(t, g.to, end) === 'from' ? roomNumber(t, g.to + 1, end)?.to : g.to
      if (!old || !['to', 'into', 'in'].includes(w(t, old, end))) continue
      for (const r of room(t, old + 1, end)) {
        const all: [Who, Place][] = [...so, [g.value, r.value]]
        if (all.length > 1) out.push({ to: r.to, value: all })
        const next = w(t, r.to, end) === 'and' ? r.to + 1 : t.words[r.to - 1]!.after === ',' ? r.to : -1
        if (next > 0 && next < end && all.length < 20) grow(next, all)
      }
    }
  }
  grow(i, [])
  return out.sort((a, b) => b.to - a.to)
})

// ---- types, colleagues, conversations
const type: Catcher<Kind> = cached('type', (t, i, end) => {
  const start = w(t, i, end) === 'the' ? i + 1 : i
  return typesAt(t.look, t.words, start, end).map(h => {
    const to = ['room', 'rooms', 'bed', 'beds', 'bedroom', 'type'].includes(w(t, h.to, end)) ? h.to + 1 : h.to
    return { to, value: { types: h.value, said: t.raw(start, to), from: start, to } }
    // "king bed" is a King, even when other types have a king bed too.
  }).sort((a, b) => b.to - a.to || a.value.types.length - b.value.types.length)
})
const colleague = (own: boolean): Catcher<Colleague> => (t, i, end) => {
  if ((own ? ['my', 'mine'] : ['me', 'myself', 'i']).includes(w(t, i, end))) {
    const me = t.look.h.get('staff', t.by.id)
    return me ? [{ to: i + 1, value: { staff: [me], said: w(t, i, end), from: i, to: i + 1 } }] : []
  }
  // "cleaner Nora" is said when a guest has that name too.
  const start = ['cleaner', 'colleague', 'housekeeper'].includes(w(t, i, end)) ? i + 1 : i
  const out = staffAt(t.look, t.words, start, end).flatMap(h => {
    const maybe = h.to - start === 1 && start === i && isWord(t.words[start]!.w) && !writtenAsName(t, start)
    const active = h.of === own && !(maybe && t.names === 'strict') ? h.value.filter(s => s.active) : []
    return active.length ? [{ to: h.to, value: { staff: active, said: t.raw(start, h.to), from: i, to: h.to, maybe } }] : []
  })
  // "I cannot find a colleague called Priya" helps nobody who speaks of the guest Priya.
  if (out.length || own || t.names !== 'strangers' || guestsAt(t.look, t.words, i, end).length) return out
  const name = w(t, i, end)
  return /^\p{L}+$/u.test(name) && !isWord(name) ? [{ to: i + 1, value: { staff: [], said: t.words[i]!.raw, from: i, to: i + 1 } }] : []
}
const writer: Catcher<Writer> = cached('writer', (t, i, end) => {
  const l = t.look
  const out: Hit<Writer>[] = []
  const add = (to: number, threads: Writer['threads']) => threads.length && out.push({ to, value: { threads, said: t.raw(i, to), from: i, to } })
  for (const h of threadsAt(l, t.words, i, end)) if (h.to - i > 1 || !isWord(t.words[i]!.w) || writtenAsName(t, i) || t.names !== 'strict') add(h.to, h.value)
  for (const g of guest(t, i, end)) add(g.to, [...new Set(g.value.bookings.map(b => b.guestId))].flatMap(id => l.h.by('threads', 'guest', id)))
  if (['them', 'him', 'her', 'it'].includes(w(t, i, end)) && t.context.thread) add(i + 1, [l.h.get('threads', t.context.thread)].filter(x => !!x))
  return out.sort((a, b) => b.to - a.to)
})

// ---- days, times, amounts
const at = (t: Talk, end: number, past = false): At => ({ words: t.words, end, today: t.look.today, past })
const FACTS: [string, FactName][] = [
  ['breakfast time', 'breakfast'], ['breakfast times', 'breakfast'], ['breakfast hours', 'breakfast'], ['breakfast', 'breakfast'], ['front door', 'door'], ['main door', 'door'], ['night door', 'door'], ['door code', 'door'], ['door', 'door'], ['late arrival', 'door'],
  ['car park', 'parking'], ['parking place', 'parking'], ['parking', 'parking'], ['wifi password', 'wifi'], ['wifi code', 'wifi'], ['wifi name', 'wifi'], ['wi fi', 'wifi'], ['wifi', 'wifi'], ['internet', 'wifi'],
  ['pets', 'pets'], ['pet', 'pets'], ['dogs', 'pets'], ['dog', 'pets'], ['cats', 'pets'], ['animals', 'pets'], ['luggage storage', 'luggage'], ['luggage', 'luggage'], ['bags', 'luggage'], ['suitcases', 'luggage'],
  ['directions', 'way'], ['way to the hotel', 'way'], ['way to us', 'way'], ['way here', 'way'], ['address', 'way'], ['way', 'way'],
]
/** What guests can be told about, in words that this reader understands again. */
export const FACT_NAMES: Readonly<Record<string, string>> = { breakfast: 'breakfast', door: 'the front door', parking: 'parking', wifi: 'the wifi', pets: 'pets', luggage: 'luggage', way: 'the way to the hotel' }
const fact: Catcher<FactName> = (t, i, end) => FACTS.flatMap(([words, name]) => {
  const n = words.split(' ').length
  return i + n <= end && t.words.slice(i, i + n).map(x => x.w).join(' ') === words ? [{ to: i + n, value: name }] : []
})
const SAID_SOURCES: Record<string, string> = { phone: 'Phone', telephone: 'Phone', email: 'Email', website: 'Hotel website', 'our website': 'Hotel website', 'our site': 'Hotel website', booking: 'Booking.com', 'air bnb': 'Airbnb', 'walk in': 'Walk-in', agent: 'Travel agent', 'travel agency': 'Travel agent' }
const source: Catcher<string> = (t, i, end) => {
  for (const n of [2, 1]) {
    const said = i + n <= end ? t.words.slice(i, i + n).map(x => x.w).join(' ') : ''
    const name = SOURCES.find(s => s.toLowerCase().replace('-', ' ') === said) ?? (Object.hasOwn(SAID_SOURCES, said) ? SAID_SOURCES[said] : undefined)
    if (name) return [{ to: i + n, value: name }]
  }
  return []
}
const home: Catcher<string> = (t, i, end) => {
  for (const n of [4, 3, 2, 1]) {
    const said = i + n <= end ? t.words.slice(i, i + n) : []
    // Two capital letters are a state: "from ME". In small letters they are other words.
    const value = said.length ? placeCalled(said.map(x => x.w).join(' ')) || (n === 1 && /^[A-Z]{2}$/.test(said[0]!.raw) ? homeFrom(said[0]!.raw, '') : '') : ''
    if (value) return [{ to: i + n, value }]
  }
  return []
}
const phone: Catcher<string> = (t, i, end) => {
  let to = i
  while (to < end && /^[+\d()./-]+$/.test(t.words[to]!.raw.replace(/^\(|\)$/g, '')) && to < i + 8 && !(to > i && /[,;]/.test(t.words[to - 1]!.after))) to++
  const raw = to > i ? t.text.slice(Math.max(0, t.words[i]!.from - Number(t.text[t.words[i]!.from - 1] === '(')), t.words[to - 1]!.to) : ''
  const r = raw ? readPhone(raw) : null
  if (r?.ok) return r.value ? [{ to, value: r.value }] : []
  // Two numbers at once, or a card number: the job says what is wrong with it.
  return raw.replace(/\D/g, '').length > 9 ? [{ to, value: raw }] : []
}
const email: Catcher<string> = (t, i, end) => {
  const r = i < end && t.words[i]!.raw.includes('@') ? readEmail(t.words[i]!.raw) : null
  return r ? [{ to: i + 1, value: r.ok ? r.value : t.words[i]!.raw }] : []
}
/** One to five words that can be a name. */
const name: Catcher<string> = (t, i, end) => {
  let to = i
  while (to < end && to < i + 5 && /^\p{L}/u.test(t.words[to]!.raw) && !t.words[to]!.raw.includes('@')) {
    to++
    if (t.words[to - 1]!.after) break
  }
  return Array.from({ length: to - i }, (_, n) => ({ to: to - n, value: t.raw(i, to - n) })).filter(h => !LEADS.has(t.words[h.to - 1]!.w))
}
// Words that lead to something more, so free words never end with them unless the sentence does. Neither with a day: "for painting from Sunday to Tuesday".
const LEADS = new Set('until from to on for in of at by and the a an with or as'.split(' '))
// Free words made of nothing but these say nothing yet.
const LEADING = new Set([...LEADS, ...'about after before till if whether that this because since than so very i you he she it we they me him her us them my your his its our their who whom which what when where why how saying not is are'.split(' ')])
/** Whether the free words say nothing yet: "note for Elena that she", "refund Elena 20 for". A number or a day alone only counts behind a colon. */
export function saysNothing(t: Talk, c: { from: number; to: number } | undefined, clear = !!c && t.words[c.from - 1]?.after === ':'): boolean {
  return !c || t.words.slice(c.from, c.to).every(x => LEADING.has(x.w) || (!clear && (!/\p{L}/u.test(x.w) || DATE_WORDS.includes(x.w))))
}
const ORDERS = new Set('check move swap cancel close block open clean mark set change extend send tell charge refund discount add put give record book'.split(' '))
/** Whether an order may hide in the free words: "allergic to nuts and move her". */
export const beginsOrder = (t: Talk, c: { from: number }) => ORDERS.has(w(t, c.from, t.words.length))
export const holdsOrder = (t: Talk, c: { from: number; to: number }) => t.words.some((x, i) => i > c.from && i < c.to && ORDERS.has(x.w) && (!!t.words[i - 1]!.after || ['and', 'then'].includes(t.words[i - 1]!.w)))
// More has to follow after these: "the room is ready and".
const OPEN_END = new Set('the a an and or of to for with from at by if because than until till very my your our their is are was were be has have had wants want needs need likes like prefers would could should must'.split(' '))
/** Whether the sentence stops in the middle of its free words. */
export const stopsShort = (t: Talk, c: { slot: keyof Slots; to: number } | undefined) => c?.slot === 'TEXT' && c.to === t.words.length && OPEN_END.has(t.words[c.to - 1]!.w)
/** Said at the end, or after a pause, these take back what was just said. */
const TAKES_BACK = ['no wait', 'wait no', 'never mind', 'nevermind', 'forget it', 'forget that', 'scratch that', 'strike that', 'cancel that', 'undo that', 'ignore that', 'just kidding', 'only kidding', 'actually no', 'actually not', 'no sorry', 'sorry no', 'no no'].map(p => p.split(' '))
/** These only do so when they come last and after a pause: "vegan, not". */
const LAST_WORD = ['no', 'not', 'wait', 'stop', 'cancel', 'undo', 'later', 'not now', 'not yet', 'or not', 'but not now', 'maybe later'].map(p => p.split(' '))
/** "Please do not forget it" takes nothing back. */
const GOES_ON = new Set('to not never please will can cannot would could should must we i you they she he and or'.split(' '))
/** Every place where somebody takes back what they said. In most sentences there is none. */
function takenBack(t: Talk): readonly { from: number; to: number; last: boolean }[] {
  let found = t.known.get('taken back') as { from: number; to: number; last: boolean }[] | undefined
  if (!found) {
    found = t.words.flatMap((_, i) => {
      const says = (words: string[]) => words.every((x, k) => t.words[i + k]?.w === x)
      const pause = !!t.words[i - 1]?.after
      const all = i > 0 && (pause || !GOES_ON.has(t.words[i - 1]!.w)) ? TAKES_BACK.filter(says) : []
      return [...all.map(p => ({ from: i, to: i + p.length, last: !pause })), ...(pause ? LAST_WORD.filter(says).map(p => ({ from: i, to: i + p.length, last: true })) : [])]
    })
    t.known.set('taken back', found)
  }
  return found
}
/** A text that may hide something else: "vegan, no wait", "vegan, and close 104", "vegan. Tomas: late breakfast". Somebody looks at it before it is written down. */
export const hidesMore = (t: Talk) => takenBack(t).length > 0 || holdsOrder(t, { from: 0, to: t.words.length }) || t.words.slice(1, -1).some(x => x.after === ':')
/** Whether somebody changes their mind inside these words. A message that is only "Never mind" is one. */
const wavers = (t: Talk, from: number, to: number) => takenBack(t).some(x => x.from > from && (x.last ? x.to === to : x.to <= to))
const text: Catcher<string> = (t, i, end) => {
  // "Tell Elena and Nora": what follows is one more name or one more order, not a message.
  if (['and', 'or'].includes(w(t, i, end))) return []
  return Array.from({ length: end - i }, (_, n) => ({ to: end - n, value: t.raw(i, end - n) })).filter(h => (h.to === end || !(LEADS.has(w(t, h.to - 1, end)) || DATE_WORDS.includes(w(t, h.to - 1, end)))) && !wavers(t, i, h.to))
}

/** Whom or what somebody means who does not say it: the guest, the room or the conversation they look at. */
export function meant(t: Talk, slot: keyof Slots, i: number, lead: string): Slots[keyof Slots] | null {
  const who: Who = { ...her(t), said: '', from: i, to: i, lead }
  const place = t.look.room(t.context.room) ?? (who.bookings[0] ? t.look.roomOf(who.bookings[0]) : null)
  const room: Place = { room: place, said: '', from: i, to: i }
  const thread = t.look.h.get('threads', t.context.thread)
  const wrote = thread ? [thread] : [...new Set(who.bookings.map(b => b.guestId))].flatMap(id => t.look.h.by('threads', 'guest', id))
  const [somebody, somewhere] = [who.bookings.length > 0, !!room.room].map(x => x || t.implied === 'nobody')
  switch (slot) {
    case 'GUEST': return somebody ? who : null
    case 'GUESTS': return somebody ? [who] : null
    case 'OWNER': return somebody ? { ...who, of: true } : null
    case 'ROOM': return somewhere ? room : null
    case 'ROOMS': return somewhere ? [room] : null
    case 'WRITER': return wrote.length ? { threads: wrote, said: '', from: i, to: i } : null
    default: return null
  }
}

export const catchers: { [K in keyof Slots]: Catcher<Slots[K]> } = {
  GUEST: guest, GUESTS: guests, OWNER: owner, WRITER: writer, MOVES: moves, ROOM: room, ROOMS: rooms, NEWROOMS: newRooms, FLOOR: floor, TYPE: type, TYPES: cached('types', several(type)), STAFF: cached('staff', colleague(false)), CREW: cached('crew', colleague(true)),
  DAY: cached('day', (t, i, end) => one(dayAt(at(t, end), i))),
  PASTDAY: cached('pastday', (t, i, end) => one(dayAt(at(t, end, true), i))),
  STAY: cached('stay', (t, i, end) => spansAt(at(t, end), i)),
  NIGHTS: cached('nights', (t, i, end) => one(nightsAt(at(t, end), i))),
  PASTNIGHTS: cached('pastnights', (t, i, end) => one(nightsAt(at(t, end, true), i))),
  LENGTH: cached('length', (t, i, end) => one(lengthAt(at(t, end), i))),
  TIME: cached('time', (t, i, end) => one(timeAt(at(t, end), i))),
  MONEY: cached('money', (t, i, end) => one(amountAt(t.words, i, end, t.look.hotel.currency)).filter(h => h.value.clear)),
  AMOUNT: cached('amount', (t, i, end) => one(amountAt(t.words, i, end, t.look.hotel.currency))),
  PERCENT: cached('percent', (t, i, end) => one(percentAt(t.words, i, end))),
  PEOPLE: cached('people', (t, i, end) => one(peopleAt(t.words, i, end))),
  CHILDREN: cached('children', (t, i, end) => one(childrenAt(t.words, i, end))),
  NUMBER: (t, i, end) => {
    const n = numberAt(t.words.slice(0, end), i)
    return n ? [{ to: n.to, value: n.n }] : []
  },
  EMAIL: email, PHONE: phone, FACT: fact, SOURCE: source, HOME: home, NAME: name, TEXT: text,
}
/** "109", and not "the guest in 109". */
export const onlyRoom = (t: Talk, who: Who) => who.kind === 'room' && !t.words.slice(who.from, who.to).some(x => SOMEBODY.includes(x.w))
/** Whether an everyday word could still come out of these letters. */
export const beginsWord = (letters: string) => [COMMON, VOCABULARY, DATE_WORDS].some(list => [...list].some(x => x.length > letters.length && x.startsWith(letters)))
/** Whether somebody here has a name that is an everyday word too, such as Max or Will. */
export const hasOddName = (t: Talk) => t.words.some((x, i) => isWord(x.w) && !writtenAsName(t, i) && (guestsAt(t.look, t.words, i, i + 1).length > 0 || staffAt(t.look, t.words, i, i + 1).length > 0))
/** A word that is not everyday language and nobody's name here. */
export const isStrange = (word: string) => !isWord(word) && !/\d/.test(word)
