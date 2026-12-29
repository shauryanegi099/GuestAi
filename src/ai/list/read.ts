// Finds the guests in a table, or in lines that somebody has written by hand.
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import { sourceOf } from '@/core/moved'
import type { Id } from '@/core/types'
import { fitter } from '@/move/fit'
import { readLines } from '@/move/sheet'
import { readTable, type Rows } from '@/move/table'
import { lineOf, type Found } from '../reader/booking'
import { goodDay } from '../reader/dates'
import { Talk } from '../reader/talk'
import { dayAt } from '../reader/when'
import { NOBODY, type Coming } from './plan'

export interface GuestList {
  guests: Coming[]
  /** Lines that nobody can read, in a sentence each. */
  unclear: string[]
  /** Lines that the list itself calls cancelled. */
  cancelled: number
  /** The list has its own prices. */
  priced: boolean
}
/** For lines that do not say it themselves. */
export interface Usual {
  from: Day | null
  to: Day | null
}
/** Between two pages of one file. */
export const PAGE = '\f'

const talkOf = (text: string, look: Look) => new Talk(text, { look, by: { id: '', name: '', role: 'desk' }, context: {}, entries: [] })
/** "28 Dec" and "12/28" say no year. */
export function dayIn(text: string, look: Look): Day | null {
  const t = talkOf(text.slice(0, 60), look)
  const d = t.words.length ? dayAt({ words: t.words, end: t.words.length, today: look.today, past: false }, 0) : null
  try {
    return d && d.to === t.words.length ? goodDay(d.value) : null
  } catch {
    return null
  }
}
/** "Kings" and "king room" are King. */
function typeIn(text: string, look: Look): Id | null {
  if (!text.trim()) return null
  const t = lineOf(text, look).draft.type
  return fitter({ rooms: look.rooms, types: look.types }).type(text) ?? t
}

function inTable(rows: Rows, look: Look, usual: Usual): GuestList | null {
  const r = readTable(rows, { currency: look.hotel.currency, today: look.today, usual, dayIn: text => dayIn(text, look) })
  if (!r.ok) return null
  const out: GuestList = { guests: [], unclear: r.unclear.map(u => `Line ${u.line}: ${u.why}`), cancelled: 0, priced: r.bookings.some(m => m.total > 0) }
  for (const m of r.bookings)
    for (const x of m.rooms) {
      if (x.status === 'cancelled' || x.status === 'noshow') out.cancelled++
      else if (!m.name.trim()) out.unclear.push(`A line from ${look.day(x.from)} has no name.`)
      else {
        const type = typeIn(x.type, look)
        out.guests.push({ ...NOBODY, name: m.name.trim(), email: m.email, phone: m.phone, from: x.from, to: x.to, people: x.people || null, type, says: type ? '' : x.type.trim(), room: x.room ?? '', source: m.source ? sourceOf(m.source) : '', eta: m.eta, note: m.notes.join(' ') })
      }
    }
  return out
}

/** What stands in front of a line and says nothing: "1.", "-", "•" */
const FRONT = /^[\s>]*(?:(?:\d{1,3}[.):]|[-–—*•·▪☐✓])\s*)?/
/** Marks that part a line, but not the one in "28 - 30 Dec". */
const parted = (line: string) => line.replace(/\s*[\t|;/]\s+|\s*\t\s*|\s*[|;]\s*/g, ', ').replace(/(?<![\d\s])\s+[-–—]\s+|\s+[-–—]\s+(?!\d)/g, ', ')
const wanting = (x: Found) => x.missing.length + x.rest.length + (x.wrong ? 3 : 0)
const isName = (text: string) => /^\p{L}[\p{L}\p{M}'’.-]*(?:\s+\p{L}[\p{L}\p{M}'’.-]*){1,4}$/u.test(text.trim())
/** Whoever writes these at the beginning gives an order, and no name. */
const ORDER = /^(?:please\s+)?(?:move|check|charge|cancel|close|open|clean|tell|text|message|send|change|extend|shorten|refund|pay|mark|put|give|remind|ask|show|find|swap|undo|who|what|when|where|how|is|are|do|does|can|note|set|raise|lower|make|take)\b/i

function inLines(lines: readonly string[], look: Look, usual: Usual): GuestList {
  const out: GuestList = { guests: [], unclear: [], cancelled: 0, priced: false }
  let now = usual
  for (const raw of lines) {
    const line = raw.replace(FRONT, '').trim()
    if (!line || /^[\W_]*$/.test(line)) continue
    const x = [line, parted(line)].map(t => lineOf(t, look)).reduce((a, b) => (wanting(b) < wanting(a) ? b : a))
    const d = x.draft
    // A date from an older message is no date of this list.
    const own = x.datesFromMessage || (x.thread && !/\d|day|night|morrow/i.test(line)) ? { from: null, to: null } : { from: d.from, to: d.to }
    const first = parted(line).split(',')[0]!.trim()
    const name = isName(first) && !typeIn(first, look) && dayIn(first, look) === null ? first : d.name
    const from = own.from ?? x.day ?? now.from
    const to = own.to ?? (from !== null && x.nights ? from + x.nights : from !== null && now.from !== null && now.to !== null ? from + (now.to - now.from) : null)
    if (x.wrong) {
      out.unclear.push(`"${line.slice(0, 60)}": ${x.wrong}`)
      continue
    }
    // "Arrivals on Monday 28 December, 2 nights" is about everybody below it.
    if (!name || (own.from !== null && /^(?:arriv|check.?in|from|on|list|guests?|group)/i.test(line) && !d.type && d.people === null)) {
      if (own.from !== null || x.day !== null) now = { from, to }
      else if (/\d|,/.test(line) && !/^(?:guest|name|room|arriv|list|total|date)/i.test(line)) out.unclear.push(`"${line.slice(0, 60)}": there is no name in it.`)
      continue
    }
    if (from === null || to === null) {
      out.unclear.push(`${name}: ${from === null ? 'the day of arrival is missing' : 'the number of nights is missing'}.`)
      continue
    }
    const rest = x.rest.filter(w => !name.toLowerCase().includes(w.toLowerCase()) && /\p{L}{2}/u.test(w))
    const note = [d.note, rest.length ? rest.join(', ').replace(/^./u, c => c.toUpperCase()) : ''].filter(Boolean).join(' ')
    out.guests.push({ ...NOBODY, name, email: d.email, phone: d.phone, from, to, people: d.people, type: d.type, room: d.room ? look.room(d.room)!.number : '', source: x.source ?? '', eta: x.eta, note })
  }
  return out
}

/** Everybody in the text of a file, or in what was pasted. */
export function guestsIn(text: string, look: Look, usual: Usual): GuestList {
  const all = text.split(PAGE).map(page => inTable(readLines(page), look, usual) ?? inLines(page.split(/\r?\n/), look, usual))
  // A page without a guest is a cover, or a page of sums.
  const good = all.length > 1 ? all.filter(p => p.guests.length) : all
  return { guests: good.flatMap(p => p.guests), unclear: good.flatMap(p => p.unclear), cancelled: good.reduce((n, p) => n + p.cancelled, 0), priced: good.some(p => p.priced) }
}

/** Whether something that is pasted is a list of guests. The nights may still be missing: they can be said beside it. */
export function isList(text: string, look: Look): boolean {
  const full = text.split(/\r?\n/).filter(x => x.trim())
  // Only names, each with capital letters. "Dear Elena" is not a list, and neither is a letter.
  if (full.length > 2 && full.every(x => isName(x.replace(FRONT, '')) && x.replace(FRONT, '').split(/\s+/).every(w => /^\p{Lu}/u.test(w)))) return true
  return !!listIn(text, look, { from: look.today, to: look.today + 1 })
}
/** Splits what was typed into a list and the words around it. null: it is no list. usual: nights that count when nobody says any. */
export function listIn(text: string, look: Look, usual?: Usual): { list: string; words: string } | null {
  const lines = text.split(/\r?\n/)
  const full = lines.filter(x => x.trim())
  if (full.length < 2 || full.some(x => x.length > 400)) return null
  // A table that was copied has its marks in every line.
  const at = lines.findIndex(x => /\t|[^,]*,[^,]*,|\|/.test(x))
  for (const from of at < 0 ? [0] : [...new Set([0, at])]) {
    const body = lines.slice(from).join('\n')
    const words = lines.slice(0, from).join(' ').trim()
    const said = daysIn(words, look)
    const table = inTable(readLines(body), look, said.from === null && usual ? usual : said)
    if (table && table.guests.length) return { list: body, words }
  }
  if (full.some(x => ORDER.test(x.replace(FRONT, '')))) return null
  const isGuest = (x: string) => {
    const f = lineOf(parted(x.replace(FRONT, '')), look)
    return (!!f.draft.name || isName(parted(x.replace(FRONT, '')).split(',')[0]!)) && f.rest.length < 4
  }
  // The first line can say what to do with the others.
  const [head = '', ...rest] = full
  const word = /\b(?:book|reserve|guests?|list|group|arriv\w*|coming|rooms?)\b.*:?\s*$/i.test(head) && (/:\s*$/.test(head) || !isGuest(head) || /^(?:please\s+)?(?:book|reserve)\s+(?:these|them|all|the|this|everyone|everybody)\b/i.test(head))
  const body = word ? rest : full
  const guests = body.filter(isGuest).length
  const dated = inLines(body, look, daysIn(word ? head : '', look)).guests.length
  return body.length >= 2 && guests >= 2 && guests >= body.length * 0.7 && dated >= 2 ? { list: body.join('\n'), words: word ? head : '' } : null
}
/** The nights that an instruction names for everybody. The first line that names some counts. */
export function daysIn(words: string, look: Look): Usual {
  for (const line of words.split('\n')) {
    if (!line.trim()) continue
    const x = lineOf(line, look)
    if (x.datesFromMessage) continue
    const from = x.draft.from ?? x.day
    if (from !== null) return { from, to: x.draft.to ?? (x.nights ? from + x.nights : null) }
  }
  return { from: null, to: null }
}
