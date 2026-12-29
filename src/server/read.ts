// What a browser gets to see, cut to what each kind of colleague may see.
import 'server-only'
import type { Day } from '@/core/days'
import { pack } from '@/core/pack'
import { Look } from '@/core/look'
import { report, type Report } from '@/core/report'
import type { Change, Entry, Id } from '@/core/types'
import { changesFor, dataFor, entriesFor, savedFor } from '@/core/view'
import type { Me } from './accounts'
import { query, snapshot } from './db'
import { readHotel, readLog, type Answer } from './hotel'
import { BACK, findOlder, loadOlder, loadPeriod } from './rows'
import { sleeps } from './where'

export interface Start {
  /** Without the fingerprint of the session. */
  me: Omit<Me, 'session' | 'oldCookie'>
  version: number
  data: string
  now: number
  entries: Entry[]
  /** Sentences that the reader in the browser cannot work out may go to Claude. */
  claude: boolean
  /** The server cannot call this browser, so it has to ask. */
  asks: boolean
}

/** Closed until whoever runs this server opens it. Until then nothing goes to Claude, and nothing costs money. */
export const claudeIsOn = () => process.env.CLAUDE === 'on'

/** Everything a page needs to begin. older: bookings and conversations from long ago that it had open. */
export async function startFor(me: Me, older: readonly Id[] = []): Promise<Start | null> {
  const h = await readHotel(me.hotelId)
  if (!h) return null
  const missing = me.role === 'cleaner' ? [] : older.filter(id => !h.get('bookings', id) && !h.get('threads', id))
  const more = missing.length ? (await snapshot(sql => loadOlder(sql, me.hotelId, missing))).filter(c => !h.get(c.t, c.id)) : []
  const entries = await readLog({ query }, me.hotelId, { most: 60, role: me.role })
  const { session: _, oldCookie: __, ...you } = me
  return { me: you, version: h.version, data: pack(dataFor(me.role, (more.length ? h.with(more) : h).data())), now: Date.now(), entries: entriesFor(me.role, entries.filter(e => e.version <= h.version)), claude: claudeIsOn(), asks: sleeps() }
}

/** With our own time, because the clock of a browser can be wrong. */
export const answerFor = (me: Me, a: Answer): Answer & { now: number } => ({ ...(a.ok ? { ok: true, saved: a.saved.map(s => savedFor(me.role, s)) } : { ...a, newer: a.newer && entriesFor(me.role, [a.newer])[0] }), now: Date.now() })

/** Bookings and conversations from any time: those that match a text, or one by its id. */
export async function find(me: Me, { text, id }: { text?: string; id?: Id }): Promise<{ version: number; rows: Change[]; now: number }> {
  const now = Date.now()
  if (me.role === 'cleaner') return { version: 0, rows: [], now }
  return snapshot(async sql => {
    const version = (await sql.query<{ version: number }>('select version from hotels where id = $1', [me.hotelId])).rows[0]?.version ?? 0
    const ids = id ? [id] : await findOlder(sql, me.hotelId, text ?? '', 20)
    // Only these bookings, not everything the same guests ever did.
    return { version, rows: ids.length ? changesFor(me.role, await loadOlder(sql, me.hotelId, ids)) : [], now }
  })
}

/** Who was in which room on some nights from long ago, and what they paid. The browser has the hotel, its rooms and its types already. */
export async function nightsFor(me: Me, from: Day, to: Day): Promise<{ rows: string } | null> {
  const then = me.role === 'cleaner' ? null : await snapshot(sql => loadPeriod(sql, me.hotelId, from, to, null))
  return then && { rows: pack({ ...then.data(), hotel: [], types: [], rooms: [], staff: [] }) }
}

/** The numbers of some days. */
export async function reportFor(me: Me, from: Day, to: Day): Promise<Report | null> {
  const h = await readHotel(me.hotelId)
  if (!h || me.role === 'cleaner') return null
  const l = Look.at(h, Date.now())
  if (from >= l.today - BACK + 32) return report(l, from, to)
  const MS = 86_400_000
  const { clockShift } = h.hotel
  const then = await snapshot(sql => loadPeriod(sql, me.hotelId, from, to, [(from - 2) * MS - clockShift, (to + 2) * MS - clockShift]))
  return then && report(Look.at(then, Date.now()), from, to)
}
