// A hotel as one short text, for sending it to a browser. Rows of a table have the same fields, so the names are written only once.
import { TABLES, type Change, type HotelData, type Table, type Tables } from './types'

type Row = Record<string, unknown>

export function pack(data: HotelData): string {
  return JSON.stringify(TABLES.map(t => {
    const rows = data[t] as unknown as Row[]
    const names = Object.keys(rows[0] ?? {})
    return [names, ...rows.map(r => names.map(n => r[n]))]
  }))
}

export function unpack(text: string): HotelData {
  const all = JSON.parse(text) as [string[], ...unknown[][]][]
  return Object.fromEntries(TABLES.map((t, i) => {
    const [names, ...rows] = all[i]!
    return [t, rows.map(r => Object.fromEntries(names.map((n, k) => [n, r[k]])))]
  })) as unknown as HotelData
}

/** Rows to add to a hotel that does not have them yet. */
export const asChanges = (part: Partial<HotelData>): Change[] => (Object.keys(part) as Table[]).flatMap(t => (part[t] as readonly Tables[Table][]).map(now => ({ t, id: now.id, was: null, now }) as Change))
