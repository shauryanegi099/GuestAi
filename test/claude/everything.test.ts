// Whatever the program can change, Claude can plan. A person says yes to it.
import { beforeAll, describe, expect, it } from 'vitest'
import type { Reply } from '@/ai/types'
import { jobsFor, toStep, WEIGHTY } from '@/ai/claude/steps'
import { iso } from '@/core/days'
import { JOBS, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Booking } from '@/core/types'
import { AMIRA, book, demo, doOne, LENA, MARCO, must, NOW } from '../core/kit'
import { answersIn, call, deskOf, talkWith, text } from './kit'

let h: HotelState
let l: Look
beforeAll(() => {
  h = demo()
  l = Look.at(h, NOW)
})
type Raw = { job: string; args?: Record<string, unknown> }
const one = async (tool: string, input: unknown, state = h, by = LENA) => {
  const { reply, asked } = (await talkWith(deskOf(state, by), [[call(tool, input)], [text('told')]])) as { reply: Reply; asked: Parameters<typeof answersIn>[0][] }
  return { reply, back: asked[1] ? answersIn(asked[1])[0]! : null }
}
const plan = async (steps: Raw[], state = h) => {
  const x = await one('propose', { steps: steps.map(s => ({ args: {}, ...s })) }, state)
  if (x.back) throw new Error(x.back.text)
  return x.reply
}
const yes = (r: Reply, state = h, by = LENA) => must(run(state, r.steps!, { now: NOW, by, seed: 'yes', via: 'ai' }))
const many = async (parts: unknown, more: Record<string, unknown> = {}, state = h) => {
  const x = await one('for_many', { parts, ...more }, state)
  if (x.back) throw new Error(x.back.text)
  return x.reply
}
const refused = async (tool: string, input: unknown, state = h, by = LENA) => (await one(tool, input, state, by)).back?.text ?? 'it was planned'

describe('everything the program can change', () => {
  it('can be planned by a manager, except for the rules of Guest AI itself, the clock and the import', () => {
    expect((Object.keys(JOBS) as JobName[]).filter(j => !jobsFor('manager').includes(j)).sort()).toEqual(['bring', 'newDay', 'setRule'])
  })
  it('always asks first where a mistake is costly', () => {
    for (const j of ['addStaff', 'setStaff', 'setBuilding', 'forget', 'seeId'] as const) expect([JOBS[j].rule, JOBS[j].locked], j).toEqual(['ask', true])
  })
  it('stays with a manager where it did before', async () => {
    for (const job of ['addStaff', 'setStaff', 'setBuilding', 'forget', 'addRooms']) expect(() => toStep(l, 'desk', { job, args: {} }), job).toThrow('is not something you can plan here')
    expect(await refused('propose', { steps: [{ job: 'addStaff', args: { name: 'Rosa Diaz', role: 'cleaner' } }] }, h, MARCO)).toMatch(/not something you can plan here/)
    expect(await refused('for_many', { parts: [{ job: 'cancel', bookings: 'arriving', args: {} }] }, h, AMIRA)).not.toBe('it was planned')
  })
})

describe('colleagues', () => {
  it('are added, changed and leave', async () => {
    const r = await plan([{ job: 'addStaff', args: { name: 'Rosa Diaz', role: 'cleaner' } }, { job: 'setStaff', args: { staff: 'Marco Bianchi', role: 'manager' } }].map(s => (s.job === 'setStaff' ? { ...s, args: { ...s.args, staff: l.h.all('staff').find(x => x.role === 'desk')!.name } } : s)))
    const o = yes(r)
    expect(o.done.every(d => d.asks)).toBe(true)
    const is = Look.at(o.state, NOW)
    expect(is.h.all('staff').find(x => x.name === 'Rosa Diaz')).toMatchObject({ role: 'cleaner', active: true })
    const gone = is.h.all('staff').find(x => x.role === 'cleaner' && x.name !== 'Rosa Diaz' && x.active)!
    const out = yes(await plan([{ job: 'setStaff', args: { staff: gone.name, active: false } }], o.state), o.state)
    expect(out.state.get('staff', gone.id)!.active).toBe(false)
  })
})

describe('the ID and the personal details of a guest', () => {
  it('are written down, and removed for good', async () => {
    const b = l.h.all('bookings').find(x => x.status === 'booked' && !x.idSeen && x.from === l.today)!
    expect(yes(await plan([{ job: 'seeId', args: { booking: `#${b.ref}`, seen: true } }])).state.get('bookings', b.id)!.idSeen).toBe(true)
    const old = l.h.all('bookings').find(x => x.status === 'out' && l.bill(x).due === 0 && !l.h.all('bookings').some(y => y.guestId === x.guestId && (y.status === 'booked' || y.status === 'in')))!
    const r = await plan([{ job: 'forget', args: { guest: `#${old.ref}` } }]).catch(() => plan([{ job: 'forget', args: { guest: l.guest(old).name } }]))
    const o = yes(r)
    expect(o.done[0]!.final).toMatch(/cannot be brought back/)
    expect(o.state.get('guests', old.guestId)).toMatchObject({ name: 'Former guest', email: '', phone: '', forgotten: true })
  })
})

describe('rooms and the building', () => {
  const numbers = (x: Look) => x.rooms.map(r => r.number)
  /** Everybody who is there keeps room, number and type. */
  const kept = (is: Look, was = l) => {
    for (const r of was.rooms) expect(is.roomNumbered(r.number), r.number).toMatchObject({ id: r.id, typeId: r.typeId, floor: r.floor })
    for (const b of was.staying()) expect(is.roomOf(is.booking(b.id)!)?.number).toBe(was.roomOf(b)?.number)
  }
  it('grows by a floor with the numbers that were said', async () => {
    const top = l.hotel.building.floors
    const some = Array.from({ length: 12 }, (_, i) => `${top + 1}${String(i + 1).padStart(2, '0')}`)
    const o = yes(await plan([{ job: 'addRooms', args: { numbers: [`${some[0]}-${some.at(-1)}`], type: l.types[0]!.name } }]))
    const is = Look.at(o.state, NOW)
    expect(is.hotel.building.floors).toBe(top + 1)
    expect(numbers(is).filter(n => !l.roomNumbered(n)).sort()).toEqual(some)
    for (const n of some) expect(is.roomNumbered(n)).toMatchObject({ floor: top + 1, typeId: l.types[0]!.id })
    kept(is)
  })
  it('gets longer when a floor is full', async () => {
    const floor = l.rooms[0]!.number.slice(0, -2)
    const highest = Math.max(...l.rooms.filter(r => r.number.startsWith(floor) && r.number.length === l.rooms[0]!.number.length).map(r => Number(r.number)))
    const some = Array.from({ length: 6 }, (_, i) => String(highest + 1 + i))
    const is = Look.at(yes(await plan([{ job: 'addRooms', args: { numbers: some, type: l.types[1]!.name } }])).state, NOW)
    expect(numbers(is).filter(n => !l.roomNumbered(n)).sort()).toEqual(some)
    for (const n of some) expect(is.roomNumbered(n)!.floor).toBe(l.rooms[0]!.floor)
    kept(is)
  })
  it('becomes the size that was said, and an address can change with it', async () => {
    const top = l.hotel.building.floors
    const is = Look.at(yes(await plan([{ job: 'setBuilding', args: { floors: top + 1 } }, { job: 'setHotel', args: { name: 'Lakeside' } }])).state, NOW)
    expect([is.hotel.building.floors, is.hotel.name]).toEqual([top + 1, 'Lakeside'])
    expect(is.rooms.length).toBeGreaterThan(l.rooms.length)
    kept(is)
  })
  it('says what does not work', async () => {
    const add = (args: Record<string, unknown>) => refused('propose', { steps: [{ job: 'addRooms', args }] })
    expect(await add({ numbers: [l.rooms[0]!.number], type: l.types[0]!.name })).toContain('is there already')
    expect(await add({ numbers: ['901-905'] })).toContain('type is missing')
    expect(await add({ numbers: ['420-401'], type: l.types[0]!.name })).toContain('is not a stretch of room numbers')
    expect(await add({ numbers: ['9901'], type: l.types[0]!.name })).toContain('A building has 1 to 30 floors')
    expect(await refused('propose', { steps: [{ job: 'setBuilding', args: { floors: l.hotel.building.floors } }] })).toContain('That would change nothing')
    // A floor with guests in it cannot go away.
    expect(await refused('propose', { steps: [{ job: 'setBuilding', args: { floors: 1 } }] })).not.toBe('it was planned')
  })
})

describe('weighty changes', () => {
  it('stand in a short plan, so that every sentence is read', async () => {
    const b = l.staying()[0]!
    const notes = Array.from({ length: 4 }, (_, i) => ({ job: 'note', args: { booking: `#${b.ref}`, text: `Note ${i}` } }))
    const back = await refused('propose', { steps: [...notes, { job: 'setStaff', args: { staff: l.h.all('staff').find(x => x.role === 'desk')!.name, role: 'manager' } }] })
    expect(back).toContain('need a plan with at most 4 steps')
    for (const job of [...WEIGHTY, 'seeId']) expect(await refused('for_many', { parts: [{ job, bookings: 'in_house', args: {} }] }), job).toContain('cannot be done for many at once')
  })
})

describe('orders for many guests', () => {
  const refs = (s: readonly Step[]) => s.map(x => (x.args as { booking: string }).booking)
  it('moves them, each to a room that is free', async () => {
    const [low, high] = [Math.min(...l.rooms.map(r => r.floor)), Math.max(...l.rooms.map(r => r.floor))]
    const coming = { bookings: 'arriving', from: iso(l.today + 1), to: iso(l.today + 8) }
    const r = await many([{ job: 'moveGuest', ...coming, floor: high, into: { floor: low } }], { anyway: true })
    const o = yes(r)
    const is = Look.at(o.state, NOW)
    expect(r.steps!.length).toBeGreaterThan(0)
    for (const id of refs(r.steps!)) {
      const [was, now] = [l.roomOf(l.booking(id)!)!, is.roomOf(is.booking(id)!)!]
      expect([was.floor, now.floor, now.typeId]).toEqual([high, low, was.typeId])
    }
    expect(r.say).toMatch(/^It gives \d+ guests? a room\./)
  })
  it('gives everybody without a room one', async () => {
    let s = h
    for (let i = 0; i < 3; i++) s = book(s, `New Guest${i}`, l.types[0]!.id, l.today + 20, l.today + 22, { room: null }).h
    const before = Look.at(s, NOW).unplaced().length
    const r = await many([{ job: 'moveGuest', bookings: 'no_room', into: {} }], { anyway: true }, s)
    expect(before).toBeGreaterThanOrEqual(3)
    expect(Look.at(yes(r, s).state, NOW).unplaced().length).toBe(before - r.steps!.length)
    expect(r.steps!.length).toBeGreaterThanOrEqual(3)
  })
  it('settles the bills: all that is owed, and all that is owed back', async () => {
    const owing = l.staying().filter(b => l.bill(b).due > 0)
    const r = await many([{ job: 'pay', bookings: 'owing', args: { cents: 'all', how: 'card' } }])
    const is = Look.at(yes(r).state, NOW)
    for (const b of owing) expect(is.bill(is.booking(b.id)!).due).toBe(0)
    const sum = r.steps!.reduce((n, s) => n + (s.args as { cents: number }).cents, 0)
    expect(r.say).toContain(`It records ${l.money(sum)} from`)
    // Ten percent off for somebody who has paid already: the hotel owes that.
    const off = await many([{ job: 'discount', bookings: 'in_house', args: { cents: '10%', why: 'No hot water' } }], {}, is.h)
    const less = yes(off, is.h).state
    const owed = Look.at(less, NOW)
    for (const s of off.steps!) {
      const { booking, cents } = s.args as { booking: string; cents: number }
      expect(Math.abs(cents - is.bill(is.booking(booking)!).charged / 10)).toBeLessThanOrEqual(1)
    }
    const back = await many([{ job: 'refund', bookings: 'owed', args: { cents: 'all', why: 'No hot water' } }], {}, less)
    const even = Look.at(yes(back, less).state, NOW)
    expect(back.steps!.length).toBeGreaterThan(0)
    expect(owed.staying().some(b => owed.bill(b).due < 0)).toBe(true)
    expect(even.staying().filter(b => even.bill(b).due < 0)).toEqual([])
  })
  it('writes to them by name, moves their dates, and brings them back', async () => {
    const [from, to] = [iso(l.today + 1), iso(l.today + 5)]
    const coming = l.h.all('bookings').filter(b => b.status === 'booked' && b.from > l.today && b.from < l.today + 5)
    const mail = await many([{ job: 'message', bookings: 'arriving', from, to, args: { text: 'Hello {name}, we look forward to seeing you.' } }], { anyway: true })
    for (const s of mail.steps!) expect((s.args as { text: string }).text).toMatch(/^Hello (?!\{)\S.*, we look forward/)
    const some = coming.slice(0, 2)
    const later = await many([{ job: 'changeDates', these: coming.map(b => `#${b.ref}`), shift: { from: 0, to: 1 } }], { anyway: true })
    expect(later.steps!.length).toBeGreaterThan(0)
    const is = Look.at(yes(later).state, NOW)
    for (const id of refs(later.steps!)) expect([is.booking(id)!.from, is.booking(id)!.to]).toEqual([l.booking(id)!.from, l.booking(id)!.to + 1])
    const gone = yes(await many([{ job: 'cancel', these: some.map(b => `#${b.ref}`), args: { fee: '0' } }])).state
    expect(gone.get('bookings', some[0]!.id)!.status).toBe('cancelled')
    const back = await many([{ job: 'bringBack', bookings: 'cancelled', from, to }], { }, gone)
    expect(yes(back, gone).state.get('bookings', some[0]!.id)!.status).toBe('booked')
  })
  it('finds those of one source, and says which words do not fit together', async () => {
    const source = l.staying().map(b => b.source).find(Boolean)!
    const r = await many([{ job: 'note', bookings: 'in_house', source, args: { text: 'Hello' } }])
    expect(r.steps).toHaveLength(l.h.by('bookings', 'status', 'in').filter(b => b.source === source).length)
    const part = (p: Record<string, unknown>) => refused('for_many', { parts: [p] })
    expect(await part({ job: 'note', bookings: 'here', args: { text: 'x' } })).toContain('here needs from and to')
    expect(await part({ job: 'note', bookings: 'in_house', args: { text: 'x' }, into: {} })).toContain('into is only for moveGuest')
    expect(await part({ job: 'note', bookings: 'in_house', args: { text: 'x' }, shift: { to: 1 } })).toContain('shift is only for changeDates')
    expect(await part({ job: 'discount', bookings: 'in_house', args: { cents: 'all', why: 'x' } })).toContain('only be "all" for pay and refund')
    expect(await part({ job: 'pay', bookings: 'in_house', args: { cents: '10%', how: 'card' } })).toContain('only for discount and charge')
  })
})

describe('what Claude can look up', () => {
  it('sees every payment, and nobody\'s address', async () => {
    const back = (await one('payments', { from: iso(l.today - 6), to: iso(l.today + 1) })).back!
    expect(back.bad).toBe(false)
    expect(back.text).toMatch(/^.*in \d+ entries\.\n/)
    expect(back.text).toMatch(/#\d+ /)
    expect(back.text).not.toMatch(/@\w/)
    expect(await refused('payments', { from: iso(l.today - 80), to: iso(l.today) })).toContain('Use report for sums from before')
  })
  it('sees the bookings that did not happen, and the rest of a long list', async () => {
    const of = (status: Booking['status'], from: number, to: number) => l.h.all('bookings').filter(b => b.status === status && b.from < to && b.to > from)
    const [from, to] = [l.today - 5, l.today + 20]
    const list = async (more: Record<string, unknown>) => (await one('bookings', { from: iso(from), to: iso(to), ...more })).back!.text
    const lines = (s: string) => s.split('\n').filter(x => /#\d+/.test(x)).length
    expect(of('cancelled', from, to).length).toBeGreaterThan(0)
    expect(lines(await list({ status: 'cancelled' }))).toBe(Math.min(100, of('cancelled', from, to).length))
    const all = l.h.all('bookings').filter(b => b.status !== 'cancelled' && b.status !== 'noshow' && b.from < to && b.to > from).length
    const first = await list({})
    expect(lines(first)).toBe(Math.min(100, all))
    if (all > 100) expect(lines(await list({ skip: 100 }))).toBe(Math.min(100, all - 100))
  })
  it('opens the page where somebody does the rest', async () => {
    expect((await one('open_page', { page: 'settings', part: 'people', say: 'Here you make the link for Rosa.' })).reply).toMatchObject({ say: 'Here you make the link for Rosa.', show: { screen: 'settings', at: { part: 'people' } } })
    const b = l.staying()[0]!
    expect((await one('open_page', { page: 'calendar', booking: `#${b.ref}`, say: 'Here.' })).reply.show).toMatchObject({ screen: 'calendar', booking: b.id })
    expect(await refused('open_page', { page: 'today', part: 'you', say: 'x' })).toContain('Only settings has parts')
  })
})

// A rule that the manager has set is kept, whatever Claude plans.
it('a manager can still forbid it', async () => {
  const strict = must(doOne(h, 'setRule', { job: 'addStaff', rule: 'never' })).state
  expect(await refused('propose', { steps: [{ job: 'addStaff', args: { name: 'Rosa Diaz', role: 'cleaner' } }] }, strict)).toContain('Guest AI is not allowed to do that here')
})
