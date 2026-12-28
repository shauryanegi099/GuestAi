// A shelf only keeps what is different. Here it is compared with the simplest thing that could be right: all rows, sorted and searched anew for every question.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Shelf, type Keys } from '@/core/shelf'

interface Row {
  id: string
  at: number
  room: string | null
  who: string | null
}
const keys: Keys<Row> = { room: r => r.room, who: r => r.who }
const order = (a: Row, b: Row) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const ROOMS = ['r1', 'r2', 'r3']

const id = fc.integer({ min: 0, max: 40 }).map(n => `x${n}`)
const some = fc.constantFrom(...ROOMS, null)
const row = fc.record({ id, at: fc.integer({ min: 0, max: 9 }), room: some, who: some })

/** Everything that can be asked, asked of both. */
function same(shelf: Shelf<Row>, plain: ReadonlyMap<string, Row>) {
  const all = [...plain.values()].sort(order)
  expect(shelf.all()).toEqual(all)
  for (const [name, keyOf] of Object.entries(keys)) for (const k of [...ROOMS, 'nobody', null]) expect(shelf.by(name, k)).toEqual(k === null ? [] : all.filter(r => keyOf(r) === k))
  for (let n = 0; n <= 41; n++) expect(shelf.get(`x${n}`)).toBe(plain.get(`x${n}`))
  expect(shelf.get(null)).toBeUndefined()
}

describe('a shelf', () => {
  it('is what a plain table would be, after any changes, and so is every fork that was made on the way', async () => {
    const act = fc.oneof(
      { weight: 6, arbitrary: row.map(put => ({ put })) },
      { weight: 2, arbitrary: id.map(gone => ({ gone })) },
      // Another one goes on from here, or somebody goes back to an older one and changes that.
      { weight: 1, arbitrary: fc.nat(30).map(from => ({ from })) },
      // Some questions are only asked now and then, because what was grouped is kept.
      { weight: 1, arbitrary: fc.constantFrom(...ROOMS).map(ask => ({ ask })) },
    )
    await fc.assert(
      fc.property(fc.uniqueArray(row, { selector: r => r.id, maxLength: 30 }), fc.array(act, { maxLength: 60 }), (begin, acts) => {
        const all = [{ shelf: Shelf.of(begin, keys, order), plain: new Map(begin.map(r => [r.id, r])) }]
        let at = 0
        const change = (what: string, to: Row | null) => {
          const now = all[at]!
          const next = { shelf: now.shelf.fork(), plain: new Map(now.plain) }
          next.shelf.put(what, to)
          if (to) next.plain.set(what, to)
          else next.plain.delete(what)
          at = all.push(next) - 1
        }
        for (const a of acts) {
          if ('put' in a) change(a.put.id, a.put)
          else if ('gone' in a) change(a.gone, null)
          else if ('from' in a) at = a.from % all.length
          else expect(all[at]!.shelf.by('room', a.ask)).toEqual([...all[at]!.plain.values()].filter(r => r.room === a.ask).sort(order))
        }
        for (const { shelf, plain } of all) same(shelf, plain)
      }),
      { numRuns: 300 },
    )
  })

  it('stays right over many hundreds of changes, when it is put together anew', () => {
    let n = 7
    const dice = (most: number) => (n = (n * 48_271) % 2_147_483_647) % most
    const begin = Array.from({ length: 20 }, (_, i): Row => ({ id: `x${i}`, at: i % 5, room: ROOMS[i % 3]!, who: null }))
    let shelf = Shelf.of(begin, keys, order)
    let plain = new Map(begin.map(r => [r.id, r]))
    // New rows all the time, so that more and more lies on top.
    for (let i = 0; i < 1500; i++) {
      const [before, was] = [shelf, plain]
      shelf = shelf.fork()
      plain = new Map(plain)
      for (let k = dice(4); k >= 0; k--) {
        const id = dice(3) ? `y${dice(900)}` : `x${dice(41)}`
        const to = dice(5) ? { id, at: dice(50), room: [...ROOMS, null][dice(4)]!, who: [...ROOMS, null][dice(4)]! } : null
        shelf.put(id, to)
        if (to) plain.set(id, to)
        else plain.delete(id)
      }
      if (i % 50 === 0) {
        same(shelf, plain)
        same(before, was)
      }
    }
    same(shelf, plain)
    expect(plain.size).toBeGreaterThan(500)
  })

  it('says so when nobody can answer', () => {
    expect(() => Shelf.of<Row>([], keys, order).by('floor', 'x')).toThrow('No grouping called floor')
  })
})
