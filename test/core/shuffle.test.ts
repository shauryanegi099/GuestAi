// Room for a long stay when every night has a free room and no room is free every night.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { makeRoom } from '@/core/shuffle'
import type { HotelState } from '@/core/state'
import { book, demo, doOne, inspect, LENA, must, NOW, tiny } from './kit'

const t = Look.at(tiny(), NOW).today
const look = (h: HotelState) => Look.at(h, NOW)
/** One more small room. */
const three = (h: HotelState) => must(doOne(h, 'addRooms', { rooms: [{ number: '7', type: 'a', wing: 'main', floor: 1, side: 'north', slot: 0 }] })).state
const stay = (type: string, from: number, to: number, room: string): Step => step('newBooking', { guest: null, name: 'Ida Bell', type, from, to, people: 1, source: 'Phone', room })
/** Does it, and looks whether the hotel says yes to every part of it. */
function done(h: HotelState, type: string, from: number, to: number) {
  const s = makeRoom(look(h), type, from, to)
  if (!s) return null
  const o = run(h, [...s.steps, stay(type, from, to, s.room.id)], { now: NOW, by: LENA, seed: 'x', via: 'hand' })
  expect(o.ok ? inspect(o.state, NOW, h) : o.error).toBe('')
  return s
}

describe('making room', () => {
  it('moves one guest who is not here yet, so that a room is free for the whole stay', () => {
    // Room 1 is taken at the beginning, room 2 at the end.
    let h = book(tiny(), 'Ann Lee', 'a', t + 1, t + 3, { room: 'r1' }).h
    const max = book(h, 'Max Berg', 'a', t + 4, t + 6, { room: 'r2' })
    h = max.h
    expect(look(h).canSell('a', t + 1, t + 6)).toBe(0)
    expect(done(h, 'a', t + 1, t + 6)?.moves).toHaveLength(1)
    // Nothing is moved when a room is free, on a night without any room, or for days that are over.
    expect(makeRoom(look(h), 'a', t + 3, t + 4)).toBeNull()
    expect(makeRoom(look(book(h, 'Zoe Hart', 'a', t + 1, t + 3, { room: 'r2' }).h), 'a', t + 1, t + 6)).toBeNull()
    expect(makeRoom(look(h), 'a', t - 1, t + 6)).toBeNull()
    expect(makeRoom(look(h), 'a', t + 2, t + 2)).toBeNull()
  })
  it('never moves who is here, who comes today, or a closed room', () => {
    for (const first of [
      (h: HotelState) => book(h, 'Ann Lee', 'a', t, t + 3, { room: 'r1' }).h,
      (h: HotelState) => {
        const b = book(h, 'Ann Lee', 'a', t, t + 3, { room: 'r1' })
        return must(doOne(must(doOne(b.h, 'seeId', { booking: b.id, seen: true })).state, 'checkIn', { booking: b.id })).state
      },
      (h: HotelState) => must(doOne(h, 'block', { room: 'r1', from: t, to: t + 3, why: 'Paint' })).state,
    ]) {
      const h = book(first(tiny()), 'Max Berg', 'a', t + 4, t + 6, { room: 'r2' }).h
      const s = done(h, 'a', t + 1, t + 6)
      // Max can still go to room 1 after them.
      expect([s?.room.number, s?.moves.length]).toEqual(['2', 1])
      const both = book(first(tiny()), 'Max Berg', 'a', t + 2, t + 6, { room: 'r2' }).h
      expect(done(both, 'a', t + 1, t + 6)).toBeNull()
    }
  })
  it('leaves whoever has a note where they are, and keeps the promise to whoever has no room yet', () => {
    const ann = book(tiny(), 'Ann Lee', 'a', t + 1, t + 3, { room: 'r1' })
    const h = book(ann.h, 'Max Berg', 'a', t + 4, t + 6, { room: 'r2' }).h
    const noted = must(doOne(h, 'note', { booking: ann.id, text: 'Needs the ground floor' })).state
    // Now it is Max who changes, although both ways are equally short.
    const s = done(noted, 'a', t + 1, t + 6)
    expect(s?.moves.map(m => m.booking)).not.toContain(ann.id)
    expect(s?.moves).toHaveLength(1)
    // With a third room, Zoe has no room yet and needs the only one that is free for all of their nights.
    const zoe = (h: HotelState) => book(three(h), 'Zoe Hart', 'a', t + 2, t + 5).h
    expect(look(zoe(h)).canSell('a', t + 1, t + 6)).toBe(0)
    expect(done(zoe(h), 'a', t + 1, t + 6)?.moves).toHaveLength(1)
    const max = must(doOne(noted, 'note', { booking: [...look(noted).h.all('bookings')].find(b => look(noted).name(b) === 'Max Berg')!.id, text: 'Quiet room' })).state
    expect(done(zoe(max), 'a', t + 1, t + 6)).toBeNull()
  })
  it('finds a way whenever there is one, with as few people as possible', async () => {
    // Every room of the type, every order of the guests: slow, but never wrong.
    const fewest = (rooms: { from: number; to: number }[][], from: number, to: number): number | null => {
      const all = rooms.flatMap((r, i) => r.map(x => ({ ...x, was: i }))).sort((x, y) => x.from - y.from)
      let best: number | null = null
      const put = (i: number, now: { from: number; to: number }[][], n: number) => {
        if (best !== null && n >= best) return
        const x = all[i]
        if (!x) {
          if (now.some(r => r.every(s => s.to <= from || s.from >= to))) best = n
          return
        }
        now.forEach((r, j) => {
          if (r.every(s => s.to <= x.from || s.from >= x.to)) put(i + 1, now.map((q, k) => (k === j ? [...q, x] : q)), n + Number(j !== x.was))
        })
      }
      put(0, rooms.map(() => []), 0)
      return best
    }
    let [made, chains, swaps, none] = [0, 0, 0, 0]
    await fc.assert(
      fc.property(fc.array(fc.array(fc.tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 4 })), { minLength: 1, maxLength: 3 }), { minLength: 3, maxLength: 3 }), fc.integer({ min: 1, max: 5 }), fc.integer({ min: 2, max: 7 }), (plan, first, nights) => {
        // Three rooms of the type, each with guests one after the other.
        let h = three(tiny())
        const ids = look(h).rooms.filter(r => r.typeId === 'a').map(r => r.id)
        const rooms = plan.map((all, i) => {
          let day = t + 1
          return all.map(([gap, long], j) => {
            const x = { from: day + gap - 1, to: day + gap - 1 + long }
            day = x.to
            h = book(h, `Guest ${'ABC'[i]}${'ABC'[j]}`, 'a', x.from, x.to, { room: ids[i]! }).h
            return x
          })
        })
        const [from, to] = [t + first, t + first + nights]
        const s = done(h, 'a', from, to)
        const best = fewest(rooms, from, to)
        if (look(h).canSell('a', from, to) > 0) {
          expect(s).toBeNull()
          return
        }
        expect(s?.moves.length ?? null).toBe(best)
        if (!s) {
          none++
          return
        }
        made++
        chains += Number(s.moves.length > 1)
        swaps += Number(s.steps.some(x => x.job === 'swapRooms'))
      }),
      { numRuns: 1500, seed: 7 },
    )
    expect([made > 200, chains > 20, swaps > 5, none > 200], JSON.stringify({ made, chains, swaps, none })).toEqual([true, true, true, true])
  })
  it('makes every stay possible in the demo hotel for which every night has a room', () => {
    const l = Look.at(demo(), NOW)
    const failed: string[] = []
    let [made, slowest] = [0, 0]
    for (const type of l.types)
      for (const nights of [3, 7, 12])
        for (let from = l.today + 1; from < l.today + 50; from += 2) {
          const left = Math.min(...Array.from({ length: nights }, (_, i) => l.left(type.id, from + i)))
          if (left < 1 || l.canSell(type.id, from, from + nights) > 0) continue
          const at = performance.now()
          const s = makeRoom(l, type.id, from, from + nights)
          slowest = Math.max(slowest, performance.now() - at)
          if (!s) {
            failed.push(`${type.name}, ${nights} nights from ${l.day(from)}, ${left} left`)
            continue
          }
          made++
          const o = run(l.h, [...s.steps, stay(type.id, from, from + nights, s.room.id)], { now: NOW, by: LENA, seed: 'x', via: 'hand' })
          expect(o.ok ? '' : o.error).toBe('')
        }
    expect(made).toBeGreaterThan(40)
    expect(failed).toEqual([])
    expect(slowest).toBeLessThan(200)
  })
})
