import { randomBytes } from 'node:crypto'
import net, { type AddressInfo, type Socket } from 'node:net'
import { MongoClient } from 'mongodb'
import { afterAll, beforeAll, vi } from 'vitest'
import type { Id } from '@/core/types'
import { addressIn } from '@/hotel/store'
import { whoHas as ask } from '@/server/accounts'
import { closeDb, raw, snapshot, type Db, type Kept, type Name } from '@/server/db'
import { migrate } from '@/server/migrate'
import { drop, url } from '../../scripts/db.mjs'

/**
 * Gives this test file a database of its own, set up as migrate.ts says, and deletes it at the end. Everything in src/server uses it.
 * cuts: the site reaches it through a line that the test can cut.
 */
export function ownDatabase({ empty = false, cuts = false } = {}) {
  // The time in the name lets a later run delete it, if this one is cut off.
  const it = { name: `test_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`, url: '', cut: () => 0 }
  const before = process.env.MONGODB_URI
  let line: net.Server | undefined
  beforeAll(async () => {
    it.url = url(it.name)
    if (!empty) await migrate(it.url)
    if (cuts) [it.url, line] = await through(it)
    process.env.MONGODB_URI = it.url
  })
  afterAll(async () => {
    await closeDb()
    if (before === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = before
    await drop(it.name)
    it.cut()
    line?.close()
  })
  return it
}
/** A second address for a database on this computer. Every connection through it can be cut at once, as when a cable is pulled. */
async function through(it: { url: string; cut: () => number }): Promise<[string, net.Server]> {
  const there = new URL(it.url.replace(/^mongodb:/, 'http:'))
  const all = new Set<Socket>()
  const line = net.createServer(near => {
    const far = net.connect(Number(there.port), there.hostname)
    const end = () => (near.destroy(), far.destroy(), all.delete(near))
    all.add(near)
    for (const s of [near, far]) s.on('error', end).on('close', end)
    near.pipe(far).pipe(near)
  })
  await new Promise<void>(r => line.listen(0, '127.0.0.1', r))
  it.cut = () => {
    const n = all.size
    for (const s of all) s.destroy()
    return n
  }
  return [it.url.replace(there.host, `127.0.0.1:${(line.address() as AddressInfo).port}`), line]
}

/** What a browser keeps from an answer: "guest=…" for a real hotel, "demo=…" for a demo hotel. */
export const cookieOf = (r: Response) => /(?:^|, )((?:guest|demo)=[\w-]*);/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? ''
/** The address as the browser of this visitor writes it. */
export const addressAs = (as: string | undefined, path: string) => (as?.startsWith('demo=') ? addressIn(true, path) : path)
/** Who is signed in with this token or cookie, in a real hotel or in a demo hotel. */
export async function whoHas(as: string | undefined) {
  const token = as?.split('=').at(-1)
  return (await ask(token, true)) ?? ask(token, false)
}

// ---- Behind the back of the site

/** Everything in one collection that belongs to a hotel, the oldest first. */
export const kept = async <N extends Name>(name: N, hotel: Id): Promise<Kept[N][]> => (await raw(name).find({ [name === 'hotels' ? '_id' : 'hotel']: hotel } as never).sort({ version: 1, _id: 1 }).toArray()) as unknown as Kept[N][]
/** Changes the hotel itself. The site reads it again after that, because its version is another one. */
export const setHotel = (hotel: Id, how: { set?: Partial<Kept['hotels']>; add?: Partial<Record<'madeAt' | 'savedAt' | 'usedAt' | 'clockShift' | 'version', number>> } = {}) =>
  raw('hotels').updateOne({ _id: hotel }, { ...(how.set && { $set: how.set }), $inc: { version: 1, ...how.add } })
/** Moves bookings, their nights and their bills into the past, as if the time had gone by. */
export async function moveBack(hotel: Id, bookings: readonly Id[], days: number, { bills = true } = {}) {
  const back = { $inc: { from: -days, to: -days } }
  await raw('stays').updateMany({ hotel, bookingId: { $in: [...bookings] } }, back)
  await raw('bookings').updateMany({ hotel, id: { $in: [...bookings] } }, back)
  if (bills) await raw('lines').updateMany({ hotel, bookingId: { $in: [...bookings] } }, { $inc: { at: -days * 86_400_000 } })
  await setHotel(hotel)
}
/** Many hotels that are the same as this one, but nobody is in them. */
export async function crowd(like: Id, name: string, many: number, usedAt: number) {
  const one = (await raw('hotels').findOne({ _id: like }))!
  await raw('hotels').insertMany(Array.from({ length: many }, (_, i) => ({ ...one, _id: `${name}${i + 1}`, id: `${name}${i + 1}`, usedAt })))
}

/** How many documents MongoDB goes through for this. It says more than the time, because the computer can be busy with something else. */
export async function rowsRead(job: (db: Db) => Promise<unknown>): Promise<number> {
  const c = new MongoClient(process.env.MONGODB_URI!)
  try {
    const own = c.db()
    await own.command({ profile: 0 })
    await own.dropCollection('system.profile').catch(() => {})
    await own.command({ profile: 2 })
    await snapshot(job)
    await own.command({ profile: 0 })
    return (await own.collection('system.profile').find({ appName: 'guest-ai' }).toArray()).reduce((n, x) => n + ((x['docsExamined'] as number | undefined) ?? 0), 0)
  } finally {
    await c.close()
  }
}

/** Waits until it is true. That takes a moment only, but the computer can be busy with something else. */
export const until = (check: () => unknown) => vi.waitUntil(check, { timeout: 30_000 })
