// A file with bookings, read in the browser. It never leaves it: only the bookings go to our server.
import type { Day } from '@/core/days'
import type { Bag } from './mover'
import { readSheet } from './sheet'
import { readTable } from './table'

const LARGE = 30_000_000
export async function bagFrom(file: File, o: { from: string; currency: string; today: Day }): Promise<{ ok: true; bag: Omit<Bag, 'known'> } | { ok: false; error: string }> {
  if (file.size > LARGE) return { ok: false, error: 'This file is larger than 30 MB. Export fewer months at a time.' }
  const bytes = await file.arrayBuffer().catch(() => null)
  if (!bytes) return { ok: false, error: 'This file cannot be opened. Choose it again.' }
  const r = await readSheet(new Uint8Array(bytes))
  if (!r.ok) return r
  // The bookings can stand on any sheet of it.
  const all = r.sheets.map(rows => readTable(rows, o))
  const best = all.reduce<Extract<(typeof all)[number], { ok: true }> | null>((a, b) => (b.ok && b.bookings.length > (a?.bookings.length ?? 0) ? b : a), null)
  if (best) return { ok: true, bag: { from: o.from, bookings: best.bookings, closed: [], rates: [], dirty: [], taxes: [], extras: [], behind: [], currency: null, missing: [], failed: [], unclear: best.unclear } }
  const no = all.find(x => !x.ok)
  return { ok: false, error: no && !no.ok ? no.error : 'There are no bookings in this file.' }
}
