// Bookings in a table that another program has exported. Every program names its columns in another way, so they are known by their words, and dates and amounts are read as the whole column is written.
import { dayOf, iso, type Day } from '@/core/days'
import { currencyOf, unitOf, type Cents } from '@/core/money'
import type { Moved, MovedRoom } from '@/core/moved'
import { homeFrom } from '@/core/places'
import { nameKey } from '@/core/words'

export type Rows = readonly (readonly string[])[]
type Column =
  | 'id' | 'third' | 'first' | 'last' | 'name' | 'email' | 'mobile' | 'phone' | 'state' | 'country' | 'adults' | 'children' | 'people' | 'type' | 'room' | 'from' | 'to' | 'nights' | 'made' | 'source' | 'status'
  | 'nightsTotal' | 'rate' | 'total' | 'paid' | 'balance' | 'eta' | 'note'
/** In the order in which they choose. Whatever comes first takes the column. */
const COLUMNS: readonly [Column, RegExp][] = [
  ['third', /third party|\bota\b|external|channel (number|confirmation|ref\w*|id)|(agency|partner) (number|ref\w*)/],
  ['id', /^(reservation|booking|confirmation|res|folio)( (number|no|nr|id|code|ref|reference|confirmation))?$|^(number|id|ref|reference)$/],
  ['first', /^(guest )?(first|given)( name)?s?$/],
  ['last', /^(guest )?(last|family|sur) ?names?$|^surname$/],
  ['name', /^(main |primary |lead )?(guest|customer|client|booker|contact)?( full)? ?names?$|^(main |primary )?(guest|customer|client)$/],
  ['email', /e ?mail/],
  ['mobile', /mobile|cell/],
  ['phone', /phone|\btel\b/],
  ['state', /^(guest )?(state|province|region|state province|state or province)$/],
  ['country', /^(guest )?country( name| code| of residence)?$/],
  ['adults', /^(no of |number of |total )?adults?$/],
  ['children', /^(no of |number of |total )?(children|child|kids)$/],
  ['people', /^(no of |number of |total )?(guests|people|persons|pax|occupancy|occupants)$/],
  ['type', /^(room|accommodation|accomodation|unit) (type|category|class)s?( names?)?$|^(category|type)$/],
  ['room', /^(assigned |all )?(rooms?|units?|beds?|accommodations?|accomodations?)( (number|no|nr|name|assigned)s?)?$/],
  ['from', /^check ?in( date)?$|^arriv(al|es)?( date)?$|^(from|start|starts|date in|start date|stay from)$/],
  ['to', /^check ?out( date)?$|^depart(ure|s)?( date)?$|^(to|until|end|ends|date out|end date|stay to|stay until)$/],
  ['nights', /^(no of |number of |total )?nights?$|^length of stay$|^los$/],
  ['made', /^(reservation|booking|booked|created|creation)( (date|on|at))?( utc)?$|^date (booked|created|of booking|of reservation)$/],
  ['source', /source|channel|booked (through|via|by)|^origin$/],
  ['status', /^(reservation |booking )?status$/],
  ['nightsTotal', /^(accommodation|accomodation|room|rooms|nights?|lodging)( (total|revenue|charges?|amount))$|^sub ?total$/],
  ['rate', /^(average |avg )?((daily|nightly|room) )?rate$|price per night|^adr$/],
  ['paid', /^(total |amount )?paid( amount)?$|^(total )?payments?$|^(amount|total) (received|collected)$/],
  ['balance', /balance|outstanding|^(amount |total )?(due|open)$/],
  ['total', /^grand total$|^total( (price|amount|cost|charges?|revenue|value))?$|^(price|amount|cost)$/],
  ['eta', /arrival time|\beta\b/],
  ['note', /notes?$|comments?$|remarks?$|special requests?|^requests?$/],
]
/** "Check-in Date (local)" is "check in date". */
const plainHead = (cell: string) => nameKey(cell) && cell.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
type Columns = ReadonlyMap<Column, number>
function columnsOf(row: readonly string[]): Columns {
  const heads = row.map(plainHead)
  const found = new Map<Column, number>()
  const taken = new Set<number>()
  for (const [column, words] of COLUMNS) {
    // "Email" and "Email 2": the first one.
    const at = heads.findIndex((h, i) => !taken.has(i) && !!h && words.test(h))
    if (at < 0) continue
    found.set(column, at)
    taken.add(at)
  }
  return found
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const NUMBERS = /^\D{0,5}(\d{1,2})[./\- ](\d{1,2})[./\- ](\d{4}|\d{2})(?!\d)/
/** "28/12/2026" and "12/28/2026" say in every line which one it is, or in none. usual: what people write where the money comes from. */
function monthFirst(cells: readonly string[], usual: boolean): boolean {
  let [day, month] = [0, 0]
  for (const c of cells) {
    const m = NUMBERS.exec(c)
    if (!m) continue
    if (Number(m[1]) > 12) day++
    if (Number(m[2]) > 12) month++
  }
  return day === month ? usual : month > day
}
export function readDate(cell: string, american: boolean): Day | null {
  const t = cell.trim()
  const plain = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t)
  if (plain) return dayOf(Number(plain[1]), Number(plain[2]), Number(plain[3]))
  const full = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))
  const m = NUMBERS.exec(t)
  if (m) return american ? dayOf(full(m[3]!), Number(m[1]), Number(m[2])) : dayOf(full(m[3]!), Number(m[2]), Number(m[1]))
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
  const words = /(\d{1,2})(?:st|nd|rd|th)?[\s.\-/]*(\p{L}{3,9})[\s.,\-/]*(\d{4}|\d{2})(?!\d)/u.exec(t)
  if (words && month(words[2]!)) return dayOf(full(words[3]!), month(words[2]!), Number(words[1]))
  const other = /(\p{L}{3,9})[\s.]*(\d{1,2})(?:st|nd|rd|th)?[\s.,]+(\d{4})/u.exec(t)
  return other && month(other[1]!) ? dayOf(Number(other[3]), month(other[1]!), Number(other[2])) : null
}
/** "$1,234.50", "1.234,50 €", "(20.00)", in the smallest coins. */
export function readAmount(cell: string, code: string): Cents | null {
  const bare = cell.replace(/[^\d.,()-]/g, '').replace(/^[.,]+(?=\D|$)|[.,]+$/g, '')
  if (!/\d/.test(bare)) return null
  const { digits } = currencyOf(code)
  const last = Math.max(bare.lastIndexOf('.'), bare.lastIndexOf(','))
  const behind = last < 0 ? '' : bare.slice(last + 1).replace(/\D/g, '')
  const mark = bare[last]
  // A sign that stands there twice, or with three digits behind it, only groups the thousands.
  const isPoint = last >= 0 && bare.split(mark!).length === 2 && (behind.length < 3 || (behind.length > 3 && digits > 0))
  const whole = (isPoint ? bare.slice(0, last) : bare).replace(/\D/g, '')
  const n = Math.round(Number(`${whole || '0'}.${isPoint ? behind : '0'}`) * unitOf(code))
  return Number.isFinite(n) ? (/^\(|^-|-$/.test(bare) ? -n : n) : null
}
const readTime = (cell: string) => {
  const m = /(\d{1,2})[:.](\d{2})\s*(am|pm)?/i.exec(cell) ?? /(\d{1,2})()\s*(am|pm)/i.exec(cell)
  if (!m) return null
  const hour = (Number(m[1]) % (m[3] ? 12 : 24)) + (m[3]?.toLowerCase() === 'pm' ? 12 : 0)
  const at = hour * 60 + Number(m[2] || 0)
  return at < 240 ? at + 1440 : at
}
function statusIn(cell: string): MovedRoom['status'] | null {
  const t = cell.toLowerCase().replace(/[^a-z]+/g, ' ').trim()
  if (!t) return null
  if (/cancel/.test(t)) return 'cancelled'
  if (/no show/.test(t)) return 'noshow'
  if (/check(ed)? ?out|departed|\bleft\b|completed|past|closed/.test(t)) return 'out'
  if (/^not/.test(t)) return 'booked'
  if (/check(ed)? ?in|in ?house|arrived|staying|occupied/.test(t)) return 'in'
  return 'booked'
}
/** An amount for every night, so that together they are exactly the whole. */
export const spread = (all: Cents, nights: number): Cents[] => Array.from({ length: nights }, (_, i) => Math.floor(all / nights) + (i < all - Math.floor(all / nights) * nights ? 1 : 0))
const parts = (cell: string) => cell.split(/\s*[,;\n|]\s*/).filter(Boolean)
const isEmpty = (row: readonly string[]) => row.every(c => !c.trim())

export interface FromTable {
  ok: true
  bookings: Moved[]
  /** Lines that are no booking, with the reason, counted as in the table. */
  unclear: { line: number; why: string }[]
}
/** today: for a table that does not say who is in the house. usual: the nights of everybody when the table has no days in it, because a person has said them. dayIn: reads a day that is written without a year. */
export function readTable(rows: Rows, { currency, today, usual, dayIn }: { currency: string; today: Day; usual?: { from: Day | null; to: Day | null }; dayIn?: (text: string) => Day | null }): FromTable | { ok: false; error: string } {
  const heads = rows.slice(0, 25).map(columnsOf)
  const length = usual?.from != null && usual.to !== null ? usual.to - usual.from : 0
  const good = (c: Columns) => (c.has('from') ? c.has('to') || c.has('nights') || length > 0 : usual?.from != null && c.size > 1 && (length > 0 || c.has('nights'))) && (c.has('name') || c.has('last') || c.has('id'))
  const at = heads.findIndex(good)
  if (at < 0) {
    const best = heads.reduce<Columns>((a, b) => (b.size > a.size ? b : a), new Map())
    const missing = [!best.has('from') && 'the day of arrival', !best.has('to') && !best.has('nights') && 'the day of departure', !best.has('name') && !best.has('last') && 'the name of the guest'].filter((x): x is string => !!x)
    return { ok: false, error: best.size < 2 ? 'I find no bookings in this file. The first line has to name the columns, such as Guest, Check-in and Check-out.' : `This list does not say ${missing.join(' or ')}. Export it again with ${missing.length > 1 ? 'these columns' : 'this column'}.` }
  }
  const columns = heads[at]!
  const body = rows.slice(at + 1)
  const cell = (row: readonly string[], c: Column) => (columns.has(c) ? (row[columns.get(c)!] ?? '').trim() : '')
  const american = monthFirst(body.flatMap(r => [cell(r, 'from'), cell(r, 'to')]), currency === 'USD')
  const madeAmerican = monthFirst(body.map(r => cell(r, 'made')), american)
  const amount = (row: readonly string[], c: Column) => readAmount(cell(row, c), currency)
  const unclear: FromTable['unclear'] = []
  const found = new Map<string, Moved & { totals: Cents[]; paids: Cents[] }>()
  body.forEach((row, i) => {
    if (isEmpty(row)) return
    const line = at + i + 2
    const name = [cell(row, 'first'), cell(row, 'last')].filter(Boolean).join(' ') || cell(row, 'name')
    const day = (c: Column) => (cell(row, c) ? (readDate(cell(row, c), american) ?? dayIn?.(cell(row, c)) ?? null) : null)
    const from = day('from') ?? (cell(row, 'from') ? null : (usual?.from ?? null))
    const nights = Number(cell(row, 'nights').replace(/\D/g, '')) || 0
    const to = day('to') ?? (from !== null && nights ? from + nights : from !== null && length && !cell(row, 'to') ? from + length : null)
    // The last line of a table often adds up the others.
    if (from === null && to === null && /total|sum/i.test(row.join(' '))) return
    if (from === null || to === null) return void unclear.push({ line, why: 'It has no day of arrival or no day of departure.' })
    if (to <= from) return void unclear.push({ line, why: `${name || 'Somebody'} would leave before they come.` })
    if (to - from > 3650) return void unclear.push({ line, why: `${name || 'Somebody'} would stay for ${to - from} nights.` })
    const [rooms, types] = [parts(cell(row, 'room')).filter(r => !/^(unassigned|n\/?a|none|-+|tba)$/i.test(r)), parts(cell(row, 'type'))]
    const said = statusIn(cell(row, 'status'))
    const status = said ?? (to <= today ? 'out' : from <= today && rooms.length ? 'in' : 'booked')
    const id = (cell(row, 'id') || `${nameKey(name).slice(0, 24)}-${iso(from)}-${rooms.join('+').slice(0, 20)}`).slice(0, 50)
    const many = Math.max(1, rooms.length, types.length)
    const people = (amount(row, 'adults') === null ? Number(cell(row, 'people').replace(/\D/g, '')) : Number(cell(row, 'adults').replace(/\D/g, '')) + Number(cell(row, 'children').replace(/\D/g, ''))) || 0
    const [paidSaid, balance] = [amount(row, 'paid'), amount(row, 'balance')]
    const nightsOnly = amount(row, 'nightsTotal') ?? (n => (n === null ? null : n * (to - from) * many))(amount(row, 'rate'))
    const total = Math.max(0, amount(row, 'total') ?? nightsOnly ?? (paidSaid ?? 0) + (balance ?? 0))
    const paid = Math.max(0, paidSaid ?? (balance === null ? 0 : total - balance))
    const each = spread(Math.max(0, Math.min(nightsOnly ?? total, status === 'cancelled' ? Infinity : total || Infinity)), many)
    const old = found.get(id)
    const own = Array.from({ length: many }, (_, k): MovedRoom => {
      const n = (old?.rooms.length ?? 0) + k
      return { id: n ? `${id}/${n + 1}` : id, type: types[k] ?? types[0] ?? '', room: rooms[k] ?? null, from, to, status, people: Math.max(k < people % many ? 1 : 0, Math.floor(people / many) + (k < people % many ? 1 : 0)), prices: spread(each[k]!, to - from), guest: '' }
    })
    if (old) {
      // Some programs write a line for every room.
      old.rooms.push(...own)
      old.totals.push(total)
      old.paids.push(paid)
      return
    }
    const eta = readTime(cell(row, 'eta'))
    const third = cell(row, 'third')
    found.set(id, {
      id, name, email: cell(row, 'email'), phone: cell(row, 'mobile') || cell(row, 'phone'), home: homeFrom(cell(row, 'state'), cell(row, 'country')), source: cell(row, 'source'),
      made: Math.max(0, (readDate(cell(row, 'made'), madeAmerican) ?? Math.min(from, today)) * 86_400_000), ended: null, eta, rooms: own, total, paid,
      notes: [third && `Number at ${cell(row, 'source') || 'the travel site'}: ${third}`, cell(row, 'note'), /^(not|un)|pending|tentative/i.test(cell(row, 'status')) && 'Not confirmed yet.'].filter((x): x is string => !!x),
      totals: [total], paids: [paid],
    })
  })
  const bookings = [...found.values()].map(({ totals, paids, ...m }): Moved => {
    if (totals.length < 2) return m
    // The same amount in every line is the one of the whole booking.
    const all = (x: readonly Cents[]) => (new Set(x).size === 1 ? x[0]! : x.reduce((a, b) => a + b, 0))
    const total = all(totals)
    const once = new Set(totals).size === 1
    const each = once ? spread(total, m.rooms.length) : null
    return { ...m, rooms: each ? m.rooms.map((r, i) => ({ ...r, prices: spread(each[i]!, r.to - r.from) })) : m.rooms, total, paid: all(paids) }
  })
  if (!bookings.length) return { ok: false, error: unclear.length ? `No line of this list can be read. Line ${unclear[0]!.line}: ${unclear[0]!.why}` : 'There are no bookings in this file.' }
  return { ok: true, bookings, unclear }
}
