// Several browsers work in one hotel at the same time, over a bad network. In the end all of them must show exactly what the database says.
import { describe, expect, it } from 'vitest'
import { step, type Step } from '@/core/jobs'
import { searchText } from '@/core/find'
import { Look } from '@/core/look'
import { HotelState } from '@/core/state'
import type { Role } from '@/core/types'
import { dataFor } from '@/core/view'
import { query, snapshot } from '@/server/db'
import { openDemo } from '@/server/demo'
import { readHotel } from '@/server/hotel'
import { loadHotel } from '@/server/rows'
import { differ, inspect } from '../core/kit'
import { anyStep, dice } from '../core/play'
import { browserFor, demoFor, knock, longAgo, openSession, pause, Radio, until } from './browsers'
import { ownDatabase, whoHas } from './database'

ownDatabase()
describe('one browser', () => {
  it('shows a click before the server has heard of it, and the same afterwards', async () => {
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    const { store, close } = await browserFor(token, new Radio(hotelId, dice(1), 0), dice(1))
    const l = store.look
    const b = l.staying()[0]!
    const work = store.do([step('note', { booking: b.id, text: 'Allergic to nuts' })])
    const shown = store.look.h.by('notes', 'booking', b.id).at(-1)!
    expect(shown.text).toBe('Allergic to nuts')
    expect(store.state.getState().waiting).toBe(1)
    const r = await work
    expect(r.ok && r.entries.map(e => e.lines)).toEqual([[`Added a note to ${l.name(b)}`]])
    expect(store.look.h.by('notes', 'booking', b.id).at(-1)).toMatchObject({ id: shown.id, by: 'Lena Ortiz' })
    expect(store.state.getState()).toMatchObject({ waiting: 0, stuck: false })
    expect(store.state.getState().entries[0]!.lines).toEqual([`Added a note to ${l.name(b)}`])
    // Taking it back shows at once too.
    const back = store.undo(store.state.getState().entries[0]!.id)
    expect(store.look.h.by('notes', 'booking', b.id).some(n => n.id === shown.id)).toBe(false)
    expect((await back).ok).toBe(true)
    expect(store.state.getState().entries.slice(0, 2).map(e => e.undo)).toEqual(['undo', 'undone'])
    expect(differ(store.look.h, (await readHotel(hotelId))!)).toEqual([])
    close()
  })

  it('says at once why something cannot be done, and sends nothing', async () => {
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    const { store, close } = await browserFor(token, new Radio(hotelId, dice(1), 0), dice(1))
    const b = store.look.staying()[0]!
    expect(await store.do([step('checkIn', { booking: b.id })])).toEqual({ ok: false, error: `${store.look.name(b)} is already marked "staying".` })
    expect((await readHotel(hotelId))!.version).toBe(1)
    close()
  })

  it('goes back when somebody else was faster, and asks with the new facts', async () => {
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    // This radio is silent, so the second browser does not know what the first one did.
    const silent = new Radio(hotelId, dice(1), 0)
    silent.send = () => Promise.resolve()
    const one = await browserFor(token, silent, dice(1))
    const two = await browserFor(token, silent, dice(2))
    const l = one.store.look
    const elena = l.staying().find(b => l.name(b) === 'Elena Ruiz')!
    const [a, b] = l.roomsFor(elena)
    expect((await one.store.do([step('moveGuest', { booking: elena.id, room: a!.id })])).ok).toBe(true)
    const work = two.store.do([step('moveGuest', { booking: elena.id, room: b!.id })])
    expect(two.store.look.roomOf(two.store.look.booking(elena.id)!)!.id).toBe(b!.id)
    const r = await work
    expect(r).toMatchObject({ ok: false, error: 'Something changed a moment ago.', ask: [expect.stringContaining(`Move Elena Ruiz from ${a!.number} to ${b!.number}`)] })
    // What was shown too early is gone again. After a fresh copy both agree, and a second yes does it.
    expect(two.store.look.roomOf(two.store.look.booking(elena.id)!)!.number).toBe('109')
    await two.store.refresh()
    expect(two.store.look.roomOf(two.store.look.booking(elena.id)!)!.id).toBe(a!.id)
    expect((await two.store.do([step('moveGuest', { booking: elena.id, room: b!.id })], r.ok ? {} : { expect: r.ask })).ok).toBe(true)
    one.close()
    two.close()
  })

  it('finds a stay from years ago, works on it, and still has it after a fresh copy', async () => {
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    const h = (await readHotel(hotelId))!
    const old = h.all('bookings').find(b => b.status === 'out' && Look.at(h, Date.now()).bill(b).paid > 5000)!
    const guest = h.get('guests', old.guestId)!
    await longAgo(hotelId, old.id)
    const now = { ...guest, name: 'Zoë Änderung', phone: '+49 (30) 1234-567' }
    await query('update guests set name = $3, phone = $4, search = $5 where hotel_id = $1 and id = $2', [hotelId, guest.id, now.name, now.phone, searchText(now)])
    await query('update hotels set version = version + 1 where id = $1', [hotelId])
    const { store, close } = await browserFor(token, new Radio(hotelId, dice(1), 0), dice(1))
    expect(store.look.booking(old.id)).toBeNull()
    for (const text of ['zoe', 'ZOË anderung', 'nderung zo', 'aenderung', '4930123', '030 1234567', '+49 30 1234', String(old.ref), `#${old.ref}`]) expect(await store.find(text), text).toContain(old.id)
    for (const text of ['', 'z', '%', "'; drop table bookings; --", 'nobody at all']) expect(await store.find(text), text).not.toContain(old.id)
    expect(store.look.name(store.look.booking(old.id)!)).toBe('Zoë Änderung')
    expect((await store.do([step('refund', { booking: old.id, cents: 500, why: 'a late complaint' })])).ok).toBe(true)
    await store.refresh()
    expect(store.look.bill(store.look.booking(old.id)!).rows.slice(-2).map(r => [r.line.kind, r.line.cents]).sort()).toEqual([['discount', -500], ['refund', 500]])
    expect(await store.bring('nothing')).toBe(false)
    close()
  })

  it('leaves when somebody else signs in, and when it is signed out', async () => {
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    const { store, left, close } = await browserFor(token, new Radio(hotelId, dice(1), 0), dice(1))
    const desk = await demoFor('desk', token)
    expect(desk).not.toBe(token)
    await store.refresh().catch(() => {})
    expect(left).toEqual(['signed-out'])
    close()
  })

  it('follows when the demo starts again', async () => {
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    const { store, close } = await browserFor(token, new Radio(hotelId, dice(1), 0), dice(1))
    const b = store.look.staying()[0]!
    await store.do([step('note', { booking: b.id, text: 'x' })])
    expect((await knock(token, '/api/demo/again', {})).status).toBe(200)
    await store.refresh()
    expect(store.look.h.version).toBe(3)
    expect(store.look.h.all('notes').some(n => n.text === 'x')).toBe(false)
    expect(store.state.getState().entries.every(e => e.id.startsWith('past-'))).toBe(true)
    expect(inspect(store.look.h, Date.now())).toBe('')
    expect((await store.do([step('note', { booking: b.id, text: 'y' })])).ok).toBe(true)
    close()
  })
})

describe('many browsers', () => {
  // ROUNDS=100-140 plays other rounds than the usual ones.
  const [a, b] = (process.env.ROUNDS ?? '1-4').split('-').map(Number) as [number, number]
  it.each(Array.from({ length: b - a + 1 }, (_, i) => [a + i, [0, 0.08, 0.2, 0.3][i % 4]!] as const))('agree in the end (round %i, %f of everything gets lost)', async (seed, bad) => {
    const d = dice(seed)
    const token = await openDemo()
    const { hotelId } = (await whoHas(token))!
    const radio = new Radio(hotelId, d, bad * 2)
    const roles: Role[] = ['manager', 'desk', 'desk', 'cleaner']
    // Changing who looks ends the session before, so everybody gets a session of their own.
    const all: Awaited<ReturnType<typeof browserFor>>[] = []
    for (const role of roles) {
      const own = await openSession(hotelId, role)
      all.push(await browserFor(own, radio, d, bad))
    }
    const life = setInterval(() => radio.beat(), 200)
    let done = 0
    let refused = 0
    await Promise.all(
      all.map(async ({ store }) => {
        const work: Promise<void>[] = []
        for (let i = 0; i < 25; i++) {
          const l = store.look
          const steps: Step[] = store.me.role === 'cleaner' ? [step('clean', { room: d.one(l.rooms).id, to: d.one(['dirty', 'cleaning', 'clean']) })] : [anyStep(l, d)]
          // Nobody changes the people here, because that would sign them out.
          if (['setStaff', 'dropType', 'setBuilding', 'newDay'].includes(steps[0]!.job)) continue
          const entry = d.maybe(0.15) ? store.state.getState().entries.find(e => e.undo === 'yes') : undefined
          const p = (entry && store.me.role !== 'cleaner' ? store.undo(entry.id) : store.do(steps, { yes: true })).then(r => void (r.ok ? done++ : refused++))
          work.push(p)
          // Sometimes several clicks before the first answer.
          if (d.maybe(0.6)) await p
          else await pause(d.int(0, 4))
        }
        await Promise.all(work)
      }),
    )
    // The network is good again, and the next copy that somebody asks for arrives.
    radio.good = true
    await radio.send()
    const truth = (await snapshot(async sql => loadHotel(sql, hotelId, Look.at((await readHotel(hotelId))!, Date.now()).today)))!
    await until('everybody has heard everything', () => all.every(({ store }) => store.look.h.version === truth.version && store.state.getState().waiting === 0))
    clearInterval(life)
    expect(done).toBeGreaterThan(20)
    expect(refused).toBeGreaterThan(5)
    expect(inspect(truth, Date.now())).toBe('')
    for (const { store, left } of all) {
      const mine = store.me.role === 'cleaner' ? HotelState.from(dataFor('cleaner', truth.data()), truth.version) : truth
      expect(differ(store.look.h, mine), store.me.name).toEqual([])
      expect(left).toEqual([])
    }
    for (const x of all) x.close()
  })
})
