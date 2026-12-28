// A list of rooms that somebody has pasted, one line after the other, from a table or an email: "101 King", "102, Two queens, $112", "King: 201-210".
import { typeName } from '@/core/jobs/hotel'
import { readRoomNumber, readRoomNumbers, roomsByNumber, tidy } from '@/core/read'
import { sameName } from '@/core/words'

export interface Listed {
  number: string
  /** The name of its type. null: the line does not say. */
  kind: string | null
}
export interface List {
  rooms: Listed[]
  /** price: as it stands in the list, or empty. */
  kinds: { name: string; price: string }[]
  /** Lines that could mean anything, or a room for the second time. */
  unclear: string[]
}

const LONG = 100_000
/** 101, A101, 101b */
const N = String.raw`\p{L}{0,2}\d{1,4}\p{L}?`
/** Without a sign between them only numbers with three digits are rooms, because "Suite 4" is the name of one. */
const LARGE = String.raw`\p{L}{0,2}\d{3,4}\p{L}?`
const NEXT = String.raw`\s*(?:-|–|—|\bto\b|,|&|\+|\band\b)\s*`
const NUMBERS = String.raw`${N}(?:${NEXT}${N}|\s+${LARGE}(?![\p{L}\d]))*`
const FIRST = new RegExp(String.raw`^(?:rooms?|rm|no|nr)?[\s.:#]*(${NUMBERS})(?![\p{L}\d])(.*)$`, 'iu')
const ONLY = new RegExp(String.raw`^${NUMBERS}$`, 'iu')
/** "King 101-110", "Deluxe 201 202 203" */
const LAST = new RegExp(String.raw`^(.*?\p{L}{2}.*?)\s+(${LARGE}(?:${NEXT}${N}|\s+${LARGE})*)$`, 'iu')
const MONEY = /^(?:\p{Sc}|\p{Lu}{3}|\p{L}{0,3}\p{Sc})?\s?\d[\d.,]*\s?(?:\p{Sc}|\p{Lu}{3})?$/u
/** "King $98", "King at 98" */
const PRICED = /^(.*?\p{L}.*?)(?:[\s(]+(?:at|for))?[\s(]+((?:\p{L}{0,3}\p{Sc})\s?\d[\d.,]*|\d{2,}(?:[.,]\d+)*\s?\p{Sc}?)\)?$/u
const HEADS = /^(?:hotel|guest)?\s*(?:rooms?|numbers?|no|nr|types?|kinds?|categor(?:y|ies)|names?|rates?|prices?|floors?|levels?|beds?|sleeps|people|guests|max\w*|occupancy|notes?|status)\b/i

const isPrice = (cell: string) => MONEY.test(cell) && (/[^\d\s]/.test(cell) || Number(cell) > 20)
/** The parts of a line. The comma in "1,200" divides nothing. */
const cellsOf = (text: string) => text.split(/[\t|;]|,(?!\d{3}(?!\d))|\s[-–—]\s|:(?:\s|$)/).map(c => tidy(c).replace(/^[-–—:,.)\s]+|[-–—:,(\s]+$/g, '')).filter(Boolean)
/** The name of a type and its price, from whatever stands beside the numbers. */
function kindIn(text: string): { name: string; price: string } | null {
  const cells = cellsOf(text)
  const said = cells.find(c => /\p{L}{2,}/u.test(c) && !isPrice(c))
  if (!said) return null
  const both = PRICED.exec(said)
  const name = typeName(both?.[1] ?? said)
  return name.ok ? { name: name.value, price: both?.[2] ?? cells.find(isPrice) ?? '' } : null
}

interface Line {
  numbers: readonly string[]
  kind: { name: string; price: string } | null
}
function readLine(line: string): Line | null {
  const rooms = (text: string) => {
    const r = readRoomNumbers(text.replace(/(\d\p{L}?)\s+(?=\p{L}{0,2}\d)/gu, '$1, '))
    return r.ok ? r.value.numbers : null
  }
  const both = (text: string, kind: Line['kind']): Line | null => (numbers => numbers && { numbers, kind })(rooms(text))
  const first = FIRST.exec(line)
  if (first) {
    let [numbers, rest] = [first[1]!, first[2]!]
    // "101, 2 queens" and "101 2 queens": the 2 belongs to the beds.
    const short = /^(.*\d)\s*[,&+-]\s*(\d{1,2})$/.exec(numbers)
    if (short && /^\s+\p{L}/u.test(rest) && !/-\s*\d+$/.test(numbers)) [numbers, rest] = [short[1]!, `${short[2]}${rest}`]
    const kind = kindIn(rest)
    return !kind && /\p{L}{2,}/u.test(rest) ? null : both(numbers, kind)
  }
  const cells = cellsOf(line)
  const [name = '', ...more] = cells
  if (more.length) {
    // "King: 201-210", but "Suite 4, 220" is one room and its price.
    const kind = kindIn(name)
    if (kind && more.every(c => ONLY.test(c)) && (/:\s/.test(line) || !/\d\p{L}?$/u.test(name))) return both(more.join(','), kind)
    const own = readRoomNumber(name)
    const its = kindIn(more.join('\t')) ?? (/\d/.test(name) && more.every(isPrice) ? null : undefined)
    return own.ok && its !== undefined ? { numbers: [own.value], kind: its } : null
  }
  const last = LAST.exec(name)
  const kind = last && kindIn(last[1]!)
  if (last && kind) return both(last[2]!, kind)
  // "Suite 4"
  const own = readRoomNumber(name)
  return own.ok && /\d/.test(name) ? { numbers: [own.value], kind: null } : null
}

export function readList(text: string): List {
  const out: List = { rooms: [], kinds: [], unclear: [] }
  const known = roomsByNumber<Listed>()
  const kindNamed = ({ name, price }: { name: string; price: string }) => {
    const there = out.kinds.find(k => sameName(k.name, name))
    if (!there) out.kinds.push({ name, price })
    else there.price ||= price
    return there?.name ?? name
  }
  for (const raw of text.slice(0, LONG).split(/\r?\n/)) {
    const line = raw.trim()
    if (!tidy(line)) continue
    // The titles of a table
    if (!/\d/.test(line) && cellsOf(line).every(c => HEADS.test(c))) continue
    const read = readLine(line)
    const fresh = read?.numbers.filter(n => !known.get(n)) ?? []
    if (fresh.length) {
      const kind = read!.kind && kindNamed(read!.kind)
      for (const number of fresh) {
        const room = { number, kind }
        known.add(room)
        out.rooms.push(room)
      }
    }
    // Nothing of it was understood, or one of its rooms is in the list twice.
    if (!read || fresh.length < read.numbers.length) out.unclear.push(tidy(line.replace(/\t/g, ' ')))
  }
  return out
}
