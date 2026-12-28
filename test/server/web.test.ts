// The addresses the browser talks to, as a browser, a stranger and somebody with bad intentions would use them.
import { describe, expect, it } from 'vitest'
import { POST as act } from '@/app/api/act/route'
import { POST as demo } from '@/app/api/demo/route'
import { POST as again } from '@/app/api/demo/again/route'
import { POST as demoAs } from '@/app/api/demo/as/route'
import { GET as find } from '@/app/api/find/route'
import { GET as hotel } from '@/app/api/hotel/route'
import { POST as invite } from '@/app/api/invite/route'
import { POST as join } from '@/app/api/join/route'
import { GET as log } from '@/app/api/log/route'
import { POST as fresh } from '@/app/api/new/route'
import { POST as password } from '@/app/api/password/route'
import { GET as reports } from '@/app/api/report/route'
import { POST as signIn } from '@/app/api/sign-in/route'
import { POST as signOut } from '@/app/api/sign-out/route'
import { GET as team } from '@/app/api/team/route'
import { POST as undo } from '@/app/api/undo/route'
import { buildingFrom, numberOf, placesOf } from '@/core/building'
import { GROUPS, jobsIn } from '@/core/entries'
import { step } from '@/core/jobs'
import { Look } from '@/core/look'
import { unpack } from '@/core/pack'
import { report, type Report } from '@/core/report'
import type { Setup } from '@/core/setup'
import { HotelState } from '@/core/state'
import type { Entry } from '@/core/types'
import { belongs, pathOf } from '@/hotel/screens/record/view'
import { query, snapshot } from '@/server/db'
import { act as actAs, readHotel, type Answer } from '@/server/hotel'
import type { Start } from '@/server/read'
import { loadPeriod } from '@/server/rows'
import { inspect } from '../core/kit'
import { addressAs, cookieOf, ownDatabase, whoHas } from './database'

ownDatabase()
type Door = (r: Request) => Promise<Response>
const HOME = 'http://localhost:3700'
interface Visit {
  /** The cookie from an earlier answer. */
  as?: string
  headers?: Record<string, string>
  path?: string
}
const post = (door: Door, body: unknown, { as, headers }: Visit = {}) =>
  door(new Request(HOME + addressAs(as, door === demo || door === again || door === demoAs ? '/api/demo' : '/api/x'), { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:3700', ...(as && { cookie: `theme=1; ${as}` }), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }))
const get = (door: Door, { as, headers, path = '/api/x' }: Visit = {}) => door(new Request(HOME + addressAs(as, path), { headers: { ...(as && { cookie: as }), ...headers } }))
const body = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T
const open = async () => cookieOf(await post(demo, {}))
const seed = () => Array.from({ length: 24 }, () => 'abcdefghij0123456789'[Math.floor(Math.random() * 20)]).join('')
const order = (steps: ReturnType<typeof step>[], more: object = {}) => ({ seed: seed(), expect: [], via: 'hand', steps, ...more })
let n = 0
const mail = () => `person${++n}@example.com`
function setup(more: Partial<Setup> = {}): Setup {
  const building = buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: 6, roof: 'pitched', shared: ['reception'] })
  return { name: 'Hôtel du Lac', timezone: 'Europe/Paris', currency: 'EUR', checkInFrom: 900, checkOutBy: 660, building, types: [{ name: 'Double', beds: '1 double bed', sleeps: 2, price: 12_000, cleanMinutes: 40 }], rooms: placesOf(building).map(p => ({ number: numberOf(p), type: 0, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })), owner: 'Odile Roy', email: mail(), ...more }
}
const PASS = 'a long enough pass phrase 7'

describe('who may ask at all', () => {
  it('nobody without a session, whatever the cookie says', async () => {
    const doors: [Door, unknown][] = [[act, order([step('newDay', {})])], [undo, { seed: seed(), entry: 'x' }], [invite, { staff: 'lena' }], [password, { old: 'a', next: 'b' }], [again, {}], [demoAs, { role: 'desk' }]]
    for (const as of [undefined, ...['', 'nonsense', 'x'.repeat(43), 'x'.repeat(5000), "'; drop table sessions; --"].flatMap(t => [`guest=${t}`, `demo=${t}`])]) {
      for (const [door, b] of doors) expect((await post(door, b, { as })).status).toBe(401)
      for (const door of [hotel, find, log, reports]) expect((await get(door, { as, path: '/api/x?q=ann&from=1&to=2' })).status).toBe(401)
    }
  })
  it('nobody from another site', async () => {
    const as = await open()
    const b = order([step('newDay', {})])
    const bad: Record<string, string>[] = [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: 'https://evil.example' }, { origin: 'null' }, { origin: 'http://localhost:3201' }, { 'content-type': 'text/plain' }, { 'content-type': 'application/x-www-form-urlencoded' }]
    for (const headers of bad) expect((await post(act, b, { as, headers })).status, JSON.stringify(headers)).toBe(403)
    const good: Record<string, string>[] = [{ 'sec-fetch-site': 'same-origin', origin: HOME }, { origin: HOME }, { origin: 'https://guest.example', 'x-forwarded-host': 'guest.example' }]
    for (const headers of good) expect((await post(act, b, { as, headers })).status, JSON.stringify(headers)).toBe(200)
  })
  it('only with a complete question', async () => {
    const as = await open()
    for (const b of ['', '{', 'null', '[]', '"x"', {}, { ...order([]), steps: [] }, { ...order([step('newDay', {})]), seed: 'day-20811' }, { ...order([step('newDay', {})]), seed: 'x+1xxxxxxxxxxx' }, { ...order([step('newDay', {})]), via: 'clock' }, { ...order([]), steps: Array(2001).fill(step('newDay', {})) }, { ...order([step('newDay', {})]), more: 'x' }]) expect((await post(act, b, { as })).status, JSON.stringify(b).slice(0, 80)).toBe(400)
    expect((await post(act, `{"a":"${'x'.repeat(4_100_000)}"}`, { as })).status).toBe(413)
    expect((await post(signIn, `{"a":"${'x'.repeat(1_100_000)}"}`)).status).toBe(413)
    // A job that does not exist, or with the wrong details, is refused with a sentence.
    for (const s of [{ job: 'burnDown', args: {} }, { job: 'constructor', args: {} }, { job: 'note', args: { booking: 7 } }, { job: 'note', args: {} }]) {
      const a = await body<Answer>(await post(act, { ...order([]), steps: [s] }, { as }))
      expect(a.ok, JSON.stringify(s)).toBe(false)
    }
  })
})

describe('the demo', () => {
  it('opens a private hotel, and keeps it for the same visitor', async () => {
    const r = await post(demo, {}, { headers: { 'x-forwarded-for': '1.1.1.1' } })
    expect(r.headers.get('set-cookie')).toMatch(/^demo=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/)
    expect((await post(demo, {}, { headers: { 'x-forwarded-proto': 'https' } })).headers.get('set-cookie')).toMatch(/^__Host-demo=[\w-]{43}; Path=\/; .*; Secure$/)
    const as = cookieOf(r)
    const same = await post(demo, {}, { as })
    expect(same.headers.get('set-cookie')).toBeNull()
    const [one, two] = [(await whoHas(as))!, (await whoHas(await open()))!]
    expect(one).toMatchObject({ name: 'Lena Ortiz', role: 'manager', demo: true })
    expect(one.hotelId).not.toBe(two.hotelId)
    // Nobody can reach into the hotel of somebody else.
    const s = await body<Start>(await get(hotel, { as }))
    const h = HotelState.from(unpack(s.data), s.version)
    expect(inspect(h, s.now)).toBe('')
    const b = h.all('bookings').find(x => x.status === 'in')!
    const done = await body<Answer>(await post(act, order([step('note', { booking: b.id, text: 'mine' })], { expect: [`Add a note to ${Look.at(h, s.now).name(b)}: "mine"`] }), { as }))
    expect(done.ok).toBe(true)
    expect((await readHotel(two.hotelId))!.version).toBe(1)
  })
  it('can be seen as each colleague, who see less', async () => {
    const as = await open()
    const { hotelId } = (await whoHas(as))!
    const b = (await readHotel(hotelId))!.all('bookings').find(x => x.status === 'in')!
    const guest = (await readHotel(hotelId))!.get('guests', b.guestId)!
    const r = await post(demoAs, { role: 'cleaner' }, { as })
    const cleaner = cookieOf(r)
    expect(await whoHas(as)).toBeNull()
    expect(await whoHas(cleaner)).toMatchObject({ hotelId, name: 'Amira', role: 'cleaner' })
    const all = [await (await get(hotel, { as: cleaner })).text(), await (await get(find, { as: cleaner, path: `/api/find?q=${encodeURIComponent(guest.name)}` })).text(), await (await get(find, { as: cleaner, path: `/api/find?id=${b.id}` })).text(), await (await get(log, { as: cleaner })).text()].join()
    expect(all).not.toContain(guest.name)
    expect(all).not.toContain(guest.email || '@example')
    expect((await get(reports, { as: cleaner, path: '/api/report?from=20000&to=20010' })).status).toBe(403)
    expect((await post(invite, { staff: 'lena' }, { as: cleaner })).status).toBe(403)
    for (const s of [step('cancel', { booking: b.id }), step('pay', { booking: b.id, cents: 100, how: 'cash' }), step('setHotel', { name: 'Mine now' }), step('setStaff', { staff: 'amira', role: 'manager' })]) expect((await body<Answer>(await post(act, order([s]), { as: cleaner }))).ok, s.job).toBe(false)
    const desk = cookieOf(await post(demoAs, { role: 'desk' }, { as: cleaner }))
    expect((await body<Answer>(await post(act, order([step('setStaff', { staff: 'marco', role: 'manager' })]), { as: desk }))).ok).toBe(false)
    expect(await body(await post(password, { old: 'x', next: PASS }, { as: desk }))).toEqual({ ok: false, error: 'The demo hotel has no passwords.' })
    expect((await post(signOut, {}, { as: desk })).headers.get('set-cookie')).toMatch(/^demo=; .*Max-Age=0/)
    expect(await whoHas(desk)).toBeNull()
  })
  it('starts again, also when it was left alone for a night', async () => {
    const as = await open()
    const { hotelId } = (await whoHas(as))!
    const made = async () => (await query<{ version: number; madeAt: number }>('select version, made_at as "madeAt" from hotels where id = $1', [hotelId])).rows[0]!
    const first = await made()
    await post(demo, {}, { as })
    expect(await made()).toEqual(first)
    // Somebody saved something half an hour ago, so it is not taken away from them.
    await query('update hotels set made_at = made_at - 11 * 3600000, saved_at = saved_at - 1800000 where id = $1', [hotelId])
    await post(demo, {}, { as })
    expect((await made()).version).toBe(first.version)
    await query('update hotels set saved_at = saved_at - 1800000 where id = $1', [hotelId])
    await post(demo, {}, { as })
    expect((await made()).version).toBe(first.version + 1)
    expect((await post(again, {}, { as })).status).toBe(200)
    expect((await made()).version).toBe(first.version + 2)
    expect(inspect((await readHotel(hotelId))!, Date.now())).toBe('')
    const { entries } = await body<{ entries: Entry[] }>(await get(log, { as }))
    expect(new Set(entries.map(e => e.id.slice(0, 5)))).toEqual(new Set(['past-']))
    for (let i = 0; i < 4; i++) await post(again, {}, { as })
    expect((await post(again, {}, { as })).status).toBe(200)
    expect((await post(again, {}, { as })).status).toBe(429)
  })
  it('is not opened without end from one place', async () => {
    const headers = { 'x-forwarded-for': '6.6.6.6, 9.9.9.9' }
    const all = await Promise.all(Array.from({ length: 24 }, () => post(demo, {}, { headers })))
    const answers = await Promise.all(all.map(r => body<{ ok: boolean }>(r)))
    expect(answers.filter(a => a.ok)).toHaveLength(20)
    expect((await body(await post(demo, {}, { headers: { 'x-forwarded-for': '9.9.9.9, 8.8.8.8' } }))).ok).toBe(true)
  })
})

describe('a new hotel', () => {
  it('is made, signs its manager in, and lets colleagues join', async () => {
    const mine = setup()
    const r = await post(fresh, { setup: mine, password: PASS })
    expect(await body(r.clone())).toEqual({ ok: true, code: expect.stringMatching(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/) as string })
    const as = cookieOf(r)
    const me = (await whoHas(as))!
    expect(me).toMatchObject({ name: 'Odile Roy', role: 'manager', demo: false, email: mine.email })
    const s = await body<Start>(await get(hotel, { as }))
    const h = HotelState.from(unpack(s.data), s.version)
    expect(h.all('rooms')).toHaveLength(mine.rooms.length)
    expect(inspect(h, Date.now())).toBe('')
    expect((await post(again, {}, { as })).status).toBe(401)

    // A colleague.
    const add = await body<Answer>(await post(act, order([step('addStaff', { name: 'Paul', role: 'desk' })], { expect: ['Add Paul as front desk'] }), { as }))
    expect(add, JSON.stringify(add)).toMatchObject({ ok: true })
    const paul = (await readHotel(me.hotelId))!.all('staff').find(p => p.name === 'Paul')!.id
    const { path } = await body<{ path: string }>(await post(invite, { staff: paul }, { as }))
    const token = path.replace('/join/', '')
    const address = mail()
    expect(await body(await get(team, { as }))).toEqual({ can: [me.id], invited: [paul], code: [me.id] })
    expect(await body(await post(join, { token, email: 'paul', password: PASS }))).toMatchObject({ ok: false, field: 'email' })
    expect(await body(await post(join, { token, email: address, password: 'short' }))).toMatchObject({ ok: false, field: 'password' })
    expect(await body(await post(join, { token, email: mine.email, password: PASS }))).toMatchObject({ ok: false, error: 'Somebody already signs in with that email address.' })
    const joined = cookieOf(await post(join, { token, email: address.toUpperCase(), password: PASS }))
    expect(await whoHas(joined)).toMatchObject({ name: 'Paul', role: 'desk', hotelId: me.hotelId })
    expect(await body(await get(team, { as }))).toEqual({ can: expect.arrayContaining([me.id, paul]) as string[], invited: [], code: [me.id] })
    expect((await get(team, { as: joined })).status).toBe(403)
    // The manager sees the address he chose, and who wrote it down.
    expect((await readHotel(me.hotelId))!.get('staff', paul)!.email.toLowerCase()).toBe(address)
    expect((await body<{ entries: Entry[] }>(await get(log, { as }))).entries[0]).toMatchObject({ by: 'Paul', lines: ['Changed Paul: new email address', 'Paul chose a password and can sign in'] })
    expect(await body(await post(join, { token, email: address, password: PASS }))).toMatchObject({ ok: false, error: 'This link was already used or is too old. Ask for a new one.' })
    expect(await body(await post(invite, { staff: 'nobody' }, { as }))).toEqual({ ok: false, error: 'I cannot find that person.' })

    // Signing in and changing the password.
    const wrong = { ok: false, error: 'That email address and password do not belong together.' }
    expect(await body(await post(signIn, { email: address, password: 'wrong' }))).toEqual(wrong)
    expect(await body(await post(signIn, { email: 'nobody@example.com', password: PASS }))).toEqual(wrong)
    const phone = cookieOf(await post(signIn, { email: ` ${address.toUpperCase()} `, password: PASS }))
    expect(await whoHas(phone)).toMatchObject({ name: 'Paul' })
    expect(await body(await post(password, { old: 'wrong', next: `${PASS} new` }, { as: phone }))).toMatchObject({ ok: false, field: 'old' })
    expect(await body(await post(password, { old: PASS, next: 'short' }, { as: phone }))).toMatchObject({ ok: false, field: 'next' })
    const now = cookieOf(await post(password, { old: PASS, next: `${PASS} new` }, { as: phone }))
    expect([await whoHas(phone), await whoHas(joined), (await whoHas(now))?.name]).toEqual([null, null, 'Paul'])
    expect((await body(await post(signIn, { email: address, password: PASS }))).ok).toBe(false)
    expect((await body(await post(signIn, { email: address, password: `${PASS} new` }))).ok).toBe(true)
  })
  it('says which answer is wrong', async () => {
    const f = async (s: Partial<Setup>, p = PASS) => body(await post(fresh, { setup: setup(s), password: p }))
    expect(await f({ email: '' })).toEqual({ ok: false, field: 'email', error: 'Enter your email address.' })
    expect(await f({ email: 'a@b' })).toMatchObject({ field: 'email' })
    expect(await f({}, '1234')).toMatchObject({ field: 'password' })
    expect(await f({ name: 'Hôtel du Grand Lac' }, 'hotelDuGrandLac2026')).toMatchObject({ field: 'password', error: 'That password is too easy to guess.' })
    expect(await f({ name: '  ' })).toMatchObject({ ok: false, field: 'name' })
    expect(await f({ owner: '' })).toEqual({ ok: false, field: 'owner', error: 'Your name is missing.' })
    expect(await f({ currency: 'XXX' })).toMatchObject({ ok: false, field: 'currency' })
    expect(await f({ timezone: 'Mars/Base' })).toMatchObject({ ok: false, field: 'timezone' })
    const one = setup()
    expect(await f({ rooms: [...one.rooms, one.rooms[0]!] })).toMatchObject({ ok: false, field: 'rooms' })
    expect(await f({ rooms: [] })).toMatchObject({ ok: false, field: 'rooms' })
    expect(await f({ types: [] })).toMatchObject({ ok: false, field: 'types' })
    expect(await f({ types: [...one.types, { ...one.types[0]!, name: '' }] })).toMatchObject({ ok: false, field: 'types', at: one.types.length })
    expect(await f({ types: [...one.types, { ...one.types[0]!, name: 'Loft', price: NaN }] })).toEqual({ ok: false, field: 'types', at: one.types.length, error: 'Something is missing here.' })
    expect(await f({ checkInFrom: 1440 })).toMatchObject({ ok: false, field: 'checkInFrom' })
    expect(await f({ name: 'x'.repeat(30_000) })).toMatchObject({ ok: false, field: 'name' })
    expect(await f({}, 'x'.repeat(401))).toEqual({ ok: false, field: 'password', error: 'Use at most 200 characters.' })
    for (const broken of [{}, { password: PASS }, { setup: 'x', password: PASS }]) expect((await post(fresh, broken)).status).toBe(400)
    for (const building of [{}, [], { floors: 1e9, wings: [] }, { floors: 2, wings: [{}] }, { floors: 2, wings: Array(900).fill(one.building.wings[0]) }]) expect(await body(await post(fresh, { setup: { ...one, building }, password: PASS })), JSON.stringify(building).slice(0, 60)).toMatchObject({ ok: false, field: 'building' })
  })
  it('gives an address to one person only, also when two take it in the same moment', async () => {
    const email = mail()
    const all = await Promise.all([1, 2, 3].map(async () => body(await post(fresh, { setup: setup({ email }), password: PASS }))))
    expect(all.filter(a => a.ok)).toHaveLength(1)
    expect(all.filter(a => !a.ok)).toEqual(Array(2).fill({ ok: false, field: 'email', error: 'Somebody already signs in with that email address.' }))
  })
  it('stops somebody who guesses passwords', async () => {
    const mine = setup()
    await post(fresh, { setup: mine, password: PASS })
    for (let i = 0; i < 8; i++) expect((await body(await post(signIn, { email: mine.email, password: `guess ${i}` }))).error).toBe('That email address and password do not belong together.')
    expect(await body(await post(signIn, { email: mine.email, password: PASS }))).toEqual({ ok: false, error: 'That was tried too often. Please wait 15 minutes.' })
  })
})

describe('numbers from long ago', () => {
  it('are the same from the database as from memory', async () => {
    const as = await open()
    const { hotelId, ...me } = (await whoHas(as))!
    const h = (await readHotel(hotelId))!
    const l = Look.at(h, Date.now())
    // Somebody who left early and paid for all nights, a refund today for an old stay, and a closed room.
    const early = l.staying().find(b => b.to > l.today + 1)
    const steps = [step('block', { room: l.freeRooms('king', l.today + 3, l.today + 5)[0]!.id, from: l.today + 3, to: l.today + 5, why: 'Paint' }), ...(early ? [step('changeDates', { booking: early.id, to: l.today + 1 })] : [])]
    const o = await actAs(hotelId, { ...me }, { seed: 'aaaaaaaaaaaa', expect: [], via: 'hand', steps })
    if (!o.ok && o.ask) await actAs(hotelId, { ...me }, { seed: 'aaaaaaaaaaab', expect: o.ask, via: 'hand', steps })
    const after = (await readHotel(hotelId))!
    const L = Look.at(after, Date.now())
    const MS = 86_400_000
    for (const [from, to] of [[l.today - 28, l.today], [l.today - 7, l.today + 7], [l.today, l.today + 1], [l.today - 1, l.today], [l.today + 2, l.today + 30]] as const) {
      const then = (await snapshot(sql => loadPeriod(sql, hotelId, from, to, [(from - 2) * MS - after.hotel.clockShift, (to + 2) * MS - after.hotel.clockShift])))!
      expect(report(Look.at(then, L.now), from, to)).toEqual(report(L, from, to))
      const r = await body<Report>(await get(reports, { as, path: `/api/report?from=${from}&to=${to}` }))
      expect(r).toEqual(JSON.parse(JSON.stringify(report(L, from, to))))
    }
    for (const q of ['', '?from=1', '?from=a&to=b', '?from=5&to=5', '?from=1&to=900', '?from=-5&to=5', '?from=1.5&to=3']) expect((await get(reports, { as, path: `/api/report${q}` })).status, q).toBe(400)
    expect((await get(reports, { as, path: '/api/report?from=100&to=130' })).status).toBe(200)
  })
})

describe('the record', () => {
  it('comes in pages, newest first', async () => {
    const as = await open()
    const { hotelId, ...me } = (await whoHas(as))!
    const b = (await readHotel(hotelId))!.all('bookings').find(x => x.status === 'in')!
    const name = Look.at((await readHotel(hotelId))!, Date.now()).name(b)
    for (let i = 0; i < 70; i++) await actAs(hotelId, { ...me }, { seed: `seed${String(i).padStart(8, '0')}`, expect: [`Add a note to ${name}: "${i}"`], via: i % 7 ? 'hand' : 'ai', yes: true, steps: [step('note', { booking: b.id, text: String(i) })] })
    const page = async (q: string) => (await body<{ entries: Entry[] }>(await get(log, { as, path: `/api/log${q}` }))).entries
    const one = await page('')
    const two = await page(`?before=${one.at(-1)!.version}&id=${one.at(-1)!.id}`)
    expect([one.length, two.length, new Set([...one, ...two].map(e => e.id)).size]).toEqual([60, 60, 120])
    expect(one[0]!.id).toBe('seed00000069')
    // What was done before the demo opened follows, newest first, although all of it has the same version.
    expect(two.map(e => e.id).slice(8, 12)).toEqual(['seed00000001', 'seed00000000', 'past-000', 'past-001'])
    expect([...two].sort((a, b) => b.at - a.at)).toEqual(two)
    // By somebody, of one kind, before a moment, and all of it together.
    const all = [...one, ...two]
    for (let more = two; more.length; all.push(...more)) more = await page(`?before=${all.at(-1)!.version}&id=${all.at(-1)!.id}`)
    const is = async (q: string, keep: (e: Entry) => boolean) => {
      const some = await page(q)
      expect(some.map(e => e.id), q).toEqual(all.filter(keep).map(e => e.id).slice(0, 60))
      expect(some.length, q).toBeGreaterThan(0)
    }
    await is('?who=ai', e => e.via === 'ai')
    await is('?who=joel', e => e.by === 'Joel')
    await is('?what=Money', e => e.jobs.some(j => ['charge', 'pay'].includes(j)))
    await is('?what=Hotel', e => e.jobs.includes('newDay'))
    await is(`?until=${two[30]!.at}`, e => e.at < two[30]!.at)
    await is(`?who=marco&what=Guests&until=${two[12]!.at}`, e => e.by === 'Marco Diaz' && e.at < two[12]!.at && e.jobs.some(j => jobsIn('Guests').includes(j)))
    await is(`?room=${two[11]!.about!.at(-1)!}`, e => e.about!.includes(two[11]!.about!.at(-1)!))
    // Whatever the page of the record asks for is what its own browser would pick from the whole list.
    const h = (await readHotel(hotelId))!
    const l = Look.at(h, Date.now())
    const { roomId } = h.by('stays', 'booking', b.id)[0]!
    const mark = { version: two[9]!.version, id: two[9]!.id }
    for (const who of [null, 'ai', 'lena', 'amira'])
      for (const what of [null, ...GROUPS])
        for (const room of [null, roomId])
          for (const day of [null, l.today - 1]) {
            const f = { who, what, room, day }
            for (const from of [null, mark]) expect((await page(pathOf(h.hotel, f, from).slice('/api/log'.length))).map(e => e.id), JSON.stringify(f)).toEqual(all.slice(from ? all.findIndex(e => e.id === from.id) + 1 : 0).filter(belongs(h.hotel, f)).map(e => e.id).slice(0, 60))
          }
    expect(await page('?what=Nonsense')).toEqual([])
    expect(await page('?who=nobody')).toEqual([])
    expect(await page('?before=nonsense')).toHaveLength(60)
    expect(await page('?before=1&id=past-999')).toEqual([])
  })
})
