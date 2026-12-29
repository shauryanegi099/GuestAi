// Random things happen to a hotel. Whatever is allowed must leave it correct, and undo must bring it back.
import { expect } from 'vitest'
import { buildingFrom, FORMS, placesOf } from '@/core/building'
import { JOBS, step, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { ruleOf, run, undo, type Past } from '@/core/run'
import type { HotelState } from '@/core/state'
import { waysFor } from '@/core/ways'
import { inspect, LENA, NOW, past, text } from './kit'

export function dice(seed: number) {
  let s = seed
  const next = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (a: number, b: number) => a + Math.floor(next() * (b - a + 1))
  return { next, int, one: <T>(l: readonly T[]) => l[int(0, l.length - 1)]!, maybe: (p: number) => next() < p }
}
export type Dice = ReturnType<typeof dice>
const NAMES = ['Ann Lee', 'Bo Ek', 'Élodie Brun', "Sean O'Hara", '李小龍', 'Ann  Lee ', 'X Æ', 'Maria del Carmen Garcia']

/** A step that makes sense often enough, and is nonsense often enough. */
export function anyStep(l: Look, d: Dice): Step {
  const all: { id: string }[] = l.h.all('bookings').filter(b => b.status === 'in' || b.status === 'booked' || d.maybe(0.05))
  const near = all.filter(b => l.booking(b.id)!.from <= l.today + 3)
  const any = (rows: readonly { id: string }[]) => (rows.length ? d.one(rows).id : 'nothing')
  const booking = () => (d.maybe(0.02) ? 'nothing' : any(d.maybe(0.8) && near.length ? near : all))
  const room = () => (d.maybe(0.02) ? 'nothing' : d.one(l.h.all('rooms')).id)
  const type = () => (d.maybe(0.02) ? 'nothing' : any(l.types))
  const day = () => l.today + d.int(-2, 24)
  const cents = () => d.one([1, 500, 1800, 9800, 11200, 25000, 100000])
  const inside = () => any(l.h.by('bookings', 'status', 'in'))
  const b = l.booking(booking())
  const job = d.maybe(0.06) ? 'swapRooms' : d.one(Object.keys(JOBS) as JobName[])
  switch (job) {
    case 'checkIn': return step(job, { booking: booking() })
    case 'notHere': return step(job, { booking: d.maybe(0.7) ? inside() : booking() })
    case 'checkOut': return step(job, { booking: booking(), ...(d.maybe(0.4) && { unused: 'off' }), ...(d.maybe(0.3) && { owes: d.one(['Pays by bank transfer', '.', 'The company pays']) }) })
    case 'cancel': case 'noShow': return step(job, { booking: booking(), ...(d.maybe(0.5) && { fee: d.one([0, 50_00, 98_00, 200_00]) }) })
    case 'bringBack': {
      const over = l.h.all('bookings').filter(x => x.status !== 'booked' && x.status !== 'in' && x.to >= l.today - 1)
      return step(job, { booking: d.maybe(0.9) ? any(over) : booking(), ...(d.maybe(0.3) && { room: d.one([null, room()]) }), ...(d.maybe(0.2) && { from: day() }) })
    }
    case 'waits': return step(job, { booking: d.maybe(0.7) ? any(l.arriving()) : d.maybe(0.5) ? any(l.atTheDesk()) : booking(), on: d.maybe(0.7) })
    case 'forget': {
      const of = (guest: string | null, thread: string | null) => ({ guest, thread })
      if (d.maybe(0.2)) return step(job, of(null, any(l.h.all('threads'))))
      return step(job, of(d.maybe(0.9) ? any(l.h.all('guests').filter(g => !JOBS.forget.check(l, of(g.id, null)))) : any(l.h.all('guests')), null))
    }
    case 'moveGuest': return step(job, { booking: booking(), room: room(), ...(d.maybe(0.3) && { price: 'new' }) })
    case 'swapRooms': {
      const placed = l.h.by('bookings', 'status', 'booked').filter(x => l.roomOf(x))
      const a = placed.length ? d.one(placed).id : booking()
      const fits = placed.filter(x => !JOBS.swapRooms.check(l, { a, b: x.id }))
      return step(job, { a, b: fits.length && d.maybe(0.7) ? d.one(fits).id : booking() })
    }
    case 'newBooking': {
      const from = d.maybe(0.5) ? l.today : day()
      const to = from + d.int(d.maybe(0.05) ? -1 : 1, 6)
      const t = type()
      const pick = l.h.get('types', t) && to > from ? l.pickRoom(t, from, to)?.id : undefined
      const old = d.maybe(0.2) && l.h.all('guests').length ? d.one(l.h.all('guests')) : null
      return step(job, { name: old && d.maybe(0.9) ? d.one(['', old.name]) : d.one(NAMES), type: t, from, to, people: d.int(1, 4), room: d.maybe(0.6) ? (pick ?? null) : d.maybe(0.2) ? room() : null, guest: old?.id ?? null, note: d.maybe(0.2) ? 'Likes tea' : '', email: d.maybe(0.5) ? 'a@b.co' : '', phone: d.maybe(0.2) ? '555 0101 22' : '', thread: d.maybe(0.15) ? any(l.h.all('threads')) : null })
    }
    case 'changeDates': return step(job, { booking: b?.id ?? 'nothing', ...(d.maybe(0.5) && { from: (b?.from ?? l.today) + d.int(-2, 3) }), to: (b?.to ?? l.today) + d.int(-3, 4), ...(d.maybe(0.25) && { room: room() }), ...(d.maybe(0.3) && { unused: 'keep' }) })
    case 'seeId': return step(job, { booking: booking(), seen: d.maybe(0.85) })
    case 'note': return step(job, { booking: booking(), text: d.one(['Hello', '', 'x'.repeat(501)]) })
    case 'editBooking': return step(job, { booking: booking(), people: d.int(0, 5), eta: d.one([null, 900, 1200]), ...(d.maybe(0.4) && { leaveBy: d.one([null, 720, 840, 960]) }) })
    case 'editGuest': return step(job, { guest: any(l.h.all('guests')), name: d.one(NAMES), email: d.one(['', 'a@b.co', 'bad']) })
    case 'charge': return step(job, { booking: booking(), text: 'Minibar', cents: cents(), taxed: d.maybe(0.3) })
    case 'sell': return step(job, { booking: booking(), extra: any(l.hotel.extras), count: d.one([1, 1, 2, 6, 0]) })
    case 'exempt': return step(job, { booking: booking(), why: d.one([null, 'Certificate 4', 'A school', '.']) })
    case 'setTax': return step(job, { tax: d.maybe(0.4) ? any(l.hotel.taxes) : null, name: d.one(['Sales tax', 'City tax', 'Resort fee', 'VAT']), per: d.one(['percent', 'percent', 'night', 'person', 'stay']), amount: d.one([6000, 8875, 200, 1500, 150_000]), included: d.maybe(0.3), fee: d.maybe(0.3), rooms: d.maybe(0.9), extras: d.maybe(0.5), most: d.one([null, null, 2]), from: l.today + d.int(-1, 3) })
    case 'endTax': return step(job, { tax: any(l.hotel.taxes), until: l.today + d.int(-1, 3) })
    case 'setExtra': return step(job, { extra: d.maybe(0.4) ? any(l.hotel.extras) : null, name: d.one(['Breakfast', 'Parking', 'Dog', '']), price: cents(), per: d.one(['once', 'night', 'person', 'both']), taxed: d.maybe(0.7), online: d.maybe(0.5) })
    case 'dropExtra': return step(job, { extra: any(l.hotel.extras) })
    case 'pay': return step(job, { booking: b?.id ?? 'nothing', cents: b && d.maybe(0.7) ? Math.max(1, l.bill(b).due) : cents(), how: d.one(['card', 'cash', 'bank', 'other']) })
    case 'refund': return step(job, { booking: b?.id ?? 'nothing', cents: b && d.maybe(0.5) ? Math.max(1, l.bill(b).paid) : cents(), why: 'a mistake' })
    case 'discount': return step(job, { booking: booking(), cents: cents(), why: 'the noise' })
    case 'agree': return step(job, { booking: booking(), cents: d.one([0, 5000, 9000, 25000]), ...(b && d.maybe(0.4) && { nights: [b.from, b.to - d.int(0, 1)] }) })
    case 'voidLine': return step(job, { line: d.maybe(0.5) ? any(l.h.all('lines').filter(x => !JOBS.voidLine.check(l, { line: x.id })).slice(-12)) : any(l.h.all('lines').slice(-12)) })
    case 'block': return step(job, { room: room(), from: l.today + d.int(-1, 9), to: l.today + d.int(1, 14), why: 'Paint' })
    case 'unblock': return step(job, { room: d.maybe(0.6) ? any(l.rooms.filter(r => l.closure(r.id))) : room(), ...(d.maybe(0.3) && { clean: true }) })
    case 'openOn': return step(job, { room: d.maybe(0.8) ? any(l.rooms.filter(r => l.closure(r.id))) : room(), to: l.today + d.int(0, 14) })
    case 'shift': return step(job, { staff: any(l.h.all('staff').filter(s => s.role === 'cleaner' || d.maybe(0.2))), here: d.maybe(0.6) })
    case 'notice': return step(job, { room: room(), kind: d.one(['broken', 'inside', 'empty', 'other']), text: d.one(['', 'The tap drips', '?']) })
    case 'noticeDone': return step(job, { notice: any(l.h.all('notices')), done: d.maybe(0.7) })
    case 'cleanFirst': return step(job, { room: room() })
    case 'clean': return step(job, { room: room(), to: d.one(['dirty', 'cleaning', 'clean', 'checked']) })
    case 'cleaner': return step(job, { room: room(), staff: d.one([null, ...l.h.all('staff').map(s => s.id)]) })
    case 'dnd': return step(job, { room: room(), on: d.maybe(0.6) })
    case 'message': return step(job, { ...(d.maybe(0.5) && l.h.all('threads').length ? { thread: d.one(l.h.all('threads')).id } : { booking: booking() }), text: 'Hello' })
    case 'thread': return step(job, { thread: any(l.h.all('threads')), open: d.maybe(0.5) })
    case 'setPrice': return step(job, { cells: Array.from({ length: d.int(1, 5) }, () => ({ type: type(), day: day(), cents: d.maybe(0.25) ? null : cents() })) })
    case 'minStay': return step(job, { types: [type()], days: [day(), day()], nights: d.int(0, 4) })
    case 'setHotel': return step(job, { checkInFrom: d.int(700, 1000), ...(d.maybe(0.3) && { name: d.one(NAMES) }), ...(d.maybe(0.3) && { facts: { pets: d.one(['Yes', '']) } }), ...(d.maybe(0.3) && { serviceEvery: d.int(-1, 4) }), ...(d.maybe(0.2) && { secondLook: d.maybe(0.5) }), ...(d.maybe(0.2) && { cleanFrom: d.int(400, 700), cleanUntil: d.int(600, 1200) }) })
    case 'setRule': return step(job, { job: d.one(Object.keys(JOBS)), rule: d.one(['do', 'ask', 'never']) })
    case 'addType': return step(job, { name: d.one(['Suite', 'Attic', 'King']), beds: 'One bed', sleeps: d.int(1, 6), price: cents(), cleanMinutes: 40 })
    case 'setType': return step(job, { type: type(), sleeps: d.int(1, 6), price: cents() })
    case 'dropType': return step(job, { type: d.maybe(0.6) ? any(l.types.filter(t => !l.h.by('rooms', 'type', t.id).length)) : type() })
    case 'addRooms': return step(job, { rooms: [{ number: String(d.int(1, 400)), type: type(), wing: 'main', floor: d.int(1, 3), side: d.one(['south', 'north']), slot: d.int(0, 15) }] })
    case 'setRoom': return step(job, { room: room(), type: type(), ...(d.maybe(0.3) && { number: String(d.int(1, 400)) }) })
    case 'dropRoom': return step(job, { room: room() })
    case 'setBuilding': {
      const building = d.maybe(0.2) ? l.hotel.building : buildingFrom({ form: d.one(FORMS), floors: d.int(1, 5), roomsPerFloor: d.int(1, 24), roof: d.one(['pitched', 'flat']), shared: d.maybe(0.5) ? ['reception'] : [] })
      const room = d.maybe(0.8) ? l.rooms.length + d.int(-1, 2) : 3
      return step(job, { building, rooms: placesOf(building).slice(0, Math.max(1, room)).map(({ wing, floor, side, slot }, i) => ({ number: l.rooms[i]?.number ?? String(900 + i), type: l.rooms[i]?.typeId ?? type(), wing, floor, side, slot })) })
    }
    case 'addStaff': return step(job, { name: d.one(['Mira', 'Omar', 'Amira']), role: d.one(['manager', 'desk', 'cleaner']) })
    case 'setStaff': return step(job, { staff: d.maybe(0.2) ? any(l.h.all('staff')) : any(l.h.all('staff').filter(s => !['amira', 'joel'].includes(s.id))), role: d.one(['manager', 'desk', 'cleaner']), active: d.maybe(0.7) })
    case 'newDay': return step(job, {})
    case 'bring': {
      const old = d.maybe(0.2) ? l.h.all('bookings').find(b => b.outside) : undefined
      return step(job, { from: 'Cloudbeds', settle: d.maybe(0.3), bookings: Array.from({ length: d.int(1, 3) }, (_, n) => {
        const [from, prices] = [d.maybe(0.6) ? day() : l.today - d.int(5, 90), d.int(1, 4)]
        const rooms = Array.from({ length: d.int(1, 3) }, (_, i) => {
          const r = d.maybe(0.7) ? l.h.get('rooms', room()) : undefined
          const start = from + (d.maybe(0.3) ? i * prices : 0)
          return { id: `${n}-${i}`, type: r?.typeId ?? type(), room: r?.id ?? null, from: start, to: start + prices, status: d.one(['booked', 'booked', 'in', 'out', 'out', 'cancelled', 'noshow'] as const), people: d.int(0, 5), prices: Array.from({ length: d.int(0, prices) }, () => cents()), guest: d.one(['', '', 'Bo Ek']) }
        })
        return { id: old && !n ? old.outside!.split(' ')[1]! : String(d.int(100_000, 999_999)), name: d.one([...NAMES, '', '4111 1111 1111 1111']), email: d.one(['', 'a@b.co', 'bad']), phone: d.one(['', '555 0101 22', 'ask']), source: d.one(['Booking.com', 'Direct', 'Uncle Bob']), made: Math.max(0, l.now - d.int(0, 90) * 86_400_000), ended: d.one([null, Math.max(0, l.now - d.int(0, 60) * 86_400_000)]), eta: d.one([null, 960]), rooms, total: d.one([0, 9800, 40_000]), paid: d.one([0, 9800, 50_000]), notes: d.one([[], ['Likes tea']]) }
      }) })
    }
  }
}

/** Somebody walks up to the desk: a room, the ID, the key. */
function arrival(l: Look, d: Dice): Step[] {
  const b = l.arriving().length ? d.one(l.arriving()) : null
  if (!b) return [anyStep(l, d)]
  const room = l.roomOf(b) ?? l.roomsFor(b)[0]
  if (!room) return [anyStep(l, d)]
  return [
    ...(l.roomOf(b) ? [] : [step('moveGuest', { booking: b.id, room: room.id })]),
    ...(room.clean === 'clean' || room.clean === 'checked' ? [] : [step('clean', { room: room.id, to: 'clean' })]),
    ...(b.idSeen ? [] : [step('seeId', { booking: b.id, seen: true })]),
    step('checkIn', { booking: b.id }),
  ]
}

/** Somebody pays and leaves. */
function departure(l: Look, d: Dice): Step[] {
  const guests = l.h.by('bookings', 'status', 'in')
  if (!guests.length) return [anyStep(l, d)]
  const b = d.one(guests)
  const { due } = l.bill(b)
  if (due > 0 && d.maybe(0.2)) return [step('checkOut', { booking: b.id, owes: 'The company pays' })]
  return [...(due > 0 ? [step('pay', { booking: b.id, cents: due, how: 'card' })] : []), step('checkOut', { booking: b.id })]
}

const sentence = /^[\p{Lu}\p{Lo}\d"'].*[^\s,:]$/su
export function play(start: HotelState, seed: number, turns: number, check = inspect) {
  const d = dice(seed)
  let h = start
  let now = NOW
  const done = new Map<string, number>()
  /** What was done so far, for undoing something from longer ago. */
  let record: Past[] = []
  for (let i = 0; i < turns; i++) {
    if (d.maybe(0.05)) now += d.int(1, 26) * 3_600_000
    // The clock starts the new day before anything else happens.
    if (Look.at(h, now).today > h.hotel.openDay) {
      const day = run(h, [step('newDay', {})], { now, by: LENA, seed: `d${seed}-${i}` })
      const wrong = day.ok ? check(day.state, now, h) : day.error
      if (!day.ok || wrong) throw new Error(`a new day: ${wrong}\nseed ${seed}, turn ${i}`)
      done.set('newDay', (done.get('newDay') ?? 0) + 1)
      h = day.state
    }
    const l = Look.at(h, now)
    const steps = d.maybe(0.08) ? arrival(l, d) : d.maybe(0.05) ? departure(l, d) : Array.from({ length: d.maybe(0.15) ? 2 : 1 }, () => anyStep(l, d))
    const frozen = d.maybe(0.1) ? text(h) : ''
    const ctx = { now, by: LENA, seed: `x${seed}-${i}` }
    const o = run(h, steps, ctx)
    const where = `seed ${seed}, turn ${i}, ${JSON.stringify(steps)}`
    if (frozen) expect(text(h), `${where}: trying it changed the original`).toBe(frozen)
    if (!o.ok) {
      expect(o.error, where).toMatch(/^[\p{L}\p{N}"'].{4,}[.?]$/su)
      expect(o.error, where).not.toMatch(/undefined|null|NaN|\[object|Some details/)
      if (steps.length === 1 && d.maybe(0.3)) {
        const ways = waysFor(h, steps[0]!, { now, by: LENA })
        expect(new Set(ways.map(w => w.text)).size, where).toBe(ways.length)
        for (const w of ways) {
          expect(w.text, where).toMatch(sentence)
          expect([w.text, ...w.says].join(), where).not.toMatch(/undefined|null|NaN|\[object/)
          done.set('ways', (done.get('ways') ?? 0) + 1)
        }
        if (ways.length && d.maybe(0.3)) {
          const w = d.one(ways)
          const way = run(h, w.steps, ctx)
          const wrong = way.ok ? check(way.state, now, h) : way.error
          if (wrong) throw new Error(`the way "${w.text}" does not work: ${wrong}\n${where}\n${JSON.stringify(w.steps)}`)
          if (way.ok) h = way.state
        }
      }
      // Something from a while ago is taken back.
      if (record.length && d.maybe(0.15)) {
        const e = d.one(record.slice(-12))
        const u = undo(h, e, { now, by: LENA, seed: `o${seed}-${i}` })
        if (!u.ok) {
          expect(u.error, where).toMatch(/^[\p{L}\p{N}"'].{4,}[.?]$/su)
          continue
        }
        const wrong = check(u.state, now, h)
        if (wrong) throw new Error(`after undoing ${e.jobs.join()} from ${(now - e.at) / 3_600_000} hours ago: ${wrong}\nseed ${seed}, turn ${i}\n${JSON.stringify(e.changes)}`)
        done.set('undone later', (done.get('undone later') ?? 0) + 1)
        record = record.filter(x => x !== e)
        h = u.state
      }
      continue
    }
    for (const x of o.done) {
      done.set(x.job, (done.get(x.job) ?? 0) + 1)
      for (const t of [x.now, x.past]) {
        expect(t, where).toMatch(sentence)
        expect(t, where).not.toMatch(/undefined|null|NaN|\[object/)
      }
      if (x.unusual) expect(x.unusual, where).toMatch(/\.$/)
      if (steps.length === 1 && ruleOf(l.hotel, x.job) !== 'do') expect(x.asks).toBe(true)
    }
    const wrong = check(o.state, now, h)
    if (wrong) throw new Error(`${wrong}\n${where}\n${o.done.map(x => x.past).join('\n')}`)
    // What the other screens receive must lead to the same hotel.
    expect(text(h.with(o.changes)), where).toBe(text(o.state))
    // The same request on the server makes the same hotel.
    const again = run(h, steps, ctx)
    expect(again.ok && text(again.state), where).toBe(text(o.state))
    if (d.maybe(0.4)) {
      const u = undo(o.state, past(o, now), { now, by: LENA, seed: `u${seed}-${i}` })
      const sent = o.done.some(x => x.final)
      if (!u.ok) {
        // A manager made a type smaller than the bookings in it. Whoever has moved to a larger room since then does not go back.
        const small = / sleeps \d+\. .+ booked for \d+ people\.$/.test(u.error)
        const known = sent || small || o.done.some(x => ['dropType', 'setType', 'setRoom'].includes(x.job)) || o.done.length > 1
        if (!known) throw new Error(`cannot be undone at once: ${u.error}\n${where}`)
      } else {
        const w = check(u.state, now, h)
        if (w) throw new Error(`after undo: ${w}\n${where}`)
        const clean = (s: HotelState) => JSON.stringify(JSON.parse(text(s, ['lines', 'hotel'])))
        if (!sent) expect(clean(u.state), `undo is not exact: ${where}`).toBe(clean(h))
        for (const b of h.all('bookings')) expect(Look.at(u.state, now).bill(u.state.get('bookings', b.id)!).due, where).toBe(l.bill(b).due)
        if (d.maybe(0.5)) {
          h = u.state
          continue
        }
      }
    }
    record.push(past(o, now))
    h = o.state
  }
  return done
}
