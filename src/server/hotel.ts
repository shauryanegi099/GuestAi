// The true hotel. Every change of every hotel goes through save() below, one at a time per hotel.
import 'server-only'
import { aboutOf, entriesOf, FEW, inTheWay, type Draft as Made } from '@/core/entries'
import { JOBS, step, type Step } from '@/core/jobs'
import { momentAt } from '@/core/look'
import { hideCards } from '@/core/read'
import { run, sentences, STUCK, undo } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Actor, Blocked, Change, Entry, Hotel, Id, Role, Room, Saved } from '@/core/types'
import { countTaken, followStaff, NEW_ROLE, Refused, secret, SignedOut, Taken, type Me } from './accounts'
import { query, snapshot, tx, type Sql } from './db'
import { forget, goOn, talksLike } from './forget'
import { announce } from './live'
import { inTurn, type Busily, type Purses } from './pace'
import { loadHotel, loadOlder, saveChanges } from './rows'
import { later } from './where'

/** Hotels that were used lately, as they were after their last saved change. Only trusted when the version in the database is the same, and was written at the same moment. */
interface Known {
  h: HotelState
  savedAt: number
}
const kept = globalThis as typeof globalThis & { guestAiHotels?: Map<Id, Known> }
const memory = (kept.guestAiHotels ??= new Map())
const MOST = 40
function remember(k: Known) {
  const id = k.h.hotel.id
  memory.delete(id)
  memory.set(id, k)
  if (memory.size > MOST) memory.delete(memory.keys().next().value!)
}

type Head = Pick<Hotel, 'timezone' | 'dayStarts' | 'clockShift'> & { version: number; savedAt: number }
/** The hotel at its newest version, inside a transaction. lock: nobody else can change it until the transaction ends. */
async function current(sql: Sql, hotelId: Id, now: number, lock = false): Promise<HotelState | null> {
  const head = (await sql.query<Head & Record<string, unknown>>(`select version, saved_at as "savedAt", timezone, day_starts as "dayStarts", clock_shift as "clockShift" from hotels where id = $1${lock ? ' for update' : ''}`, [hotelId])).rows[0]
  if (!head) return null
  const known = memory.get(hotelId)
  if (known?.h.version === head.version && known.savedAt === head.savedAt) {
    remember(known)
    return known.h
  }
  const h = await loadHotel(sql, hotelId, momentAt(head as unknown as Hotel, now).today)
  if (h) remember({ h, savedAt: head.savedAt })
  return h
}
/** Whether the hotel has begun today. It can also be a day too far, after a wrong time zone or a wrong clock. Two servers never agree to the second, so going back takes a little patience. */
function rightDay({ hotel }: HotelState, now: number): boolean {
  return hotel.openDay === momentAt(hotel, now).today || (hotel.openDay > momentAt(hotel, now).today && hotel.openDay <= momentAt(hotel, now + 600_000).today)
}

export interface Order {
  /** Random text from the browser. The same order twice is done once. */
  seed: string
  /** The sentences the person saw, from sentences(). */
  expect: string[]
  via: 'hand' | 'ai'
  /** What the person said to Guest AI. */
  asked?: string
  /** The person was asked and said yes. Guest AI may only leave this out when every step is one it may do alone. */
  yes?: boolean
  steps: Step[]
}
export type Answer =
  | { ok: true; saved: Saved[] }
  /** ask: the hotel has changed since the person looked, and this is what would happen now. newer: this has to be taken back first. clash: PostgreSQL found something in the way that is too old to be in memory. */
  | { ok: false; error: string; ask?: string[]; newer?: Entry; clash?: true }

export const GONE = 'This hotel is not here any more.'

/** Nothing else happens on this computer while an order is worked out, so none may take longer than this, in milliseconds. */
const LONGEST = { own: 3000, demo: 1000 }
/** Anybody can open a demo hotel, and a giant one would slow down all others. Rooms that were removed stay for the record, so they count as well, only later. */
const DEMO = { rooms: 150, ever: 600 }
function tooLarge(was: HotelState, is: HotelState): string {
  if (!was.hotel.demo) return ''
  const [all, before] = [is, was].map(h => h.all('rooms')) as [Room[], Room[]]
  const used = (rooms: readonly Room[]) => rooms.filter(r => !r.retired).length
  if (used(all) > DEMO.rooms && used(all) > used(before)) return `A demo hotel has at most ${DEMO.rooms} rooms. Your own hotel can have more.`
  return all.length > DEMO.ever && all.length > before.length ? 'This demo hotel was rebuilt many times. Start the demo again, and then change the building.' : ''
}

const doIt = (by: Actor, order: Order, busily: Busily) => (h: HotelState, now: number): Outcome => {
  const o = busily(() => run(h, order.steps, { now, by, seed: order.seed, via: order.via, until: Date.now() + LONGEST[h.hotel.demo ? 'demo' : 'own'] }))
  if (!o.ok) return o
  const large = tooLarge(h, o.state)
  if (large) return { ok: false, error: large }
  const said = sentences(o.done)
  const differs = said.length !== order.expect.length || said.some((s, i) => s !== order.expect[i])
  if (differs || (order.via === 'ai' && !order.yes && o.done.some(d => d.asks))) return { ok: false, error: differs ? 'Something changed a moment ago.' : 'This needs a yes.', ask: said }
  return { ok: true, state: o.state, entries: entriesOf(o.done, order.seed), changes: o.changes }
}
type Draft = Made & { about?: Id[] }
/** afresh: it brings so much from long ago that everybody loads the hotel again, and nobody has to keep all of it in memory. */
type Outcome = { ok: true; state: HotelState; entries: Draft[]; changes: Change[]; afresh?: boolean } | { ok: false; error: string; ask?: string[]; newer?: Entry }

/** What somebody wants to work on. It is read from the database if it is from long ago. */
interface Needs {
  ids: readonly Id[]
  /** Guests and conversations of which everything has to be there, not only what is still open. */
  all?: readonly Id[]
}

/** by: whoever is signed in, and then their rights are read again once nobody else can change them. Or somebody the server itself vouches for. */
interface Task {
  hotelId: Id
  /** The name of what is done in the record. The same one twice is done once. */
  seed: Id
  by: Me | Actor
  via?: Entry['via']
  asked?: string
  needs?: Needs | ((sql: Sql) => Promise<Needs>)
  /** What happens. It may also write to tables that are not part of the hotel. Throw Refused to take that back. */
  work: (h: HotelState, now: number, sql: Sql, by: Actor) => Outcome | Promise<Outcome>
}
/** Does something to a hotel: lock, look, change, write, announce. */
export async function save({ hotelId, seed, by, via = 'hand', asked = '', needs = { ids: [] }, work }: Task): Promise<Answer> {
  let after: Known | undefined
  /** The details of somebody were removed. */
  let gone = false
  let afresh = false
  const answer = await tx(async (sql): Promise<Answer> => {
    after = undefined
    gone = afresh = false
    const now = Date.now()
    let h = await current(sql, hotelId, now, true)
    if (!h) return { ok: false, error: GONE }
    const who = 'session' in by ? await stillThere(sql, h, by) : by
    if (!who) return { ok: false, error: NEW_ROLE }
    const twice = (await sql.query<{ version: number }>('select version from log where hotel_id = $1 and id = $2', [hotelId, seed])).rows[0]
    if (twice) return { ok: true, saved: await savedSince(sql, hotelId, twice.version - 1, twice.version) }

    const saved: Saved[] = []
    const write = async (o: Extract<Outcome, { ok: true }>, who: Actor, how: Entry['via'], text: string, more: Change[] = []) => {
      const version = h!.version + 1
      gone = o.entries.some(e => e.jobs.includes('forget'))
      if (gone) {
        // A line on a bill and a message can never be changed, except when a person has to go from them.
        await sql.query(`set local guest_ai.cleaning = 'on'`)
        const { more: rows, entries, ...rest } = await forget(sql, hotelId, version, { ...o, entries: o.entries.map(e => ({ ...e, asked: '' })) }, more)
        o = { ok: true, ...rest, entries }
        more = rows
        text = ''
      }
      await saveChanges(sql, hotelId, o.changes, o.state)
      if (gone) await sql.query(`set local guest_ai.cleaning = 'off'`)
      await followStaff(sql, hotelId, o.changes, o.state)
      await sql.query('update hotels set version = $2, saved_at = $3, used_at = $3 where id = $1', [hotelId, version, now])
      const about = o.entries.map(e => e.about ?? aboutOf(e.changes, o.state))
      const entries = o.entries.map(({ changes: _, ...e }, i): Entry => ({ ...e, version, at: now, by: who.name, byId: who.id || null, via: how, asked: text, about: about[i]!.slice(0, FEW) }))
      for (const [i, e] of entries.entries()) {
        await sql.query('insert into log (hotel_id, id, version, at, staff_id, by, via, asked, lines, jobs, changes, undo, undoes, about) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)', [
          hotelId, e.id, version, now, who.id || null, e.by, e.via, e.asked, e.lines, e.jobs, JSON.stringify(o.entries[i]!.changes), e.undo, e.undoes, about[i],
        ])
        if (e.undoes) await sql.query(`update log set undo = 'undone' where hotel_id = $1 and id = $2`, [hotelId, e.undoes])
      }
      const event: Saved = { version, entries, changes: o.changes, ...(more.length && { more }) }
      afresh ||= !!o.afresh
      await announce(sql, { hotel: hotelId, version, body: o.afresh ? undefined : event })
      saved.push(event)
      h = o.state.fork(version)
      after = { h, savedAt: now }
    }

    if (!rightDay(h, now)) {
      // The same day can begin twice when a wrong time zone was put right, so its number alone is no name for it.
      const id = `day-${momentAt(h.hotel, now).today}-${h.version}`
      const o = run(h, [step('newDay', {})], { now, by: CLOCK, seed: id })
      if (o.ok) await write({ ok: true, state: o.state, entries: entriesOf(o.done, id), changes: o.changes }, CLOCK, 'clock', '')
    }
    // Something from long ago is read now, so that it can be worked on like everything else.
    const { ids, all = [] } = typeof needs === 'function' ? await needs(sql) : needs
    const missing = [...ids.filter(id => !h!.get('bookings', id) && !h!.get('guests', id) && !h!.get('lines', id) && !h!.get('threads', id)), ...all]
    const more = missing.length ? (await loadOlder(sql, hotelId, missing)).filter(c => !h!.get(c.t, c.id)) : []
    if (more.length) h = h.with(more)

    const o = await work(h, now, sql, who)
    if (!o.ok) return { ok: false, error: o.error, ...(o.ask && { ask: o.ask }), ...(o.newer && { newer: o.newer }) }
    // Nothing has happened after all.
    if (!o.entries.length && !o.changes.length) return { ok: true, saved }
    await write(o, who, via, asked, more)
    return { ok: true, saved }
  }).catch(async (e: unknown): Promise<Answer> => {
    after = undefined
    if (e instanceof Taken) await countTaken(hotelId)
    if (e instanceof Refused) return { ok: false, error: e.message }
    // PostgreSQL refused what the program had allowed. Nothing was saved. The next try reads the hotel from the start.
    const code = (e as { code?: string }).code ?? ''
    if (!code.startsWith('23')) throw e
    console.error(`PostgreSQL refused a change of ${hotelId}:`, e)
    memory.delete(hotelId)
    return { ok: false, clash: true, error: CLASH[(e as { constraint?: string }).constraint ?? ''] ?? 'That does not fit with something older. Nothing was changed.' }
  })
  if (after && (gone || afresh)) memory.delete(hotelId)
  else if (after) remember(after)
  if (after && gone) later(goOn)
  return answer
}
/** Somebody can be signed out, removed or given another role while their order is on its way. Null: another role. */
async function stillThere(sql: Sql, h: HotelState, me: Me): Promise<Actor | null> {
  const here = (await sql.query('select 1 from sessions where id = $1 and ends_at > $2', [me.session, Date.now()])).rows[0]
  const p = h.get('staff', me.id)
  if (!here || !p?.active) throw new SignedOut()
  return p.role === me.role ? { id: p.id, name: p.name, role: p.role } : null
}
/** Something that belongs in the record although it changes nothing in the hotel. */
export const noted = (h: HotelState, seed: Id, line: string): Outcome => ({ ok: true, state: h, changes: [], entries: [{ id: seed, lines: [line], jobs: ['signIn'], undo: 'final', undoes: null, changes: [] }] })
/** The name of something the server does by itself. */
export const ownSeed = () => `own-${secret(9)}`
const CLOCK: Actor = { id: '', name: 'Guest AI', role: 'manager' }
/** The program has checked all of this before, so nobody should ever read these. */
const CLASH: Record<string, string> = {
  one_guest_a_night: 'That room was taken for one of those nights a moment ago.',
  rooms_number: 'There is already a room with that number.',
  rooms_place: 'Two rooms would be at the same place in the building.',
  types_name: 'There is already a room type with that name.',
  accounts_email_key: 'Somebody already signs in with that email address.',
}

const text = (v: unknown): v is string => typeof v === 'string'
/** For whoever sent it, or without a purse for the server itself. */
const paidBy = <T>(purses: Purses | undefined, work: (busily: Busily) => Promise<T>) => (purses ? inTurn(purses, work) : work(f => f()))
export async function act(hotelId: Id, by: Me | Actor, order: Order, purses?: Purses): Promise<Answer> {
  const ids = [...new Set(order.steps.flatMap(s => Object.entries(s.args as Record<string, unknown>).flatMap(([k, v]) => (['booking', 'a', 'b', 'guest', 'line', 'thread'].includes(k) && text(v) ? [v] : []))))]
  const all = order.steps.flatMap(s => (s.job === 'forget' ? Object.values(s.args as Record<string, unknown>).filter(text) : []))
  if (all.length) ids.push(...(await talksLike({ query }, hotelId, all)))
  return paidBy(purses, busily => save({ hotelId, seed: order.seed, by, via: order.via, asked: hideCards(order.asked ?? ''), needs: { ids, all }, work: (h, now, _, who) => doIt(who, order, busily)(h, now) }))
}

type Past = Pick<Entry, 'version' | 'undo' | 'lines' | 'jobs' | 'at'> & { changes: Change[] }
export function undoEntry(hotelId: Id, by: Me | Actor, seed: string, entryId: Id, purses?: Purses): Promise<Answer> {
  let e: Past | undefined
  const needs = async (sql: Sql): Promise<Needs> => {
    e = (await sql.query<Past & Record<string, unknown>>('select version, undo, lines, jobs, changes, at from log where hotel_id = $1 and id = $2', [hotelId, entryId])).rows[0]
    const rows = (e?.changes ?? []).flatMap(c => [c.was, c.now] as unknown as (Partial<Record<string, unknown>> | null)[])
    return { ids: [...new Set(rows.flatMap(r => [r?.['bookingId'], r?.['threadId'], r?.['guestId']]).concat(e?.changes.flatMap(c => (['bookings', 'guests', 'threads'].includes(c.t) ? [c.id] : [])) ?? []))].filter(text) }
  }
  const work = (busily: Busily): Task['work'] => async (h, now, sql, who) => {
    if (!e) return { ok: false, error: 'I cannot find that in the record.' }
    if (e.undo === 'final') return { ok: false, error: e.jobs.includes('message') ? 'A message that was sent cannot be taken back.' : 'That cannot be taken back.' }
    if (e.undo !== 'yes') return { ok: false, error: e.undo === 'undone' ? 'That is already undone.' : 'Do the original thing again instead.' }
    const { lines, jobs } = e
    const past = e
    const o = busily(() => undo(h, past, { now, by: who, seed }))
    if (!o.ok) {
      const newer = o.blocked && (await newerOne(sql, hotelId, { version: past.version, id: entryId }, o.blocked))
      return { ok: false, error: o.blocked && !newer ? STUCK : o.error, newer }
    }
    // It speaks of everybody whom the entry was about, also when a part of it had been taken back before and nothing of theirs changes now.
    const about = aboutOf([...past.changes, ...o.changes], o.state)
    return { ok: true, state: o.state, changes: o.changes, entries: [{ id: seed, lines: lines.map(l => `Undone: ${l}`), jobs, undo: 'undo', undoes: entryId, changes: o.changes, about }] }
  }
  return paidBy(purses, busily => save({ hotelId, seed, by, needs, work: work(busily) }))
}

/** What has to be taken back first. Nothing, when nobody can take it back any more. */
async function newerOne(sql: Sql, hotelId: Id, than: Mark, b: Blocked): Promise<Entry | undefined> {
  const about = b.booking ?? (['bookings', 'guests', 'threads', 'rooms'].includes(b.t) ? b.id : null)
  const { rows } = await sql.query<Entry & { changes: Change[] } & Record<string, unknown>>(
    `select ${ENTRY}, changes from log where hotel_id = $1 and undo = 'yes' and (version > $2 or (version = $2 and id collate "C" < $3)) and ($4::text is null or about @> array[$4]) order by version desc, id collate "C" limit 200`,
    [hotelId, than.version, than.id, about],
  )
  const found = inTheWay(rows, b)
  if (!found) return undefined
  const { changes: _, ...entry } = found
  return entry as Entry
}

/** The hotel as it is now, for a page that opens. Starts the new day if nobody has yet. */
export async function readHotel(hotelId: Id): Promise<HotelState | null> {
  const now = Date.now()
  const h = await snapshot(sql => current(sql, hotelId, now))
  if (!h || rightDay(h, now)) return h
  // Saving anything starts the day first. There is nothing else to save, so this says no, and that is fine.
  await save({ hotelId, seed: `open-${now}`, by: CLOCK, via: 'clock', work: () => ({ ok: false, error: '' }) })
  return snapshot(sql => current(sql, hotelId, now))
}

const ENTRY = `id, version, at, by, staff_id as "byId", via, asked, lines, jobs, undo, undoes, about[1:${FEW}] as about`
/** What was saved after one version, up to another. */
export async function savedSince(sql: Sql, hotelId: Id, after: number, until = 2 ** 31 - 1): Promise<Saved[]> {
  const rows = (await sql.query<Entry & { changes: Change[] } & Record<string, unknown>>(`select ${ENTRY}, changes from log where hotel_id = $1 and version > $2 and version <= $3 order by version, id`, [hotelId, after, until])).rows
  const all = new Map<number, Saved>()
  for (const { changes, ...entry } of rows) {
    const s = all.get(entry.version) ?? { version: entry.version, entries: [], changes: [] }
    s.entries.push(entry as Entry)
    s.changes.push(...changes)
    all.set(entry.version, s)
  }
  return [...all.values()]
}

/** What housekeeping may see of the record: what they could have done themselves. */
const FOR_CLEANERS = Object.entries(JOBS).flatMap(([name, j]) => ((j.who as readonly Role[]).includes('cleaner') ? [name] : []))
/** Where a page of the record ends. Several entries can have the same version, so the id belongs to it. */
export interface Mark {
  version: number
  id: Id
}
/** The record, newest first. after: only what comes after this entry in the list. about: only what touched this booking or room. by: only what this colleague did. jobs: only what has one of these in it. until: only what was done before this moment. */
export async function readLog(sql: Sql, hotelId: Id, { after, most = 50, only, role, about, by, jobs, until }: { after?: Mark; most?: number; only?: 'ai'; role?: Role; about?: Id; by?: Id; jobs?: readonly string[]; until?: number } = {}): Promise<Entry[]> {
  const values: unknown[] = [hotelId, most]
  const value = (x: unknown) => `$${values.push(x)}`
  const where = [
    ...(after ? [`(version < ${value(after.version)} or (version = $${values.length} and id collate "C" > ${value(after.id)}))`] : []),
    ...(only ? [`via = 'ai'`] : []),
    ...(about ? [`about @> array[${value(about)}]`] : []),
    ...(by ? [`staff_id = ${value(by)}`] : []),
    ...(jobs ? [`jobs && ${value(jobs)}::text[]`] : []),
    ...(until ? [`at < ${value(until)}`] : []),
    ...(role === 'cleaner' ? [`jobs <@ ${value(FOR_CLEANERS)}::text[]`] : []),
  ]
  return (await sql.query(`select ${ENTRY} from log where hotel_id = $1${where.map(w => ` and ${w}`).join('')} order by version desc, id collate "C" limit $2`, values)).rows as unknown as Entry[]
}
