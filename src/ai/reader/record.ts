// The record: what was done today and by whom, and how to take something back.
import type { JobName } from '@/core/jobs'
import { iso, sayTime, type Day } from '@/core/days'
import { ruleOf } from '@/core/run'
import type { Entry, Id } from '@/core/types'
import { count, list, plain } from '@/core/words'
import type { Reply, Row } from '../types'
import { numbers, toClean } from './about-rooms'
import { open, roomIn, rows, say, stop } from './help'
import type { Fit } from './grammar'
import { question, type Rule } from './rule'
import { catchers } from './slots'
import type { Talk } from './talk'

const record = { show: { screen: 'record' as const } }
/** The page of the record with only what belongs together, as its address says it. */
const only = (at: { who?: Id | null; what?: string; in?: string | null; day?: string | null }) => ({ show: { screen: 'record' as const, at: Object.fromEntries(Object.entries(at).flatMap(([k, v]) => (v ? [[k, v]] : []))) } })
const FAR = 'I cannot find that among the last changes. The record shows everything.'
const unknown = say(FAR, { ...record, lost: true })
/** The page has older changes than the ones that are here. If a room or a colleague was named, it shows only theirs. */
function pageFor(t: Talk, from: number, end: number) {
  const at = t.words.slice(from, end).map((_, i) => from + i)
  const room = at.flatMap(i => catchers.ROOM(t, i, end)).find(h => h.value.room)?.value
  const who = at.flatMap(i => catchers.STAFF(t, i, end)).find(h => h.value.staff.length === 1)?.value.staff[0]
  return room ? only({ in: roomIn(t, room).number }) : who ? only({ who: who.id }) : record
}
/** What takes a guest out of their room. */
const AWAY: readonly string[] = ['moveGuest', 'swapRooms', 'checkOut', 'cancel', 'noShow'] satisfies JobName[]
/** Words for what was done, and the jobs they can mean. */
const KINDS: [RegExp, JobName[]][] = [
  [/^mov(e|es|ed|ing)$/, ['moveGuest', 'swapRooms']],
  [/^swap/, ['swapRooms']],
  [/^cancel/, ['cancel']],
  [/^refund/, ['refund']],
  [/^discount/, ['discount']],
  [/^charg/, ['charge']],
  [/^(pay|paid|pays|payment|payments)$/, ['pay']],
  [/^(clos(e|ed|es|ing|ure)|block(ed|ing)?)$/, ['block', 'openOn', 'thread']],
  [/^(open(ed|ing)?|reopen(ed|ing)?|unblock(ed|ing)?)$/, ['unblock', 'openOn', 'thread']],
  [/^(prices?|rates?|raised?|lower(ed)?|agreed|agreement)$/, ['setPrice', 'agree']],
  [/^(minimum|shortest)$/, ['minStay']],
  [/^notes?$/, ['note']],
  [/^clean(ed|ing)?$/, ['clean', 'cleaner', 'cleanFirst']],
  [/^(gave|give)$/, ['cleaner', 'moveGuest']],
  [/^(assign(ed|ment)?|lists?)$/, ['cleaner']],
  [/^(ill|sick|absence|away|shift)$/, ['shift']],
  [/^(book(ed|ing)?|reservation|reserved)$/, ['newBooking', 'cancel', 'bringBack', 'changeDates', 'editBooking', 'agree']],
  [/^(messages?|sent|send|text(ed)?|emails?)$/, ['message']],
  [/^(conversation|enquiry|answered)$/, ['thread']],
  [/^check(ed)?$/, ['checkIn', 'checkOut', 'notHere', 'bringBack']],
  [/^wait(s|ed|ing)?$/, ['waits']],
  [/^(dates?|extend(ed)?|extension|stay|nights?)$/, ['changeDates']],
  [/^disturb/, ['dnd']],
  [/^(report(s|ed)?|problem|fault|broken)$/, ['notice', 'noticeDone', 'block']],
  [/^types?$/, ['addType', 'setType', 'dropType', 'setRoom']],
  [/^(phone|contact|email|name)$/, ['editGuest', 'setHotel']],
  [/^(arrival|people|persons|source)$/, ['editBooking']],
  [/^(times?|hours|currency|facts?)$/, ['setHotel', 'editBooking']],
]
/** "Check in" and "check out" are not the same, although "in" and "out" say nothing elsewhere. */
const AFTER_CHECK: Record<string, JobName[]> = { in: ['checkIn', 'notHere'], out: ['checkOut', 'bringBack'] }
/** Words that say nothing about which change is meant. */
const EMPTY = new Set('the a an of for from to in into on at with by being last latest newest previous change changes changed my our that this it what was were did do does done room rooms guest guests thing one please again back out just now recent and s is has have been has her his their him them she he they who when day hotel new another different action step order set put edited touched updated'.split(' '))

const lines = (e: Entry) => e.lines.join('. ')
const bare = (text: string) => plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')
const textOf = (e: Entry) => ` ${bare(lines(e))} `
const madeOn = (t: Talk, e: Entry): Day => {
  const c = t.look.clock(e.at)
  return c.minutes < t.look.hotel.dayStarts ? c.day - 1 : c.day
}
/** Whether every word between the two places fits this entry: a name or a number in it, or a kind of change. */
function fitsEntry(t: Talk, e: Entry, from: number, end: number): boolean {
  const text = textOf(e)
  return t.words.slice(from, end).every((w, i, all) => {
    const check = /^check(ed)?$/.test(all[i - 1]?.w ?? '') && AFTER_CHECK[w.w]
    if (check) return check.some(j => e.jobs.includes(j))
    if (EMPTY.has(w.w)) return true
    if (w.w === 'today') return madeOn(t, e) === t.look.today
    if (w.w === 'yesterday') return madeOn(t, e) === t.look.today - 1
    if (plain(e.by).split(' ').includes(w.w)) return true
    if (text.includes(` ${bare(w.w)} `)) return true
    return KINDS.some(([words, jobs]) => words.test(w.w) && jobs.some(j => e.jobs.includes(j)))
  })
}
/** Real changes: not the taking back, not what was already taken back, and not that somebody joined or has a new password. */
const isChange = (e: Entry) => (e.undo === 'yes' || e.undo === 'final') && !e.jobs.includes('signIn')
const when = (t: Talk, e: Entry) => {
  const day = madeOn(t, e)
  return `${sayTime(t.look.clock(e.at).minutes)}${day === t.look.today ? '' : ` on ${t.look.day(day)}`}`
}
const byWhom = (t: Talk, e: Entry) => `${e.via === 'ai' ? `Guest AI, asked by ${e.by === t.by.name ? 'you' : e.by}` : e.by === t.by.name ? 'You' : e.by}, at ${when(t, e)}: ${lines(e)}`
const row = (t: Talk) => (e: Entry): Row => ({ text: lines(e), sub: `${e.via === 'ai' ? `Guest AI for ${e.by}` : e.by}, ${when(t, e)}` })

/** Takes one change back. Anything that is not plainly the person's own last order is shown first. */
function takeBack(t: Talk, e: Entry): Reply {
  const l = t.look
  const what = lines(e)
  if (e.undo === 'undone') return say(`That was already taken back: ${what}`, record)
  if (e.undo !== 'yes') {
    // What was done in the same breath as a message can still be taken back.
    const other = t.entries.find(x => x.version === e.version && x.id !== e.id && x.undo === 'yes')
    if (other) return { ...takeBack(t, other), unsure: true, say: `The message was sent and stays. This can be taken back: ${lines(other)}` }
    return say(`This cannot be taken back: ${what}`, record)
  }
  const mine = e.by === t.by.name
  const old = madeOn(t, e) !== l.today
  const asks = e.jobs.some(j => ruleOf(l.hotel, j as JobName) !== 'do')
  const unsure = !mine || old || asks
  return { say: `${mine ? 'Taking back' : `${e.by} did this at ${when(t, e)}`}: ${what}`, undo: e.id, ...(unsure && { unsure: true }) }
}
/** "Oops": what this person changed a moment ago, to be taken back with one yes. */
export function regret(t: Talk, minutes: number): Reply | null {
  const e = t.entries.find(e => e.by === t.by.name && isChange(e))
  if (!e || t.look.now - e.at > minutes * 60_000) return null
  const r = takeBack(t, e)
  return r.undo ? { ...r, unsure: true, say: `Should I take this back? ${lines(e)}` } : r
}
function last(t: Talk): Reply {
  const mine = t.entries.find(e => e.by === t.by.name && isChange(e))
  const e = mine ?? t.entries.find(isChange)
  return e ? takeBack(t, e) : say('There is nothing to take back.', record)
}
/** The last change that took somebody away from where they were. */
const tookAway = (t: Talk, from: number, to: number) => t.entries.find(e => isChange(e) && e.jobs.some(j => AWAY.includes(j)) && fitsEntry(t, e, from, to))
/** Their last move, to be taken back as a whole after a yes. null: that is not possible. */
export function moveBack(t: Talk, from: number, to: number): Reply | null {
  const e = tookAway(t, from, to)
  return e?.undo === 'yes' ? { ...takeBack(t, e), unsure: true } : null
}
function named(t: Talk, from: number, end: number): Reply {
  const words = t.words.slice(from, end)
  if (words.every(w => EMPTY.has(w.w))) return last(t)
  const all = t.entries.filter(e => (isChange(e) || e.undo === 'undone') && fitsEntry(t, e, from, end))
  const e = all.find(isChange) ?? all[0]
  return e ? takeBack(t, e) : unknown
}

interface Span {
  day: Day
  words: string
  /** A part of that day, or all of it. */
  has(e: Entry): boolean
}
/** "Today", "yesterday", "this morning", "last night", "since 2 pm", "in the last hour" */
function spanOf(t: Talk, f: Fit): Span {
  const l = t.look
  const night = f.said(t, 'night', 'overnight') && !f.said(t, 'tonight')
  const day = f.get('PASTDAY')?.day ?? (f.said(t, 'yesterday') || night ? l.today - 1 : l.today)
  const words = day === l.today ? 'today' : day === l.today - 1 ? 'yesterday' : `on ${l.day(day)}`
  const at = (e: Entry) => l.clock(e.at).minutes
  // After midnight it is still the evening of the same day of the hotel.
  const late = (e: Entry) => at(e) < l.hotel.dayStarts
  const part = (name: string, from: number, to: number): Span => ({ day, words: day === l.today ? `this ${name}` : day === l.today - 1 ? `yesterday ${name}` : `${words} in the ${name}`, has: e => at(e) >= from && at(e) < to })
  if (night) return { day, words: 'last night', has: e => at(e) >= 18 * 60 || late(e) }
  if (f.said(t, 'morning')) return part('morning', l.hotel.dayStarts, 720)
  if (f.said(t, 'afternoon')) return part('afternoon', 720, 18 * 60)
  if (f.said(t, 'evening', 'tonight')) return { ...part('evening', 0, 0), has: e => at(e) >= 18 * 60 || late(e) }
  const c = f.get('TIME')
  if (c || f.said(t, 'noon', 'lunch')) {
    // "Since 2" is the last time that the clock showed it.
    const from = !c ? 720 : c.sure ? c.at % 1440 : c.at + 720 <= l.time ? c.at + 720 : c.at
    return { day, words: `since ${sayTime(from)}`, has: e => at(e) >= from || late(e) }
  }
  if (f.said(t, 'hour', 'hours')) {
    const n = f.get('NUMBER') ?? 1
    return { day, words: n === 1 ? 'in the last hour' : `in the last ${n} hours`, has: e => e.at >= l.now - n * 3_600_000 }
  }
  return { day, words, has: () => true }
}

/** What somebody did on a day, newest first. */
function did(t: Talk, f: Fit, who: 'ai' | 'all' | { id: Id; name: string }): Reply {
  const l = t.look
  const { day, words, has } = spanOf(t, f)
  const all = t.entries.filter(e => isChange(e) && madeOn(t, e) === day && has(e) && (who === 'all' || (who === 'ai' ? e.via === 'ai' : e.by === who.name)))
  const page = only({ who: who === 'all' ? null : who === 'ai' ? 'ai' : who.id, day: day < l.today ? iso(day) : null })
  // The newest entries are all that is here. An older day may be in the record all the same.
  const oldest = t.entries[t.entries.length - 1]
  const partly = !!oldest && madeOn(t, oldest) >= day && t.entries.length >= 20
  const name = who === 'ai' ? 'Guest AI' : who === 'all' ? '' : who.name === t.by.name ? 'You' : who.name
  if (!all.length) return say(partly ? 'That is further back than I can see here. The record shows everything.' : who === 'all' ? `Nothing was changed ${words}.` : `${name} changed nothing ${words}.`, { ...page, looked: ['The record'] })
  return say(`${who === 'all' ? `There ${all.length === 1 ? 'was' : 'were'} ${count(all.length, 'change')}` : `${name} made ${count(all.length, 'change')}`} ${words}.`, { ...rows(all, row(t)), ...page, looked: ['The record'] })
}
/** "What did I miss": what the others changed since this person changed something themselves. */
function missed(t: Talk): Reply {
  const mine = t.entries.findIndex(e => e.by === t.by.name)
  const since = mine < 0 ? null : t.entries[mine]!
  const all = (since ? t.entries.slice(0, mine) : t.entries.filter(e => madeOn(t, e) === t.look.today)).filter(e => isChange(e) && e.by !== t.by.name)
  const from = since ? `since your last change at ${when(t, since)}` : 'today'
  if (!all.length) return say(`Nobody else has changed anything ${from}.`, { ...record, looked: ['The record'] })
  return say(`${count(all.length, 'change')} by others ${from}.`, { ...rows(all, row(t)), ...record, looked: ['The record'] })
}
/** "Which guests were moved": who has another room than before. */
function movedGuests(t: Talk, f: Fit): Reply {
  const { day, words, has } = spanOf(t, f)
  const all = t.entries.filter(e => isChange(e) && madeOn(t, e) === day && has(e)).flatMap(e => e.lines.filter(x => /^(Moved .+ from |Swapped )/.test(x)).map(text => ({ ...e, lines: [text] })))
  const page = { ...only({ what: 'Guests', day: day < t.look.today ? iso(day) : null }), looked: ['The record'] }
  return say(all.length ? `${count(all.length, 'change')} of room ${words}.` : `Nobody changed rooms ${words}.`, { ...rows(all, row(t)), ...page })
}
/** What the page of the record can show by itself. */
const PARTS: Record<string, string> = { money: 'Money', payments: 'Money', bills: 'Money', prices: 'Prices', rates: 'Prices', rooms: 'Rooms', cleaning: 'Rooms', messages: 'Messages', guests: 'Guests', bookings: 'Guests', hotel: 'Hotel', settings: 'Hotel' }
/** On the page of the record: "only money", "filter by Marco", "show everything again" */
function filtered(t: Talk, f: Fit): Reply | null {
  if (t.context.screen !== 'record') return null
  const room = f.get('ROOM')
  const staff = f.get('STAFF')?.staff[0]
  if (room) {
    const { number } = roomIn(t, room)
    return open(say(`Here is everything about ${number}.`, only({ in: number })))
  }
  if (staff) return open(say(`Here is what ${staff.name} did.`, only({ who: staff.id })))
  if (f.said(t, 'you', 'yours', 'ai')) return open(say('Here is what Guest AI did.', only({ who: 'ai' })))
  if (f.said(t, 'i', 'me', 'my', 'mine')) return open(say('Here is what you did.', only({ who: t.by.id })))
  const what = Object.keys(PARTS).find(w => f.said(t, w))
  if (what) return open(say(`Here is what was changed about ${what === 'hotel' ? 'the hotel' : what}.`, only({ what: PARTS[what] })))
  return open(say('Here is the whole record.', only({})))
}
/** The rooms that were marked as clean today. */
function cleaned(t: Talk): Reply {
  const l = t.look
  const all = t.entries.filter(e => isChange(e) && madeOn(t, e) === l.today).flatMap(e => e.lines).flatMap(x => /^Marked (.+) as "clean/.exec(x)?.[1] ?? [])
  const rooms = l.rooms.filter(r => all.includes(r.number))
  const left = toClean(l).length
  const still = left ? `${count(left, 'room')} still ${left === 1 ? 'has' : 'have'} to be cleaned.` : 'Nothing is left to clean.'
  return say(`${rooms.length ? `${count(rooms.length, 'room')} ${rooms.length === 1 ? 'was' : 'were'} marked as clean today: ${numbers(rooms)}.` : 'No room was marked as clean today.'} ${still}`, { show: { rooms: rooms.map(r => r.id) }, looked: ['The record', 'Cleaning lists'] })
}
/** "Who is the fastest": nobody measures that. How many rooms each of them has marked as clean today is known. */
function whoCleaned(t: Talk): Reply {
  const by = new Map<string, Set<string>>()
  for (const e of t.entries) if (isChange(e) && madeOn(t, e) === t.look.today) for (const x of e.lines) {
    const room = /^Marked (.+) as "clean"/.exec(x)?.[1]
    if (room) by.set(e.by, (by.get(e.by) ?? new Set()).add(room))
  }
  const all = [...by].sort((a, b) => b[1].size - a[1].size)
  const look = { show: { screen: 'housekeeping' as const }, looked: ['The record'] }
  if (!all.length) return say('Nobody has marked a room as clean today.', look)
  const [first, second] = all
  const most = second && second[1].size === first![1].size ? `${list(all.filter(x => x[1].size === first![1].size).map(x => x[0]))} have marked the most rooms as clean today: ${first![1].size} each.` : `${first![0]} has marked the most rooms as clean today: ${first![1].size}.`
  return say(most, { ...rows(all, ([name, rooms]) => ({ text: name, sub: `${count(rooms.size, 'room')}: ${list([...rooms])}` })), ...look })
}
/** "History of the room", "what happened with her": what is open on the screen, by its number or name. */
function onScreen(t: Talk, room: boolean): string {
  const l = t.look
  const b = l.booking(t.context.booking)
  return (room || !b ? (l.room(t.context.room) ?? (b && l.roomOf(b)))?.number : l.name(b)) ?? ''
}
/** "What happened in 109": every change with these words in it, newest first. */
function about(t: Talk, from: number, end: number): Reply | null {
  const words = t.words.slice(from, end).map(w => w.w)
  const open = words.every(w => EMPTY.has(w)) ? onScreen(t, words.includes('room')) : null
  if (open === '') return null
  const all = t.entries.filter(e => isChange(e) && (open ? textOf(e).includes(` ${bare(open)} `) : fitsEntry(t, e, from, end)))
  const page = { ...pageFor(t, from, end), looked: ['The record'] }
  if (!all.length) return say(FAR, page)
  return say(all.length === 1 ? byWhom(t, all[0]!) : `${count(all.length, 'change')}, the newest first.`, { ...(all.length > 1 && rows(all, row(t))), ...page })
}
/** "Who moved Elena", "when was 109 closed", "did you close 109" */
function whoDid(t: Talk, f: Fit): Reply | null {
  const { from, to: end } = f.where('TEXT')!
  const by = f.get('STAFF')?.staff[0]?.name
  // Only what is over is in the record: "who moved", not "who moves".
  const words = t.words.slice(from, end).map(w => w.w)
  const kind = (w: string) => KINDS.some(([k]) => k.test(w))
  // "Did not come, charge one night" is no question.
  if (words[0] === 'not' && !f.said(t, 'when', 'why')) return null
  // "Who changed Elena" asks for everything that was changed about them.
  if (['changed', 'edited', 'touched', 'updated'].includes(words[0]!) && words.length > 1 && !words.some(kind) && isNamed(t, from + 1, end)) return about(t, from + 1, end)
  const past = f.said(t, 'did') ? words.some(kind) : words.some(w => /ed$|^(paid|sent|gave)$/.test(w) && kind(w)) || (words.some(w => ['changed', 'set', 'put'].includes(w)) && words.some(kind))
  if (!past) return null
  const e = t.entries.find(e => isChange(e) && (!by || e.by === by) && fitsEntry(t, e, from, end))
  // "Has he checked out, Tomas" asks about Tomas and not about the record.
  if (!e && ['he', 'she', 'they'].includes(words[0]!)) return null
  const page = { ...pageFor(t, from, end), looked: ['The record'] }
  if (!e) return say(FAR, page)
  return say(`${byWhom(t, e)}${f.said(t, 'why') && e.asked ? `. The words were: "${e.asked}"` : ''}`, page)
}
/** Whether a guest, a room or a colleague is named there. */
const isNamed = (t: Talk, from: number, end: number) => t.words.some((_, i) => i >= from && i < end && [catchers.GUEST, catchers.OWNER, catchers.ROOM, catchers.STAFF].some(each => each(t, i, end).length > 0))

function oneByOne(t: Talk): Reply {
  const newest = last(t)
  return say('One thing after the other, please. I can take back one change at a time.', { ...record, ...(newest.undo && { choose: [{ text: 'Take back the last one', sub: newest.say.replace(/^[^:]*: /, ''), ask: 'undo the last change' }] }) })
}

const WRONG = '(it|that|this) was (wrong|not right|mistake|my mistake|error|not what i (wanted|meant|said))'
const OOPS = '[sorry|oops|no|wait|no wait|stop]'
const PART = '(morning|afternoon|evening|night)'
const DAY = `[(this ${PART}|yesterday ${PART}|last night|overnight|tonight|since (TIME|noon|lunch)|in last (hour|NUMBER hours)|today|yesterday|[on] PASTDAY|so far|so far today|just now)]`
export const recordRules: Rule[] = [
  question('(redo|redo that|redo it|do it again|do that again|repeat that|once more|again|undo undo|undo what you undid)', () => stop('What should I do again? Say it once more.')),
  question(`
    ${OOPS} (undo|revert|undo it|undo that|undo this|revert that|revert it|take that back|take it back|take this back|roll back|roll that back|roll it back|reverse that|reverse it) [again] [sorry] [[because] ${WRONG}]
    ${WRONG} (undo|undo it|undo that|revert it|take it back|take that back)
    (undo|revert|take back|roll back|reverse) [my|the|your] [very] last (change|thing|step|action|order|one)
    (undo|revert|take back) what (i|you) [just] did
    (put|bring) (it|that) back [as it was]
  `, (_, t) => last(t)),
  // "Move Elena back", "bring Nora back": the last change that took her away.
  question('(move|put|bring|get) (GUEST back|back GUEST) [again]', (f, t) => {
    const { from, to } = f.where('GUEST')!
    const e = tookAway(t, from, to)
    return e ? { ...takeBack(t, e), unsure: true } : unknown
  }),
  question(`
    (undo|revert|take back|roll back|reverse) [my|the|our] last (NUMBER|two|few) [(changes|things|steps|actions|orders)]
    (undo|revert|take back|roll back|reverse) (everything|all) [(that|what)] (STAFF|i|you|we) (did|changed|have done|has done) [today]
  `, (_, t) => oneByOne(t)),
  // "Undo what Marco did": his last change, after a yes.
  question('(undo|revert|take back|roll back|reverse) (what|that what) STAFF (did|changed|has done|just did) [today|last]', (f, t) => {
    const by = f.the('STAFF').staff.map(s => s.name)
    const e = t.entries.find(e => by.includes(e.by) && isChange(e))
    return e ? { ...takeBack(t, e), unsure: true } : say(`${list(by)} changed nothing that I can see here.`, record)
  }),
  question(`
    (undo|revert|roll back|reverse|take back) [that|it|this] (and|then) TEXT
    (undo|revert|roll back|reverse|take back) TEXT
  `, (f, t) => {
    const c = f.where('TEXT')!
    // "Undo and move Elena" is two things.
    const words = t.words.slice(c.from, c.to)
    if (f.said(t, 'and', 'then') || words.some(w => ['and', 'then', 'but', 'not', 'if', 'except', 'everything', 'all', 'both', 'changes', 'things', 'steps', 'orders', 'actions'].includes(w.w))) {
      return oneByOne(t)
    }
    return named(t, c.from, c.to)
  }),
  // "The refund was a mistake"
  question('TEXT (was|were) (mistake|wrong|my mistake|error|not right)', (f, t) => {
    const { from, to } = f.where('TEXT')!
    const r = named(t, from, to)
    return r.undo ? { ...r, unsure: true } : null
  }),
  question(`
    what (did|has|have) (you|guest ai|ai) (do|done|change|changed) ${DAY}
    (did|have) you (do|done|change|changed) (anything|something) ${DAY}
    (show|tell) [me] what (you|guest ai) (did|changed) ${DAY}
    what have you been doing ${DAY}
    [show|show me] (your|ai) (changes|work) ${DAY}
    (changes|everything) (by|from) (you|guest ai|ai) ${DAY}
  `, (f, t) => did(t, f, 'ai')),
  question(`
    what (did|have) i (miss|missed) [today] [(while|when|since) i (was|have been) (away|gone|out|off|not here|at lunch|on break|on my break)]
    (did|have) i (miss|missed) (anything|something) [important|today]
    (catch|bring|get) me up [to (speed|date)]
    what (happened|changed|has happened|has changed|was done) (while|since|when) i (was|have been) (away|gone|out|off|not here|at lunch|on break|on my break)
    what (happened|changed|has happened|has changed|was done) since (i left|i went|my last change|i was here|i was last here)
    (what is|anything|is there anything|is anything) new since (i left|i went|my last change|i was here|i was last here|i was away)
  `, (_, t) => missed(t)),
  question(`
    which (guests|people|bookings) (were|have been|got|have) moved ${DAY}
    (who|which guests) [has|have] (changed|swapped|switched) (room|rooms) ${DAY}
    (who|which guests) (got|gets|has|have) (another|new|different) room ${DAY}
    (who|which guests) (was|were|has been|have been|got) moved [to another room] ${DAY}
  `, (f, t) => movedGuests(t, f)),
  question(`
    [show|show me|see] only (money|payments|bills|prices|rates|rooms|cleaning|messages|guests|bookings|hotel|settings|ROOM|STAFF|you|guest ai|ai|me|mine|yours) [changes]
    [show|show me|see] (money|payments|bills|prices|rates|rooms|cleaning|messages|guests|bookings|hotel|settings|ROOM|STAFF|you|guest ai|ai|me|mine|yours) only
    [show|show me|see] only (changes|entries|things) (by|from|about|of|for) (money|payments|bills|prices|rates|rooms|cleaning|messages|guests|bookings|hotel|settings|ROOM|STAFF|you|guest ai|ai|me)
    filter [by|for|on] (money|payments|bills|prices|rates|rooms|cleaning|messages|guests|bookings|hotel|settings|ROOM|STAFF|you|guest ai|ai|me)
    [show|show me|see] only [what] (STAFF|i|you|guest ai) (did|changed|has done)
    [show|show me|see] only my changes
    (show|show me|see) (everything|all|all changes|everybody|whole record) [again]
    (clear|remove|reset) [all] (filter|filters)
  `, (f, t) => filtered(t, f)),
  question(`
    (what|which rooms|how many rooms|how many) (was|were|has been|have been) [already] cleaned [already] [today|so far|so far today|until now]
    how many rooms (did|have) (we|cleaners|they) [already] (clean|cleaned|do|done) [already] [today|so far|so far today]
    (which|how many) rooms are [already] (done|finished) [already] [today|so far|so far today]
  `, (_, t) => cleaned(t)),
  question(`
    (who|which cleaner) (is|was) [our] (fastest|quickest|slowest|best) [cleaner] [today]
    (who|which cleaner) (cleaned|has cleaned|did|has done|cleans) [the] most [rooms] [today|so far]
  `, (_, t) => whoCleaned(t)),
  question(`
    what (did|has) STAFF (do|done|change|changed) ${DAY}
    what (did|have) i (do|done|change|changed) ${DAY}
    (show|tell) [me] what (STAFF|i) (did|changed|has done) ${DAY}
    [show|show me] CREW (changes|work) ${DAY}
    [show|show me] (changes|everything) (by|from) (STAFF|me) ${DAY}
  `, (f, t) => did(t, f, (f.get('STAFF') ?? f.get('CREW'))?.staff[0] ?? t.by)),
  question(`
    what (happened|changed|has happened|has changed|was done|was changed|has been done|went on) ${DAY}
    [show|open|read] [me] (record|log|history|activity|changes) [of|for|from] ${DAY}
    (what is new|anything new|any news|is there anything new) [today]
  `, (f, t) => did(t, f, 'all')),
  question(`
    [(what is|what are|what was|show|show me)] [the] (last|latest|newest|recent) [NUMBER] (change|changes|thing done|action|actions|entry|entries)
    who (did|changed|has done) (that|this|it)
    who (made|did) [the] last (change|thing)
    what (did|have|has) (i|you|we) (do|done|change|changed) last
    (why|when) did (you|we) do (that|this|it)
    what did you just (do|change)
  `, (f, t) => {
    const all = t.entries.filter(isChange).slice(0, f.said(t, 'changes', 'actions', 'entries') ? 5 : 1)
    const e = all[0]
    if (!e) return say('Nothing was changed yet.', record)
    const look = { ...record, looked: ['The record'] }
    if (f.said(t, 'why') && e.asked) return say(`${e.by === t.by.name ? 'You' : e.by} said at ${when(t, e)}: "${e.asked}"`, look)
    return all.length > 1 ? say('', { ...rows(all, row(t)), ...look }) : say(byWhom(t, e), look)
  }),
  question(`
    what (happened|changed|has happened|has changed|was done|was changed|has been done|went on) (in|with|to|for|about|at) TEXT
    what (did|have|has) (you|i|we|guest ai|STAFF) (do|done|change|changed) (in|with|to|for|about) TEXT
    [show|show me] [the] (changes|history|record|log) (in|with|to|for|about|of) TEXT
  `, (f, t) => {
    const c = f.where('TEXT')!
    return about(t, c.from, c.to)
  }),
  question(`
    who [has|had] TEXT and why
    who [has|had] TEXT
    (when|why) (was|were) TEXT
    [(when|why)] did [(you|we|i|anyone|anybody|someone|somebody|STAFF)] TEXT
  `, (f, t) => whoDid(t, f)),
  // "Has paid everything" names nobody, so it is no question about the record.
  question('(was|were|has|have) TEXT', (f, t) => {
    const { from, to } = f.where('TEXT')!
    return isNamed(t, from, to) ? whoDid(t, f) : null
  }),
]
