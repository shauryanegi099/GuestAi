// Everything that gives somebody a way in: a new hotel, a link from a colleague, a new password. What happens in a hotel that exists already stands in its record.
import 'server-only'
import { step } from '@/core/jobs'
import { readEmail, readPassword } from '@/core/read'
import { run } from '@/core/run'
import { newHotel, type Setup } from '@/core/setup'
import type { Id } from '@/core/types'
import {
  accountOf, asLong, attempt, canSignIn, emailTaken, freeAddress, hashPassword, invited, knownBrowser, makeInvite, newCode, OLD_LINK, Refused, secret, setAccount, signIn, stillSo, takeInvite, TAKEN, TOO_OFTEN, withCode, withPassword,
  type Account, type Keys, type Me,
} from './accounts'
import { query, tx } from './db'
import { noted, ownSeed, save } from './hotel'
import { onTime, pursesAt } from './pace'
import { insertHotel } from './rows'

type Field = keyof Setup | 'password' | 'old' | 'next' | 'code'
/** field says where the mistake is, so that the page can show it there. at: which one of the room types, counted from 0. */
export interface Not {
  ok: false
  field?: Field
  at?: number
  error: string
}
/** code: what a manager writes down for the day on which they do not remember their password. It is shown only now. */
export type Entered = { ok: true; keys: Keys; code?: string } | Not

const not = (error: string, field?: Field): Not => ({ ok: false, error, ...(field && { field }) })

/** from: where the visitor is, for counting. A right password gets in, unless this very account is being tried too often. */
export async function letIn(address: string, password: string, from: string, browser?: string): Promise<Entered> {
  const e = readEmail(address, { needed: true })
  if (!e.ok) return not(e.error, 'email')
  const email = e.value
  const key = `in ${email.toLowerCase()}`
  // Whoever has signed in with this browser before has tries of their own, so a stranger cannot use them up. The others are counted by person and place, and by person alone.
  const known = await knownBrowser(browser, email)
  // Colleagues can sit in the same place as somebody who guesses, so many wrong tries there lock nobody out. From then on every no sounds the same and takes equally long, whether or not anybody has that address.
  const here = await attempt([`in from ${from}`, 60, 15])
  const back = here || (await accountOf(email)) ? await (known ? attempt([`${key} with ${known}`, 10, 15]) : attempt([`${key} from ${from}`, 8, 15], [key, 60, 15])) : null
  const keys = back && (await signIn(email, password, browser))
  if (keys) {
    await back()
    await here?.()
    return { ok: true, keys }
  }
  if (here || known) return not(back ? 'That email address and password do not belong together.' : TOO_OFTEN)
  if (!back) await asLong()
  return not('That email address and password do not belong together, or it was tried too often. Check both, or wait 15 minutes.')
}

export async function register(setup: Setup, password: string, from: string, browser?: string): Promise<Entered> {
  const now = Date.now()
  const id = `h-${secret(9)}`
  const made = onTime(pursesAt(from), () => newHotel(id, setup, now))
  if (!made.ok) return made
  const { data, manager } = made.value
  const { email } = data.staff.find(s => s.id === manager)!
  const pass = readPassword(password, [setup.name, setup.owner, email])
  if (!pass.ok) return not(pass.error, 'password')
  // Mistakes do not count. An address that is taken does, or somebody could try out a whole list.
  if (!(await attempt([`new ${from}`, 20, 60]))) return not('That was tried too often from here. Please try again in an hour.')
  const hash = await hashPassword(pass.value)
  return tx(async (sql): Promise<Entered> => {
    if (await emailTaken(sql, email, { free: true })) return not(TAKEN, 'email')
    await insertHotel(sql, data, now)
    return { ok: true, keys: await setAccount(sql, { hotelId: id, staffId: manager, email }, hash, browser), code: await newCode(sql, id, manager) }
  }).catch((e: { code?: string; constraint?: string }) => {
    // Two people took the same address in the same moment.
    if (e.code === '23505' && e.constraint?.startsWith('accounts')) return not(TAKEN, 'email')
    throw e
  })
}

/** Whether this is the password of whoever is signed in. Only wrong ones count. */
async function sure(me: Me, password: string, field: Field, wrong: string): Promise<{ ok: true; account: Account } | Not> {
  const back = await attempt([`password ${me.hotelId} ${me.id}`, 8, 15])
  if (!back) return not(TOO_OFTEN, field)
  const account = await withPassword(me, password)
  if (!account) return not(wrong, field)
  await back()
  return { ok: true, account }
}
const NOT_YOURS = 'That is not your password.'

/**
 * The link with which a colleague chooses a password.
 * password: the one of whoever makes the link. It is needed when the link opens something that is worth stealing: a manager's rights, or an account that somebody has already. Otherwise a page that was left open would be enough.
 */
export async function invite(me: Me, staffId: Id, password?: string): Promise<{ ok: true; path: string } | Not> {
  if (staffId === me.id) return not('This is you. To choose another password for yourself, use "Change password".')
  if (password !== undefined) {
    const s = await sure(me, password, 'password', NOT_YOURS)
    if (!s.ok) return s
  }
  const seed = ownSeed()
  let token = ''
  let field: Field | undefined
  const a = await save({
    hotelId: me.hotelId, seed, by: me,
    async work(h, _, sql, who) {
      const p = h.get('staff', staffId)
      if (!p?.active) return not('I cannot find that person.')
      const again = await canSignIn(sql, me.hotelId, staffId)
      if (password === undefined && (again || p.role === 'manager')) {
        field = 'password'
        return not(`${p.name} ${again ? 'can sign in already' : 'is a manager'}. Enter your own password to make this link.`)
      }
      token = await makeInvite(sql, me.hotelId, staffId, who.id)
      return noted(h, seed, `Made a link with which ${p.name} can ${again ? 'choose a new password' : 'sign in'}`)
    },
  })
  return a.ok ? { ok: true, path: `/join/${token}` } : not(a.error, field)
}

/** A colleague opens their link and chooses how they sign in. Another address than the one on the list of colleagues is written down there too. */
export async function join(token: string, address: string, password: string, browser?: string): Promise<Entered> {
  const who = await invited(token)
  if (!who) return not(OLD_LINK)
  const email = readEmail(address, { needed: true })
  if (!email.ok) return not(email.error, 'email')
  const pass = readPassword(password, [who.hotel, who.name, email.value])
  if (!pass.ok) return not(pass.error, 'password')
  const hash = await hashPassword(pass.value)
  const { hotelId, staffId } = who
  const seed = ownSeed()
  let made: { keys: Keys; code?: string } | undefined
  const a = await save({
    // They may write down their own address, whatever they may do otherwise.
    hotelId, seed, by: { id: staffId, name: who.name, role: 'manager' },
    async work(h, now, sql, by) {
      if (!(await takeInvite(sql, token))) return not(OLD_LINK)
      await freeAddress(sql, email.value, hotelId, staffId)
      const line = `${who.name} chose a ${(await canSignIn(sql, hotelId, staffId)) ? 'new password' : 'password and can sign in'}`
      const o = email.value === h.get('staff', staffId)?.email ? null : run(h, [step('setStaff', { staff: staffId, email: email.value })], { now, by, seed })
      if (o && !o.ok) throw new Refused(o.error)
      made = { keys: await setAccount(sql, { hotelId, staffId, email: email.value }, hash, browser), ...(h.get('staff', staffId)?.role === 'manager' && { code: await newCode(sql, hotelId, staffId) }) }
      return o ? { ok: true, state: o.state, changes: o.changes, entries: [{ id: seed, lines: [...o.done.map(d => d.past), line], jobs: ['signIn'], undo: 'final', undoes: null, changes: o.changes }] } : noted(h, seed, line)
    },
  })
  return a.ok ? { ok: true, ...made! } : not(a.error, a.error === OLD_LINK ? undefined : 'email')
}

export async function changePassword(me: Me, old: string, next: string, browser?: string): Promise<Entered> {
  const s = await sure(me, old, 'old', 'That is not your current password.')
  if (!s.ok) return s
  const a = s.account
  const pass = readPassword(next, [a.hotel, a.name, a.email])
  if (!pass.ok) return not(pass.error, 'next')
  const hash = await hashPassword(pass.value)
  const seed = ownSeed()
  let keys: Keys | undefined
  const done = await save({
    hotelId: me.hotelId, seed, by: me,
    async work(h, _, sql) {
      if (!(await stillSo(sql, a))) return not('Your password was changed a moment ago.')
      keys = await setAccount(sql, a, hash, browser)
      return noted(h, seed, `${a.name} chose a new password`)
    },
  })
  return done.ok ? { ok: true, keys: keys! } : not(done.error, 'old')
}

/** A manager who has forgotten the password, but has the code that was shown when they chose it. Nobody can guess a code, so wrong ones are not counted: that would only let a stranger keep the right one out. */
export async function recover(address: string, code: string, password: string, browser?: string): Promise<Entered> {
  const email = readEmail(address, { needed: true })
  if (!email.ok) return not(email.error, 'email')
  const a = await withCode({ query }, email.value, code)
  if (!a) return not('That email address and code do not belong together.', 'code')
  const pass = readPassword(password, [a.hotel, a.name, a.email])
  if (!pass.ok) return not(pass.error, 'password')
  const hash = await hashPassword(pass.value)
  const seed = ownSeed()
  let made: { keys: Keys; code: string } | undefined
  const done = await save({
    hotelId: a.hotelId, seed, by: { id: a.staffId, name: a.name, role: a.role },
    async work(h, _, sql) {
      if (!(await withCode(sql, a.email, code)) || !(await stillSo(sql, a))) return not('That code was used a moment ago.')
      made = { keys: await setAccount(sql, a, hash, browser), code: await newCode(sql, a.hotelId, a.staffId) }
      return noted(h, seed, `${a.name} used the recovery code and chose a new password`)
    },
  })
  return done.ok ? { ok: true, ...made! } : not(done.error, 'code')
}

/** Another code, for a manager who has lost the paper. Their own one before ends, and nobody else's. */
export async function replaceCode(me: Me, password: string): Promise<{ ok: true; code: string } | Not> {
  const s = await sure(me, password, 'password', NOT_YOURS)
  if (!s.ok) return s
  const seed = ownSeed()
  let code = ''
  const done = await save({
    hotelId: me.hotelId, seed, by: me,
    async work(h, _, sql, who) {
      code = await newCode(sql, me.hotelId, me.id)
      return noted(h, seed, `${who.name} made a new recovery code`)
    },
  })
  return done.ok ? { ok: true, code } : not(done.error)
}
