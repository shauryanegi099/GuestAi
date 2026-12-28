// Cleaning, closing rooms, and what the people with the carts see.
import { describe, expect, it } from 'vitest'
import { step, type ArgsOf, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { HotelState } from '@/core/state'
import { AMIRA, book, doAll, doOne, inspect, MARCO, must, NOW, refusal, tiny } from './kit'

const DAY = 86_400_000
const today = Look.at(tiny(), NOW).today
type More = Parameters<typeof doAll>[2]
const on = (n: number): More => ({ now: NOW + n * DAY })
const act = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => must(doOne(h, job, args, more))
const after = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => {
  const { state } = act(h, job, args, more)
  expect(inspect(state, more?.now ?? NOW, h)).toBe('')
  return state
}
const now = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => act(h, job, args, more).done[0]!.now
const no = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => refusal(doOne(h, job, args, more))
const look = (h: HotelState, n = 0) => Look.at(h, NOW + n * DAY)
const list = (h: HotelState, who: string, n = 0) => look(h, n).order(who).map(r => r.number).join(' ')
const dirty = (h: HotelState, ...rooms: string[]) => rooms.reduce((g, room) => after(g, 'clean', { room, to: 'dirty' }), h)
function guest(nights: number, name = 'Ann Lee', room = 'r1', h = tiny()) {
  const b = book(h, name, h.get('rooms', room)!.typeId, today, today + nights, { room })
  return { id: b.id, h: must(doAll(b.h, [step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id }), step('pay', { booking: b.id, cents: nights * h.get('types', h.get('rooms', room)!.typeId)!.price })] as Step[])).state }
}

describe('who cleans', () => {
  it('goes home sick, and the others get the rooms', () => {
    const h = after(dirty(tiny(), 'r1', 'r2', 'r3', 'r4'), 'clean', { room: 'r1', to: 'cleaning' })
    expect([list(h, 'amira'), list(h, 'joel')]).toEqual(['1 3', '2 4'])
    const o = act(h, 'shift', { staff: 'amira', here: false }, { by: MARCO })
    expect([o.done[0]!.now, o.done[0]!.past]).toEqual(['Mark Amira as not here today, and give 1 and 3 to Joel', 'Amira is not here today'])
    expect(list(o.state, 'joel')).toBe('2 4 1 3')
    // What somebody had begun begins again.
    expect(o.state.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanSince: null, cleanerId: 'joel' })
    expect(no(o.state, 'cleaner', { room: 'r1', staff: 'amira' })).toBe('Amira is not here today.')
    expect(no(o.state, 'shift', { staff: 'amira', here: false })).toBe('Amira is already marked as not here today.')
    const alone = act(o.state, 'shift', { staff: 'joel', here: false })
    expect(alone.done[0]!.unusual).toBe('Nobody else cleans today, so 4 rooms have no cleaner.')
    expect(inspect(alone.state)).toBe('')
    expect(look(alone.state).readyAt(alone.state.get('rooms', 'r1')!)).toBeNull()
    expect(list(after(alone.state, 'shift', { staff: 'joel', here: true }), 'joel')).toBe('1 2 3 4')
    // Tomorrow everybody is back without anybody doing anything.
    expect(look(alone.state, 1).cleaners.map(s => s.name)).toEqual(['Amira', 'Joel'])
  })
  it('comes back, and takes every room that can be begun sooner that way', () => {
    const alone = after(dirty(after(tiny(), 'shift', { staff: 'joel', here: false }), 'r1', 'r2', 'r3', 'r4'), 'cleanFirst', { room: 'r3' })
    expect([list(alone, 'amira'), list(alone, 'joel')]).toEqual(['3 1 2 4', ''])
    const o = act(alone, 'shift', { staff: 'joel', here: true })
    expect([o.done[0]!.now, o.done[0]!.past]).toEqual(['Mark Joel as here today, with 1 and 2 from Amira', 'Joel is here today, with 1 and 2 from Amira'])
    // What somebody has put first stays where it is.
    expect([list(o.state, 'amira'), list(o.state, 'joel')]).toEqual(['3 4', '1 2'])
    const third = act(o.state, 'addStaff', { name: 'Omar', role: 'cleaner' })
    expect(third.done[0]!.past).toBe('Added Omar as housekeeping, with 2 and 4 from Joel and Amira')
    expect(act(after(alone, 'addStaff', { name: 'Ida', role: 'manager' }), 'setStaff', { staff: 'lena', role: 'cleaner' }).done[0]!.past).toBe('Changed Lena Ortiz: housekeeping, with 1 and 2 from Amira')
    expect(act(tiny(), 'addStaff', { name: 'Omar', role: 'cleaner' }).done[0]!.past).toBe('Added Omar as housekeeping')
  })
  it('speaks only for themselves', () => {
    expect(no(tiny(), 'shift', { staff: 'joel', here: false }, { by: AMIRA })).toBe('Only the front desk can do that for somebody else.')
    expect(now(tiny(), 'shift', { staff: 'amira', here: false }, { by: AMIRA })).toBe('Mark Amira as not here today')
    expect(no(tiny(), 'shift', { staff: 'lena', here: false })).toBe('That person does not clean rooms.')
  })
  it('cleans one room at a time', () => {
    const h = after(dirty(tiny(), 'r1', 'r2', 'r3'), 'clean', { room: 'r1', to: 'cleaning' }, { by: AMIRA })
    expect(no(h, 'clean', { room: 'r3', to: 'cleaning' }, { by: AMIRA })).toBe('Amira is still cleaning 1. Finish it first.')
    expect(act(h, 'cleaner', { room: 'r1', staff: 'joel' }).done[0]!.unusual).toBe('Amira is cleaning 1 now.')
    const next = must(doAll(h, [step('clean', { room: 'r1', to: 'clean' }), step('clean', { room: 'r3', to: 'cleaning' })], { by: AMIRA })).state
    expect(next.get('rooms', 'r3')).toMatchObject({ clean: 'cleaning', cleanerId: 'amira' })
  })
})

describe('rooms of guests who stay', () => {
  it('are freshened up as often as the hotel wants', () => {
    const { h } = guest(6)
    const day = (every: number, n: number) => after(after(h, 'setHotel', every === 1 ? { name: 'Tiny Inn' } : { serviceEvery: every }), 'newDay', {}, on(n)).get('rooms', 'r1')!.clean
    expect([1, 2, 3].map(n => day(1, n))).toEqual(['dirty', 'dirty', 'dirty'])
    expect([1, 2, 3, 4].map(n => day(3, n))).toEqual(['clean', 'clean', 'dirty', 'clean'])
    expect([1, 2, 3].map(n => day(0, n))).toEqual(['clean', 'clean', 'clean'])
    const l = look(after(h, 'newDay', {}, on(1)), 1)
    expect(l.plan('amira').map(j => [j.room.number, j.service])).toEqual([['1', true]])
    expect(no(h, 'setHotel', { serviceEvery: 15 })).toBe('Rooms are cleaned every 1 to 14 days, or only when somebody asks.')
    expect(now(h, 'setHotel', { serviceEvery: 3 })).toBe('Change cleaning during a stay to every 3 days')
    expect(now(h, 'setHotel', { serviceEvery: 0 })).toBe('Change cleaning during a stay to only when somebody asks')
  })
  it('come last, after rooms somebody waits for', () => {
    const a = guest(4)
    const b = book(a.h, 'Bo Ek', 'a', today + 1, today + 2, { room: 'r2', eta: 900 })
    // Everything lands on one list, because Joel is ill.
    const h = after(after(dirty(b.h, 'r2', 'r3'), 'shift', { staff: 'joel', here: false }, on(1)), 'newDay', {}, on(1))
    expect(look(h, 1).plan('amira').map(j => [j.room.number, j.service])).toEqual([['2', false], ['3', false], ['1', true]])
  })
  it('are left alone while the sign is on the door, but not for ever', () => {
    const { h } = guest(6)
    const quiet = after(h, 'dnd', { room: 'r1', on: true })
    const next = after(quiet, 'newDay', {}, on(1))
    expect(next.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanerId: null, dnd: true })
    expect(look(next, 1).quiet().map(r => r.number)).toEqual([])
    expect(look(after(next, 'newDay', {}, on(2)), 2).quiet().map(r => r.number)).toEqual(['1'])
    expect(no(next, 'cleaner', { room: 'r1', staff: 'joel' }, on(1))).toBe('1 does not want to be disturbed.')
    // The sign is off, so the room is back on a list the same day.
    expect(after(next, 'dnd', { room: 'r1', on: false }, on(1)).get('rooms', 'r1')!.cleanerId).toBeTruthy()
  })
  it('are left alone again when somebody who should leave stays', () => {
    const { h, id } = guest(1)
    const sign = after(after(h, 'newDay', {}, on(1)), 'dnd', { room: 'r1', on: true }, on(1))
    // It is on a list for when they have left, so nobody is disturbed.
    expect(sign.get('rooms', 'r1')!.cleanerId).toBeTruthy()
    expect(no(sign, 'clean', { room: 'r1', to: 'cleaning' }, on(1))).toMatch(/^(Ann Lee is still in 1|1 does not want to be disturbed)\.$/)
    expect(after(sign, 'changeDates', { booking: id, to: today + 2 }, on(1)).get('rooms', 'r1')).toMatchObject({ cleanerId: null, dnd: true })
  })
  it('are free again when the guest leaves, sign or no sign', () => {
    const { h, id } = guest(1)
    const g = after(after(h, 'dnd', { room: 'r1', on: true }), 'checkOut', { booking: id }, on(1))
    expect(g.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', dnd: false, dndSince: null })
    expect(g.get('rooms', 'r1')!.cleanerId).toBeTruthy()
  })
})

describe('an agreed time to leave', () => {
  it('counts for the plan, and nobody promises a room before', () => {
    const { h, id } = guest(1)
    expect(now(h, 'editBooking', { booking: id, leaveBy: 840 })).toBe("Change Ann Lee's booking: leaving by 2:00 pm")
    const late = after(after(h, 'editBooking', { booking: id, leaveBy: 840 }), 'newDay', {}, on(1))
    const room = (g: HotelState) => g.get('rooms', 'r1')!
    // Half an hour of cleaning after two o'clock.
    expect(look(late, 1).readyAt(room(late))).toBe(870)
    expect(look(late, 1).readyAt(room(late))! > look(after(h, 'newDay', {}, on(1)), 1).readyAt(room(h))!).toBe(true)
    // At three they are still there, so no time can be promised.
    expect(Look.at(late, NOW + DAY + 4 * 3_600_000).readyAt(room(late))).toBeNull()
    expect(after(late, 'editBooking', { booking: id, leaveBy: 720 }, on(1)).get('bookings', id)!.leaveBy).toBeNull()
  })
})

describe('closed rooms', () => {
  const closed = after(tiny(), 'block', { room: 'r1', from: today, to: today + 3, why: 'New bath.' })
  it('open earlier or later', () => {
    expect(now(tiny(), 'block', { room: 'r1', from: today, to: today + 3, why: 'New bath.' })).toBe('Close 1 until Sun 27 Dec: New bath')
    expect(act(closed, 'openOn', { room: 'r1', to: today + 5 }).done[0]!.past).toBe('Kept 1 closed until Tue 29 Dec instead of Sun 27 Dec')
    expect(act(closed, 'openOn', { room: 'r1', to: today + 1 }).done[0]!.past).toBe('1 opens on Fri 25 Dec already, instead of Sun 27 Dec')
    expect(no(closed, 'openOn', { room: 'r1', to: today + 3 })).toBe('1 already opens on Sun 27 Dec.')
    expect(no(closed, 'openOn', { room: 'r1', to: today })).toBe('The room has to open after it closes.')
    expect(no(closed, 'openOn', { room: 'r2', to: today + 3 })).toBe('2 is not closed.')
    expect(no(book(closed, 'Ann Lee', 'a', today + 3, today + 5, { room: 'r1' }).h, 'openOn', { room: 'r1', to: today + 4 })).toBe('Ann Lee has 1 from Sun 27 Dec. Move them first.')
  })
  it('need cleaning when they open, by hand or because the day has come', () => {
    const open = act(closed, 'unblock', { room: 'r1' })
    expect(open.done[0]!.now).toBe('Open 1 again and have it cleaned')
    expect(open.state.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanerId: 'amira' })
    expect(act(closed, 'unblock', { room: 'r1', clean: true }).state.get('rooms', 'r1')).toMatchObject({ clean: 'clean', cleanerId: null })
    const day = after(closed, 'newDay', {}, on(3))
    expect([look(day, 3).stateOf(day.get('rooms', 'r1')!), day.get('rooms', 'r1')!.clean]).toEqual(['service', 'dirty'])
    expect(day.get('rooms', 'r1')!.cleanerId).toBeTruthy()
    // Closed for later and never closed at all: nothing to clean.
    const soon = after(tiny(), 'block', { room: 'r1', from: today + 2, to: today + 3, why: 'x' })
    expect(act(soon, 'unblock', { room: 'r1' }).done[0]!.now).toBe('Keep 1 open after all')
    expect(after(soon, 'unblock', { room: 'r1' }).get('rooms', 'r1')!.clean).toBe('clean')
  })
  it('are on nobody’s list, also when a guest leaves just now', () => {
    const g = after(dirty(tiny(), 'r1'), 'block', { room: 'r1', from: today, to: today + 2, why: 'Leak' })
    expect(g.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanerId: null })
    expect(no(g, 'cleaner', { room: 'r1', staff: 'joel' })).toBe('1 is closed. Open it first.')
    const { h, id } = guest(1)
    const planned = after(h, 'block', { room: 'r1', from: today + 1, to: today + 2, why: 'Leak' }, on(1))
    // Somebody lives there until they have left.
    expect(look(planned, 1).stateOf(planned.get('rooms', 'r1')!)).toBe('occupied')
    expect(no(planned, 'cleaner', { room: 'r1', staff: 'joel' }, on(1))).toBe('1 closes today. Open it first.')
    const out = after(planned, 'checkOut', { booking: id }, on(1))
    expect([look(out, 1).stateOf(out.get('rooms', 'r1')!), out.get('rooms', 'r1')!.cleanerId]).toEqual(['closed', null])
  })
})

describe('a second look', () => {
  it('is needed before a guest gets the room, if the hotel wants it', () => {
    const h = after(tiny(), 'setHotel', { secondLook: true })
    expect(now(tiny(), 'setHotel', { secondLook: true })).toBe('Change the second look at clean rooms to on')
    const b = book(h, 'Ann Lee', 'a', today, today + 1, { room: 'r1' })
    const seen = after(b.h, 'seeId', { booking: b.id, seen: true })
    expect(no(seen, 'checkIn', { booking: b.id })).toBe('Somebody has to check 1 first.')
    expect(look(seen).isReady(seen.get('rooms', 'r1')!)).toBe(false)
    expect(after(after(seen, 'clean', { room: 'r1', to: 'checked' }), 'checkIn', { booking: b.id }).get('bookings', b.id)!.status).toBe('in')
  })
})

describe('reports from the floor', () => {
  it('tell the front desk, once', () => {
    const o = act(tiny(), 'notice', { room: 'r2', kind: 'broken', text: 'The tap drips.' }, { by: AMIRA })
    expect(o.done[0]).toMatchObject({ now: 'Tell the front desk about 2: The tap drips', past: 'Told the front desk about 2: The tap drips' })
    expect(look(o.state).notices().map(n => [n.kind, n.text, n.by, n.done])).toEqual([['broken', 'The tap drips', 'Amira', false]])
    expect(no(o.state, 'notice', { room: 'r2', kind: 'broken', text: 'the tap  drips' }, { by: AMIRA })).toBe('The front desk knows about that already.')
    expect(now(o.state, 'notice', { room: 'r1', kind: 'inside' }, { by: AMIRA })).toBe('Tell the front desk about 1: somebody is still inside')
    expect(now(o.state, 'notice', { room: 'r1', kind: 'empty' }, { by: AMIRA })).toBe('Tell the front desk about 1: it looks empty')
    expect(no(o.state, 'notice', { room: 'r1', kind: 'broken' }, { by: AMIRA })).toBe('Write down what is broken.')
    expect(no(o.state, 'notice', { room: 'r1', kind: 'other', text: ' ?' }, { by: AMIRA })).toBe('Write down what you saw.')
    // Nothing about the room itself changes.
    expect(o.state.get('rooms', 'r2')).toEqual(tiny().get('rooms', 'r2'))
    const id = o.done[0]!.made!
    expect(no(o.state, 'noticeDone', { notice: id, done: true }, { by: AMIRA })).toBe('Only the front desk can do that.')
    const done = act(o.state, 'noticeDone', { notice: id, done: true }, { by: MARCO })
    expect(done.done[0]!.past).toBe('Marked the report about 2 as done: The tap drips')
    expect(look(done.state).notices()).toEqual([])
    expect(no(done.state, 'noticeDone', { notice: id, done: true })).toBe('That report is already done.')
  })
})

describe('another clock', () => {
  it('says what it does to today', () => {
    const { h } = guest(1)
    expect(act(h, 'setHotel', { timezone: 'Pacific/Auckland' }).done[0]).toMatchObject({ now: 'Change the time zone to Auckland', unusual: 'The hotel day would be Fri 25 Dec instead of Thu 24 Dec: 1 guest is due out.' })
    expect(act(h, 'setHotel', { timezone: 'America/Chicago' }).done[0]!.unusual).toBe('')
    expect(no(h, 'setHotel', { timezone: 'Mars/Base' })).toMatch(/^[A-Z].*\.$/)
  })
})
