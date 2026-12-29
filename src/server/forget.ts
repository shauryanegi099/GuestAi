// The permanent record says who did what with whom. When the personal details of somebody are removed, they must go from there too.
//
//   forget()   in the transaction of the removal: everything about them, everything the program has at hand, and the newest of the record. The desk waits for this, so it is short.
//   goOn()     after that: what others wrote about them in a long record, and in rows from long ago. In small parts, so that nobody waits.
//              What is left is written down in the table removals, so it goes on after a loss of power.
import 'server-only'
import { setTimeout as wait } from 'node:timers/promises'
import { aboutOf } from '@/core/entries'
import { eraser, type Eraser, type Person, type Piece, type Trace } from '@/core/erase'
import { searchText } from '@/core/find'
import { FORGOTTEN, isTheirs, reachedBy, roomsOf, traceIn, TYPED, typedIn, withoutThem, type Typed } from '@/core/jobs/forget'
import { squash } from '@/core/jobs/kit'
import type { HotelState } from '@/core/state'
import type { Change, Entry, Id } from '@/core/types'
import { tx, type Sql } from './db'
import { announce } from './live'

/** Two removals can clean the same entries, here or on another server. One waits for the other, or it would write back what the other has taken out. */
const alone = (sql: Sql, hotelId: Id) => sql.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`record ${hotelId}`])

/** What is written down about something that was done. */
type Written = Pick<Entry, 'lines' | 'asked'> & { changes: Change[] }
const NOBODY: ReadonlySet<Id> = new Set()

const without = (c: Change, ids: ReadonlySet<Id>, e: Eraser) => ({ ...c, was: c.was && withoutThem(c.t, c.was, ids, e), now: c.now && withoutThem(c.t, c.now, ids, e) }) as Change
/** An entry without them. theirs: it is about them, so its sentences name them, and so did whoever asked for it. */
function cleaned<W extends Written>(w: W, ids: ReadonlySet<Id>, e: Eraser, theirs: boolean): W {
  // What people typed stands in the sentences too: in one line, and without what the program wrote in front of it, such as "Refund: " or "Taken back: Refund: ".
  const bare = (t: string) => t.replace(/^[^:]{1,60}: /, '')
  const pieces = w.changes.flatMap(c => [c.was, c.now].flatMap(row => {
    const line = row ? typedIn(c.t, row).replace(/\s*[\n\r\u2028\u2029]\s*/g, ' ') : ''
    const clean = row && isTheirs(row, ids) ? e.own : e.other
    return [line, bare(line), bare(bare(line))].flatMap((t): Piece[] => (clean(t) === t ? [] : [[t, clean(t)]]))
  }))
  return { ...w, lines: w.lines.map(t => e.line(t, pieces, theirs)), asked: theirs || e.other(w.asked) !== w.asked ? '' : w.asked, changes: w.changes.map(c => without(c, ids, e)) }
}
/** Every name, address and number they have in these changes, also in what they wrote themselves. */
const peopleIn = (changes: readonly Change[], ids: ReadonlySet<Id>, rooms: ReadonlySet<string>): Person[] =>
  changes.flatMap(c => {
    if (c.t === 'messages') return reachedBy([c.was, c.now].flatMap(m => (m?.from === 'guest' && ids.has(m.threadId) ? [m.text] : [])), rooms)
    return (c.t === 'guests' || c.t === 'threads') && ids.has(c.id) ? [c.was, c.now].flatMap(r => (r && !r.forgotten ? [{ email: '', phone: '', ...r }] : [])) : []
  })

type Row = Written & { id: Id }
/** final: nobody can take these back any more. */
async function rewrite(sql: Sql, hotelId: Id, rows: readonly (Row & { final?: boolean })[]) {
  await sql.query(
    `update log l set lines = x.lines, asked = x.asked, changes = x.changes, undo = case when x.final and l.undo = 'yes' then 'final' else l.undo end
     from jsonb_to_recordset($2::jsonb) as x(id text, lines text[], asked text, changes jsonb, final boolean) where l.hotel_id = $1 and l.id = x.id`,
    [hotelId, JSON.stringify(rows.map(({ id, lines, asked, changes, final = false }) => ({ id, lines, asked, changes, final })))],
  )
  // An undo says again what its entry says. What was typed there is not always in its own changes: a part of it can have been taken back before.
  await sql.query(
    `update log u set lines = array(select 'Undone: ' || t from unnest(e.lines) with ordinality as x(t, i) order by i)
     from log e where u.hotel_id = $1 and u.id = any($2) and e.hotel_id = $1 and e.id = u.undoes`,
    [hotelId, rows.map(r => r.id)],
  )
}

/** Whoever has a word of their name, their address or their number too, from any time. */
async function alike(sql: Sql, hotelId: Id, people: readonly Person[], ids: ReadonlySet<Id>): Promise<Person[]> {
  const like = [...new Set(people.flatMap(p => {
    const [words, , email, phone] = searchText(p).split('|').map(x => x.trim()) as [string, string, string, string]
    return [...[...words.split(' '), email].filter(Boolean).map(w => ` ${w} `), ...(phone.length > 5 ? [phone.slice(-9)] : [])]
  }))]
  const has = like.map((_, i) => `position($${i + 3} in search) > 0`).join(' or ')
  const where = `hotel_id = $1 and not forgotten and not id = any($2) and (${has})`
  return (await sql.query<Person & Record<string, unknown>>(`select name, email, phone from guests where ${where} union all select name, '', '' from threads where ${where}`, [hotelId, [...ids], ...like])).rows
}

/** How much of the record is cleaned at once. A page that opens shows less than that. */
const NEWEST = 300
interface Order<E> {
  state: HotelState
  changes: Change[]
  entries: E[]
}
/** Takes whoever this order removes out of the order itself, out of the hotel, and out of the record. more: rows that the browsers do not have yet. */
export async function forget<E extends Written & Pick<Entry, 'id' | 'jobs' | 'undo'> & { about?: Id[] }>(sql: Sql, hotelId: Id, version: number, { state, changes, entries }: Order<E>, more: Change[]): Promise<Order<E> & { more: Change[] }> {
  await alone(sql, hotelId)
  // What was said a moment ago can name them. Whoever has not heard it yet loads the hotel again.
  await sql.query('delete from news where hotel_id = $1', [hotelId])
  for (const { id: removal } of entries.filter(x => x.jobs.includes('forget'))) {
    const gone = entries.find(x => x.id === removal)!.changes.flatMap(c => ((c.t === 'guests' || c.t === 'threads') && c.now?.forgotten ? [c.id] : []))
    const ids = new Set([...gone, ...gone.flatMap(id => [...state.by('bookings', 'guest', id), ...state.by('threads', 'guest', id)].map(x => x.id))])
    const own = (await sql.query<Row & Record<string, unknown>>('select id, lines, asked, changes from log where hotel_id = $1 and about && $2', [hotelId, [...ids]])).rows
    const newest = (await sql.query<Row & Record<string, unknown>>(`select id, lines, asked, changes from log where hotel_id = $1 and not about && $2 order by version desc, id collate "C" limit ${NEWEST}`, [hotelId, [...ids]])).rows
    // They can have had another name or number before, even a moment ago in the same order.
    const people = peopleIn([...own, ...entries].flatMap(x => x.changes), ids, roomsOf(state))
    const trace = traceIn(state, people, ids, await alike(sql, hotelId, people, ids))
    const e = eraser(trace, FORGOTTEN)

    const rest = (Object.keys(TYPED) as Typed[]).flatMap(t => state.all(t).flatMap(was => {
      const now = withoutThem(t, was, ids, e)
      return now === was ? [] : [{ t, id: was.id, was, now } as Change]
    }))
    state = state.with(rest)
    changes = squash([...changes, ...rest]).map(c => without(c, ids, e))
    more = more.map(c => without(c, ids, e))
    // Nothing that was about them can be taken back, also when it was about somebody else too.
    const theirs = (c: readonly Change[]) => aboutOf(c).some(id => ids.has(id))
    entries = entries.map(x =>
      x.id === removal
        ? { ...cleaned({ ...x, changes: squash([...x.changes, ...rest]) }, ids, e, true), about: [...ids] }
        : { ...cleaned(x, ids, e, theirs(x.changes)), ...(x.undo === 'yes' && theirs(x.changes) && { undo: 'final' }) },
    )
    await rewrite(sql, hotelId, [...own.map(r => ({ ...cleaned(r, ids, e, true), final: true })), ...newest.filter(r => e.maybe(JSON.stringify(r))).map(r => cleaned(r, ids, e, false))])
    await sql.query('insert into removals (hotel_id, who) values ($1, $2)', [hotelId, JSON.stringify({ trace, version })])
  }
  return { state, changes, entries, more }
}

/** Conversations from any time that belong to no booking, but perhaps to one of these guests or writers: the same name, or their address or number in what was written. The job decides. */
export async function talksLike(sql: Sql, hotelId: Id, who: readonly Id[]): Promise<Id[]> {
  const get = async <R extends object>(text: string) => (await sql.query<R & Record<string, unknown>>(text, [hotelId, who])).rows
  const wrote = await get<{ text: string }>(`select m.text from threads t join messages m on m.hotel_id = t.hotel_id and m.thread_id = t.id where t.hotel_id = $1 and (t.id = any($2) or t.guest_id = any($2)) and m.sender = 'guest'`)
  const people = [
    ...(await get<Person>(`select name, email, phone from guests where hotel_id = $1 and id = any($2) and not forgotten union all select name, '', '' from threads where hotel_id = $1 and id = any($2) and not forgotten`)),
    ...reachedBy(wrote.map(m => m.text)),
  ]
  const names = people.map(p => searchText(p).split('|')[0]!.replaceAll(' ', '')).filter(Boolean)
  // Everything between the words of an address can be written in another way: "ida (at) example dot com".
  const mails = people.flatMap(p => (p.email ? [`%${p.email.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '%')}%`] : []))
  const ends = people.map(p => p.phone.replace(/\D/g, '').slice(-6)).filter(n => n.length > 5).map(n => `%${n}%`)
  return (await sql.query<{ id: Id }>(
    `select t.id from threads t where t.hotel_id = $1 and t.guest_id is null and not t.forgotten and not t.id = any($2) and (replace(split_part(t.search, '|', 1), ' ', '') = any($3)
       or exists (select 1 from messages m where m.hotel_id = $1 and m.thread_id = t.id and m.sender = 'guest' and (lower(m.text) like any($4) or regexp_replace(m.text, '\\D', '', 'g') like any($5))))`,
    [hotelId, who, names, mails, ends],
  )).rows.map(r => r.id)
}

// ---- What is left after a removal

interface Left {
  id: number
  hotelId: Id
  /** version: the hotel after the removal. */
  who: { trace: Trace; version: number }
  part: number
  last: string
}
// The record comes twice: something from before can have been taken back while the rest was still being cleaned.
const PARTS = ['log', ...(Object.keys(TYPED) as Typed[]), 'log'] as const

/** The next small part, in one transaction. False when nothing is left. */
const next = () => tx(async sql => {
  const left = (await sql.query<Left & Record<string, unknown>>('select id, hotel_id as "hotelId", who, part, last from removals order by id limit 1 for update skip locked')).rows[0]
  if (!left) return false
  await sql.query(`set local guest_ai.cleaning = 'on'`)
  // Whoever is taking something back right now can still hold it as it was before. After this it is written down.
  if (left.part && !left.last) await sql.query('select 1 from hotels where id = $1 for update', [left.hotelId])
  const e = eraser(left.who.trace, FORGOTTEN)
  const t = PARTS[left.part]!
  const last = await (t === 'log' ? record(sql, left, e) : rows(sql, left, t, e))
  if (last !== null) await sql.query('update removals set last = $2 where id = $1', [left.id, last])
  else if (left.part + 1 < PARTS.length) await sql.query(`update removals set part = part + 1, last = '' where id = $1`, [left.id])
  else {
    await sql.query('delete from removals where id = $1', [left.id])
    // Something from before can have been said again in the meantime.
    await sql.query('delete from news where hotel_id = $1', [left.hotelId])
  }
  return true
})
/** Only removals change what stands in the record, so the hotel need not wait. Returns how far it came, or null at the end. */
async function record(sql: Sql, { hotelId, who, part, last }: Left, e: Eraser): Promise<string | null> {
  const from = last ? Number(last) : part ? who.version - 1 : 0
  const until = part ? (await sql.query<{ version: number }>('select version from hotels where id = $1', [hotelId])).rows[0]!.version : who.version
  if (from >= until) return null
  await alone(sql, hotelId)
  const all = (await sql.query<{ id: Id; lines: string[]; asked: string; changes: string }>('select id, lines, asked, changes::text as changes from log where hotel_id = $1 and version > $2 and version <= $2 + 200', [hotelId, from])).rows
  const theirs = all.filter(r => e.maybe(r.asked + r.lines.join(' ') + r.changes)).map(r => ({ ...r, changes: JSON.parse(r.changes) as Change[] }))
  if (theirs.length) await rewrite(sql, hotelId, theirs.map(r => cleaned(r, NOBODY, e, false)))
  return String(from + 200)
}
async function rows(sql: Sql, { hotelId, last }: Left, t: Typed, e: Eraser): Promise<string | null> {
  const get = `select id, ${TYPED[t]} as text from ${t} where hotel_id = $1 and ${TYPED[t]} <> ''${t === 'lines' ? ` and kind <> 'payment'` : ''}`
  const all = (await sql.query<{ id: Id; text: string }>(`${get} and id > $2 order by id limit 500`, [hotelId, last])).rows
  const theirs = all.filter(r => e.other(r.text) !== r.text).map(r => r.id)
  if (theirs.length) {
    // Somebody can be at work on one of them, so for this moment nobody else may change the hotel. Then every page loads it again.
    const { version } = (await sql.query<{ version: number }>('update hotels set version = version + 1, saved_at = $2 where id = $1 returning version', [hotelId, Date.now()])).rows[0]!
    const now = (await sql.query<{ id: Id; text: string }>(`${get} and id = any($2)`, [hotelId, theirs])).rows.map(r => ({ id: r.id, text: e.other(r.text) }))
    await sql.query(`update ${t} r set ${TYPED[t]} = x.text from jsonb_to_recordset($2::jsonb) as x(id text, text text) where r.hotel_id = $1 and r.id = x.id`, [hotelId, JSON.stringify(now)])
    await announce(sql, { hotel: hotelId, version, body: undefined })
  }
  return all.at(-1)?.id ?? null
}

const kept = globalThis as typeof globalThis & { guestAiCleaning?: { due: boolean; work: Promise<void> | null } }
/** Cleans what is left after removals, one small part after the other. Called after each removal, and when the server starts. */
export function goOn(): Promise<void> {
  const k = (kept.guestAiCleaning ??= { due: false, work: null })
  k.due = true
  return (k.work ??= (async () => {
    while (k.due) {
      k.due = false
      // Everybody else comes first.
      while (await next()) await wait(5)
    }
  })()
    .catch((e: Error) => {
      console.warn('Cleaning the record after a removal goes on in a minute:', e.message)
      setTimeout(() => void goOn(), 60_000).unref()
    })
    .finally(() => {
      k.work = null
      if (k.due) void goOn()
    }))
}
