// A new booking from one sentence. Details are picked out in any order, and every word that is left over is known.
import { step } from '@/core/jobs'
import { monthName, sayTime, type Day, type Minutes } from '@/core/days'
import type { Look } from '@/core/look'
import { SOURCES, type Booking, type Enquiry, type Guest, type Id, type Room, type RoomType, type Thread } from '@/core/types'
import { count, list, people as sayPeople, sameName, upperFirst } from '@/core/words'
import { readEmail, readPhone } from '@/core/read'
import type { Choice, Draft, Reply } from '../types'
import { childrenAt, peopleAt } from './amounts'
import { isFiller, skip, type Fit } from './grammar'
import { about, bookingOf, nameCase, plan, say } from './help'
import { guestsAt, isOfType, roomAt, staffAt, threadsAt, TITLES, typesAt } from './names'
import { booking } from './phrase'
import { order, wish, type Rule } from './rule'
import { beginsWord, catchers, isStrange, isWish, takesBack } from './slots'
import { Talk, type Who } from './talk'
import { DATE_WORDS, dayAt, lengthAt, monthOf, ORDERED, spansAt, timeAt, type At, type Clock, type Span } from './when'
import { numberAt, VOCABULARY } from './words'

export type Missing = 'dates' | 'type' | 'people' | 'name'
export interface Found {
  draft: Draft
  /** What a booking still needs, in the order to ask for it. */
  missing: Missing[]
  /** Something that cannot be, such as 31 February, in a sentence. */
  wrong?: string
  /** Words that have no place in a booking. */
  rest: string[]
  source: string | null
  eta: Minutes | null
  /** Details that come from somewhere else than the sentence, in a sentence. */
  from: string
  /** The sentence does not say all of the dates, and the rest of them is from the message in which they asked. */
  datesFromMessage?: boolean
  /** The day of arrival when the number of nights is still open. */
  day: Day | null
  /** The number of nights, when nobody said from which day. */
  nights: number | null
  /** The conversation in which they asked for it. */
  thread: Id | null
  /** Only a name was said. Everything else is from their message. */
  onlyName?: boolean
  /** "In March": no nights yet, but the question about them can name it. */
  month?: string
  /** Children that were named on their own: "2 children". How many people that are altogether is another question. */
  children?: number
}
export const EMPTY: Draft = { guest: null, name: '', email: '', phone: '', type: null, room: null, from: null, to: null, people: null, note: '' }

/** Words around the details. They say nothing by themselves. */
const DETAILS = new Set('book booking bookings reserve reservation make create add enter take new for from to until on in at of with and under name named called guest guests is it stay stays staying arriving arrives arrival leaving coming takes taking gets into something anything room rooms type bed beds night nights by via through phone email mail tel number walk who wants want would like needs need there we have has us him her them she he they one here looking arrived again'.split(' '))
const AROUND = { has: (word: string) => DETAILS.has(word) || isFiller(word) }
/** "O'N" is on its way to a name, and not the word "on". */
const isAround = (t: Talk, i: number) => AROUND.has(t.words[i]!.w) && !/^\p{L}'\p{L}/u.test(t.words[i]!.raw)
/** "Only tonight" and "only one night" say no more than the nights. "Only for Ann Lee" may. */
function isOnly(t: Talk, i: number): boolean {
  const at: At = { words: t.words, end: t.words.length, today: t.look.today, past: false }
  return w(t, i) === 'only' && i + 1 < at.end && (!!lengthAt(at, i + 1) || spansAt(at, i + 1).length > 0)
}
const JOINERS = new Set('de da di do dos du del della der den van von zu la le el al bin ibn ben mac mc y e'.split(' '))
/** First names that are everyday words too. After "for" they are names. */
const ALSO_NAMES = new Set('max will mark may grace rose frank art bill sue pat jack penny faith hope joy summer april june august dawn rich chase drew guy ray dean earl duke miles per sunny ben tom jean christian angel victor iris ruby amber crystal robin'.split(' '))
/** "O'Brien", "J.R.", but not "booking.com" */
const isWordOfName = (raw: string) => /^\p{L}[\p{L}\p{M}'.-]*$/u.test(raw) && !/\p{L}{3}\.\p{L}/u.test(raw)

/** Which words of the sentence have already been used. */
class Used {
  private taken: boolean[]
  constructor(
    readonly t: Talk,
    readonly from: number,
    readonly end: number,
  ) {
    this.taken = t.words.map((_, i) => i < from || i >= end)
  }
  free(i: number, to = i + 1) {
    for (let k = i; k < to; k++) if (this.taken[k] ?? true) return false
    return true
  }
  take(i: number, to: number) {
    this.taken.fill(true, i, to)
  }
  /** Where the free words end that begin here. */
  until(i: number) {
    const k = this.taken.indexOf(true, i)
    return k < 0 ? this.end : k
  }
  /** The first place, or the best one, where something is found in words that are still free. */
  find<T extends { to: number }>(look: (i: number) => T | null | undefined, better: (a: T, b: T) => boolean = () => false): (T & { from: number }) | null {
    let best: (T & { from: number }) | null = null
    for (let i = this.from; i < this.end; i++) {
      const h = this.free(i) ? look(i) : null
      if (h && h.to > i && this.free(i, h.to) && (!best || better(h, best))) best = { ...h, from: i }
    }
    if (best) this.take(best.from, best.to)
    return best
  }
}
const w = (t: Talk, i: number) => t.words[i]?.w ?? ''
const isCapital = (t: Talk, i: number) => /^\p{Lu}/u.test(t.words[i]?.raw ?? '')

/** What follows on these is about the end of the stay. */
const LEAVING = new Set('until leaving leaves leave out departure departing'.split(' '))
const isLeaving = (t: Talk, i: number) => LEAVING.has(w(t, i - 1)) || (w(t, i - 1) === 'on' && LEAVING.has(w(t, i - 2)))
/** A month alone is no stay. "May" may even be a name. */
const onlyMonth = (t: Talk, i: number, to: number) => t.words.slice(i, to).every(x => monthOf(x.w) > 0 || /^(in|for|on|from|until|during|all|whole|of|the|this|next|20\d\d)$/.test(x.w))
function findNights(u: Used, typing: boolean): { span: Span | null; length: number | null } {
  const { t, end } = u
  const at: At = { words: t.words, end, today: t.look.today, past: false }
  // "Until February" can still become "until February 5".
  const early = (h: { to: number; value: Span }) => typing && h.to === end && !!h.value.guess && monthOf(w(t, end - 1)) > 0
  const spans = (i: number) => spansAt(at, i).filter(h => !onlyMonth(t, i, h.to) && !early(h))
  /** The longest one of those that say both days. "Until Sunday" begins today, but not in "Friday for Ann Lee until Sunday". */
  const both = (until: boolean) => u.find(i => {
    // In "until Sunday, 3 nights" the nights do not begin on Sunday.
    const h = isLeaving(t, i) || (!until && w(t, i) === 'until') ? null : spans(i).find(h => h.value.to !== null && lengthAt(at, i)?.to !== h.to)
    return h && { ...h, from: i }
  }, (a, b) => a.to - a.from > b.to - b.from)
  // "8 to 10 January, 2 nights" says it twice.
  const nights = () => u.find(i => lengthAt(at, i))?.value ?? null
  const whole = both(false)
  if (whole) return { span: whole.value, length: nights() }
  const day = u.find(i => (isLeaving(t, i) ? null : spans(i).find(h => h.value.to === null && u.free(i, h.to))))
  // "Arriving Friday at 5, leaving Sunday"
  const last = day && u.find(i => (isLeaving(t, i) ? dayAt(at, i, day.value.from) : null))
  if (last && LEAVING.has(w(t, last.from - 1))) u.take(last.from - 1, last.from)
  const wrong = day?.value.wrong ?? last?.value.wrong
  const span = day && last ? { ...day.value, to: last.value.day, named: true, ...(wrong && { wrong }) } : (day ?? both(true) ?? bareDates(u, at, typing))?.value
  return { span: span ?? null, length: nights() }
}
/** "25 to 28": without another day in the sentence, two numbers like that are days of the month. */
function bareDates(u: Used, at: At, typing: boolean): { value: Span } | null {
  const { t, end } = u
  const isDate = (i: number) => i < end && /^([1-9]|[12]\d|3[01])$/.test(w(t, i))
  return u.find(i => {
    const k = t.words[i]!.after === '-' ? i + 1 : TO.test(w(t, i + 1)) ? i + 2 : end
    // "Arriving 10 to 12" are hours, and "25 to 2" can still become "25 to 28".
    if (!isDate(i) || !isDate(k) || COMING.has(w(t, i - 1)) || (typing && k + 1 === end && Number(w(t, k)) < 4)) return null
    if (!t.words[k]!.after && COUNTED.test(w(t, k + 1))) return null
    const words = t.words.map((x, n) => (n === i || n === k ? { ...x, w: `${x.w}th` } : x))
    const h = spansAt({ ...at, words }, i).find(h => h.to === k + 1)
    // "28 to 25" is a slip, and not nearly a month.
    return h && h.value.to! - h.value.from > 21 ? { ...h, value: { ...h.value, wrong: ORDERED } } : h
  })
}
const TO = /^(to|until|till|through)$/
/** What is counted: "for 2 kings", "2 to 3 people". */
const COUNTED = /^(rooms|kings|queens|beds|nights?|days?|weeks?|months?|people|persons?|guests?|adults?|child(ren)?|kids?|am|pm)$/
/** What leads to the hour in which somebody arrives, as in "late arrival at 10 pm". */
const COMING = new Set('at around about by after arriving arrives arrival coming late eta'.split(' '))
/** "for 2", "2 people", "2p" */
function findPeople(u: Used): number | null {
  const { t, end } = u
  const said = u.find(i => peopleAt(t.words, i, end)) ?? u.find(i => {
    const m = /^(\d{1,2})(p|pax|x)$/.exec(w(t, i))
    // "Arrival 10p" is on its way to "10pm".
    if (m) return COMING.has(w(t, i - 1)) ? null : { to: i + 1, value: Number(m[1]) }
    const n = ['for', 'of'].includes(w(t, i - 1)) || (w(t, i - 1) === 'are' && w(t, i - 2) === 'we') ? numberAt(t.words.slice(0, end), i) : null
    // "For 2 kings" is another thing than "for 2, king".
    const things = n && !t.words[n.to - 1]!.after && (COUNTED.test(w(t, n.to)) || /^(room|king|queen|bed)$/.test(w(t, n.to)))
    return n && n.n > 0 && n.n < 21 && !things ? { to: n.to, value: n.n } : null
  })
  return said?.value ?? null
}
function findType(u: Used): RoomType[] {
  const { t, end } = u
  // In "for Stephen King" the king is no bed. After the whole name of somebody known it is one.
  const known = (i: number) => [2, 3, 4].some(n => i - n >= u.from && guestsAt(t.look, t.words, i - n, i).some(h => h.to === i))
  const inName = (i: number) => i > u.from && !t.words[i - 1]!.after && isCapital(t, i) && isCapital(t, i - 1) && (isStrange(w(t, i - 1)) || ALSO_NAMES.has(w(t, i - 1))) && !known(i)
  const at = (i: number) => {
    const all = typesAt(t.look, t.words, i, end)
    return all.find(h => h.value.length === 1) ?? all[0]
  }
  // "1 king"
  const one = (i: number) => (/^(1|one)$/.test(w(t, i)) && !t.words[i]!.after ? i + 1 : i)
  return u.find(i => (inName(i) ? null : (at(i) ?? at(one(i)))))?.value.slice() ?? []
}
/** The cheapest type that has a room for so many people in these nights. */
function cheapestFor(l: Look, from: Day, to: Day, people: number): Id | null {
  const fit = l.types.filter(x => x.sleeps >= people && l.canSell(x.id, from, to) > 0)
  return fit.sort((a, b) => l.cost(a.id, from, to) - l.cost(b.id, from, to))[0]?.id ?? null
}
/** "10 pm" and "22:00" can only be hours, "10" can be anything. */
function clockAt(t: Talk, i: number, end: number): { to: number; value: Clock } | null {
  const h = timeAt({ words: t.words, end, today: t.look.today, past: false }, i)
  return h && t.words.slice(i, h.to).some(x => /\d[:h]\d\d|[ap]\.?m$/.test(x.w)) ? h : null
}
/** When they arrive. "10 pm" says it alone, "10" only behind one of the words that lead to it. */
function findArrival(u: Used): Minutes | null {
  const { t, end } = u
  /** The first word that leads to the hour. */
  const leadOf = (i: number): number => {
    const n = ['in', 'time'].includes(w(t, i - 1)) && ['check', 'arrival'].includes(w(t, i - 2)) ? 2 : Number(COMING.has(w(t, i - 1)))
    return n && u.free(i - n, i) && !t.words[i - 1]!.after ? leadOf(i - n) : i
  }
  const h = u.find(i => {
    const h = timeAt({ words: t.words, end, today: t.look.today, past: false }, i)
    if (!h || LEAVING.has(w(t, leadOf(i) - 1))) return null
    return clockAt(t, i, end) || (leadOf(i) < i && (h.value.sure || h.value.at >= 60)) ? h : null
  })
  if (!h) return null
  const lead = leadOf(h.from)
  const late = t.words.slice(lead, h.from).some(x => x.w === 'late')
  u.take(lead, h.from)
  const { at, sure } = h.value
  // Nobody arrives at 6 in the morning, and "late at 10" is in the evening.
  return !sure && at < (late ? 12 : 9) * 60 ? at + 720 : at
}
function findRoom(u: Used): Room | null {
  const { t, end } = u
  return u.find(i => {
    if (takesBack(t, i) || takesBack(t, i - 1)) return null
    const label = ['room', 'nr', 'no', '#'].includes(w(t, i)) ? i + 1 : i
    const h = roomAt(t.look, t.words, label, end)
    // A lonely "2" is not a room, even where rooms are called 1 to 9.
    return h && (label > i || ['in', 'into', 'room'].includes(w(t, i - 1)) || h.value.number.length > 2 || i === u.from) ? h : null
  })?.value ?? null
}
/** Whether these letters could become a room or a room type. */
const beginsRoom = (word: string, look: Look) => [...look.types.flatMap(x => x.name.split(/\s+/)), ...look.rooms.map(r => r.number)].some(x => x.length > word.length && x.toLowerCase().startsWith(word))
/** Whether somebody could still be typing another word than a name. */
const unfinished = (word: string, look: Look) => word.length > 0 && (word.endsWith('-') || beginsWord(word) || beginsRoom(word, look))
function findName(u: Used, typing: boolean): string {
  const { t, end } = u
  const last = typing && !/[\s.,;:!?]$/.test(t.text) ? end - 1 : -1
  const after = (i: number, ...words: readonly string[]) => i > u.from && words.includes(w(t, i - 1))
  /** Not "booking.com", and not what stands behind "via". */
  const possible = (i: number) => i < end && u.free(i) && isWordOfName(t.words[i]!.raw) && !isAround(t, i) && !after(i, 'via', 'through')
  const strange = (i: number) => possible(i) && !(i === last && unfinished(w(t, i), t.look)) && (isStrange(w(t, i)) || (isCapital(t, i) && i > u.from))
  /** "A king and a queen" is about two rooms, and nobody is called Queen. */
  const begins = (i: number) => strange(i) && (isCapital(t, i) || !isOfType(t.look, w(t, i)))
  // After "for" or "name", any word can be a name: "for May Lee".
  // "for max roth": what stands between "for" and a name is a part of it.
  const odd = (i: number) => !VOCABULARY.has(w(t, i)) || ALSO_NAMES.has(w(t, i)) || (!t.words[i]!.after && strange(i + 1))
  const told = (i: number) => possible(i) && !(i === last && unfinished(w(t, i), t.look)) && (after(i, 'name', 'named', 'called', 'under') || (after(i, 'for', ...TITLES) && odd(i)))
  const from = (i: number) => {
    let to = i
    while (to < end && to < i + 6 && (to === i || strange(to) || (JOINERS.has(w(t, to)) && u.free(to) && strange(to + 1)) || (possible(to) && isCapital(t, to)))) {
      to++
      if (t.words[to - 1]!.after && t.words[to - 1]!.after !== '.') break
    }
    return { to, value: t.raw(i, to) }
  }
  const h = u.find(i => (told(i) ? from(i) : null)) ?? u.find(i => (begins(i) ? from(i) : null), (a, b) => a.value.includes(' ') && !b.value.includes(' '))
  if (!h) return ''
  // "May Lee": the first word could also be a month.
  let start = h.from
  while (possible(start - 1) && !t.words[start - 1]!.after && (isCapital(t, start - 1) || ALSO_NAMES.has(w(t, start - 1)))) start--
  while (u.free(start - 1) && TITLES.includes(w(t, start - 1))) start--
  u.take(start, h.from)
  // "Müller, Hans", but not "Mark, ann@example.com" while the address is typed
  if (h.to - start === 1 && t.words[start]!.after === ',' && strange(h.to) && isCapital(t, start) === isCapital(t, h.to)) {
    const next = from(h.to)
    if (next.to - h.to === 1) {
      u.take(h.to, next.to)
      return nameCase(`${next.value} ${h.value}`)
    }
  }
  return nameCase(t.raw(start, h.to))
}

/** "Dr Smith" is somebody called Smith. */
const withoutTitle = (name: string) => name.replace(new RegExp(`^((${TITLES.join('|')})\\.?\\s+)+`, 'i'), '')
/** Everybody who was ever here with all of these names. */
function called(t: Talk, name: string): readonly Guest[] {
  const words = new Talk(withoutTitle(name), t).words
  return guestsAt(t.look, words, 0, words.length).find(h => h.to === words.length)?.value ?? []
}
/** What tells somebody without an address from others: their last booking. */
function knownFor(t: Talk, g: Guest): string {
  const b = t.look.h.by('bookings', 'guest', g.id).at(-1)
  return b ? about(t, b) : 'Has been here before'
}
/** Made by an earlier part of the same sentence, so only on a copy of the hotel. */
const justMade = (b: Booking) => b.id.startsWith('preview')
/** Somebody with exactly this name, if there is only one. A first name alone is enough when it is said to be again, or was just used. */
function knownGuest(t: Talk, name: string): Guest | null {
  const all = called(t, name)
  const again = /\s/.test(withoutTitle(name).trim()) || /\bagain\b/i.test(t.text) || t.look.h.by('bookings', 'guest', all[0]?.id ?? '').some(justMade)
  return all.length === 1 && again ? all[0]! : null
}
/** Somebody who wrote and has no booking yet. With their full name it is surely them. */
function wroteBefore(t: Talk, said: string, full: boolean): Thread | null {
  const name = withoutTitle(said)
  const words = name ? new Talk(name, t).words : []
  const all = words.length ? (threadsAt(t.look, words, 0, words.length).find(h => h.to === words.length)?.value ?? []) : []
  const open = all.filter(x => !x.guestId && (!full || sameName(x.name, name)))
  const asks = open.filter(x => x.enquiry && x.enquiry.from >= t.look.today)
  // Two people with one name: which of them it is, only the person knows.
  return asks.length > 1 ? null : (asks[0] ?? (full ? (open[0] ?? null) : null))
}
/** Puts in what the person did not say and what stands in the message in which they asked. What that was, in words. dates: null when they were said. */
function fillIn(d: Draft, asked: Enquiry, dates: { day?: Day; nights?: number } | null): string[] {
  const parts: string[] = []
  if (dates) {
    d.from = dates.day ?? asked.from
    d.to = d.from + (dates.nights ?? asked.to - asked.from)
    parts.push(dates.day !== undefined ? 'the number of nights' : dates.nights ? 'the first day' : 'the dates')
  }
  if (d.people === null) {
    d.people = asked.people
    parts.push('the number of people')
  }
  return parts
}
const ABOUT_THEM = new Set('has have is are needs need likes like wants want asked speaks speak'.split(' '))
/** Where a detail of the booking begins: nights, people, a room, how to reach them. */
function detailAt(t: Talk, i: number, end: number, types: boolean): boolean {
  const at: At = { words: t.words, end, today: t.look.today, past: false }
  return /^(guest|name|named|called|arriving|arrives|via|through|phone|tel|email|notes?)$/.test(w(t, i)) || t.words[i]!.raw.includes('@') || (w(t, i) === 'room' && !t.words[i]!.after && !!roomAt(t.look, t.words, i + 1, end)) ||
    !!lengthAt(at, i) || spansAt(at, i).some(h => !onlyMonth(t, i, h.to)) || !!peopleAt(t.words, i, end) || !!childrenAt(t.words, i, end) || ((types || /^\d+$/.test(w(t, i))) && typesAt(t.look, t.words, i, end).length > 0)
}
/** Where a name begins: "Ann", "april jones", "for Mark", "Dr Smith". */
const nameAt = (t: Talk, i: number): boolean => i < t.words.length && (isStrange(w(t, i)) || isCapital(t, i) || TITLES.includes(w(t, i)) || (ALSO_NAMES.has(w(t, i)) && isStrange(w(t, i + 1))) || (w(t, i) === 'for' && nameAt(t, i + 1)))
/** "note: likes tea" goes on to the end of the sentence. "She has a dog, a cat and a bird" is a note too, up to the next detail of the booking. */
function noteAt(t: Talk, i: number, end: number, typing: boolean): { text: string; to: number } | null {
  const that = w(t, i + 1) === 'that'
  if (/^notes?$/.test(w(t, i)) && (t.words[i]!.after || that) && i + 1 < end) return { text: t.raw(that ? i + 2 : i + 1, end), to: end }
  if (!['she', 'he', 'they'].includes(w(t, i)) || !ABOUT_THEM.has(w(t, i + 1)) || i + 1 >= end) return null
  const wants = /^(want|need|like)s?$/.test(w(t, i + 1))
  // A number at the end can still become "3 guests".
  const begun = (k: number) => typing && !!numberAt(t.words, k) && (k === end - 1 || (k === end - 2 && beginsWord(w(t, k + 1))))
  const pieceFrom = (k: number) => {
    while (k < end && !begun(k) && !detailAt(t, k, end, wants)) if (t.words[k++]!.after) break
    return k
  }
  /** Whether there is more in it than small words, numbers and parts of a date. */
  const says = (from: number, to: number) => t.words.slice(from, to).some((x, k) => !AROUND.has(x.w) && !/^\d/.test(x.w) && !numberAt(t.words, from + k) && !DATE_WORDS.includes(x.w))
  let to = pieceFrom(i + 2)
  if (!says(i + 2, to)) return null
  const last = w(t, end - 1)
  const more = typing && (beginsRoom(last, t.look) || DATE_WORDS.some(d => d.length > last.length && d.startsWith(last))) ? end - 1 : end
  while (to < end && t.words[to - 1]!.after === ',' && !nameAt(t, to) && !typesAt(t.look, t.words, to, end).length && !typesAt(t.look, t.words, to + 1, end).length && says(to, Math.min(more, pieceFrom(to)))) to = pieceFrom(to)
  // "She has 2 dogs" says it all. A number at the end could belong to something else.
  const lonely = (k: number) => !!numberAt(t.words, k) && (k + 1 >= to || !!t.words[k]!.after || AROUND.has(w(t, k + 1)))
  return t.words.slice(i, to).some((_, k) => lonely(i + k)) ? null : { text: t.raw(i, to), to }
}
function read(t: Talk, from: number, end: number, typing = false, walkIn = false): Found {
  const l = t.look
  const u = new Used(t, from, end)
  const draft: Draft = { ...EMPTY }
  let wrong: string | undefined
  for (let i = from; i < end; i++) {
    const note = noteAt(t, i, end, typing)
    if (!note) continue
    draft.note = (note.text.charAt(0).toUpperCase() + note.text.slice(1)).slice(0, 500)
    u.take(i, note.to)
    break
  }
  const email = u.find(i => (t.words[i]!.raw.includes('@') ? { to: i + 1, value: t.words[i]!.raw } : null))
  if (email) {
    const r = readEmail(email.value)
    if (r.ok) draft.email = r.value
    else if (!typing) wrong = r.error
  }
  // "For booking 4269": the guest of that booking comes once more.
  const again = u.find(i => {
    const h = catchers.GUEST(t, i, end).find(h => h.value.kind === 'booking')
    return h && { to: h.to, value: h.value.bookings[0]! }
  })?.value
  const { span, length } = findNights(u, typing)
  // Before the phone number, so that "4567 2 people" does not make it longer.
  const types = findType(u)
  const cheapest = !types.length && !!u.find(i => (w(t, i) === 'cheapest' ? { to: i + 1 } : null))
  draft.people = findPeople(u)
  const phone = u.find(i => {
    const h = catchers.PHONE(t, i, u.until(i))[0]
    if (h && h.value.replace(/\D/g, '').length > 6) return h
    // The beginning of a number is no room.
    let to = i
    while (typing && /^(phone|tel|mobile|number)$/.test(w(t, i - 1)) && u.free(to) && /^[+(\d]/.test(t.words[to]!.raw)) to++
    return to > i ? { to, value: '' } : null
  })
  if (phone) {
    const r = readPhone(phone.value)
    draft.phone = r.ok ? phone.value : ''
    if (!r.ok && !(typing && phone.to === end)) wrong ??= r.error
  }
  // "8 January to 1" can still become "to 12 January".
  if (span?.wrong && !(typing && span.wrong === ORDERED && /\d$/.test(t.text))) wrong ??= span.wrong
  // "Tonight, 3 people, 5 nights" begins tonight.
  const said = span?.to && !(span.night && length !== null) ? span.to - span.from : null
  if (span && said !== null && length !== null && said !== length) wrong ??= `${l.span(span.from, span.to!)} is ${count(said, 'night')}, not ${length}.`
  const start = span && !span.wrong ? span.from : walkIn ? l.today : null
  const nights = said ?? length
  if (start !== null && nights !== null && !span?.wrong) [draft.from, draft.to] = [start, start + nights]
  if (types.length === 1) draft.type = types[0]!.id
  const children = u.find(i => childrenAt(t.words, i, end))?.value
  const eta = findArrival(u)
  const source = u.find(i => {
    const begun = typing && i === end - 1 && w(t, i).length > 4 ? SOURCES.find(s => s.toLowerCase().startsWith(w(t, i))) : undefined
    const h = catchers.SOURCE(t, i, end)[0] ?? (begun && { to: end, value: begun })
    return h && (['by', 'via', 'through', 'from', 'on', 'over'].includes(w(t, i - 1)) || /\./.test(t.words[i]!.raw) || h.value === 'Walk-in') ? h : null
  })
  const room = findRoom(u)
  if (room) {
    draft.room = room.id
    draft.type ??= types.length ? null : room.typeId
    if (types.some(x => x.id === room.typeId)) draft.type = room.typeId
  }
  draft.name = again ? l.name(again) : findName(u, typing)
  // "Book a king tonight for Ann Lee, two": with the nights known, it can only be how many they are.
  const lonely = !typing && draft.people === null && draft.from !== null && t.words[end - 2]?.after === ',' && u.free(end - 1) ? numberAt(t.words.slice(0, end), end - 1) : null
  if (lonely && lonely.n > 0 && lonely.n < 21) {
    draft.people = lonely.n
    u.take(end - 1, end)
  }
  const known = again ? l.guest(again) : draft.name ? knownGuest(t, draft.name) : null
  let extra = ''
  if (known) {
    draft.guest = known.id
    draft.name = known.name
    draft.email ||= known.email
    draft.phone ||= known.phone
  }
  if (known && !again) {
    const all = l.h.by('bookings', 'guest', known.id).filter(b => !justMade(b))
    const next = all.find(b => b.status === 'booked' || b.status === 'in')
    // Booking somebody twice is a mistake that is easily made.
    extra = next ? `${known.name} ${next.status === 'in' ? `is here until ${l.day(next.to)}` : `is booked already, ${l.span(next.from, next.to)}`}.` : all.some(b => b.status === 'out') ? `${known.name} has been here before.` : ''
  }
  // Somebody who asked for a room has already said when and for how many.
  const bare = !span && draft.people === null
  const thread = known ? null : wroteBefore(t, draft.name, !bare || typing)
  const dated = draft.from !== null || !!span?.wrong
  if (thread) {
    draft.name = thread.name
    const asked = thread.enquiry && thread.enquiry.from >= l.today ? thread.enquiry : null
    const theirs = asked ? fillIn(draft, asked, dated ? null : { day: span?.from, nights: length ?? undefined }) : []
    extra = theirs.length ? `${upperFirst(list(theirs))} ${theirs.length > 1 || theirs[0] === 'the dates' ? 'are' : 'is'} from their message.` : 'Their message goes with this booking.'
    if (theirs.length) t.guessed = true
  }
  // Only one type can hold that many people, so there is nothing to ask.
  if (!draft.type && !types.length && draft.people !== null) {
    const fit = l.types.filter(x => x.sleeps >= draft.people!)
    if (fit.length === 1) draft.type = fit[0]!.id
  }
  if (cheapest && !draft.type && draft.from !== null) draft.type = cheapestFor(l, draft.from, draft.to!, draft.people ?? 1)
  // After the name, because of April Jones.
  const month = span || length !== null ? undefined : u.find(i => {
    if (!monthOf(w(t, i)) || ['until', 'to', 'from', 'before', 'after'].includes(w(t, i - 1))) return null
    const h = spansAt({ words: t.words, end, today: l.today, past: false }, i)[0]
    return h && { to: h.to, value: monthName(h.value.from) }
  })?.value
  // While somebody types, the last words may still become a date or a name: "next", "max", "0171".
  const grows = (i: number) => {
    const word = w(t, i)
    if (/^[+(\d]/.test(t.words[i]!.raw) || numberAt(t.words, i) || DATE_WORDS.includes(word) || ['next', 'this', 'last', 'end', 'rest', 'late', 'time'].includes(word)) return true
    return i === end - 1 ? isStrange(word) || beginsWord(word) : i === end - 2 && ALSO_NAMES.has(word)
  }
  const open = (i: number) => typing && i >= end - 5 && !clockAt(t, i, end) && !(i > from && (clockAt(t, i - 1, end)?.to ?? 0) > i) && !t.words.slice(i, end - 1).some(x => /[,;]/.test(x.after)) && grows(i)
  const rest: string[] = []
  let last = -1
  for (let i = from; i < end; i++) {
    if (!u.free(i) || AROUND.has(w(t, i)) || isOnly(t, i) || open(i)) continue
    // "Good morning", "right away"
    const polite = skip(t, i, end)
    if (polite) {
      i = polite - 1
      continue
    }
    // "she has a dog" is shown as one piece, with the small words in it.
    if (last >= 0 && u.free(last, i)) rest.push(`${rest.pop()} ${t.raw(last + 1, i + 1)}`)
    else rest.push(t.words[i]!.raw)
    last = i
  }
  const theirs = !!thread && !dated && draft.from !== null
  const missing: Missing[] = [...(draft.from === null ? ['dates' as const] : []), ...(draft.type === null ? ['type' as const] : []), ...(draft.people === null ? ['people' as const] : []), ...(draft.name ? [] : ['name' as const])]
  return { draft, missing, rest, source: walkIn ? 'Walk-in' : (source?.value ?? null), eta: eta !== null && eta < l.hotel.dayStarts ? eta + 1440 : eta, from: extra, day: span && (span.wrong ? span.wrong === ORDERED : nights === null && !theirs) ? span.from : null, nights: span || (draft.from !== null && !theirs) ? null : length, thread: thread?.id ?? null, ...(theirs && { datesFromMessage: true }), ...(children && { children }), ...(month && { month }), ...(wrong && { wrong }), ...(bare && length === null && !types.length && !room && { onlyName: true }) }
}
/** "8 to 10 Janu" already means January. */
const complete = (text: string) => text.replace(/(^|\s)(\p{L}{4,})$/u, (all, before: string, word: string) => {
  const could = DATE_WORDS.filter(d => d.startsWith(word.toLowerCase())).sort((a, b) => a.length - b.length)
  const [full] = could
  if (!full || full.length === word.length || !could.every(d => d.startsWith(full))) return all
  return before + (word === word.toLowerCase() ? full : full.charAt(0).toUpperCase() + full.slice(1))
})
const isWalkIn = (t: Talk) => /\bwalk[ -]?in\b/i.test(t.text)
/** Reads a booking out of a text while somebody types it. It never fails, it only knows more or less. */
export function draftFrom(text: string, look: Look): Found {
  try {
    const t = new Talk(complete(text.slice(0, 600)), { look, by: { id: '', name: '', role: 'desk' }, context: {}, entries: [] })
    return read(t, 0, t.words.length, true, isWalkIn(t))
  } catch {
    return { draft: { ...EMPTY }, missing: ['dates', 'type', 'people', 'name'], rest: [], source: null, eta: null, from: '', day: null, nights: null, thread: null }
  }
}
/** One line of a list of guests, or what an instruction says about all of them. Nobody types it any more, so every word counts. It never fails. */
export function lineOf(text: string, look: Look): Found {
  try {
    const t = new Talk(text.slice(0, 600), { look, by: { id: '', name: '', role: 'desk' }, context: {}, entries: [] })
    return read(t, 0, t.words.length)
  } catch {
    return { draft: { ...EMPTY }, missing: ['dates', 'type', 'people', 'name'], rest: [], source: null, eta: null, from: '', day: null, nights: null, thread: null }
  }
}
/** What somebody asks for in a letter: which nights, for how many people, in which type, and the words that say something else. */
export function askedFor(text: string, look: Look): { nights: { from: Day; to: Day } | null; day: Day | null; people: number | null; type: Id | null; rest: string[] } {
  const t = new Talk(text, { look, by: { id: '', name: '', role: 'desk' }, context: {}, entries: [] })
  const { draft, wrong, day, rest } = read(t, 0, t.words.length)
  const { from, to, people, type } = draft
  // "For two nights" does not say from when.
  const dated = t.words.some(x => /^\d+[./-]\d/.test(x.w) || (DATE_WORDS.includes(x.w) && !/^(night|day|week|month|year)s?$/.test(x.w)))
  return { nights: from === null || to === null || wrong || !dated ? null : { from, to }, day: wrong ? null : day, people, type, rest }
}

// ---- the order to book
/** A guest who was here before, by the number of a booking, so that nobody takes somebody else with that name. */
const byNumber = (l: Look, guest: Id) => `booking ${l.h.by('bookings', 'guest', guest).at(-1)?.ref}`
/** The same booking in words that are always understood. */
function asWords(l: Look, x: Found, change: Partial<Draft> = {}): string {
  const d = { ...x.draft, ...change }
  const g = d.guest ? l.h.get('guests', d.guest) : undefined
  return booking(l, { ...d, ...(g && { name: byNumber(l, g.id), email: d.email === g.email ? '' : d.email, phone: d.phone === g.phone ? '' : d.phone }), source: x.source, eta: x.eta })
}
const nightWords = ['one night', 'two nights', 'three nights', '4 nights', '5 nights', '6 nights', '7 nights']
/** Asks for one detail that is missing. The form opens with everything that is known. */
function ask(t: Talk, x: Found, end: number): Reply {
  const l = t.look
  const d = x.draft
  const more = (words: string) => `${t.text.slice(0, t.words[end - 1]!.to)}, ${words}${t.text.slice(t.words[end - 1]!.to)}`
  const reply = (text: string, choose: Choice[] = []): Reply => say(text, { draft: d, ...(choose.length && { choose }), ...(d.from !== null && d.to !== null && { show: { from: d.from, to: d.to } }) })
  switch (x.missing[0]!) {
    case 'dates': {
      if (x.day !== null) return reply(`How many nights from ${l.day(x.day)}?`, [1, 2, 3, 7].map(n => ({ text: count(n, 'night'), sub: `Until ${l.day(x.day! + n)}`, ask: more(nightWords[n - 1]!) })))
      const stay = (text: string, from: Day, nights: number): Choice => ({ text, sub: l.span(from, from + nights), ask: more(`${l.day(from)} to ${l.day(from + nights)}`) })
      if (x.nights) return reply(`${upperFirst(count(x.nights, 'night'))} from which day?`, [stay('Today', l.today, x.nights), stay('Tomorrow', l.today + 1, x.nights)])
      if (x.month) return reply(`For which nights in ${x.month}?`)
      return reply('For which nights?', [stay('Tonight', l.today, 1), stay('Tomorrow', l.today + 1, 1), stay('Two nights from today', l.today, 2)])
    }
    case 'type': {
      const fit = l.types.filter(x => x.sleeps >= (d.people ?? 1))
      if (!fit.length) return reply(`No room here sleeps ${d.people}. The largest sleeps ${Math.max(0, ...l.types.map(x => x.sleeps))}. Make one booking for each room.`)
      const free = fit.map(x => ({ x, n: l.canSell(x.id, d.from!, d.to!) })).filter(o => o.n > 0)
      if (!free.length) return none(t, x)
      return reply('Which room type?', free.slice(0, 4).map(({ x: type, n }) => ({ text: type.name, sub: `${l.inAll(type.id, d.from!, d.to!, d.people, true)}, ${n} free`, ask: more(type.name) })))
    }
    case 'people': {
      const least = 1 + (x.children ?? 0)
      // Two adults and two children in a room for two: that it is too small comes next.
      const most = Math.max(Math.min(least + 3, d.type ? l.type(d.type).sleeps : 4), x.children ? least + 1 : least)
      return reply(x.children ? 'How many people, with the children?' : 'How many people?', Array.from({ length: most - least + 1 }, (_, i) => ({ text: sayPeople(least + i), ask: more(sayPeople(least + i)) })))
    }
    case 'name':
      return reply('What is the name of the guest?')
  }
}
/** No room of that kind is free: the same type on other days, or another type on the same days. */
function none(t: Talk, x: Found, error = ''): Reply {
  const l = t.look
  const d = x.draft
  const [from, to] = [d.from!, d.to!]
  const n = to - from
  const people = d.people ?? 1
  const free = (type: Id, day: Day) => day >= l.today && l.canSell(type, day, day + n) > 0 && l.minStay(type, day) <= n
  const choose: Choice[] = l.types.filter(y => y.id !== d.type && y.sleeps >= people && free(y.id, from)).slice(0, 2).map(y => ({ text: y.name, sub: `Same nights, ${l.inAll(y.id, from, to, people, true)}`, ask: asWords(l, x, { type: y.id, room: null }) }))
  const types = d.type ? [l.type(d.type)] : l.types.filter(y => y.sleeps >= people)
  for (const by of [1, -1, 2, -2, 3, -3, 4, -4, 5, 6, 7]) {
    const y = types.find(y => y.sleeps >= people && free(y.id, from + by))
    if (choose.length > 2 || !y) continue
    choose.push({ text: l.span(from + by, to + by), sub: `${y.name}, ${l.inAll(y.id, from + by, to + by, people, true)}`, ask: asWords(l, x, { type: y.id, room: null, from: from + by, to: to + by }) })
  }
  return say(`${error || `No room for ${sayPeople(people)} is free for all those nights.`}${choose.length ? ' This would work.' : ''}`, { ...(choose.length && d.name && { choose }), draft: d, show: { from, to } })
}

/** Somebody who has a booking here gets one more. */
function onceMore(t: Talk, who: Who, more: string): Reply | null {
  if (!who.bookings.length || who.kind === 'room') return null
  const next = new Talk(`book a room for booking ${bookingOf(t, who).ref}${more && `, ${more}`}`, t)
  return book(next, 1, next.words.length, false)
}
/** "Offer for Ann Lee, King, 3 to 5 January": what it would cost, and nothing is booked yet. */
function quote(t: Talk, from: number, end: number): Reply | null {
  const l = t.look
  // "Quote for a king" is a question about the price.
  if (!read(t, from, end).draft.name) return null
  const r = book(t, from, end, false)
  const s = r?.steps?.[0]
  if (s?.job !== 'newBooking') return r
  const { type, from: start, to, people } = s.args
  return say(`${l.type(type).name} costs ${l.costs(type, start, to, people)} from ${l.span(start, to)}. I cannot send an offer, but I can book it.`, { choose: [{ text: 'Book it', ask: `book ${t.raw(from, end)}` }], show: { from: start, to } })
}
/** "3 rooms", "3 kings". But "2 queens" can be one room with two beds, and "for 2, king" is about two people. */
const several = (t: Talk, from: number, end: number) => t.words.slice(from, end).some((_, k) => {
  const n = numberAt(t.words.slice(0, end), from + k)
  // "25 to 28 king" are days.
  if (!n || n.n < 2 || t.words[n.to - 1]!.after || TO.test(w(t, from + k - 1)) || t.words[from + k - 1]?.after === '-') return false
  return ['rooms', 'room', 'bookings'].includes(w(t, n.to)) || (typesAt(t.look, t.words, n.to, end).length > 0 && !typesAt(t.look, t.words, from + k, end).length)
})
const ONE_EACH = 'One booking is for one room. Say it once for each room.'
function book(t: Talk, from: number, end: number, walkIn: boolean): Reply | null {
  const l = t.look
  if (several(t, from, end)) return say(ONE_EACH, { lost: true })
  const x = read(t, from, end, false, walkIn)
  const d = x.draft
  if (x.wrong) return say(x.wrong, { draft: d })
  const first = d.from ?? x.day
  if (first !== null && first < l.today) return say(`${l.day(first)} is over. Choose a day from today on.`, { draft: { ...d, from: null, to: null } })
  if (!d.name && !d.type && d.from === null && d.people === null && !d.room && x.rest.length) return null
  if (x.rest.length) return say(`I am not sure about ${list(x.rest.map(r => `"${r}"`))}. Please check the details.`, { draft: d, lost: true })
  if (d.people !== null && d.people > Math.max(0, ...l.types.map(y => y.sleeps))) return ask(t, { ...x, missing: ['type'], draft: { ...d, type: null } }, end)
  if (x.missing.length) return ask(t, x, end)
  const [start, to, type] = [d.from!, d.to!, l.type(d.type!)]
  if (type.sleeps < d.people!) {
    const bigger = l.types.filter(y => y.sleeps >= d.people! && l.canSell(y.id, start, to) > 0)
    return say(`${type.name} sleeps ${type.sleeps}.`, { draft: d, choose: bigger.slice(0, 3).map(y => ({ text: y.name, sub: `Sleeps ${y.sleeps}, ${l.inAll(y.id, start, to, d.people, true)}`, ask: asWords(l, x, { type: y.id, room: null }) })) })
  }
  const room = d.room ?? l.pickRoom(type.id, start, to)?.id ?? null
  const steps = [step('newBooking', { guest: d.guest, name: d.name, email: d.email, phone: d.phone, type: type.id, from: start, to, people: d.people!, room, source: x.source ?? 'Phone', eta: x.eta, note: d.note, ...(x.thread && { thread: x.thread }) })]
  // "Book a king for Elena" could be the Elena who was here before.
  const same = d.guest ? [] : called(t, d.name).slice(0, 3)
  // The step says who, where and when. This is the rest of what was understood.
  const known = d.guest ? l.h.get('guests', d.guest) : undefined
  const rest = [x.children && `${x.children === d.people ? 'all' : x.children} of them children`, x.eta !== null && `arriving about ${sayTime(x.eta)}`, x.source && x.source !== 'Phone' && (x.source === 'Walk-in' ? 'walk-in' : `booked through ${x.source}`), d.email && d.email !== known?.email && `email ${d.email}`, d.phone && d.phone !== known?.phone && `phone ${d.phone}`].filter(Boolean).join(', ')
  const r = plan(t, steps, { say: [rest && `${upperFirst(rest)}.`, x.from, d.note && `Note: "${d.note}"`].filter(Boolean).join(' '), show: { from: start, to, ...(room && { rooms: [room] }) }, ...(same.length && { choose: same.map(g => ({ text: `It is ${g.name}`, sub: g.email || g.phone || knownFor(t, g), ask: asWords(l, x, { guest: g.id, email: d.email || g.email, phone: d.phone || g.phone }) })) }) })
  return r.steps ? r : r.choose ? { ...r, draft: d } : none(t, x, r.say)
}
const free = (f: Fit, n = 0) => f.where('TEXT', n)!

export const bookingRules: Rule[] = [
  order(`
    (book|reserve)
    [make|create|add|enter|take] [new] (booking|reservation)
    [(i|we) (have|have got|got)] [new] walk in
  `, () => say('Who is coming, when, and for how many people?', { draft: { ...EMPTY } })),
  order(`
    walk in [with|for|is] TEXT
    (we have|there is|add|new|book in|book) walk in [with|for] TEXT
    TEXT walk in
    book in TEXT
    check in new guest TEXT
  `, (f, t) => book(t, free(f).from, free(f).to, true)),
  // "New guest in 105" asks who comes next. With a day in it, it is a booking.
  order('[add] new guest TEXT', (f, t) => {
    const { from, to } = free(f)
    const { draft, day } = read(t, from, to)
    return draft.from === null && day === null ? null : book(t, from, to, false)
  }),
  order(`
    (book|reserve) TEXT
    [make|create|add|enter|take] [new] (booking|reservation) [for|with] TEXT
    (keep|hold|block) ROOM for TEXT
    (keep|hold|save) (room|TYPE) for TEXT
    (i|we) (need|want|would like) (room|TYPE) TEXT
  `, (f, t) => {
    const from = (f.where('ROOM') ?? f.where('TYPE') ?? free(f)).from
    // "The booking of Elena" and "booking 4260" are there already.
    const isThere = w(t, from) === 'of' || (/^(booking|reservation)$/.test(w(t, from - 1)) && !!t.look.bookingNumbered(w(t, from)))
    return isThere ? null : book(t, from, free(f).to, isWalkIn(t))
  }),
  order(`
    [(make|create|add|enter|take|we have|i have)] [new] group (booking|reservation)
    (book|reserve) for [a] group
  `, () => say('Each room has a booking of its own. Who comes into the first one, when, and for how many people?', { draft: { ...EMPTY } })),
  order('[(make|create|write|send)] (offer|quote) for TEXT', (f, t) => quote(t, free(f).from, free(f).to)),
  // The same guest once more. Everything else about the new stay is asked as usual.
  wish(`
    GUEST (wants|want|would like) to book [again] [TEXT]
    GUEST (books|is booking) [again] [TEXT]
    GUEST (wants|want|needs|need|would like) another (booking|reservation|stay) [TEXT]
    [(make|create|add|enter)] (another|second|next) (booking|reservation|stay) for GUEST [TEXT]
    book (another (stay|room|booking)|again) for GUEST [TEXT]
  `, (f, t) => {
    const c = f.where('TEXT')
    return onceMore(t, f.the('GUEST'), c ? t.raw(c.from, c.to) : '')
  }),
  // "Elena is coming back at 5 pm" is only a walk through the town. With a day it is another stay.
  wish(`
    GUEST ((wants|want|would like) to (come back|come again|return|stay again)|(comes|is coming) (back|again)|returns|is returning) (STAY|NIGHTS|DAY)
    GUEST ((wants|want|would like) to (come back|come again|return|stay again)|(comes|is coming) (back|again)|returns|is returning) (STAY|NIGHTS|DAY) for TEXT
  `, (f, t) => {
    const c = f.where('STAY') ?? f.where('NIGHTS') ?? f.where('DAY')
    return onceMore(t, f.the('GUEST'), t.raw(c!.from, f.to))
  }),
  wish(`
    NAME (wants|want|would like) [to] (book|reserve) TEXT
    NAME (wants|want|would like|needs|need|is looking for|takes|gets|is taking) (room|TYPE) TEXT
    NAME is here [and wants room] [for] TEXT
  `, (f, t) => {
    const c = f.where('NAME')!
    // Somebody who already has a booking wants something else.
    if (catchers.GUEST(t, c.from, c.to).some(h => h.to === c.to && h.value.bookings.some(b => b.status === 'in' || b.status === 'booked')) || staffAt(t.look, t.words, c.from, c.to).length) return null
    if (!t.words.slice(c.from, c.to).every(x => isStrange(x.w) || /^\p{Lu}/u.test(x.raw))) return null
    return book(t, f.from, f.to, f.said(t, 'here'))
  }),
  // Nobody has asked for the name yet.
  wish(`
    (somebody|someone|(new|another|) guest|lady|man|woman|gentleman|family|PEOPLE) [(at|in) (desk|front desk|reception|lobby|door)] (wants|want|needs|need|asks for|would like|is looking for|are looking for) (room|TYPE)
    (somebody|someone|(new|another|) guest|lady|man|woman|gentleman|family|PEOPLE) [(at|in) (desk|front desk|reception|lobby|door)] (wants|want|needs|need|asks for|would like|is looking for|are looking for) (room|TYPE) TEXT
  `, (f, t) => {
    const room = f.where('TYPE')?.from ?? t.words.findIndex((x, i) => i > f.from && x.w === 'room')
    return book(t, f.get('PEOPLE') ? f.from : room, f.to, f.said(t, 'desk', 'reception', 'lobby', 'door'))
  }),
]
/** "King tonight, Ann Lee, vegan": surely a booking, only with a word that has no place in it. The form opens, and nothing is done. */
export function nearlyBooking(t: Talk): Reply | null {
  const { draft: d, rest, wrong } = read(t, 0, t.words.length)
  const odd = new Talk(rest.join(' '), t).words.filter(x => !AROUND.has(x.w))
  return d.type && (d.name || d.people) && (d.from !== null || wrong) && odd.length > 0 && odd.length < 4 && odd.every(x => isStrange(x.w) || isWish(x.w)) ? book(t, 0, t.words.length, false) : null
}
/** "Two queens for José, 8 to 10 January, 4 people": no word says "book", but it can be nothing else. */
export function bareBooking(t: Talk): Reply | null {
  // "Who wants to book a king" is a question.
  if (/^(who|what|which|when|where|why|how|did|do|does|is|are|was|were|has|have)$/.test(w(t, 0))) return null
  const x = read(t, 0, t.words.length)
  const d = x.draft
  // "Dana" asks about her, also when her message says what she would like.
  if (x.onlyName) return null
  if (d.name && d.from !== null && several(t, 0, t.words.length)) return say(ONE_EACH, { lost: true })
  const enough = d.type || d.people || (d.to !== null && d.name.includes(' '))
  if (x.rest.length || !d.name || !enough) return null
  // "Two queens for José, 31 February" and "King tomorrow, Ann Lee": what is missing or cannot be is said.
  if (x.wrong || (d.from === null && x.day !== null && d.type && !called(t, d.name).length)) return book(t, 0, t.words.length, false)
  if (d.from === null) return null
  const l = t.look
  const own = d.guest && d.to !== null && !d.type && !d.people ? l.h.by('bookings', 'guest', d.guest).find(b => b.status === 'booked') : undefined
  if (!own) {
    t.guessed = true
    return book(t, 0, t.words.length, false)
  }
  // Only a name and other dates: a change, or one more booking.
  const dates = `${l.day(d.from)} to ${l.day(d.to!)}`
  return say(x.from, { choose: [{ text: 'Change the dates', sub: l.span(d.from, d.to!), ask: `change the dates of booking ${own.ref} to ${dates}` }, { text: 'Make another booking', sub: l.span(d.from, d.to!), ask: `book a room for ${d.name}, ${dates}` }], show: { booking: own.id, part: 'stay' } })
}
