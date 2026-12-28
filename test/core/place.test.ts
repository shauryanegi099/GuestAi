// Bookings that wait for a room: is one really left for all of their nights?
import { describe, expect, it } from 'vitest'
import { buildingFrom, placesOf } from '@/core/building'
import { Look } from '@/core/look'
import { canPlaceAll, placeable } from '@/core/place'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import { Desk, today } from './front'
import { book, demo, doOne, inspect, LENA, must, NOW, tiny, worked } from './kit'
import { dice } from './play'

type Nights = { from: number; to: number }
const ask = (gaps: readonly (readonly [number, number])[], stays: readonly Nights[], most?: number) => canPlaceAll(gaps.map(([from, to]) => ({ from, to })), stays, most)
/** The slow way: every stay in every room, one after the other. */
function trying(gaps: readonly (readonly [number, number])[], stays: readonly Nights[]): boolean {
  if (!stays.length) return true
  const [s, ...rest] = stays as [Nights, ...Nights[]]
  return gaps.some(([a, z], i) => a <= s.from && s.to <= z && trying([...gaps.slice(0, i), ...gaps.slice(i + 1), ...(a < s.from ? [[a, s.from] as const] : []), ...(s.to < z ? [[s.to, z] as const] : [])], rest))
}

const ROOMS = ['r1', 'r2', 'r3', 'r4']
/** Hotels with four rooms that are taken at random, and some guests who wait for one. Nobody has asked whether all of that is possible. booked: which type somebody has booked who is in this room, or waits. */
function* crowded(seed: number, count: number, booked: (d: ReturnType<typeof dice>, room: string | null) => string, type: (room: string) => string = () => 'a') {
  const d = dice(seed)
  const start = tiny()
  const { today } = Look.at(start, NOW)
  const one = book(start, 'Ann Lee', 'a', today + 1, today + 2)
  const booking = one.h.get('bookings', one.id)!
  const guest = one.h.get('guests', booking.guestId)!
  for (let i = 0; i < count; i++) {
    const h = start.fork()
    let n = 0
    const put = (from: number, to: number, room: string | null) => {
      n++
      h.put('guests', `g${n}`, { ...guest, id: `g${n}`, name: `Guest ${n}` })
      h.put('bookings', `b${n}`, { ...booking, id: `b${n}`, ref: 5000 + n, typeId: booked(d, room), guestId: `g${n}`, from, to, prices: Array.from({ length: to - from }, () => 10_000) })
      if (room) h.put('stays', `s${n}`, { id: `s${n}`, roomId: room, bookingId: `b${n}`, from, to, reason: '' })
    }
    for (const r of ROOMS) {
      h.put('rooms', r, { ...start.get('rooms', r)!, typeId: type(r) })
      for (let from = today + d.int(0, 2); from < today + 8; from += d.int(0, 3)) put(from, (from += d.int(1, 3)), r)
    }
    for (let k = d.int(1, 4); k; k--) {
      const from = today + d.int(0, 6)
      put(from, from + d.int(1, 3), null)
    }
    yield { h, l: Look.at(h, NOW), says: `hotel ${i}` }
  }
}

describe('rooms for everybody who waits for one', () => {
  it('counts nights in a row, not single nights', () => {
    // Each night one room is free, but never the same one twice.
    expect(ask([[0, 1], [1, 2]], [{ from: 0, to: 2 }])).toBe('no')
    expect(ask([[0, 2]], [{ from: 0, to: 2 }])).toBe('yes')
    // One stay fits in either, the other only in the long one.
    expect(ask([[0, 2], [0, 4]], [{ from: 0, to: 2 }, { from: 0, to: 4 }])).toBe('yes')
    expect(ask([[0, 2], [0, 4]], [{ from: 0, to: 3 }, { from: 0, to: 4 }])).toBe('no')
    expect(ask([], [])).toBe('yes')
    expect(ask([], [{ from: 3, to: 3 }])).toBe('yes')
    expect(ask([], [{ from: 3, to: 4 }])).toBe('no')
  })
  it('finds the same answer as trying every possibility', () => {
    const d = dice(7)
    let [yes, no] = [0, 0]
    for (let i = 0; i < 6000; i++) {
      const gaps = Array.from({ length: d.int(1, 5) }, () => { const a = d.int(0, 5); return [a, a + d.int(1, 6)] as const })
      const stays = Array.from({ length: d.int(1, 6) }, () => { const a = d.int(0, 7); return { from: a, to: a + d.int(1, 4) } })
      const right = trying(gaps, stays)
      if (right) yes++
      else no++
      expect(ask(gaps, stays), JSON.stringify([gaps, stays])).toBe(right ? 'yes' : 'no')
    }
    expect(Math.min(yes, no)).toBeGreaterThan(800)
  })
  it('counts the free rooms of every night when it cannot be sure', () => {
    // Everybody would find a room, but there is no time to think.
    const [gaps, stays] = [[[0, 3], [0, 2], [2, 5], [3, 5]] as const, [{ from: 0, to: 2 }, { from: 0, to: 3 }, { from: 2, to: 5 }, { from: 3, to: 5 }]]
    expect([ask(gaps, stays), ask(gaps, stays, 0)]).toEqual(['yes', 'perhaps'])
    expect(ask(gaps, [...stays, { from: 1, to: 2 }], 0)).toBe('no')
  })
  it('sells the last room for all nights only once', () => {
    const { today } = Look.at(tiny(), NOW)
    // Room 2 is taken in the middle, so only room 1 is free for all four nights.
    const { h } = book(tiny(), 'Bo Ek', 'a', today + 1, today + 2, { room: 'r2' })
    const l = Look.at(h, NOW)
    expect(l.canSell('a', today, today + 4)).toBe(1)
    const one = book(h, 'Ann Lee', 'a', today, today + 4).h
    expect(Look.at(one, NOW).canSell('a', today, today + 4)).toBe(0)
    expect(Look.at(one, NOW).canSell('a', today + 2, today + 4)).toBe(1)
    expect(inspect(one)).toBe('')
  })
  it('somebody who finds none whatever happens is no reason to keep the free rooms from everybody else', () => {
    // Ann should have left 1 yesterday and is still there. Bo and Cy are booked for tonight, and only 2 is left.
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    const [bo, cy] = [d.book('Bo Ek', null, 2, 1), d.book('Cy Oz', null, 2, 1)]
    d.time(2, 9)
    expect(d.l.canSell('a', today + 2, today + 3)).toBe(0)
    for (const id of [bo, cy]) expect(d.l.roomsFor(d.h.get('bookings', id)!).map(r => r.number)).toEqual(['2', '3', '4'])
  })
  it('nor a reason to refuse who comes a day later', () => {
    // Ann should have left 1 yesterday and is still there, and Dee has 2 tonight. So Kira finds no room for both of her nights.
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.book('Dee Ott', 'r2', 2, 1)
    d.book('Kira Ek', null, 2, 2)
    d.time(2, 9)
    expect(d.l.roomsFor(d.l.unplaced()[0]!).map(r => r.number)).not.toContain('1')
    // Tomorrow both rooms are free. One of them is still kept for her.
    expect(d.l.canSell('a', today + 3, today + 4)).toBe(1)
    d.book('Max Berg', null, 3, 1)
    expect(d.l.canSell('a', today + 3, today + 4)).toBe(0)
  })
  it('leaves out only who finds no room whatever happens', () => {
    const d = dice(17)
    let left = 0
    for (let i = 0; i < 3000; i++) {
      const gaps = Array.from({ length: d.int(1, 4) }, () => { const a = d.int(0, 5); return [a, a + d.int(1, 6)] as const })
      const stays = Array.from({ length: d.int(1, 6) }, () => { const a = d.int(0, 7); return { from: a, to: a + d.int(1, 4) } })
      const right: Nights[] = []
      for (const s of stays) if (trying(gaps, [...right, s])) right.push(s)
      if (right.length < stays.length) left++
      expect(new Set(placeable(gaps.map(([from, to]) => ({ from, to })), stays)), JSON.stringify([gaps, stays])).toEqual(new Set(right))
    }
    expect(left).toBeGreaterThan(800)
  })
  it('sells exactly as many as trying every possibility allows, also when somebody finds no room', () => {
    let [some, lost] = [0, 0]
    for (const { l, says } of crowded(23, 700, () => 'a')) {
      const { today } = l
      const isFree = (r: string, day: number) => l.freeRooms('a', day, day + 1).some(x => x.id === r)
      const [end, far] = [today + 14, today + 99]
      const gaps = ROOMS.flatMap(r => {
        const all: (readonly [number, number])[] = []
        for (let day = today; day < end; day++) {
          if (!isFree(r, day)) continue
          const from = day
          while (day < end && isFree(r, day)) day++
          all.push([from, day === end ? far : day])
        }
        return all
      })
      const waiting = l.unplaced().map(({ from, to }) => ({ from, to }))
      const still: Nights[] = []
      for (const w of waiting) if (trying(gaps, [...still, w])) still.push(w)
      if (still.length < waiting.length) lost++
      for (let from = today; from < today + 7; from++)
        for (let nights = 1; nights <= 3; nights++) {
          const to = from + nights
          let most = ROOMS.filter(r => gaps.some(([a, z]) => a <= from && to <= z) && Array.from({ length: nights }, (_, k) => from + k).every(day => isFree(r, day))).length
          for (let day = from; day < to; day++) most = Math.min(most, ROOMS.filter(r => isFree(r, day)).length - waiting.filter(w => w.from <= day && day < w.to).length)
          while (most > 0 && !trying(gaps, [...still, ...Array.from({ length: most }, () => ({ from, to }))])) most--
          if (most > 0 && still.length < waiting.length) some++
          expect(l.canSell('a', from, to), `${says}, ${from - today} for ${nights}`).toBe(Math.max(0, most))
        }
    }
    expect(lost).toBeGreaterThan(100)
    expect(some).toBeGreaterThan(200)
  })
  it('every room that is offered to somebody can be given to them', () => {
    let given = 0
    for (const { h, l, says } of crowded(31, 500, d => (d.int(0, 3) ? 'a' : 'b'), r => (r === 'r4' ? 'b' : 'a')))
      for (const b of h.all('bookings'))
        for (const r of l.roomsFor(b)) {
          if (l.roomOf(b)?.id === r.id) continue
          const o = doOne(h, 'moveGuest', { booking: b.id, room: r.id, price: 'keep' })
          expect(o.ok ? '' : o.error, `${says}: ${b.id} to ${r.number}`).toBe('')
          given++
        }
    expect(given).toBeGreaterThan(2000)
  })
  it('of the rooms that are left, the one that somebody else needs is not offered', () => {
    // Ann should have left 3 yesterday and is still there, so Kira finds no room for tonight and tomorrow. Max can have 1 for his two nights, and nothing else.
    const d = new Desk()
    d.do('setRoom', { room: 'r3', type: 'a' })
    d.guest('Ann Lee', 'r3', 0, 1, 100)
    for (const [name, room, from, nights] of [['Dee Ott', 'r1', 2, 1], ['Gus Ray', 'r2', 2, 1], ['Fay Lin', 'r2', 4, 2], ['Hal Kern', 'r3', 4, 2]] as const) d.book(name, room, from, nights)
    d.book('Kira Oz', null, 2, 2)
    const [max, eve] = [d.book('Max Berg', null, 3, 2), d.book('Eve Moss', null, 3, 1)]
    d.time(2, 9)
    const offered = (id: string) => d.l.roomsFor(d.h.get('bookings', id)!).map(r => r.number).sort()
    expect([offered(max), offered(eve)]).toEqual([['1', '4'], ['2', '3', '4']])
  })
})

/** Bookings by telephone for a whole year, none of them with a room yet. Says how many were refused, and how long the last hundred took on average, in milliseconds. */
function year(h: HotelState, type: string, calls: number, nights: number) {
  let x = 12345
  const random = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n)
  const { today } = Look.at(h, NOW)
  const times: number[] = []
  let refused = 0
  for (let i = 0; i < calls; i++) {
    const from = today + 60 + random(330)
    const t = worked()
    const o = doOne(h, 'newBooking', { name: `Guest ${String.fromCharCode(65 + (i % 26))}`, type, from, to: from + 1 + random(nights), people: 1 })
    times.push(worked() - t)
    if (o.ok) h = o.state
    else refused++
  }
  return { h, refused, each: times.slice(-100).reduce((a, b) => a + b, 0) / 100 }
}

describe('a year full of bookings that wait for a room', () => {
  it('takes a moment for each of them, and nobody is refused while the hotel is nearly empty', () => {
    const h = demo()
    const type = h.all('types')[0]!.id
    for (const nights of [14, 4]) {
      const { h: full, refused, each } = year(h, type, 400, nights)
      expect(refused).toBe(0)
      expect(each).toBeLessThan(40)
      const l = Look.at(full, NOW)
      const t = worked()
      for (let d = 100; d < 120; d++) expect(l.pickRoom(type, l.today + d, l.today + d + 5)).not.toBeNull()
      expect((worked() - t) / 20).toBeLessThan(40)
    }
  })
  it('also in a hotel with 1,800 rooms', () => {
    const building = buildingFrom({ form: 'courtyard', floors: 30, roomsPerFloor: 60, roof: 'flat', shared: ['reception'] })
    const rooms = placesOf(building).map((p, i) => ({ number: tiny().all('rooms')[i]?.number ?? `X${i}`, type: tiny().all('rooms')[i]?.typeId ?? 'a', wing: p.wing, floor: p.floor, side: p.side, slot: p.slot }))
    const big = must(run(tiny(), [{ job: 'setBuilding', args: { building, rooms } }], { now: NOW, by: LENA, seed: 'big' })).state
    const { refused, each } = year(big, 'a', 300, 20)
    expect([rooms.length, refused]).toEqual([1800, 0])
    expect(each).toBeLessThan(40)
  })
})
