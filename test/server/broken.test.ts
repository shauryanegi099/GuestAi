// One connection serves everybody. When it breaks for good, the next request gets a new one.
import type { MongoClient } from 'mongodb'
import { expect, test } from 'vitest'
import { db, raw, snapshot, tx } from '@/server/db'
import { openDemo } from '@/server/demo'
import { ownDatabase, whoHas } from './database'

ownDatabase()
const kept = globalThis as typeof globalThis & { guestAiMongo?: MongoClient & { topology?: { close(): void } } }
const row = (_id: string) => ({ _id, who: _id, day: 1, asked: 0 })
/** Both ways in which it can be gone and never comes back by itself. */
const ways: [string, () => unknown][] = [
  ['the client is closed', () => kept.guestAiMongo!.close()],
  ['its inner part is closed', () => kept.guestAiMongo!.topology!.close()],
]

test.each(ways)('%s: whoever is signed in stays signed in, also many at once', async (_, end) => {
  const token = await openDemo()
  expect(await whoHas(token)).toBeTruthy()
  const old = kept.guestAiMongo
  await end()
  const all = await Promise.all(Array.from({ length: 12 }, () => whoHas(token)))
  expect(all.every(Boolean)).toBe(true)
  expect(kept.guestAiMongo).not.toBe(old)
})

test.each(ways)('%s: reading together and changing something work as well, and nothing is done twice', async (_, end) => {
  const id = `q${Math.random()}`
  await db.of('questions').put(row(id))
  await end()
  expect(await snapshot(db => db.of('questions').one({ _id: id }))).toBeTruthy()
  await end()
  await tx(async db => void (await db.of('questions').changeOne({ _id: id }, { $inc: { asked: 1 } })))
  expect((await raw('questions').findOne({ _id: id }))!.asked).toBe(1)
})

test.each(ways)('%s: a single change is not sent a second time, and the next one works', async (_, end) => {
  await db.of('questions').count({})
  await end()
  await expect(db.of('questions').add([row('single')])).rejects.toThrow()
  await db.of('questions').remove({ _id: 'single' })
  expect(await db.of('questions').add([row('single')])).toBe(1)
  await db.of('questions').remove({ _id: 'single' })
})
