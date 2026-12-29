// The permanent record says who did what with whom. When the personal details of somebody are removed, they must go from there too.
//
//   forget()   in the transaction of the removal: everything about them, everything the program has at hand, and the newest of the record. The desk waits for this, so it is short.
//   goOn()     after that: what others wrote about them in a long record, and in rows from long ago. In small parts, so that nobody waits.
//              What is left is written down in "removals", so it goes on after a loss of power.
//
// Two removals can clean the same entry of the record, here or on another server. Then MongoDB stops the one that comes second, and tx() begins it again with what the first one has written.
import 'server-only'
import { setTimeout as wait } from 'node:timers/promises'
import { aboutOf } from '@/core/entries'
import { eraser, type Eraser, type Person, type Piece, type Trace } from '@/core/erase'
import { searchText } from '@/core/find'
import { FORGOTTEN, isTheirs, reachedBy, roomsOf, traceIn, TYPED, typedIn, withoutThem, type Typed } from '@/core/jobs/forget'
import { squash } from '@/core/jobs/kit'
import type { HotelState } from '@/core/state'
import type { Change, Entry, Id } from '@/core/types'
import type { Filter } from 'mongodb'
import { key, tx, within, type Db, type Rows } from './db'
import { announce } from './live'
import { withoutTurns } from './chats'
import { changesOf, exactly, kept as keep } from './rows'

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

type Row = Written & { id: Id; undoes: Id | null; undo: Entry['undo'] }
/** Entries of the record, whole. */
const entriesWhere = async (db: Db, where: object, limit?: number): Promise<Row[]> =>
  (await db.of('log').find(where, { fields: { id: 1, lines: 1, asked: 1, changes: 1, packed: 1, undoes: 1, undo: 1 }, sort: { version: -1, id: 1 }, ...(limit && { limit }) })).map(({ id, lines, asked, undoes, undo, ...e }) => ({ id, lines, asked, undoes, undo, changes: changesOf(e) }))
/** final: nobody can take these back any more. */
async function rewrite(db: Db, hotelId: Id, rows: readonly (Row & { final?: boolean })[]) {
  if (!rows.length) return
  const lines = new Map(rows.map(r => [r.id, r.lines]))
  // An undo says again what its entry says. What was typed there is not always in its own changes: a part of it can have been taken back before.
  const others = rows.flatMap(r => (r.undoes && !lines.has(r.undoes) ? [key(hotelId, r.undoes)] : []))
  if (others.length) for (const o of await db.of('log').find({ _id: { $in: others } }, { fields: { id: 1, lines: 1 } })) lines.set(o.id, o.lines)
  const said = (r: Row) => (r.undoes && lines.get(r.undoes)?.map(t => `Undone: ${t}`)) || r.lines
  await db.cleaning(() =>
    db.of('log').changeEach(rows.map(r => ({ _id: key(hotelId, r.id), set: { lines: said(r), asked: r.asked, ...keep(r.changes), ...(r.final && r.undo === 'yes' && { undo: 'final' }) } }))),
  )
}

/** Whoever has a word of their name, their address or their number too, from any time. */
async function alike(db: Db, hotelId: Id, people: readonly Person[], ids: ReadonlySet<Id>): Promise<Person[]> {
  const like = [...new Set(people.flatMap(p => {
    const [words, , email, phone] = searchText(p).split('|').map(x => x.trim()) as [string, string, string, string]
    return [...[...words.split(' '), email].filter(Boolean).map(w => ` ${w} `), ...(phone.length > 5 ? [phone.slice(-9)] : [])]
  }))]
  if (!like.length) return []
  const where = { _id: within(hotelId), forgotten: false, id: { $nin: [...ids] }, search: { $regex: like.map(exactly).join('|') } }
  const guests = await db.of('guests').find<Person>(where, { fields: { _id: 0, name: 1, email: 1, phone: 1 } })
  return [...guests, ...(await db.of('threads').find(where, { fields: { name: 1 } })).map(({ name }) => ({ name, email: '', phone: '' }))]
}

/** How much of the record is cleaned at once. A page that opens shows less than that. */
const NEWEST = 300
interface Order<E> {
  state: HotelState
  changes: Change[]
  entries: E[]
}
/** Takes whoever this order removes out of the order itself, out of the hotel, and out of the record. more: rows that the browsers do not have yet. */
export async function forget<E extends Written & Pick<Entry, 'id' | 'jobs' | 'undo'> & { about?: Id[] }>(db: Db, hotelId: Id, version: number, { state, changes, entries }: Order<E>, more: Change[]): Promise<Order<E> & { more: Change[] }> {
  // What was said a moment ago can name them. Whoever has not heard it yet loads the hotel again.
  await db.of('news').remove({ hotel: hotelId })
  for (const { id: removal } of entries.filter(x => x.jobs.includes('forget'))) {
    const gone = entries.find(x => x.id === removal)!.changes.flatMap(c => ((c.t === 'guests' || c.t === 'threads') && c.now?.forgotten ? [c.id] : []))
    const ids = new Set([...gone, ...gone.flatMap(id => [...state.by('bookings', 'guest', id), ...state.by('threads', 'guest', id)].map(x => x.id))])
    const own = await entriesWhere(db, { hotel: hotelId, about: { $in: [...ids] } })
    const newest = await entriesWhere(db, { hotel: hotelId, about: { $nin: [...ids] } }, NEWEST)
    // They can have had another name or number before, even a moment ago in the same order.
    const people = peopleIn([...own, ...entries].flatMap(x => x.changes), ids, roomsOf(state))
    const trace = traceIn(state, people, ids, await alike(db, hotelId, people, ids))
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
    await rewrite(db, hotelId, [...own.map(r => ({ ...cleaned(r, ids, e, true), final: true })), ...newest.filter(r => e.maybe(JSON.stringify(r))).map(r => cleaned(r, ids, e, false))])
    await db.of('removals').add([{ _id: key(hotelId, removal), hotel: hotelId, at: Date.now(), who: { trace, version, ids: [...ids] }, part: 0, last: '' }])
  }
  return { state, changes, entries, more }
}

/** Conversations from any time that belong to no booking, but perhaps to one of these guests or writers: the same name, or their address or number in what was written. The job decides. */
export async function talksLike(db: Db, hotelId: Id, who: readonly Id[]): Promise<Id[]> {
  const mine = { _id: { $in: who.map(id => key(hotelId, id)) } }
  const theirs = await db.of('threads').find({ hotel: hotelId, $or: [mine, { guestId: { $in: [...who] } }] }, { fields: { id: 1, name: 1, forgotten: 1 } })
  const wrote = await db.of('messages').find({ hotel: hotelId, threadId: { $in: theirs.map(t => t.id) }, from: 'guest' }, { fields: { text: 1 } })
  const guests = await db.of('guests').find<Person>({ ...mine, forgotten: false }, { fields: { _id: 0, name: 1, email: 1, phone: 1 } })
  const people = [...guests, ...theirs.flatMap(t => (who.includes(t.id) && !t.forgotten ? [{ name: t.name, email: '', phone: '' }] : [])), ...reachedBy(wrote.map(m => m.text))]
  const names = people.map(p => searchText(p).split('|')[0]!.replaceAll(' ', '')).filter(Boolean)
  // Everything between the words of an address can be written in another way: "ida (at) example dot com".
  const mails = people.flatMap(p => (p.email ? [p.email.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(exactly).join('[\\s\\S]*')] : []))
  const ends = people.map(p => p.phone.replace(/\D/g, '').slice(-6)).filter(n => n.length > 5).map(n => [...n].join('\\D*'))
  const reached = [...mails, ...ends].filter(Boolean)
  const free = { _id: { ...within(hotelId), $nin: mine._id.$in }, guestId: null, forgotten: false }
  const named = names.length ? await db.of('threads').find({ ...free, search: { $regex: `^ *(?:${names.map(n => [...n].map(exactly).join(' *')).join('|')}) *\\|` } }, { fields: { id: 1 } }) : []
  const said = reached.length ? ((await db.of('messages').different('threadId', { _id: within(hotelId), from: 'guest', text: { $regex: reached.join('|'), $options: 'i' } })) as Id[]) : []
  const wroteToo = said.length ? await db.of('threads').find({ ...free, id: { $in: said } }, { fields: { id: 1 } }) : []
  return [...new Set([...named, ...wroteToo].map(t => t.id))]
}

// ---- What is left after a removal

interface Left {
  _id: string
  hotel: Id
  /** version: the hotel after the removal. */
  who: { trace: Trace; version: number; ids?: Id[] }
  part: number
  last: string
}
// The record comes twice: something from before can have been taken back while the rest was still being cleaned.
// The chats with Guest AI come last. Whoever saves one holds the hotel, and nothing from before the removal is taken after it, see chats.ts.
const PARTS = ['log', ...(Object.keys(TYPED) as Typed[]), 'log', 'chats'] as const

/** The next small part, in one transaction. False when nothing is left. */
const next = () => tx(async db => {
  const removals = db.of('removals')
  const left = (await removals.find<Left>({}, { sort: { at: 1, _id: 1 }, limit: 1 }))[0]
  if (!left) return false
  const mine = { _id: left._id }
  // Whoever is taking something back right now can still hold it as it was before. After this it is written down.
  if (left.part && !left.last) await db.lock(left.hotel)
  const e = eraser(left.who.trace, FORGOTTEN)
  const t = PARTS[left.part]!
  const last = await (t === 'log' ? record(db, left, e) : t === 'chats' ? chats(db, left, e) : rows(db, left, t, e))
  if (last !== null) await removals.change(mine, { $set: { last } })
  else if (left.part + 1 < PARTS.length) await removals.change(mine, { $set: { part: left.part + 1, last: '' } })
  else {
    await removals.remove(mine)
    // Something from before can have been said again in the meantime.
    await db.of('news').remove({ hotel: left.hotel })
  }
  return true
})
/** Only removals change what stands in the record, so the hotel need not wait. Returns how far it came, or null at the end. */
async function record(db: Db, { hotel, who, part, last }: Left, e: Eraser): Promise<string | null> {
  const from = last ? Number(last) : part ? who.version - 1 : 0
  const until = part ? ((await db.of('hotels').one({ _id: hotel }, { fields: { version: 1 } }))?.version ?? 0) : who.version
  if (from >= until) return null
  const all = await entriesWhere(db, { hotel, version: { $gt: from, $lte: from + 200 } })
  await rewrite(db, hotel, all.filter(r => e.maybe(JSON.stringify([r.asked, r.lines, r.changes]))).map(r => cleaned(r, NOBODY, e, false)))
  return String(from + 200)
}
/** Everything that was said to Guest AI about them goes, whoever said it. */
async function chats(db: Db, { hotel, who, last }: Left, e: Eraser): Promise<string | null> {
  const all = await db.of('chats').find({ _id: { ...within(hotel), $gt: key(hotel, last) } }, { sort: { _id: 1 }, limit: 20 })
  for (const c of all) await withoutTurns(db, c, e, who.ids ?? [])
  return all.at(-1)?._id.slice(hotel.length + 1) ?? null
}
async function rows(db: Db, { hotel, last }: Left, t: Typed, e: Eraser): Promise<string | null> {
  const field = TYPED[t]
  type Text = { _id: string; id: Id } & Record<string, string>
  // The collections are too different for TypeScript to see them as one.
  const it = db.of(t) as unknown as Rows<Text>
  const get = { ...(t === 'lines' && { kind: { $ne: 'payment' } }), [field]: { $ne: '' } }
  const all = await it.find({ ...get, _id: { ...within(hotel), $gt: key(hotel, last) } } as Filter<Text>, { fields: { id: 1, [field]: 1 }, sort: { _id: 1 }, limit: 500 })
  const theirs = all.filter(r => e.other(r[field]!) !== r[field])
  if (theirs.length) {
    // Somebody can be at work on one of them, so for this moment nobody else may change the hotel. Then every page loads it again.
    const h = await db.of('hotels').changeOne({ _id: hotel }, { $inc: { version: 1 }, $set: { savedAt: Date.now() } })
    await db.cleaning(() => it.changeEach(theirs.map(r => ({ _id: r._id, set: { [field]: e.other(r[field]!) } as Partial<Text> }))))
    await announce(db, { hotel, version: h!.version, body: undefined })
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
