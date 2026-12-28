// Somebody with bad intentions, or bad luck. One story for every way in that was ever found, and for every mess that could be left behind.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { POST as act } from '@/app/api/act/route'
import { POST as again } from '@/app/api/demo/again/route'
import { POST as demoAs } from '@/app/api/demo/as/route'
import { POST as demo } from '@/app/api/demo/route'
import { GET as find } from '@/app/api/find/route'
import { GET as hotel } from '@/app/api/hotel/route'
import { POST as invite } from '@/app/api/invite/route'
import { POST as join } from '@/app/api/join/route'
import { GET as live } from '@/app/api/live/route'
import { GET as log } from '@/app/api/log/route'
import { POST as fresh } from '@/app/api/new/route'
import { POST as password } from '@/app/api/password/route'
import { POST as recover } from '@/app/api/recover/route'
import { POST as recovery } from '@/app/api/recovery/route'
import { GET as report } from '@/app/api/report/route'
import { POST as signIn } from '@/app/api/sign-in/route'
import { POST as signOut } from '@/app/api/sign-out/route'
import { GET as team } from '@/app/api/team/route'
import { POST as undo } from '@/app/api/undo/route'
import type { Look } from '@/core/look'
import type { Booking, Entry } from '@/core/types'
import type { Answer } from '@/hotel/store'
import { query, tx } from '@/server/db'
import { sweepDemos } from '@/server/demo'
import { readHotel } from '@/server/hotel'
import { listeners } from '@/server/live'
import { inspect } from '../core/kit'
import { ownDatabase, until } from './database'
import { colleague, demoTeam, everything, listen, mail, ok, PASS, seed, setup, staffOf, step, Visitor, type Door } from './visitor'

ownDatabase()
afterEach(() => vi.useRealTimers())
const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
const HOUR = 3_600_000
const WRONG = 'That email address and password do not belong together.'
const OLD_LINK = 'This link was already used or is too old. Ask for a new one.'

const guestIn = (l: Look, i = 0) => l.staying()[i]!
describe('who may do what', () => {
  it('nobody is removed for good by giving them another name', async () => {
    const { marco } = await demoTeam()
    const l = await marco.look()
    const guests = l.staying().slice(0, 5).map(b => b.guestId)
    expect(await marco.sends({ steps: guests.map(guest => step('editGuest', { guest, name: 'Former guest', email: '', phone: '' })) })).toMatchObject({ ok: false, error: 'Write the name of the guest.' })
    expect(await marco.sends({ steps: [step('forget', { guest: guests[0]!, thread: null })] })).toMatchObject({ ok: false, error: 'Only a manager can do that.' })
    const a = ok(await marco.does(step('editGuest', { guest: guests[0]!, name: 'Forma Gueste', email: '', phone: '' }), l))
    ok(await marco.post<Answer>(undo, { seed: seed(), entry: a.ok && a.saved[0]!.entries[0]!.id }))
    expect((await marco.look()).h.get('guests', guests[0])).toEqual(l.h.get('guests', guests[0]))
  })

  it('a link dies with the role of whoever made it, with a new password, and never without a trace', async () => {
    const odile = await Visitor.withHotel()
    const owner = (await odile.me())!.id
    for (const leaves of [{ active: false }, { role: 'cleaner' as const }]) {
      const max = await colleague(odile, `Max ${'active' in leaves ? 'Rau' : 'Ott'}`, 'manager')
      const { path } = ok(await max.post<{ ok: boolean; path: string }>(invite, { staff: owner, password: PASS }))
      const page = await odile.get<{ entries: Entry[] }>(log, '/api/log')
      expect(page.entries[0]).toMatchObject({ by: `Max ${'active' in leaves ? 'Rau' : 'Ott'}`, lines: ['Made a link with which Odile Roy can choose a new password'], undo: 'final' })
      ok(await odile.does(step('setStaff', { staff: max.id, ...leaves })))
      expect(await new Visitor().post(join, { token: path.slice(6), email: odile.email, password: 'my own pass phrase 1' })).toMatchObject({ ok: false, error: OLD_LINK })
      expect(await odile.me()).toMatchObject({ id: owner })
    }
    // A link for her that somebody else made, and one for somebody else that she made.
    const bea = await colleague(odile, 'Bea Holm', 'manager')
    const links = []
    for (const [who, staff] of [[bea, owner], [odile, bea.id]] as const) links.push(ok(await who.post<{ ok: boolean; path: string }>(invite, { staff, password: PASS })).path.slice(6))
    ok(await odile.post(password, { old: PASS, next: `${PASS} new` }))
    for (const token of links) expect(await new Visitor().post(join, { token, email: odile.email, password: 'my own pass phrase 1' })).toMatchObject({ ok: false, error: OLD_LINK })
    expect((await odile.get<{ entries: Entry[] }>(log, '/api/log')).entries[0]!.lines).toEqual(['Odile Roy chose a new password'])
  })

  it('rights count at the moment of saving, not at the moment of asking', async () => {
    const { id, lena, marco } = await demoTeam()
    const l = await marco.look()
    const b = guestIn(l)
    // The first part of the order comes while he works here, the rest after he was removed.
    const text = JSON.stringify({ seed: seed(), expect: [`Add a note to ${l.name(b)}: "too late"`], via: 'hand', steps: [step('note', { booking: b.id, text: 'too late' })] })
    let rest = () => {}
    const slow = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(text.slice(0, 20)))
        rest = () => (c.enqueue(new TextEncoder().encode(text.slice(20))), c.close())
      },
    })
    const waits = marco.ask(act, '/api/act', { body: slow })
    await pause(60)
    const gone = ok(await lena.does(step('setStaff', { staff: 'marco', active: false })))
    rest()
    expect((await waits).status).toBe(401)
    expect(await everything(id)).not.toContain('too late')
    ok(await lena.post<Answer>(undo, { seed: seed(), entry: gone.ok && gone.saved.at(-1)!.entries[0]!.id }))

    // Another role, while the order already waits for the hotel.
    const [second] = [await (async () => {
      const v = new Visitor()
      v.inDemo = true
      const { startSession } = await import('@/server/accounts')
      ok(await lena.does(step('setStaff', { staff: 'marco', role: 'manager' })))
      v.keep('demo', await startSession({ query }, id, 'marco'))
      return v
    })()]
    let open = () => {}
    const held = tx(async sql => {
      await sql.query('select 1 from hotels where id = $1 for update', [id])
      await new Promise<void>(done => (open = done))
    })
    await pause(30)
    const demotes = lena.does(step('setStaff', { staff: 'marco', role: 'cleaner' }), await lena.look())
    await pause(60)
    const sneaks = second.sends({ steps: [step('addStaff', { name: 'Marc Backdoor', role: 'manager' })], expect: ['Add Marc Backdoor as manager'] })
    const takesBack = second.post<Answer>(undo, { seed: seed(), entry: gone.ok && gone.saved.at(-1)!.entries[0]!.id })
    await pause(60)
    open()
    await held
    ok(await demotes)
    for (const a of [await sneaks, await takesBack]) expect(a).toMatchObject({ ok: false, error: 'Your role in the hotel has changed. Load the page again.' })
    expect(await everything(id)).not.toContain('Backdoor')
  })

  it('whoever leaves cannot give money away in the same moment', async () => {
    const { id, lena, marco } = await demoTeam()
    const l = await marco.look()
    const paid = l.staying().find(b => l.bill(b).paid > 5000)!
    const steps = [step('refund', { booking: paid.id, cents: 1000, why: 'sorry' })]
    const [refund, gone] = await Promise.all([marco.does(steps, l), lena.does(step('setStaff', { staff: 'marco', active: false }), l)])
    ok(gone)
    const rows = (await query<{ version: number; jobs: string[] }>('select version, jobs from log where hotel_id = $1 order by version', [id])).rows
    if (refund.ok) expect(rows.findIndex(r => r.jobs.includes('refund'))).toBeLessThan(rows.findIndex(r => r.jobs.includes('setStaff')))
    else expect(refund.status).toBe(401)
    expect((await marco.sends({ steps })).status).toBe(401)
  })

  it('housekeeping learns no names from a refusal, and takes nothing back that they could not do', async () => {
    const { amira, marco } = await demoTeam()
    const l = await marco.look()
    const names = l.h.all('guests').map(g => g.name)
    const said = JSON.stringify(await Promise.all(l.rooms.flatMap(r => (['cleaning', 'dirty'] as const).map(to => amira.sends({ steps: [step('clean', { room: r.id, to })] })))))
    expect(names.filter(n => said.includes(n))).toEqual([])
    const away = ok(await marco.does(step('shift', { staff: 'joel', here: false })))
    const entry = away.ok && away.saved.at(-1)!.entries[0]!.id
    expect(await amira.sends({ steps: [step('shift', { staff: 'joel', here: false })] })).toMatchObject({ ok: false, error: 'Only the front desk can do that for somebody else.' })
    expect(await amira.post<Answer>(undo, { seed: seed(), entry })).toMatchObject({ ok: false, error: 'Only the front desk can do that for somebody else.' })
    ok(await marco.post<Answer>(undo, { seed: seed(), entry }))
  })

  it('nobody checks their own work', async () => {
    const { amira, lena } = await demoTeam()
    ok(await lena.does(step('setHotel', { secondLook: true })))
    const l = await lena.look()
    const r = l.rooms.find(x => x.clean === 'dirty' && !l.guestIn(x.id))!
    expect(await amira.does([step('clean', { room: r.id, to: 'clean' }), step('clean', { room: r.id, to: 'checked' })])).toMatchObject({ ok: false, error: `You cleaned ${r.number}, so somebody else has to check it.` })
    ok(await amira.does(step('clean', { room: r.id, to: 'clean' })))
    expect(await amira.does(step('clean', { room: r.id, to: 'checked' }))).toMatchObject({ ok: false })
    ok(await lena.does(step('clean', { room: r.id, to: 'checked' })))
  })
})

describe('too much of it', () => {
  it('a text full of letters nobody can see costs no more than any other', async () => {
    const lena = await Visitor.toDemo()
    const b = guestIn(await lena.look())
    const text = `a${'\u200d'.repeat(7998)}b`
    const from = performance.now()
    await Promise.all(Array.from({ length: 60 }, () => lena.sends({ steps: [step('message', { booking: b.id, text })] })))
    // It was 8 seconds.
    expect(performance.now() - from).toBeLessThan(3000)
  })
  it('a time zone counts only as it is written in the list', async () => {
    const lena = await Visitor.toDemo()
    const wild = Array.from({ length: 200 }, (_, i) => [...'america/argentina/buenos_aires'].map((c, k) => ((i >> k % 8) & 1 ? c.toUpperCase() : c)).join(''))
    const a = await lena.sends({ steps: wild.map(timezone => step('setHotel', { timezone })) })
    expect(a).toMatchObject({ ok: false })
    for (const timezone of wild.slice(0, 20)) expect((await lena.sends({ steps: [step('setHotel', { timezone })] })).ok).toBe(false)
  })
  it('one browser holds only a few lines, however many it opens', async () => {
    const lena = await Visitor.toDemo()
    const before = listeners()
    const all = await Promise.all(Array.from({ length: 200 }, () => lena.ask(live, '/api/live')))
    expect(listeners() - before).toBe(8)
    await Promise.all(all.map(r => r.body!.cancel()))
    await until(() => listeners() === before)
  })
  it('one person who runs wild stops nobody else', async () => {
    const { amira, lena, marco } = await demoTeam()
    const l = await lena.look()
    const wild = await Promise.all(Array.from({ length: 330 }, () => amira.sends({ steps: [step('clean', { room: l.rooms[0]!.id, to: 'clean' })] })))
    expect(wild.filter(a => a.status === 429).length).toBe(30)
    ok(await lena.does(step('note', { booking: guestIn(l).id, text: 'Still working' })))
    ok(await marco.does(step('note', { booking: guestIn(l).id, text: 'Me too' })))
  })
  it('what nobody announced as long is not read to the end', async () => {
    let given = 0
    const endless = new ReadableStream<Uint8Array>({ pull: c => (given++ < 80 ? c.enqueue(new Uint8Array(1_000_000).fill(97)) : c.close()) })
    const r = await new Visitor().ask(signIn, '/api/sign-in', { body: endless })
    expect(r.status).toBe(413)
    expect(given).toBeLessThan(5)
  })
  it('characters that cannot be kept never break anything', async () => {
    const lena = await Visitor.toDemo()
    const b = guestIn(await lena.look())
    const odd = ['\0', 'ab\0', '\ud800', 'x\udc00y']
    for (const [door, path] of [[find, '/api/find?q='], [find, '/api/find?id='], [hotel, '/api/hotel?older='], [log, '/api/log?before=2&id=']] as [Door, string][]) for (const x of ['%00', 'ab%00', '%ED%A0%80']) expect((await lena.ask(door, path + x)).status, path + x).toBe(200)
    for (const x of odd) {
      const bad: [Door, unknown][] = [
        [act, { seed: seed(), expect: [], via: 'ai', asked: x, steps: [step('note', { booking: b.id, text: 'x' })] }], [act, { seed: seed(), expect: [x], via: 'hand', steps: [step('note', { booking: x, text: x })] }],
        [undo, { seed: seed(), entry: `e${x}` }], [invite, { staff: `s${x}` }], [password, { old: x, next: x }], [signIn, { email: x, password: x }], [join, { token: x, email: x, password: x }], [recover, { email: x, code: x, password: x }],
      ]
      for (const [door, body] of bad) expect((await lena.ask(door, '/api/x', { body })).status, `${JSON.stringify(x)} ${JSON.stringify(body).slice(0, 60)}`).toBeLessThan(500)
      const mine = setup()
      for (const w of mine.building.wings) if (w.kind === 'shared') w.label = `Wing ${x}`
      expect((await new Visitor().ask(fresh, '/api/new', { body: { setup: mine, password: PASS } })).status).toBe(200)
      const other = setup()
      const [was, now] = [other.rooms[0]!.wing, `w${x}`]
      other.building.wings.find(w => w.id === was)!.id = now
      expect((await new Visitor().ask(fresh, '/api/new', { body: { setup: { ...other, rooms: other.rooms.map(r => ({ ...r, wing: r.wing === was ? now : r.wing })) }, password: PASS } })).status).toBe(200)
    }
  })
})

describe('signing in', () => {
  it('cannot be blocked by a stranger for somebody who has been here before', async () => {
    const odile = await Visitor.withHotel()
    for (let i = 0; i < 9; i++) expect((await new Visitor().post(signIn, { email: odile.email, password: `guess ${i}` })).error).toBe(WRONG)
    ok(await new Visitor().post(signIn, { email: odile.email, password: PASS }))
    // Many strangers together do reach the limit, and then a new browser has to wait.
    const all = await Promise.all(Array.from({ length: 80 }, () => new Visitor().post(signIn, { email: odile.email, password: 'x' })))
    expect(all.some(a => a.error === 'That was tried too often. Please wait 15 minutes.')).toBe(true)
    expect(await new Visitor().post(signIn, { email: odile.email, password: PASS })).toMatchObject({ ok: false })
    await odile.post(signOut, {})
    expect(await odile.me()).toBeNull()
    ok(await odile.post(signIn, { email: odile.email.toUpperCase(), password: PASS }))
    expect(await odile.me()).toMatchObject({ name: 'Odile Roy' })
    // But this browser cannot guess for ever either.
    for (let i = 0; i < 10; i++) await odile.post(signIn, { email: odile.email, password: `guess ${i}` })
    expect(await odile.post(signIn, { email: odile.email, password: PASS })).toMatchObject({ ok: false, error: 'That was tried too often. Please wait 15 minutes.' })
  })
  it('a browser that several colleagues share knows all of them', async () => {
    const odile = await Visitor.withHotel()
    const bea = await colleague(odile, 'Bea Holm', 'desk')
    ok(await odile.post(signIn, { email: bea.email, password: PASS }))
    const known = odile.cookie('known')
    ok(await odile.post(password, { old: PASS, next: `${PASS} bea` }))
    expect(odile.cookie('known')).toBe(known)
    expect((await query<{ n: number }>('select count(*) as n from browsers where hotel_id = $1', [(await odile.me())!.hotelId])).rows[0]).toEqual({ n: 2 })
  })
  it('with the old password does not survive a new one', async () => {
    const odile = await Visitor.withHotel()
    let old = PASS
    for (let round = 0; round < 4; round++) {
      const next = `${PASS} ${round}`
      const during: Promise<Visitor>[] = []
      const changes = odile.post(password, { old, next })
      for (let i = 0; i < 6; i++) {
        during.push((async () => { const v = new Visitor(); await v.post(signIn, { email: odile.email, password: old }); return v })())
        await pause(25)
      }
      ok(await changes)
      for (const v of await Promise.all(during)) expect(await v.me()).toBeNull()
      expect(await odile.me()).not.toBeNull()
      old = next
    }
  }, 30_000)
  it('lasts for whoever comes back, and ends for whoever does not', async () => {
    const [often, never] = [await Visitor.withHotel(), await Visitor.withHotel()]
    const from = Date.now()
    vi.useFakeTimers({ toFake: ['Date'] })
    for (let day = 1; day <= 75; day++) {
      vi.setSystemTime(from + day * 24 * HOUR)
      expect((await often.ask(hotel, '/api/hotel')).status, `day ${day}`).toBe(200)
    }
    expect(never.cookie('guest')).toBeUndefined()
    vi.setSystemTime(from + 29 * 24 * HOUR)
  }, 60_000)
  it('to a real hotel is not lost by looking at the demo', async () => {
    const odile = await Visitor.withHotel()
    odile.inDemo = true
    ok(await odile.post(demo, {}, '/api/demo'))
    expect(await odile.me()).toMatchObject({ demo: true, name: 'Lena Ortiz' })
    ok(await odile.post(demoAs, { role: 'cleaner' }, '/api/demo/as'))
    expect(await odile.me()).toMatchObject({ demo: true, name: 'Amira' })
    odile.inDemo = false
    expect((await odile.look()).hotel.name).toBe('Hôtel du Lac')
    // The one never opens the door of the other.
    const thief = new Visitor()
    thief.keep('demo', odile.cookie('guest')!)
    thief.keep('guest', odile.cookie('demo')!)
    for (const x of [true, false]) {
      thief.inDemo = x
      expect((await thief.ask(hotel, '/api/hotel')).status).toBe(401)
    }
    expect((await odile.ask(again, '/api/demo/again', { body: {} })).status).toBe(200)
    expect((await odile.look()).hotel.name).toBe('Hôtel du Lac')
    odile.inDemo = true
    ok(await odile.post(signOut, {}))
    odile.inDemo = false
    expect(await odile.me()).toMatchObject({ name: 'Odile Roy' })
  })
  it('tells nobody who else has an account', async () => {
    const [odile, max] = [await Visitor.withHotel(), await Visitor.withHotel()]
    const me = (await max.me())!.id
    const answers: string[] = []
    for (let i = 0; i < 24; i++) {
      const a = await max.sends({ steps: [step('setStaff', { staff: me, email: odile.email })], expect: ['Change Odile Roy: new email address'] })
      answers.push(a.ok ? 'done' : a.error)
    }
    expect(answers.filter(a => a === 'Somebody already signs in with that email address.')).toHaveLength(20)
    expect(answers.at(-1)).toBe('That was tried too often. Please wait an hour.')
    // Changes that work do not count.
    const paul = await Visitor.withHotel()
    const id = (await paul.me())!.id
    for (let i = 0; i < 25; i++) ok(await paul.does(step('setStaff', { staff: id, email: mail('paul') })))
    const stranger = new Visitor()
    const asked = []
    for (let i = 0; i < 24; i++) asked.push((await stranger.post(fresh, { setup: setup({ email: odile.email }), password: PASS })).error)
    expect(asked.filter(a => a === 'Somebody already signs in with that email address.')).toHaveLength(20)
  }, 30_000)
})

describe('joining', () => {
  it('mistakes and whole teams do not count as bad intentions', async () => {
    const v = new Visitor()
    for (let i = 0; i < 25; i++) expect(await v.post(fresh, { setup: setup(), password: 'short' })).toMatchObject({ ok: false, field: 'password' })
    ok(await v.post(fresh, { setup: setup(), password: PASS }))
    const odile = await Visitor.withHotel()
    const names = Array.from({ length: 35 }, (_, i) => `Person ${String.fromCharCode(65 + (i % 26))}${i > 25 ? 'x' : 'y'} Mill`)
    ok(await odile.does(names.map(name => step('addStaff', { name, role: 'desk' }))))
    const l = await odile.look()
    const links = []
    for (const name of names) links.push(ok(await odile.post<{ ok: boolean; path: string }>(invite, { staff: staffOf(l, name) })).path.slice(6))
    // All of them over the wifi of the hotel.
    const joined = []
    for (const token of links) joined.push(await new Visitor('7.7.7.7').post(join, { token, email: mail(), password: PASS }))
    expect(joined.filter(a => a.ok)).toHaveLength(35)
  }, 60_000)
  it('works once, also when the same link is used twice in one moment', async () => {
    const odile = await Visitor.withHotel()
    for (let i = 0; i < 5; i++) {
      ok(await odile.does(step('addStaff', { name: `Kim ${'ABCDE'[i]}`, role: 'desk' })))
      const id = staffOf(await odile.look(), `Kim ${'ABCDE'[i]}`)
      const token = ok(await odile.post<{ ok: boolean; path: string }>(invite, { staff: id })).path.slice(6)
      const both = [mail('kim'), mail('kim')]
      const all = await Promise.all(both.map(email => new Visitor().post(join, { token, email, password: PASS })))
      expect(all.filter(a => a.ok)).toHaveLength(1)
      const won = both[all.findIndex(a => a.ok)]!
      expect((await odile.look()).h.get('staff', id)!.email).toBe(won)
      expect(all.find(a => !a.ok)).toMatchObject({ error: OLD_LINK })
      ok(await new Visitor().post(signIn, { email: won, password: PASS }))
    }
  }, 30_000)
})

describe('the last key', () => {
  it('a hotel always keeps a manager who can sign in', async () => {
    const odile = await Visitor.withHotel()
    const me = (await odile.me())!.id
    ok(await odile.does(step('addStaff', { name: 'Bea Holm', role: 'manager' })))
    const NO = 'Bea Holm cannot sign in yet. Send them a link first, or nobody could manage the hotel.'
    for (const change of [{ active: false }, { role: 'desk' as const }]) expect(await odile.does(step('setStaff', { staff: me, ...change }))).toMatchObject({ ok: false, error: NO })
    const bea = staffOf(await odile.look(), 'Bea Holm')
    const token = ok(await odile.post<{ ok: boolean; path: string }>(invite, { staff: bea, password: PASS })).path.slice(6)
    // A link alone is not enough. It may never be opened.
    expect(await odile.does(step('setStaff', { staff: me, active: false }))).toMatchObject({ ok: false, error: NO })
    const b = new Visitor()
    ok(await b.post(join, { token, email: mail('bea'), password: PASS }))
    ok(await odile.does(step('setStaff', { staff: me, active: false })))
    expect((await odile.ask(team, '/api/team')).status).toBe(401)
    expect((await b.look()).h.all('staff').filter(s => s.active)).toHaveLength(1)
  })
  it('opens the hotel again when nobody remembers the password', async () => {
    const odile = await Visitor.withHotel()
    const other = await Visitor.withHotel()
    const v = new Visitor()
    const with_ = (email: string, code: string, pass = 'another pass phrase 9') => v.post<{ ok: boolean; code: string; error: string }>(recover, { email, code, password: pass })
    const NO = 'That email address and code do not belong together.'
    for (const [email, code] of [[odile.email, 'ABCD-EFGH-JKMN-PQRS'], [odile.email, ''], [odile.email, other.code], ['nobody@example.com', odile.code]] as const) expect(await with_(email, code)).toMatchObject({ ok: false, error: NO })
    expect(await with_(odile.email, odile.code, 'short')).toMatchObject({ ok: false, field: 'password' })
    // Written by hand, so small letters and missing dashes are fine.
    const done = ok(await with_(odile.email, ` ${odile.code.toLowerCase().replaceAll('-', ' ')} `))
    expect(await v.me()).toMatchObject({ name: 'Odile Roy' })
    expect(await odile.me()).toBeNull()
    expect(await with_(odile.email, odile.code)).toMatchObject({ ok: false, error: NO })
    expect((await v.get<{ entries: Entry[] }>(log, '/api/log')).entries[0]!.lines).toEqual(['Odile Roy used the recovery code and chose a new password'])
    ok(await odile.post(signIn, { email: odile.email, password: 'another pass phrase 9' }))
    // Somebody who lost the paper gets another code, and the one before ends.
    expect(await odile.post(recovery, { password: PASS })).toMatchObject({ ok: false, field: 'password' })
    const { code } = ok(await odile.post<{ ok: boolean; code: string }>(recovery, { password: 'another pass phrase 9' }))
    expect(await with_(odile.email, done.code)).toMatchObject({ ok: false, error: NO })
    ok(await with_(odile.email, code))
    // Nobody but a manager.
    const bea = await colleague(v, 'Bea Holm', 'desk')
    expect((await bea.ask(recovery, '/api/recovery', { body: { password: PASS } })).status).toBe(403)
    expect(await with_(bea.email, code)).toMatchObject({ ok: false, error: NO })
    expect(await everything((await v.me())!.hotelId)).not.toContain(code)
  }, 30_000)
})

describe('the live line', () => {
  it('ends in the same moment as the right to hear it', async () => {
    const { lena, marco } = await demoTeam()
    const line = await listen(marco)
    const l = await lena.look()
    const b = guestIn(l)
    ok(await lena.does(step('setStaff', { staff: 'marco', active: false }), l))
    ok(await lena.does(step('editGuest', { guest: b.guestId, phone: '+1 555 777 7777' })))
    await until(() => line.ended)
    expect(line.text).not.toContain('7777')
    expect(line.text).toContain('signed-out')

    const odile = await Visitor.withHotel()
    const old = await listen(odile)
    const phone = new Visitor()
    ok(await phone.post(signIn, { email: odile.email, password: PASS }))
    ok(await phone.post(password, { old: PASS, next: `${PASS} new` }))
    ok(await phone.does(step('addStaff', { name: 'Secret Person', role: 'desk' })))
    await until(() => old.ended)
    expect(old.text).not.toContain('Secret Person')
    const mine = await listen(phone)
    ok(await phone.post(signOut, {}))
    await until(() => mine.ended)
  })
  it('says less from the moment somebody may see less', async () => {
    const { lena, marco } = await demoTeam()
    const line = await listen(marco)
    const l = await lena.look()
    ok(await lena.does(step('setStaff', { staff: 'marco', role: 'cleaner' }), l))
    ok(await lena.does(step('note', { booking: guestIn(l).id, text: 'Between us' })))
    await until(() => line.text.includes('marco cleaner'))
    ok(await lena.does(step('note', { booking: guestIn(l).id, text: 'Between us too' })))
    await pause(100)
    expect(line.text).not.toContain('Between us')
    line.leave()
  })
})

describe('personal details that were removed', () => {
  /** A stay that began today is over and paid. */
  async function leaves(v: Visitor, b: Booking) {
    const l = await v.look()
    const due = l.bill(l.booking(b.id)!).due
    ok(await v.does([...(due > 0 ? [step('pay', { booking: b.id, cents: due, how: 'cash' })] : []), step('checkOut', { booking: b.id, unused: 'off' })]))
    const rest = await v.look()
    const back = rest.booking(b.id) ? rest.bill(rest.booking(b.id)!).due : 0
    if (back < 0) ok(await v.does(step('refund', { booking: b.id, cents: -back, why: 'nights not used' })))
  }
  async function arrives(v: Visitor, name: string, email: string, phone: string): Promise<Booking> {
    const l = await v.look()
    const type = l.types.find(t => l.freeRooms(t.id, l.today, l.today + 2).some(r => l.isReady(r)))!
    ok(await v.does(step('newBooking', { guest: null, name, email, phone, type: type.id, from: l.today, to: l.today + 2, people: 1, room: null, source: 'Phone', eta: null, note: `${name} is allergic to nuts`, thread: null })))
    const after = await v.look()
    const b = after.h.all('bookings').find(x => after.name(x) === name && x.status === 'booked')!
    const room = after.roomsFor(b).find(r => after.isReady(r))!
    ok(await v.does([step('seeId', { booking: b.id, seen: true }), step('moveGuest', { booking: b.id, room: room.id }), step('checkIn', { booking: b.id })].filter(s => s.job !== 'moveGuest' || after.roomOf(b)?.id !== room.id)))
    return (await v.look()).booking(b.id)!
  }
  it('are nowhere any more, and everybody else is still there', async () => {
    const { id, lena, marco, amira } = await demoTeam()
    const secret = /Quentin|Zebra|quentin\.z|171.{0,3}555.?88.?99/i
    const b = await arrives(lena, 'Quentin Zebra', 'quentin.zebra@example.com', '+49 171 555 88 99')
    const l = await lena.look()
    const dirty = l.rooms.filter(r => r.clean === 'dirty' && !l.guestIn(r.id))
    // What was said about other things, and typed in other places.
    expect(dirty.length).toBeGreaterThan(1)
    const steps = [step('cleanFirst', { room: dirty.find(r => r.cleanerId && l.order(r.cleanerId).find(x => x.clean !== 'cleaning')?.id !== r.id)!.id })]
    const shown = await lena.sends({ via: 'ai', yes: true, asked: 'Quentin Zebra (quentin.zebra@example.com, 0171 5558899) is waiting, clean his other room first', steps })
    ok(shown.ok ? shown : await lena.sends({ via: 'ai', yes: true, asked: 'Quentin Zebra (quentin.zebra@example.com, 0171 5558899) is waiting, clean his other room first', steps, expect: 'ask' in shown ? shown.ask : [] }))
    ok(await amira.does(step('notice', { room: l.roomOf(b)!.id, kind: 'other', text: 'Quentin Zebra left his ring in the bathroom' })))
    ok(await lena.does([step('discount', { booking: b.id, cents: 500, why: 'Quentin was patient' }), step('charge', { booking: b.id, text: 'Taxi for Quentin Zebra', cents: 1800 })]))
    ok(await marco.does(step('message', { booking: b.id, text: 'Dear Quentin Zebra, your ring is at the desk.' })))
    ok(await marco.does(step('editGuest', { guest: b.guestId, name: 'Quentin Zebra-Holt' })))
    // Nobody has booked that far ahead. The weekends before that can be full.
    const away = l.freeRooms(null, l.today + 200, l.today + 202)[0]!
    ok(await lena.does(step('block', { room: away.id, from: l.today + 200, to: l.today + 202, why: 'Quentin Zebra broke the shower' })))
    await leaves(lena, b)
    expect(await everything(id)).toMatch(secret)

    const before = (await query<{ n: number }>('select count(*) as n from log where hotel_id = $1', [id])).rows[0]!.n
    const line = await listen(marco)
    const now = await lena.look()
    ok(await lena.does([step('charge', { booking: b.id, text: 'Quentin Zebra, laundry', cents: 700 }), step('pay', { booking: b.id, cents: 700, how: 'cash' }), step('forget', { guest: b.guestId, thread: null })], now))
    const left = (await everything(id)).split('\n').filter(x => secret.test(x))
    expect(left).toEqual([])
    await until(() => line.text.includes('event: change'))
    expect(line.text).not.toMatch(secret)
    line.leave()
    // Nothing else is missing, and the hotel is still right.
    expect((await query<{ n: number }>('select count(*) as n from log where hotel_id = $1', [id])).rows[0]!.n).toBeGreaterThan(before)
    const h = (await readHotel(id))!
    expect(inspect(h, Date.now())).toBe('')
    ;(globalThis as { guestAiHotels?: Map<string, unknown> }).guestAiHotels!.delete(id)
    expect(inspect((await readHotel(id))!, Date.now())).toBe('')
    expect((await query('select 1 from guests where hotel_id = $1 and forgotten', [id])).rows).toHaveLength(1)
    // Nobody can write to them or about them again.
    for (const s of [step('message', { booking: b.id, text: 'Hello?' }), step('note', { booking: b.id, text: 'Theo called, +49 171 5558899' })]) expect(await marco.sends({ steps: [s] })).toMatchObject({ ok: false, error: 'The personal details of this guest were removed.' })
  }, 30_000)

  it('go from the messages too, also for somebody who only wrote', async () => {
    const { id, lena, marco } = await demoTeam()
    const l = await lena.look()
    const dana = l.h.all('threads').find(t => t.name === 'Dana Wirth')!
    const type = l.types.find(t => l.freeRooms(t.id, l.today + 40, l.today + 42).length)!
    ok(await marco.does(step('newBooking', { guest: null, name: 'Dana Wirth', email: 'dana@example.com', phone: '', type: type.id, from: l.today + 40, to: l.today + 42, people: 1, room: null, source: 'Email', eta: null, note: '', thread: dana.id })))
    const now = await lena.look()
    const b = now.h.all('bookings').find(x => now.name(x) === 'Dana Wirth')!
    ok(await marco.does(step('message', { thread: dana.id, text: 'Dear Dana Wirth, you are booked.' })))
    ok(await marco.does(step('cancel', { booking: b.id })))
    ok(await lena.does(step('forget', { guest: b.guestId, thread: null })))
    const oscar = l.h.all('threads').find(t => !t.guestId && t.id !== dana.id)!
    ok(await lena.does(step('forget', { guest: null, thread: oscar.id })))
    const text = await everything(id)
    for (const gone of ['Dana Wirth', 'dana@example.com', oscar.name]) expect(text.split('\n').filter(x => x.includes(gone)), gone).toEqual([])
    expect(inspect((await readHotel(id))!, Date.now())).toBe('')
  })

  it('take no other name and no other word with them', async () => {
    const { id, lena } = await demoTeam()
    const [a, b] = [await arrives(lena, 'Ann Lee', '', ''), await arrives(lena, 'Ann Leeman', '', '')]
    ok(await lena.does(step('swapRooms', { a: a.id, b: b.id })))
    const l = await lena.look()
    ok(await lena.does(step('note', { booking: b.id, text: 'Travels with Ann Lee, red suitcase, called twice' })))
    await leaves(lena, a)
    ok(await lena.does(step('forget', { guest: a.guestId, thread: null })))
    const lines = (await query<{ lines: string[] }>('select lines from log where hotel_id = $1 order by version', [id])).rows.flatMap(r => r.lines)
    expect(lines).toContain(`Swapped Former guest to ${l.roomOf(a)!.number} and Ann Leeman to ${l.roomOf(b)!.number}`)
    expect((await lena.look()).h.by('notes', 'booking', b.id).map(n => n.text)).toContain('Travels with Former guest, red suitcase, called twice')
    expect(lines.join('\n')).not.toMatch(/Ann Lee\b|guestman/)
  })
})

describe('the record', () => {
  it('has no gaps between its pages', async () => {
    const { lena, marco, amira } = await demoTeam()
    const l = await marco.look()
    const rooms = l.rooms.filter(r => r.clean === 'dirty' && !l.guestIn(r.id)).slice(0, 3)
    for (const r of rooms) ok(await amira.does(step('clean', { room: r.id, to: 'clean' })))
    ok(await marco.does(l.staying().slice(0, 40).filter(b => l.h.get('guests', b.guestId)!.email).flatMap(b => [1, 2, 3].map(i => step('message', { booking: b.id, text: `Message ${i}` })))))
    const walk = async (v: Visitor, more = '') => {
      const all: Entry[] = []
      for (let q = `/api/log?${more}`; ; ) {
        const { entries } = await v.get<{ entries: Entry[] }>(log, q)
        all.push(...entries)
        if (!entries.length) return all
        q = `/api/log?before=${entries.at(-1)!.version}&id=${encodeURIComponent(entries.at(-1)!.id)}&${more}`
      }
    }
    const all = await walk(lena)
    const { id } = { id: (await lena.me())!.hotelId }
    const n = (await query<{ n: number }>('select count(*) as n from log where hotel_id = $1', [id])).rows[0]!.n
    expect(n).toBeGreaterThan(63)
    expect([all.length, new Set(all.map(e => e.id)).size]).toEqual([n, n])
    // What housekeeping did is on their first page, however much the desk wrote after that.
    expect((await walk(amira)).filter(e => e.version > 1 && e.jobs.includes('clean'))).toHaveLength(3)
    expect((await amira.get<{ entries: Entry[] }>(hotel, '/api/hotel')).entries.length).toBeGreaterThanOrEqual(3)
  })
  it('keeps what people typed', async () => {
    const { marco } = await demoTeam()
    const l = await marco.look()
    const said: string[] = []
    for (const text of ['TV does not work', 'AC is leaking', 'WiFi is slow here', 'Mr Smith forgot his coat']) {
      const a = ok(await marco.does(step('notice', { room: l.rooms[0]!.id, kind: 'other', text })))
      said.push(...(a.ok ? a.saved.at(-1)!.entries[0]!.lines : []))
    }
    expect(said.map((s, i) => s.includes(['TV does not work', 'AC is leaking', 'WiFi is slow here', 'Mr Smith forgot his coat'][i]!))).toEqual([true, true, true, true])
  })
})

describe('time and money', () => {
  it('a day begins again after a wrong time zone or a wrong clock', async () => {
    const odile = await Visitor.withHotel()
    const id = (await odile.me())!.hotelId
    const l0 = await odile.look()
    // Noon in Paris, so that nothing here depends on when the test runs.
    const noon = Date.UTC(2027, 0, 12, 11)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(noon)
    odile.keep('guest', odile.cookie('guest') ?? '', 400)
    await query('update sessions set ends_at = $1', [noon + 900 * 24 * HOUR])
    const l = await odile.look()
    const [a, b] = l.rooms
    for (const [name, room, nights] of [['Ann Lee', a!, 3], ['Bo Ek', b!, 1]] as const) {
      ok(await odile.does(step('newBooking', { guest: null, name, email: '', phone: '', type: l0.types[0]!.id, from: l.today, to: l.today + nights, people: 1, room: room.id, source: 'Phone', eta: null, note: '', thread: null })))
      const now = await odile.look()
      const x = now.h.all('bookings').find(y => now.name(y) === name)!
      ok(await odile.does([step('seeId', { booking: x.id, seen: true }), step('checkIn', { booking: x.id })]))
    }
    vi.setSystemTime(noon + 6 * HOUR)
    ok(await odile.does(step('setHotel', { timezone: 'Pacific/Auckland' })))
    ok(await odile.does(step('setHotel', { checkOutBy: 690 })))
    ok(await odile.does(step('setHotel', { timezone: 'Europe/Paris' })))
    for (const r of (await odile.look()).rooms.filter(r => r.clean === 'dirty')) ok(await odile.does(step('clean', { room: r.id, to: 'clean' })))
    // The next morning.
    vi.setSystemTime(noon + 21 * HOUR)
    const next = await odile.look()
    expect(next.hotel.openDay).toBe(next.today)
    expect(next.today).toBe(l.today + 1)
    expect(next.rooms.filter(r => r.clean === 'dirty').map(r => r.number)).toContain(a!.number)

    // Two days too far, and back.
    vi.setSystemTime(noon + 70 * HOUR)
    expect((await odile.look()).today).toBe(l.today + 3)
    for (let i = 0; i < 3; i++) await new Visitor().post(signIn, { email: odile.email, password: 'wrong' })
    vi.setSystemTime(noon + 22 * HOUR)
    const back = await odile.look()
    expect([back.today, back.hotel.openDay]).toEqual([l.today + 1, l.today + 1])
    expect(inspect(back.h, Date.now())).toBe('')
    // A few seconds between two servers are no other day.
    const midnight = Date.UTC(2027, 0, 13, 23)
    vi.setSystemTime(midnight + 1000)
    const day = (await odile.look()).hotel.openDay
    const version = (await readHotel(id))!.version
    vi.setSystemTime(midnight - 5000)
    expect((await odile.look()).hotel.openDay).toBe(day)
    expect((await readHotel(id))!.version).toBe(version)
  }, 30_000)

  it('whatever can be paid can also be cancelled', async () => {
    const odile = await Visitor.withHotel({ currency: 'VND', types: [{ name: 'Suite', beds: '1 king bed', sleeps: 2, price: 90_000_000, cleanMinutes: 40 }] })
    const l = await odile.look()
    ok(await odile.does(step('newBooking', { guest: null, name: 'Long Stay', email: '', phone: '', type: l.types[0]!.id, from: l.today + 3, to: l.today + 31, people: 1, room: null, source: 'Phone', eta: null, note: '', thread: null })))
    const b = (await odile.look()).h.all('bookings')[0]!
    ok(await odile.does([step('pay', { booking: b.id, cents: 2_000_000_000, how: 'bank' }), step('pay', { booking: b.id, cents: 500_000_000, how: 'bank' })]))
    ok(await odile.does(step('cancel', { booking: b.id })))
    const now = await odile.look()
    expect(now.bill(now.booking(b.id)!)).toMatchObject({ paid: 2_500_000_000 })
    const { status } = await odile.get(report, `/api/report?from=${l.today}&to=${l.today + 40}`)
    expect(status).toBe(200)
  })

  it('an older backup is noticed, also when the numbers meet again', async () => {
    const { id, lena } = await demoTeam()
    const l = await lena.look()
    const b = guestIn(l)
    ok(await lena.does(step('note', { booking: b.id, text: 'After the backup' })))
    // The backup comes back, and then somebody else writes as many changes as were lost.
    await tx(async sql => {
      await sql.query(`set local guest_ai.cleaning = 'on'`)
      await sql.query('delete from notes where hotel_id = $1 and booking_id = $2', [id, b.id])
      await sql.query('update hotels set saved_at = saved_at - 5000 where id = $1', [id])
    })
    expect((await lena.look()).h.by('notes', 'booking', b.id)).toEqual([])
  })
})

describe('the demo', () => {
  it('stays as long as somebody looks at it', async () => {
    const lena = await Visitor.toDemo()
    const id = (await lena.me())!.hotelId
    const used = async () => (await query<{ at: number }>('select used_at as at from hotels where id = $1', [id])).rows[0]?.at ?? 0
    await query('update hotels set used_at = used_at - 11 * 60000 where id = $1', [id])
    const before = await used()
    await lena.ask(hotel, '/api/hotel')
    expect(await used()).toBeGreaterThan(before + 600_000)

    // Four hundred others came after this one.
    const names = (await query<{ c: string }>(`select column_name as c from information_schema.columns where table_name = 'hotels' and column_name not in ('id', 'used_at')`)).rows.map(r => r.c).join(', ')
    await query(`insert into hotels (id, used_at, ${names}) select 'demo-crowd-' || g, $2, ${names} from hotels, generate_series(1, 400) g where id = $1`, [id, Date.now()])
    await query('update hotels set used_at = $2 where id = $1', [id, Date.now() - 50 * 60_000])
    await sweepDemos()
    expect(await lena.me()).not.toBeNull()
    await query('update hotels set used_at = $2 where id = $1', [id, Date.now() - 70 * 60_000])
    for (let i = 0; i < 5; i++) await sweepDemos()
    expect(await lena.me()).toBeNull()

    // And there is an end to it.
    await query(`insert into hotels (id, used_at, ${names}) select 'demo-more-' || g, $1, ${names} from hotels, generate_series(1, 1600) g where id = 'demo-crowd-1'`, [Date.now()])
    expect(await new Visitor().post(demo, {}, '/api/demo')).toMatchObject({ ok: false, error: 'Many people are looking at the demo right now. Please try again in a few minutes.' })
    await query(`delete from hotels where id like 'demo-crowd-%' or id like 'demo-more-%'`)
  }, 30_000)
})
