import { setTimeout as wait } from 'node:timers/promises'
import { MongoError } from 'mongodb'
import { afterEach, expect, test, vi } from 'vitest'
import { Clash, db, key, listen, raw, snapshot, tx, within, type Db, type Kept } from '@/server/db'
import { openDemo } from '@/server/demo'
import { kept, ownDatabase, until, whoHas } from './database'

const own = ownDatabase({ cuts: true })

/** A small counter. */
const of = (db: Db) => db.of('questions')
const make = (_id: string, asked = 0): Kept['questions'] => ({ _id, who: _id, day: 1, asked })
const count = async (_id: string) => (await raw('questions').findOne({ _id }))?.asked ?? null
const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {})
afterEach(() => void vi.restoreAllMocks())

test('what is written comes back the same, and what is not there is left out', async () => {
  const body = 'Zoë 李 👩‍👧 "x" \\ {$set: 1} \n end'
  const row = { _id: 'h/1', hotel: 'h', at: 1_798_000_000_123, version: 2 ** 31 + 5, body, person: undefined } as unknown as Kept['news']
  await db.of('news').put(row)
  const back = await db.of('news').one({ _id: 'h/1' })
  expect(back).toEqual({ _id: 'h/1', hotel: 'h', at: 1_798_000_000_123, version: 2 ** 31 + 5, body })
  expect('person' in back!).toBe(false)
  await db.of('news').put({ ...row, at: 9_007_199_254_740_991 })
  expect((await db.of('news').one({ _id: 'h/1' }))!.at).toBe(9_007_199_254_740_991)
})

test('everything of one hotel is found, and nothing of another one with nearly the same name', async () => {
  const all = ['demo-a', 'demo-a0', 'demo-a1', 'demo-a-', 'demo-', 'demo-A', 'demo-b']
  await db.of('news').add(all.flatMap(h => ['0', 'x', '~', 'é'].map(id => ({ _id: key(h, id), hotel: h, at: 1 }))))
  for (const h of all) expect((await db.of('news').find({ _id: within(h) })).map(x => x.hotel), h).toEqual([h, h, h, h])
})

test('a transaction happens as a whole or not at all', async () => {
  await tx(async db => {
    await of(db).add([make('whole', 1)])
    await of(db).change({ _id: 'whole' }, { $set: { asked: 2 } })
  })
  expect(await count('whole')).toBe(2)
  const stopped = tx(async db => {
    await of(db).change({ _id: 'whole' }, { $set: { asked: 3 } })
    throw new Error('changed my mind')
  })
  await expect(stopped).rejects.toThrow('changed my mind')
  expect(await count('whole')).toBe(2)
})

test('an error that was swallowed inside does not look like success', async () => {
  const swallowed = tx(async db => {
    await of(db).add([make('swallowed')])
    await of(db).add([{ ...make('bad'), asked: -1 }]).catch(() => {})
  })
  await expect(swallowed).rejects.toThrow('swallowed')
  expect(await count('swallowed')).toBeNull()
})

test('a call that comes after the end is refused', async () => {
  let late: Promise<unknown> | undefined
  await tx(async db => {
    late = wait(50).then(() => of(db).add([make('late')]))
    late.catch(() => {})
  })
  await expect(late).rejects.toThrow('already over')
  expect(await count('late')).toBeNull()
})

test('transactions that collide are run again until each has happened exactly once', async () => {
  await of(db).add([make('race')])
  let runs = 0
  const add = () =>
    tx(async db => {
      runs++
      const { asked } = (await of(db).one({ _id: 'race' }))!
      await wait(5)
      await of(db).change({ _id: 'race' }, { $set: { asked: asked + 1 } })
    })
  await Promise.all(Array.from({ length: 8 }, add))
  expect(await count('race')).toBe(8)
  expect(runs).toBeGreaterThan(8)
})

test('two transactions that want the same two things both happen', async () => {
  await of(db).add([make('a'), make('b')])
  const both = (first: string, second: string) =>
    tx(async db => {
      await of(db).change({ _id: first }, { $inc: { asked: 1 } })
      await wait(100)
      await of(db).change({ _id: second }, { $inc: { asked: 1 } })
    })
  await Promise.all([both('a', 'b'), both('b', 'a')])
  expect([await count('a'), await count('b')]).toEqual([2, 2])
})

test('it gives up in the end, and other errors are not repeated', async () => {
  const always = vi.fn(async () => {
    throw new MongoError('somebody is there', { errorLabels: ['TransientTransactionError'] } as never)
  })
  const label = vi.spyOn(MongoError.prototype, 'hasErrorLabel').mockReturnValue(true)
  await expect(tx(always, { patience: 100 })).rejects.toThrow('somebody is there')
  expect(always.mock.calls.length).toBeGreaterThan(2)
  label.mockRestore()

  await of(db).add([make('once')])
  const twice = vi.fn((db: Db) => of(db).add([make('once')]))
  await expect(tx(twice)).rejects.toBeInstanceOf(Clash)
  expect(twice).toHaveBeenCalledTimes(1)
})

test('orders for one hotel come one after the other, each one on what the one before has saved', async () => {
  const { hotelId } = (await whoHas(await openDemo()))!
  // Eight of them as if they came from eight servers, and eight from this one.
  const order = (hotel?: string) =>
    tx(async db => {
      const h = (await db.lock(hotelId))!
      expect(db.holds(hotelId)).toBe(true)
      const n = await db.of('news').count({ hotel: hotelId, person: 'order' })
      await db.of('news').add([{ _id: key(hotelId, `n${n}`), hotel: hotelId, at: h.turn, person: 'order' }])
    }, { hotel })
  await Promise.all(Array.from({ length: 16 }, (_, i) => order(i % 2 ? hotelId : undefined)))
  expect(await raw('news').countDocuments({ hotel: hotelId, person: 'order' })).toBe(16)
  await expect(db.lock(hotelId)).rejects.toThrow('only be held in a transaction')
  expect(await tx(db => db.lock('nobody'))).toBeNull()
  expect(await tx(async db => db.holds(hotelId))).toBe(false)
  // Somebody who waits for a turn that they have themselves would wait for ever.
  await expect(tx(() => tx(async () => {}, { hotel: hotelId }), { hotel: hotelId })).rejects.toThrow('waits for itself')
})

test('a snapshot does not see what is saved while it reads, and cannot write', async () => {
  await of(db).add([make('calm', 1)])
  const seen = await snapshot(async s => {
    const before = await of(s).one({ _id: 'calm' })
    await of(db).change({ _id: 'calm' }, { $set: { asked: 2 } })
    return [before!.asked, (await of(s).one({ _id: 'calm' }))!.asked]
  })
  expect(seen).toEqual([1, 1])
  expect(await count('calm')).toBe(2)
  await expect(snapshot(s => of(s).change({ _id: 'calm' }, { $set: { asked: 3 } }))).rejects.toThrow()
  expect(await count('calm')).toBe(2)
})

test('MongoDB itself refuses what does not look right, and what is there already, and says which rule it was', async () => {
  const { hotelId } = (await whoHas(await openDemo()))!
  const b = (await kept('bookings', hotelId))[0]!
  const rule = (work: Promise<unknown>) => work.then(() => 'taken', (e: unknown) => (e instanceof Clash ? e.rule : e))
  const more = (change: object) => rule(db.of('bookings').add([{ ...b, _id: key(hotelId, 'more'), id: 'more', ref: 999_999, outside: null, ...change }]))
  expect(await more({ ref: b.ref })).toBe('bookings_ref')
  for (const wrong of [{ status: 'gone' }, { from: b.to + 1 }, { from: 1.5 }, { people: 0 }, { guestId: null }, { prices: [-1] }, { ref: NaN }]) expect(await more(wrong), JSON.stringify(wrong)).toBe('bookings')
  expect(await more({ outside: 'Cloudbeds 1' })).toBe('taken')
  expect(await rule(db.of('bookings').change({ _id: b._id }, { $set: { outside: 'Cloudbeds 1' } }))).toBe('bookings_outside')
  expect(await rule(db.of('hotels').change({ _id: hotelId }, { $set: { currency: 'dollars' } }))).toBe('hotels')
})

test('what stands on a bill, in a message and in the record can only be added', async () => {
  const { hotelId: hotel } = (await whoHas(await openDemo()))!
  for (const name of ['lines', 'messages', 'log'] as const) {
    const it = db.of(name)
    const one = { _id: (await kept(name, hotel))[0]!._id }
    const row = (await raw(name).findOne(one as never)) as never
    const no = 'can never be changed or removed'
    await expect(it.change({ hotel }, { $set: { by: 'x' } }), name).rejects.toThrow(no)
    await expect(it.changeOne(one, { $set: { by: 'x' } }), name).rejects.toThrow(no)
    await expect(it.changeEach([{ ...one, set: { by: 'x' } }]), name).rejects.toThrow(no)
    await expect(it.put(row), name).rejects.toThrow(no)
    await expect(it.remove({ hotel }), name).rejects.toThrow(no)
    await expect(it.take(one), name).rejects.toThrow(no)
    await expect(tx(db => db.of(name).remove({ hotel })), name).rejects.toThrow(no)
    // After the cleaning it is closed again.
    await expect(tx(async db => {
      await db.cleaning(async () => {})
      await db.of(name).remove({ hotel })
    }), name).rejects.toThrow(no)
  }
  await expect(db.of('log').change({ hotel }, { $set: { undo: 'undone', by: 'x' } })).rejects.toThrow('can never be changed')
  await expect(db.cleaning(async () => {})).rejects.toThrow('only possible in a transaction')
})

test('a connection that breaks in the middle does not make anything happen twice, or by half', async () => {
  let runs = 0
  await tx(async db => {
    runs++
    await of(db).add([make('broken', runs)])
    if (runs === 1) own.cut()
    await of(db).add([make('broken too', runs)])
  })
  expect(runs).toBeGreaterThan(1)
  expect([await count('broken'), await count('broken too')]).toEqual([runs, runs])
})

test('connections that die while nobody uses them are replaced', async () => {
  await Promise.all([1, 2, 3].map(n => of(db).add([make(`idle ${n}`)])))
  for (let i = 0; i < 3; i++) {
    expect(own.cut()).toBeGreaterThan(0)
    await wait(i * 20)
    expect(await count('idle 1')).toBe(0)
    own.cut()
    await of(db).add([make(`after ${i}`)])
    expect(await count(`after ${i}`)).toBe(0)
  }
})

test('when all connections are taken, a question waits its turn', async () => {
  await of(db).add([make('slow')])
  const busy = Array.from({ length: 10 }, () => raw('questions').find({ _id: 'slow', $where: 'sleep(2500) || true' }).toArray())
  expect(await count('slow')).toBe(0)
  await Promise.all(busy)
})

test('failures leave nothing open behind', async () => {
  const held = async () => {
    const [s] = (await raw('news').db.client.db('admin').aggregate([{ $currentOp: { allUsers: true, idleSessions: true } }, { $match: { 'transaction.parameters.autocommit': false, appName: 'guest-ai' } }, { $count: 'n' }]).toArray()) as { n: number }[]
    return s?.n ?? 0
  }
  const before = await held()
  await Promise.all(Array.from({ length: 60 }, (_, i) => tx(async db => {
    await of(db).add([make(`fails ${i}`)])
    if (i % 2) throw new Error('no')
    await of(db).add([make(`fails ${i}`)])
  }).catch(() => {})))
  expect(await raw('questions').countDocuments({ _id: /^fails/ })).toBe(0)
  // Other test files have transactions of their own.
  await until(async () => (await held()) <= before + 4)
})

test('listening hears what was saved, in order and never what was not, and goes on after the connection was lost', async () => {
  quiet()
  const heard: string[] = []
  const back: boolean[] = []
  const stop = listen(n => n.hotel === 'ears' && heard.push(n._id), again => back.push(again))
  await until(() => back.length === 1)
  const say = (id: string) => db.of('news').put({ _id: key('ears', id), hotel: 'ears', at: 1 })
  await say('one')
  await tx(async db => {
    await db.of('news').add([{ _id: key('ears', 'never'), hotel: 'ears', at: 1 }])
    throw new Error('no')
  }).catch(() => {})
  await say('two')
  await until(() => heard.length === 2)

  own.cut()
  await say('three')
  await until(() => heard.length === 3)
  await say('four')
  await until(() => heard.length === 4)
  expect(heard).toEqual(['one', 'two', 'three', 'four'].map(x => key('ears', x)))

  await stop()
  await say('five')
  await wait(100)
  expect(heard).toHaveLength(4)
})
