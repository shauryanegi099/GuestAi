// What each kind of colleague may see. The server uses it on everything it sends.
import { jobOf } from './jobs'
import { TABLES, type Change, type Entry, type HotelData, type Role, type Saved, type Table, type Tables } from './types'

const HIDDEN: ReadonlySet<Table> = new Set<Table>(['lines', 'notes', 'threads', 'messages', 'rates'])

/** Housekeeping sees rooms, times and colleagues, but no names of guests, no contact details, no money and no messages. */
function forCleaner<T extends Table>(t: T, row: Tables[T]): Tables[T] | null {
  if (HIDDEN.has(t)) return null
  const less: { [K in Table]?: (r: Tables[K]) => Tables[K] } = {
    guests: g => ({ ...g, name: 'Guest', email: '', phone: '', home: '' }),
    // As many zeros as there are nights: nothing is learned from them, and the rules can still count the nights.
    bookings: b => ({ ...b, prices: b.prices.map(() => 0), source: '' }),
    types: r => ({ ...r, price: 0 }),
    staff: s => ({ ...s, email: '' }),
    hotel: h => ({ ...h, facts: {}, taxes: [], extras: [], contact: {} }),
  }
  const f = less[t] as ((r: Tables[T]) => Tables[T]) | undefined
  return f ? f(row) : row
}

export function dataFor(role: Role, data: HotelData): HotelData {
  if (role !== 'cleaner') return data
  return Object.fromEntries(TABLES.map(t => [t, data[t].flatMap(r => forCleaner(t, r) ?? [])])) as unknown as HotelData
}
export const changesFor = (role: Role, changes: readonly Change[]): Change[] =>
  role !== 'cleaner' ? [...changes] : changes.flatMap(c => (HIDDEN.has(c.t) ? [] : [{ ...c, was: c.was && forCleaner(c.t, c.was as Tables[typeof c.t]), now: c.now && forCleaner(c.t, c.now as Tables[typeof c.t]) } as Change]))

/** Entries in the record that this colleague could have made too. */
export const entriesFor = (role: Role, entries: readonly Entry[]): Entry[] => (role !== 'cleaner' ? [...entries] : entries.filter(e => e.jobs.every(j => jobOf(j)?.who.includes(role))).map(({ about: _, ...e }) => ({ ...e, asked: '' })))

export function savedFor(role: Role, s: Saved): Saved {
  if (role !== 'cleaner') return s
  return { version: s.version, entries: entriesFor(role, s.entries), changes: changesFor(role, s.changes), ...(s.more && { more: changesFor(role, s.more) }) }
}
