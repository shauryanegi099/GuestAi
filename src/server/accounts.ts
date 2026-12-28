// Who is signed in. Passwords are kept only as slow fingerprints, and everything else that opens a door only as a fingerprint too.
import 'server-only'
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import type { HotelState } from '@/core/state'
import type { Actor, Change, Id, Role } from '@/core/types'
import { query, tx, type Sql } from './db'
import { askAgain } from './live'

export interface Me extends Actor {
  hotelId: Id
  demo: boolean
  email: string
  /** The fingerprint of the session. It never leaves the server. */
  session: Id
  /** The browser has had its cookie for a while. It gets it again, or it would throw it away one day. */
  oldCookie: boolean
}

/** Said to the person, and nothing is saved. */
export class Refused extends Error {}
/** This person was signed out, or removed, while they were asking. */
export class SignedOut extends Error {}

export const secret = (bytes = 24) => randomBytes(bytes).toString('base64url')
const print = (token: string) => createHash('sha256').update(token).digest('base64url')
const MINUTE = 60_000
const DAY = 1440 * MINUTE

// ---- passwords
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const slow = (password: string, salt: Buffer) => new Promise<Buffer>((done, fail) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, key) => (e ? fail(e) : done(key))))
export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `scrypt1$${salt.toString('base64url')}$${(await slow(password, salt)).toString('base64url')}`
}
/** How long it took the last time, in milliseconds. */
let took = 60
async function matches(password: string, stored: string) {
  const [kind, salt, key] = stored.split('$')
  if (kind !== 'scrypt1' || !salt || !key) return false
  const from = performance.now()
  const now = await slow(password, Buffer.from(salt, 'base64url'))
  took = performance.now() - from
  return timingSafeEqual(now, Buffer.from(key, 'base64url'))
}
/** Takes as long as comparing a password, without the work. */
export const asLong = () => wait(took)
/** Compared with when nobody has that address, so an answer takes equally long. */
const NOBODY = hashPassword(secret())

// ---- trying too often
type Limit = readonly [key: string, most: number, minutes: number]
/** Counts a try. Null: there were too many lately. Otherwise a function that takes it back, for a try that turned out to be fine. */
export async function attempt(...limits: Limit[]): Promise<null | (() => Promise<unknown>)> {
  const ids: number[] = []
  const back = () => query('delete from tries where id = any($1)', [ids])
  for (const [key, most, minutes] of limits) {
    const now = Date.now()
    const id = await tx(async sql => {
      await sql.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [key])
      // What lies in the future was counted while a clock was wrong.
      await sql.query('delete from tries where at < $1 or at > $2', [now - DAY, now + MINUTE])
      const { n } = (await sql.query<{ n: number }>('select count(*) as n from tries where key = $1 and at > $2', [key, now - minutes * MINUTE])).rows[0]!
      return n < most ? (await sql.query<{ id: number }>('insert into tries (key, at) values ($1, $2) returning id', [key, now])).rows[0]!.id : null
    })
    if (id === null) {
      // The limits after this one are for others too, so what is refused here must not count there.
      await back()
      return null
    }
    ids.push(id)
  }
  return back
}
export const TOO_OFTEN = 'That was tried too often. Please wait 15 minutes.'

// ---- sessions
export const SESSION_DAYS = 30
/** What a browser gets when somebody signs in: the session, and a mark that this person has signed in here before. */
export interface Keys {
  token: string
  browser?: string
}
export async function startSession(sql: Sql, hotelId: Id, staffId: Id): Promise<string> {
  const token = secret(32)
  const now = Date.now()
  await sql.query('delete from sessions where ends_at < $1', [now])
  await sql.query('insert into sessions (id, hotel_id, staff_id, made_at, used_at, ends_at, cookie_at) values ($1, $2, $3, $4, $4, $5, $4)', [print(token), hotelId, staffId, now, now + SESSION_DAYS * DAY])
  return token
}
/** browser: the mark it has already. Several colleagues can share one. */
async function begin(sql: Sql, hotelId: Id, staffId: Id, browser = secret()): Promise<Keys> {
  const now = Date.now()
  await sql.query('delete from browsers where used_at < $1', [now - 365 * DAY])
  await sql.query('insert into browsers (id, hotel_id, staff_id, used_at) values ($1, $2, $3, $4) on conflict (id, hotel_id, staff_id) do update set used_at = excluded.used_at', [print(browser), hotelId, staffId, now])
  return { token: await startSession(sql, hotelId, staffId), browser }
}

/** demo: whether a demo hotel is asked for. It has a cookie of its own, so that nobody loses their real hotel by looking at it. */
export async function whoHas(token: string | undefined, demo: boolean): Promise<Me | null> {
  if (!token || token.length > 100) return null
  const now = Date.now()
  const session = print(token)
  const r = (
    await query<{ id: Id; hotelId: Id; name: string; role: Role; email: string; demo: boolean; usedAt: number; cookieAt: number; seenAt: number }>(
      `select s.staff_id as id, s.hotel_id as "hotelId", p.name, p.role, p.email, h.demo, s.used_at as "usedAt", s.cookie_at as "cookieAt", h.used_at as "seenAt"
       from sessions s join staff p on p.hotel_id = s.hotel_id and p.id = s.staff_id join hotels h on h.id = s.hotel_id
       where s.id = $1 and s.ends_at > $2 and p.active and h.demo = $3`,
      [session, now, demo],
    )
  ).rows[0]
  if (!r) return null
  const { usedAt, cookieAt, seenAt, ...me } = r
  // Whoever comes back often stays signed in.
  if (now - usedAt > DAY / 4) await query('update sessions set used_at = $2, ends_at = $3 where id = $1', [session, now, now + SESSION_DAYS * DAY])
  // Somebody looks at this demo hotel, so it is not deleted. When somebody else is writing to it, that says the same.
  if (demo && now - seenAt > 10 * MINUTE) await query('update hotels set used_at = $2 where id = (select id from hotels where id = $1 for update skip locked)', [me.hotelId, now])
  return { ...me, session, oldCookie: now - cookieAt > DAY }
}
/** For work that takes a while. Throws when somebody who was let in at its beginning may not go on: they were signed out or removed, or have another role now. */
export async function stillIn(me: Me): Promise<void> {
  const p = (await query<{ role: Role }>('select p.role from sessions s join staff p on p.hotel_id = s.hotel_id and p.id = s.staff_id where s.id = $1 and s.ends_at > $2 and p.active', [me.session, Date.now()])).rows[0]
  if (!p) throw new SignedOut()
  if (p.role !== me.role) throw new Refused(NEW_ROLE)
}
export const NEW_ROLE = 'Your role in the hotel has changed. Load the page again.'
export const cookieSent = (me: Me) => query('update sessions set cookie_at = $2 where id = $1', [me.session, Date.now()])

/** Ends this session and nothing else. Other tabs of the same browser hear of it at once. */
export async function endSession(token: string | undefined) {
  if (!token) return
  await tx(async sql => {
    const s = (await sql.query<{ hotelId: Id; staffId: Id }>('delete from sessions where id = $1 returning hotel_id as "hotelId", staff_id as "staffId"', [print(token)])).rows[0]
    if (s) await askAgain(sql, s.hotelId, s.staffId)
  })
}
/** Everything that lets somebody in as this person, apart from the password. */
async function lockOut(sql: Sql, hotelId: Id, staffId: Id) {
  for (const t of ['sessions', 'browsers', 'invites']) await sql.query(`delete from ${t} where hotel_id = $1 and staff_id = $2`, [hotelId, staffId])
  await askAgain(sql, hotelId, staffId)
}

// ---- signing in
export interface Account {
  hotelId: Id
  staffId: Id
  hotel: string
  name: string
  role: Role
  email: string
  password: string
}
const ACCOUNT = 'select a.hotel_id as "hotelId", a.staff_id as "staffId", h.name as hotel, p.name, p.role, a.email, a.password from accounts a join staff p on p.hotel_id = a.hotel_id and p.id = a.staff_id join hotels h on h.id = a.hotel_id where p.active'
export const accountOf = async (email: string) => (await query<Account & Record<string, unknown>>(`${ACCOUNT} and a.email = $1`, [email.toLowerCase()])).rows[0]
/** Comparing takes a moment. Whether the password is still the same, and this person still there, is only certain while nobody can change it. */
export const stillSo = async (sql: Sql, a: Account) =>
  !!(await sql.query('select 1 from accounts a join staff p on p.hotel_id = a.hotel_id and p.id = a.staff_id where a.hotel_id = $1 and a.staff_id = $2 and a.password = $3 and p.active for update of a', [a.hotelId, a.staffId, a.password])).rows[0]

export async function signIn(email: string, password: string, browser?: string): Promise<Keys | null> {
  const a = await accountOf(email)
  const right = await matches(password, a?.password ?? (await NOBODY))
  return a && right ? tx(async sql => ((await stillSo(sql, a)) ? begin(sql, a.hotelId, a.staffId, browser) : null)) : null
}
/** The fingerprint of this browser, if the person with this address has signed in here before. */
export async function knownBrowser(token: string | undefined, email: string): Promise<Id | null> {
  if (!token) return null
  return (await query<{ id: Id }>('select b.id from browsers b join accounts a on a.hotel_id = b.hotel_id and a.staff_id = b.staff_id where b.id = $1 and a.email = $2', [print(token), email.toLowerCase()])).rows[0]?.id ?? null
}
/** The account of somebody who is signed in, if this is their password. */
export async function withPassword(me: Me, password: string): Promise<Account | null> {
  const a = (await query<Account & Record<string, unknown>>(`${ACCOUNT} and a.hotel_id = $1 and a.staff_id = $2`, [me.hotelId, me.id])).rows[0]
  return (await matches(password, a?.password ?? (await NOBODY))) && a ? a : null
}
/** Somebody else signs in with that address. */
export class Taken extends Refused {
  constructor() {
    super(TAKEN)
  }
}
/** Makes sure that this person can sign in with this address. A refusal tells that somebody has an account with it, so save() counts it, or somebody could try out a whole list. */
export async function freeAddress(sql: Sql, email: string, hotelId: Id, staffId: Id) {
  const { n } = (await sql.query<{ n: number }>('select count(*) as n from tries where key = $1 and at > $2', [`address ${hotelId}`, Date.now() - 60 * MINUTE])).rows[0]!
  if (n >= 20) throw new Refused('That was tried too often. Please wait an hour.')
  if (await emailTaken(sql, email, { except: [hotelId, staffId], free: true })) throw new Taken()
}
export const countTaken = (hotelId: Id) => query('insert into tries (key, at) values ($1, $2)', [`address ${hotelId}`, Date.now()])
/**
 * Whether somebody else signs in with this address. Whoever left the team keeps their way in, in case they come back, but only until somebody else needs the address.
 * free: takes it away from somebody who left.
 */
export async function emailTaken(sql: Sql, email: string, { except = ['', ''], free = false }: { except?: readonly [hotelId: Id, staffId: Id]; free?: boolean } = {}): Promise<boolean> {
  const other = (await sql.query<{ hotelId: Id; staffId: Id; active: boolean }>('select a.hotel_id as "hotelId", a.staff_id as "staffId", p.active from accounts a join staff p on p.hotel_id = a.hotel_id and p.id = a.staff_id where a.email = $1 and (a.hotel_id, a.staff_id) <> ($2, $3)', [email.toLowerCase(), ...except])).rows[0]
  if (!other || other.active) return !!other
  if (free) await sql.query('delete from accounts where hotel_id = $1 and staff_id = $2', [other.hotelId, other.staffId])
  return false
}
export const TAKEN = 'Somebody already signs in with that email address.'
/** Gives somebody a way to sign in, or another one. Whoever was signed in as this person has to sign in again, and every link that was made for them or by them ends. */
export async function setAccount(sql: Sql, { hotelId, staffId, email }: Pick<Account, 'hotelId' | 'staffId' | 'email'>, hash: string, browser?: string): Promise<Keys> {
  await sql.query('insert into accounts (hotel_id, staff_id, email, password) values ($1, $2, $3, $4) on conflict (hotel_id, staff_id) do update set email = excluded.email, password = excluded.password', [hotelId, staffId, email.toLowerCase(), hash])
  await lockOut(sql, hotelId, staffId)
  await endLinks(sql, hotelId, staffId)
  return begin(sql, hotelId, staffId, browser)
}

// ---- when nobody remembers a password
/** Without the letters and digits that look like others. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
/** Every place where a code can stand in what somebody typed or pasted. "Recovery code: " in front of it is made of letters too, so nobody can tell where it begins. */
function codesIn(text: string): string[] {
  const all = text.slice(0, 300).normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return Array.from({ length: Math.max(all.length - 15, 0) }, (_, i) => print(all.slice(i, i + 16)))
}
/** A code to write down. It lets this one manager in without the password, once, and a new one ends the one before. */
export async function newCode(sql: Sql, hotelId: Id, staffId: Id): Promise<string> {
  const code = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-')
  await sql.query('update accounts set recovery = $3 where hotel_id = $1 and staff_id = $2', [hotelId, staffId, codesIn(code)[0]])
  return code
}
/** The manager with this address, if the code is theirs. */
export async function withCode(sql: Sql, email: string, code: string): Promise<Account | null> {
  return (await sql.query<Account & Record<string, unknown>>(`${ACCOUNT} and p.role = 'manager' and a.email = $1 and a.recovery = any($2)`, [email.toLowerCase(), codesIn(code)])).rows[0] ?? null
}

// ---- inviting colleagues
/** The part of the link that nobody can guess. An older link for the same person ends. */
export async function makeInvite(sql: Sql, hotelId: Id, staffId: Id, by: Id): Promise<string> {
  const token = secret()
  await sql.query('delete from invites where ends_at < $1 or (hotel_id = $2 and staff_id = $3)', [Date.now(), hotelId, staffId])
  await sql.query('insert into invites (id, hotel_id, staff_id, made_by, ends_at) values ($1, $2, $3, $4, $5)', [print(token), hotelId, staffId, by, Date.now() + 7 * DAY])
  return token
}
export interface Invited {
  hotelId: Id
  staffId: Id
  hotel: string
  name: string
  email: string
}
export async function invited(token: string): Promise<Invited | null> {
  if (token.length > 100 || token.length < 20) return null
  return (await query<Invited & Record<string, unknown>>('select i.hotel_id as "hotelId", i.staff_id as "staffId", h.name as hotel, p.name, p.email from invites i join staff p on p.hotel_id = i.hotel_id and p.id = i.staff_id join hotels h on h.id = i.hotel_id where i.id = $1 and i.ends_at > $2 and p.active', [print(token), Date.now()])).rows[0] ?? null
}
/** Nobody keeps a way in that they made for themselves. */
const endLinks = (sql: Sql, hotelId: Id, by: Id) => sql.query('delete from invites where hotel_id = $1 and made_by = $2', [hotelId, by])
/** Uses the link up. False: somebody else has just used it. */
export const takeInvite = async (sql: Sql, token: string) => !!(await sql.query('delete from invites where id = $1 and ends_at > $2 returning id', [print(token), Date.now()])).rows[0]
export const OLD_LINK = 'This link was already used or is too old. Ask for a new one.'

const withAccount = async (sql: Sql, hotelId: Id) => (await sql.query<{ id: Id }>('select staff_id as id from accounts where hotel_id = $1', [hotelId])).rows.map(r => r.id)
export const canSignIn = async (sql: Sql, hotelId: Id, staffId: Id) => (await withAccount(sql, hotelId)).includes(staffId)
/** Who on the team can sign in, who has a link that they have not used yet, and which managers have a recovery code. */
export async function whoCanSignIn(hotelId: Id): Promise<{ can: Id[]; invited: Id[]; code: Id[] }> {
  const open = (await query<{ id: Id }>('select distinct staff_id as id from invites where hotel_id = $1 and ends_at > $2', [hotelId, Date.now()])).rows.map(r => r.id)
  const code = (await query<{ id: Id }>(`select staff_id as id from accounts where hotel_id = $1 and recovery <> ''`, [hotelId])).rows.map(r => r.id)
  return { can: await withAccount({ query }, hotelId), invited: open, code }
}

/** Keeps signing in the same as the list of colleagues: a new address counts at once, and whoever leaves is signed out and stays out. Should they come back, their password still works, with the address that stands in the list by then. */
export async function followStaff(sql: Sql, hotelId: Id, changes: readonly Change[], after: HotelState) {
  let left = false
  for (const c of changes) {
    if (c.t !== 'staff' || !c.was) continue
    const [was, now] = [c.was, c.now?.active ? c.now : null]
    if (!now) await lockOut(sql, hotelId, c.id)
    else if (now.role !== was.role) await askAgain(sql, hotelId, c.id)
    if (was.active && was.role === 'manager' && now?.role !== 'manager') {
      left = true
      await endLinks(sql, hotelId, c.id)
    }
    // A link for a manager is only made with a password, see invite(). One from before does not count any more.
    if (was.role !== 'manager' && now?.role === 'manager') await sql.query('delete from invites where hotel_id = $1 and staff_id = $2', [hotelId, c.id])
    const account = now && (await sql.query<{ email: string }>('select email from accounts where hotel_id = $1 and staff_id = $2', [hotelId, c.id])).rows[0]
    if (!account || account.email === now.email.toLowerCase()) continue
    if (now.email) {
      await freeAddress(sql, now.email, hotelId, c.id)
      await sql.query('update accounts set email = $3 where hotel_id = $1 and staff_id = $2', [hotelId, c.id, now.email.toLowerCase()])
    } else if (was.active) throw new Refused(`${now.name} signs in with that address, so it cannot be empty.`)
    // Their address was taken off the list while they were away. They need a new link.
    else await sql.query('delete from accounts where hotel_id = $1 and staff_id = $2', [hotelId, c.id])
  }
  if (!left || after.hotel.demo) return
  // A manager who has never signed in cannot help anybody.
  const can = await withAccount(sql, hotelId)
  const managers = after.all('staff').filter(s => s.active && s.role === 'manager')
  if (can.length && !managers.some(m => can.includes(m.id))) throw new Refused(`${managers[0]?.name ?? 'Nobody else'} cannot sign in yet. Send ${managers.length > 1 ? 'one of the other managers' : 'them'} a link first, or nobody could manage the hotel.`)
}
