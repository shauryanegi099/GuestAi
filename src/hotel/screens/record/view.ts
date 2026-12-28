// The record as its page shows it: which changes belong to what was chosen, day by day, and what stands in one line. Pure.
import { epochAt, fromIso, iso, longDay, sayTime, shortDate, type Day, type Minutes } from '@/core/days'
import { GROUPS, jobsIn } from '@/core/entries'
import { jobOf } from '@/core/jobs'
import type { Group } from '@/core/jobs/kit'
import { momentAt, type Look } from '@/core/look'
import type { Entry, Hotel, Id, Role } from '@/core/types'
import { count, list } from '@/core/words'
import { gathered, shortly } from '../../frame/said'

/** What somebody wants to see of it. */
export interface Filter {
  /** "ai", or a colleague. */
  who: Id | null
  what: Group | null
  room: Id | null
  /** This day and everything before it. */
  day: Day | null
}
export const WHAT: Record<Group, string> = { Guests: 'Guests', Money: 'Money', Rooms: 'Rooms', Messages: 'Messages', Prices: 'Prices', Hotel: 'The hotel' }
export const NONE: Filter = { who: null, what: null, room: null, day: null }
export const ALL = 'Show everything'
/** Words in an address that nobody here knows count as nothing. */
export function readFilter(l: Look, p: Readonly<Record<string, string>>): Filter {
  const day = p['day'] ? fromIso(p['day']) : null
  return {
    who: p['who'] === 'ai' || l.h.get('staff', p['who']) ? p['who']! : null,
    what: GROUPS.find(g => g === p['what']) ?? null,
    room: (p['in'] && l.roomNumbered(p['in'])?.id) || null,
    day: day !== null && day < l.today ? day : null,
  }
}
/** As the address has it. null takes something out of it. */
export const toParams = (l: Look, f: Partial<Filter>): Record<string, string | null> => ({
  ...('who' in f && { who: f.who ?? null }),
  ...('what' in f && { what: f.what ?? null }),
  ...('room' in f && { in: f.room ? l.room(f.room)!.number : null }),
  ...('day' in f && { day: f.day == null ? null : iso(f.day) }),
})
export const isAll = (f: Filter) => !f.who && !f.what && !f.room && f.day === null
/** The moment when a day of the hotel is over. */
const endOf = (h: Hotel, day: Day) => epochAt(h.timezone, day + 1, h.dayStarts) - h.clockShift

export function belongs(h: Hotel, f: Filter): (e: Entry) => boolean {
  const names = f.what && new Set(jobsIn(f.what))
  const until = f.day === null ? Infinity : endOf(h, f.day)
  return e => (!f.who || (f.who === 'ai' ? e.via === 'ai' : e.byId === f.who)) && (!names || e.jobs.some(j => names.has(j))) && (!f.room || !!e.about?.includes(f.room)) && e.at < until
}
/** Where the server has what comes after this one. */
export function pathOf(h: Hotel, f: Filter, mark: Mark | null): string {
  const q = new URLSearchParams()
  if (mark) {
    q.set('before', String(mark.version))
    q.set('id', mark.id)
  }
  if (f.who) q.set('who', f.who)
  if (f.what) q.set('what', f.what)
  if (f.room) q.set('room', f.room)
  if (f.day !== null) q.set('until', String(endOf(h, f.day)))
  return `/api/log?${q}`
}

// ---- what is known of it
export interface Mark {
  version: number
  id: Id
}
/** Everything that belongs to a filter, from the newest change down to a mark. What is not saved yet is not in here. */
export interface Known {
  /** The newest version that was looked at. */
  upTo: number
  mark: Mark | null
  entries: readonly Entry[]
  /** There is nothing older. */
  end: boolean
}
/** The server gives so many at once. Fewer of them are the last ones. */
const PAGE = 60
export type Is = (e: Entry) => boolean
/** live: the newest changes of all, as every open page gets them. */
export function begin(live: readonly Entry[], is: Is): Known {
  const saved = live.filter(e => e.version > 0)
  const last = saved.at(-1)
  return { upTo: saved[0]?.version ?? 0, mark: last ? { version: last.version, id: last.id } : null, entries: saved.filter(is), end: false }
}
/** With what was saved since then. The same again if there is nothing. */
export function follow(k: Known, live: readonly Entry[], is: Is): Known {
  const news = live.filter(e => e.version > k.upTo)
  if (!news.length) return k
  // Something is missing in between, or personal details were removed and what was read before still has them.
  if (live.at(-1)!.version > k.upTo || news.some(e => e.jobs.includes('forget'))) return begin(live, is)
  return { ...k, upTo: news[0]!.version, entries: marked([...news.filter(is), ...k.entries], news) }
}
/** With an answer of the server. from: where it was asked to go on. */
export function longer(k: Known, from: Mark | null, page: readonly Entry[]): Known {
  if (k.mark?.id !== from?.id || k.end) return k
  const last = page.at(-1)
  const known = new Set(k.entries.map(e => e.id))
  return { ...k, mark: last ? { version: last.version, id: last.id } : k.mark, entries: [...k.entries, ...page.filter(e => !known.has(e.id))], end: page.length < PAGE }
}
/** What stands on the page: with what this browser has just done and the server does not know yet. */
export const shownOf = (k: Known, live: readonly Entry[], is: Is): readonly Entry[] => marked([...live.filter(e => e.version === 0 && is(e)), ...k.entries], live)
/** The same list, where everything is undone that one of these has taken back. */
function marked(all: readonly Entry[], by: readonly Entry[]): readonly Entry[] {
  const back = new Set(by.flatMap(e => e.undoes ?? []))
  return back.size && all.some(e => e.undo === 'yes' && back.has(e.id)) ? all.map(e => (e.undo === 'yes' && back.has(e.id) ? { ...e, undo: 'undone' as const } : e)) : all
}

// ---- days and lines
/** One line: one change, or what somebody marked in the same hour. Newest first. */
export interface Row {
  id: Id
  entries: readonly Entry[]
  /** When each of them was made, on the clock of the hotel. */
  times: readonly Minutes[]
}
export interface DayPart {
  day: Day
  entries: readonly Entry[]
  rows: readonly Row[]
  /** Nothing of this day is missing. */
  whole: boolean
}
type Several = Row & { entries: Entry[]; times: Minutes[] }
/** So many marks of one person in one hour become one line. */
const MANY = 3
const isMark = (e: Entry) => e.via === 'hand' && (e.undo === 'yes' || e.undo === 'undone') && e.jobs.every(j => j === 'clean')
export const isUndone = ({ entries }: Row) => entries.every(e => e.undo === 'undone')

export function daysOf(l: Look, entries: readonly Entry[], end: boolean): DayPart[] {
  const parts: { day: Day; from: number; list: { e: Entry; time: Minutes }[] }[] = []
  for (const e of entries) {
    let part = parts.at(-1)
    if (!part || e.at < part.from) {
      const day = momentAt(l.hotel, e.at).today
      part = { day, from: endOf(l.hotel, day - 1), list: [] }
      parts.push(part)
    }
    // Asking for the time in another time zone is slow. Only in the night can the clocks change.
    const time = l.hotel.dayStarts + Math.floor((e.at - part.from) / 60_000)
    part.list.push({ e, time: time < 1440 ? time : l.clock(e.at).minutes })
  }
  return parts.map(({ day, list: all }, i): DayPart => {
    const hour = ({ e, time }: (typeof all)[number]) => `${e.by} ${Math.floor(time / 60)}`
    const marks = new Map<string, number>()
    for (const x of all) if (isMark(x.e)) marks.set(hour(x), (marks.get(hour(x)) ?? 0) + 1)
    const rows: Several[] = []
    const open = new Map<string, Several>()
    for (const x of all) {
      const key = isMark(x.e) && marks.get(hour(x))! >= MANY ? hour(x) : ''
      const mine = open.get(key)
      if (mine) {
        mine.entries.push(x.e)
        mine.times.push(x.time)
      } else {
        const row = { id: x.e.id, entries: [x.e], times: [x.time] }
        rows.push(row)
        if (key) open.set(key, row)
      }
    }
    return { day, entries: all.map(x => x.e), rows, whole: end || i < parts.length - 1 }
  })
}
/** The oldest day that is shown when this many changes more are wanted than those of the days after `from`. null: not enough is known yet. */
export function floorOf(parts: readonly DayPart[], from: Day | null, want: number): Day | null {
  let n = 0
  for (const p of parts) {
    if (from !== null && p.day >= from) continue
    n += p.entries.length
    if (n >= want) return p.day
  }
  return null
}

// ---- words
export const dayName = (l: Look, day: Day) => (day === l.today ? 'Today' : day === l.today - 1 ? 'Yesterday' : longDay(day, l.today))
/** "14 changes, 9 by Guest AI" */
export function sizeOf({ entries }: DayPart): string {
  const ai = entries.filter(e => e.via === 'ai').length
  return `${count(entries.length, 'change')}${ai ? `, ${ai === entries.length ? 'all' : ai} by Guest AI` : ''}`
}
/** What one line says, one sentence for each thing. What was taken back of it is only said when nothing else is left. */
export function saysOf(row: Row): string[] {
  const entries = isUndone(row) ? row.entries : row.entries.filter(e => e.undo !== 'undone')
  if (!isMark(entries[0]!)) return gathered(entries[0]!.lines, entries[0]!.jobs).map(x => x.text)
  const done: string[] = []
  const begun: string[] = []
  const rest: string[] = []
  for (const e of [...entries].reverse())
    for (const line of e.lines) {
      const [, room, how] = /^Marked (\S+) as "(.+?)"/.exec(line) ?? []
      if (room && how === 'clean') done.push(room)
      else if (room && how === 'being cleaned') begun.push(room)
      else rest.push(line)
    }
  const now = [...new Set(begun)].filter(r => !done.includes(r))
  const rooms = [...new Set(done)]
  return [...(rooms.length ? [`Cleaned ${list(rooms)}${now.length ? `, and began with ${list(now)}` : ''}`] : now.length ? [`Began to clean ${list(now)}`] : []), ...rest]
}
/** Each of them on a line of its own. */
export const eachOf = ({ entries, times }: Row): Row[] => entries.map((e, i) => ({ id: `one ${e.id}`, entries: [e], times: [times[i]!] }))
/** Who did it. */
export const whoOf = (e: Entry) => (e.via === 'clock' ? 'By itself' : e.via === 'ai' ? 'Guest AI' : e.by)
/** Why Guest AI did it. */
export const whyOf = (e: Entry) => (e.via !== 'ai' ? '' : e.asked ? `${e.by} asked: "${e.asked}"` : `${e.by} said yes to it.`)
export const timeOf = (row: Row) => sayTime(row.times[0]!)
/** What stands where the button would be, when it cannot be taken back. */
export const endOfIt = (e: Entry): string => (e.undo === 'undone' ? 'Undone' : e.undo === 'final' && e.jobs.includes('message') ? 'Sent' : '')
/** Whoever may not do it may not take it back either. */
export const mayUndo = (e: Entry, role: Role) => e.undo === 'yes' && e.version > 0 && e.jobs.every(j => jobOf(j)?.who.includes(role))

/** The rooms that a change was about, to light them in the hotel. */
export const roomsOf = (l: Look, entries: readonly Entry[]): Id[] => [...new Set(entries.flatMap(e => e.about ?? []))].filter(id => l.room(id))
/** More people than this, and there is no single one to open. */
const FEW = 3
/** What a press on a line opens: the guest, else the conversation, else the room. unknown: something from long ago, that has to be fetched first. */
export function opensOf(l: Look, e: Entry): { booking?: Id; thread?: Id; room?: string; unknown?: Id } | null {
  const about = e.about ?? []
  const bookings = about.filter(id => l.booking(id))
  if (bookings.length > FEW) return null
  if (bookings.length) return { booking: bookings[0]! }
  const thread = about.find(id => l.h.get('threads', id))
  if (thread) return { thread }
  const unknown = about.find(id => !l.h.get('guests', id) && !l.h.get('rooms', id))
  if (unknown) return { unknown }
  const rooms = about.filter(id => l.room(id) && !l.room(id)!.retired)
  return rooms.length === 1 || (rooms.length && rooms.length <= FEW) ? { room: l.room(rooms[0]!)!.number } : null
}

/** The first name is enough for a headline. */
const LONG = 20
const nameFor = (l: Look, who: Id) => (n => (n.length > LONG ? n.split(' ')[0]! : n))(l.h.get('staff', who)!.name)
export function titleOf(l: Look, f: Filter, me: Id): string {
  const there = f.room ? ` in ${l.room(f.room)!.number}` : ''
  if (f.who) return `What ${f.who === 'ai' ? 'Guest AI' : f.who === me ? 'you' : nameFor(l, f.who)} did${there}`
  if (there) return `What happened${there}`
  if (f.what) return { Guests: 'Everything with guests', Money: 'Everything with money', Rooms: 'Everything with rooms', Messages: 'Every message', Prices: 'Every change of prices', Hotel: 'Changes of the hotel itself' }[f.what]
  return 'Every change, and who made it'
}
export const WHAT_KEYS = Object.keys(WHAT) as Group[]
/** Everybody whose changes can be asked for. Whoever left the hotel stays in its record. */
export function peopleOf(l: Look, me: Id): { key: string; text: string; second?: string }[] {
  const all = [...l.h.all('staff')].sort((a, b) => Number(b.id === me) - Number(a.id === me) || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  return [{ key: '', text: 'Everybody' }, { key: 'ai', text: 'Guest AI', second: 'For whoever asked' }, ...all.map(p => ({ key: p.id, text: p.id === me ? 'Only me' : p.name, second: p.id === me ? p.name : p.active ? undefined : 'Does not work here any more' }))]
}
export const dayText = (l: Look, day: Day | null) => (day === null ? 'Any day' : `Until ${shortDate(day, l.today)}`)
/** What a room says under the pointer: the last thing that happened there. */
export function nearOf(l: Look, entries: readonly Entry[]): (room: Id) => string {
  const last = new Map<Id, Entry>()
  for (const e of entries) for (const id of e.about ?? []) if (!last.has(id)) last.set(id, e)
  return room => {
    const e = last.get(room)
    const { number } = l.room(room)!
    return e ? `${number}: ${shortly(e.lines, e.jobs)}` : `${number}: nothing in this list`
  }
}
/** The end of the list. */
export function endText(l: Look, f: Filter, any: boolean): string {
  if (!any) return isAll(f) ? 'Nothing has been changed yet. Ask for something, or press any button, and it appears here.' : f.room && !f.who && !f.what && f.day === null ? `Nothing has happened in ${l.room(f.room)!.number} yet.` : 'There is nothing like that in the record.'
  if (!isAll(f)) return 'There is nothing older of this.'
  return l.hotel.demo ? 'The record of this demo begins here. In your own hotel it goes back to the first day.' : 'The record begins here.'
}
