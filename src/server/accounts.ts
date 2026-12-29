// Who is signed in. Passwords are kept only as slow fingerprints, and everything else that opens a door only as a fingerprint too.
import 'server-only'
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import type { HotelState } from '@/core/state'
import type { Actor, Change, Id, Role } from '@/core/types'
import { db, key, tx, within, type Db } from './db'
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
  const id = secret(9)
  const counted: string[] = []
  const back = () => db.of('tries').change({ _id: { $in: counted } }, { $pull: { all: { id } } })
  const now = Date.now()
  await db.of('tries').remove({ last: { $lt: now - DAY } })
  for (const [name, most, minutes] of limits) {
    if (!(await count(name, id, most, minutes))) {
      // The limits after this one are for others too, so what is refused here must not count there.
      await back()
      return null
    }
    counted.push(name)
  }
  return back
}
/** In one step, so two at the same moment cannot both be the last one. False: it was not counted, because there are `most` already. */
async function count(name: string, id: string, most: number, minutes: number): Promise<boolean> {
  const now = Date.now()
  const later = (than: number, all: string) => ({ $filter: { input: all, as: 't', cond: { $and: [{ $gt: ['$$t.at', than] }, { $lte: ['$$t.at', now + MINUTE] }] } } })
  const kept = await db.of('tries').changeOne({ _id: name }, [
    // What lies in the future was counted while a clock was wrong.
    { $set: { all: later(now - DAY, '$all'), last: { $literal: now } } },
    { $set: { all: { $cond: [{ $lt: [{ $size: { $ifNull: [later(now - minutes * MINUTE, '$all'), []] } }, most] }, { $concatArrays: [{ $ifNull: ['$all', []] }, [{ id: { $literal: id }, at: { $literal: now } }]] }, '$all'] } } },
    { $set: { all: { $ifNull: ['$all', []] } } },
  ], { put: true })
  return !!kept?.all.some(t => t.id === id)
}
export const TOO_OFTEN = 'That was tried too often. Please wait 15 minutes.'

// ---- sessions
export const SESSION_DAYS = 30
/** What a browser gets when somebody signs in: the session, and a mark that this person has signed in here before. */
export interface Keys {
  token: string
  browser?: string
}
/** What everything that belongs to one person begins with. */
const whose = (hotelId: Id, staffId: Id) => ({ hotel: hotelId, staffId, staff: key(hotelId, staffId) })
export async function startSession(db: Db, hotelId: Id, staffId: Id): Promise<string> {
  const token = secret(32)
  const now = Date.now()
  await db.of('sessions').remove({ endsAt: { $lt: now } })
  await db.of('sessions').add([{ _id: print(token), ...whose(hotelId, staffId), madeAt: now, usedAt: now, endsAt: now + SESSION_DAYS * DAY, cookieAt: now }])
  return token
}
/** browser: the mark it has already. Several colleagues can share one. */
async function begin(db: Db, hotelId: Id, staffId: Id, browser = secret()): Promise<Keys> {
  const now = Date.now()
  await db.of('browsers').remove({ usedAt: { $lt: now - 365 * DAY } })
  await db.of('browsers').put({ _id: `${print(browser)}/${key(hotelId, staffId)}`, ...whose(hotelId, staffId), browser: print(browser), usedAt: now })
  return { token: await startSession(db, hotelId, staffId), browser }
}

/** Whose session, account or link it is, as `p`, if they are still on the team. */
const PERSON = [
  { $lookup: { from: 'staff', localField: 'staff', foreignField: '_id', pipeline: [{ $match: { active: true } }, { $project: { _id: 0, id: 1, name: 1, role: 1, email: 1 } }], as: 'p' } },
  { $unwind: '$p' },
]
const HOTEL = [{ $lookup: { from: 'hotels', localField: 'hotel', foreignField: '_id', pipeline: [{ $project: { name: 1 } }], as: 'h' } }, { $unwind: '$h' }]
/** demo: whether a demo hotel is asked for. It has a cookie of its own, so that nobody loses their real hotel by looking at it. */
export async function whoHas(token: string | undefined, demo: boolean): Promise<Me | null> {
  if (!token || token.length > 100) return null
  const now = Date.now()
  const session = print(token)
  const [r] = await db.of('sessions').aggregate<{ usedAt: number; cookieAt: number; p: { id: Id; name: string; role: Role; email: string }; h: { _id: Id; demo: boolean; usedAt: number } }>([
    { $match: { _id: session, endsAt: { $gt: now } } },
    ...PERSON,
    { $lookup: { from: 'hotels', localField: 'hotel', foreignField: '_id', pipeline: [{ $match: { demo } }, { $project: { demo: 1, usedAt: 1 } }], as: 'h' } },
    { $unwind: '$h' },
    { $project: { _id: 0, usedAt: 1, cookieAt: 1, p: 1, h: 1 } },
  ])
  if (!r) return null
  const { usedAt, cookieAt, p, h } = r
  const me = { id: p.id, hotelId: h._id, name: p.name, role: p.role, email: p.email, demo: h.demo }
  // Whoever comes back often stays signed in.
  if (now - usedAt > DAY / 4) await db.of('sessions').change({ _id: session }, { $set: { usedAt: now, endsAt: now + SESSION_DAYS * DAY } })
  // Somebody looks at this demo hotel, so it is not deleted.
  if (demo && now - h.usedAt > 10 * MINUTE) await db.of('hotels').change({ _id: h._id }, { $max: { usedAt: now } })
  return { ...me, session, oldCookie: now - cookieAt > DAY }
}
/** For work that takes a while. Throws when somebody who was let in at its beginning may not go on: they were signed out or removed, or have another role now. */
export async function stillIn(me: Me): Promise<void> {
  const [s] = await db.of('sessions').aggregate<{ p: { role: Role } }>([{ $match: { _id: me.session, endsAt: { $gt: Date.now() } } }, ...PERSON])
  if (!s) throw new SignedOut()
  if (s.p.role !== me.role) throw new Refused(NEW_ROLE)
}
export const NEW_ROLE = 'Your role in the hotel has changed. Load the page again.'
export const cookieSent = (me: Me) => db.of('sessions').change({ _id: me.session }, { $set: { cookieAt: Date.now() } })

/** Ends this session and nothing else. Other tabs of the same browser hear of it at once. */
export async function endSession(token: string | undefined) {
  if (!token) return
  await tx(async db => {
    const s = await db.of('sessions').take({ _id: print(token) })
    if (s) await askAgain(db, s.hotel, s.staffId)
  })
}
/** Everything that lets somebody in as this person, apart from the password. */
async function lockOut(db: Db, hotelId: Id, staffId: Id) {
  const staff = key(hotelId, staffId)
  // Whoever is signing in as this person right now holds the account, see stillSo(). One of the two has to begin again.
  await db.of('accounts').change({ _id: staff }, { $inc: { turn: 1 } })
  for (const name of ['sessions', 'browsers', 'invites'] as const) await db.of(name).remove({ staff })
  await askAgain(db, hotelId, staffId)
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
async function account(db: Db, where: object, role?: Role): Promise<Account | undefined> {
  const [a] = await db.of('accounts').aggregate<{ hotel: Id; staffId: Id; email: string; password: string; p: { name: string; role: Role }; h: { name: string } }>([{ $match: where }, ...PERSON, ...HOTEL])
  return a && (!role || a.p.role === role) ? { hotelId: a.hotel, staffId: a.staffId, hotel: a.h.name, name: a.p.name, role: a.p.role, email: a.email, password: a.password } : undefined
}
export const accountOf = (email: string) => account(db, { email: email.toLowerCase() })
/** Comparing takes a moment. Whether the password is still the same, and this person still there, is only certain while nobody can change it. */
export const stillSo = async (db: Db, a: Account) =>
  !!(await db.of('accounts').changeOne({ _id: key(a.hotelId, a.staffId), password: a.password }, { $inc: { turn: 1 } })) && !!(await db.of('staff').one({ _id: key(a.hotelId, a.staffId), active: true }, { fields: { _id: 1 } }))

export async function signIn(email: string, password: string, browser?: string): Promise<Keys | null> {
  const a = await accountOf(email)
  const right = await matches(password, a?.password ?? (await NOBODY))
  return a && right ? tx(async db => ((await stillSo(db, a)) ? begin(db, a.hotelId, a.staffId, browser) : null)) : null
}
/** The fingerprint of this browser, if the person with this address has signed in here before. */
export async function knownBrowser(token: string | undefined, email: string): Promise<Id | null> {
  if (!token) return null
  const a = await db.of('accounts').one({ email: email.toLowerCase() }, { fields: { _id: 1 } })
  return (a && (await db.of('browsers').one({ _id: `${print(token)}/${a._id}` }))?.browser) ?? null
}
/** The account of somebody who is signed in, if this is their password. */
export async function withPassword(me: Me, password: string): Promise<Account | null> {
  const a = await account(db, { _id: key(me.hotelId, me.id) })
  return (await matches(password, a?.password ?? (await NOBODY))) && a ? a : null
}
/** Somebody else signs in with that address. */
export class Taken extends Refused {
  constructor() {
    super(TAKEN)
  }
}
/** Makes sure that this person can sign in with this address. A refusal tells that somebody has an account with it, so save() counts it, or somebody could try out a whole list. */
export async function freeAddress(db: Db, email: string, hotelId: Id, staffId: Id) {
  const tries = (await db.of('tries').one({ _id: `address ${hotelId}` }))?.all ?? []
  if (tries.filter(t => t.at > Date.now() - 60 * MINUTE).length >= 20) throw new Refused('That was tried too often. Please wait an hour.')
  if (await emailTaken(db, email, { except: [hotelId, staffId], free: true })) throw new Taken()
}
export const countTaken = (hotelId: Id) => count(`address ${hotelId}`, secret(9), Infinity, 60)
/**
 * Whether somebody else signs in with this address. Whoever left the team keeps their way in, in case they come back, but only until somebody else needs the address.
 * free: takes it away from somebody who left.
 */
export async function emailTaken(db: Db, email: string, { except = ['', ''], free = false }: { except?: readonly [hotelId: Id, staffId: Id]; free?: boolean } = {}): Promise<boolean> {
  const other = await db.of('accounts').one({ email: email.toLowerCase(), _id: { $ne: key(...except) } }, { fields: { _id: 1 } })
  if (!other) return false
  if (await db.of('staff').one({ _id: other._id, active: true }, { fields: { _id: 1 } })) return true
  if (free) await db.of('accounts').remove({ _id: other._id })
  return false
}
export const TAKEN = 'Somebody already signs in with that email address.'
/** Gives somebody a way to sign in, or another one. Whoever was signed in as this person has to sign in again, and every link that was made for them or by them ends. */
export async function setAccount(db: Db, { hotelId, staffId, email }: Pick<Account, 'hotelId' | 'staffId' | 'email'>, hash: string, browser?: string): Promise<Keys> {
  await db.of('accounts').changeOne({ _id: key(hotelId, staffId) }, { $set: { email: email.toLowerCase(), password: hash }, $setOnInsert: { ...whose(hotelId, staffId), recovery: '', turn: 0 } }, { put: true })
  await lockOut(db, hotelId, staffId)
  await endLinks(db, hotelId, staffId)
  return begin(db, hotelId, staffId, browser)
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
export async function newCode(db: Db, hotelId: Id, staffId: Id): Promise<string> {
  const code = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-')
  await db.of('accounts').change({ _id: key(hotelId, staffId) }, { $set: { recovery: codesIn(code)[0]! } })
  return code
}
/** The manager with this address, if the code is theirs. */
export const withCode = async (db: Db, email: string, code: string): Promise<Account | null> => (await account(db, { email: email.toLowerCase(), recovery: { $in: codesIn(code) } }, 'manager')) ?? null

// ---- inviting colleagues
/** The part of the link that nobody can guess. An older link for the same person ends. */
export async function makeInvite(db: Db, hotelId: Id, staffId: Id, by: Id): Promise<string> {
  const token = secret()
  await db.of('invites').remove({ $or: [{ endsAt: { $lt: Date.now() } }, { staff: key(hotelId, staffId) }] })
  await db.of('invites').add([{ _id: print(token), ...whose(hotelId, staffId), madeBy: by, endsAt: Date.now() + 7 * DAY }])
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
  const [i] = await db.of('invites').aggregate<{ hotel: Id; staffId: Id; p: { name: string; email: string }; h: { name: string } }>([{ $match: { _id: print(token), endsAt: { $gt: Date.now() } } }, ...PERSON, ...HOTEL])
  return i ? { hotelId: i.hotel, staffId: i.staffId, hotel: i.h.name, name: i.p.name, email: i.p.email } : null
}
/** Nobody keeps a way in that they made for themselves. */
const endLinks = (db: Db, hotelId: Id, by: Id) => db.of('invites').remove({ staff: within(hotelId), madeBy: by })
/** Uses the link up. False: somebody else has just used it. */
export const takeInvite = async (db: Db, token: string) => (await db.of('invites').remove({ _id: print(token), endsAt: { $gt: Date.now() } })) > 0
export const OLD_LINK = 'This link was already used or is too old. Ask for a new one.'

const withAccount = async (db: Db, hotelId: Id) => (await db.of('accounts').find({ _id: within(hotelId) }, { fields: { staffId: 1 } })).map(a => a.staffId)
export const canSignIn = async (db: Db, hotelId: Id, staffId: Id) => (await withAccount(db, hotelId)).includes(staffId)
/** Who on the team can sign in, who has a link that they have not used yet, and which managers have a recovery code. */
export async function whoCanSignIn(hotelId: Id): Promise<{ can: Id[]; invited: Id[]; code: Id[] }> {
  const open = (await db.of('invites').different('staffId', { staff: within(hotelId), endsAt: { $gt: Date.now() } })) as Id[]
  const accounts = await db.of('accounts').find({ _id: within(hotelId) }, { fields: { staffId: 1, recovery: 1 } })
  return { can: accounts.map(a => a.staffId), invited: open, code: accounts.filter(a => a.recovery).map(a => a.staffId) }
}

/** Keeps signing in the same as the list of colleagues: a new address counts at once, and whoever leaves is signed out and stays out. Should they come back, their password still works, with the address that stands in the list by then. */
export async function followStaff(db: Db, hotelId: Id, changes: readonly Change[], after: HotelState) {
  let left = false
  for (const c of changes) {
    if (c.t !== 'staff' || !c.was) continue
    const [was, now] = [c.was, c.now?.active ? c.now : null]
    if (!now) await lockOut(db, hotelId, c.id)
    else if (now.role !== was.role) await askAgain(db, hotelId, c.id)
    if (was.active && was.role === 'manager' && now?.role !== 'manager') {
      left = true
      await endLinks(db, hotelId, c.id)
    }
    // A link for a manager is only made with a password, see invite(). One from before does not count any more.
    if (was.role !== 'manager' && now?.role === 'manager') await db.of('invites').remove({ staff: key(hotelId, c.id) })
    const mine = { _id: key(hotelId, c.id) }
    const account = now && (await db.of('accounts').one(mine, { fields: { email: 1 } }))
    if (!account || account.email === now.email.toLowerCase()) continue
    if (now.email) {
      await freeAddress(db, now.email, hotelId, c.id)
      await db.of('accounts').change(mine, { $set: { email: now.email.toLowerCase() } })
    } else if (was.active) throw new Refused(`${now.name} signs in with that address, so it cannot be empty.`)
    // Their address was taken off the list while they were away. They need a new link.
    else await db.of('accounts').remove(mine)
  }
  if (!left || after.hotel.demo) return
  // A manager who has never signed in cannot help anybody.
  const can = await withAccount(db, hotelId)
  const managers = after.all('staff').filter(s => s.active && s.role === 'manager')
  if (can.length && !managers.some(m => can.includes(m.id))) throw new Refused(`${managers[0]?.name ?? 'Nobody else'} cannot sign in yet. Send ${managers.length > 1 ? 'one of the other managers' : 'them'} a link first, or nobody could manage the hotel.`)
}
