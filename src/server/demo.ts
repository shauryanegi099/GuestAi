// Every visitor gets a demo hotel of their own, so nobody can disturb anybody else.
import 'server-only'
import { demoStart } from '@/core/demo-past'
import { Refused, secret, startSession } from './accounts'
import { db, tx } from './db'
import { announce } from './live'
import { insertHotel, removeDemo, replaceDemo } from './rows'
import { later, sleeps } from './where'

const HOUR = 3_600_000
/** A demo hotel that nobody has looked at for this long is deleted. Its day would be over anyway. */
const KEEP = 30 * HOUR
/** When there are more than this many, the ones that nobody has looked at in the last hour go sooner. A server that sleeps usually has a small database. */
const most = () => (sleeps() ? 60 : 400)
/** And more than this many are never made. Then the ones go of which no page is open any more. An open one says so every ten minutes. */
const top = () => (sleeps() ? 100 : 2000)
const SHUT = 15 * 60_000
/** After this long the demo's day is mostly over, and it starts again, if nobody is working in it. */
const STALE = 10 * HOUR

/** Makes a demo hotel and signs the visitor in as its manager. Returns the token for the cookie. */
export async function openDemo(): Promise<string> {
  const now = Date.now()
  const full = async () => (await db.of('hotels').count({ demo: true }, top())) >= top()
  while (await full()) if (!(await sweepDemos(now, SHUT))) throw new Refused('Many people are looking at the demo right now. Please try again in a few minutes.')
  const id = `demo-${secret(9)}`
  const { data, past } = demoStart(id, now)
  const token = await tx(async db => {
    await insertHotel(db, data, now, past)
    return startSession(db, id, 'lena')
    // One after the other. Each has thousands of rows, and MongoDB keeps all of them in memory until they are saved. With many at once there is no room left for anybody.
  }, { hotel: 'a new demo' })
  later(sweepDemos)
  return token
}

/** Deletes some of the oldest ones, and says how many. idle: how long nobody has looked at one that goes sooner. */
export async function sweepDemos(now = Date.now(), idle = HOUR): Promise<number> {
  const all = db.of('hotels')
  const crowded = (await all.count({ demo: true }, most() + 1)) > most()
  const over = crowded ? (await all.count({ demo: true })) - most() : 0
  const oldest = await all.find({ demo: true, usedAt: { $lt: now - (crowded ? idle : KEEP) } }, { fields: { usedAt: 1 }, sort: { usedAt: 1 }, limit: 5 })
  let gone = 0
  for (const [i, h] of oldest.entries())
    if (i < over || h.usedAt < now - KEEP)
      await tx(db => removeDemo(db, h._id, h.usedAt), { hotel: h._id }).then(done => void (gone += done ? 1 : 0), e => console.warn('An old demo hotel could not be deleted:', e))
  return gone
}

/** Starts the visitor's demo hotel from the beginning. */
export async function renewDemo(id: string, { onlyIfOld = false } = {}): Promise<void> {
  const old = (h: { madeAt: number; savedAt: number }, now: number) => now - h.madeAt >= STALE && now - h.savedAt >= HOUR
  if (onlyIfOld) {
    // Every page asks this. Nobody has to wait for the hotel only to hear no.
    const h = await db.of('hotels').one({ _id: id, demo: true }, { fields: { madeAt: 1, savedAt: 1 } })
    if (!h || !old(h, Date.now())) return
  }
  await tx(async db => {
    const h = await db.lock(id)
    const now = Date.now()
    if (!h?.demo || (onlyIfOld && !old(h, now))) return
    const version = await replaceDemo(db, demoStart(id, now), now)
    await announce(db, { hotel: id, version, body: undefined })
  }, { hotel: id })
}
