// Every visitor gets a demo hotel of their own, so nobody can disturb anybody else.
import 'server-only'
import { demoStart } from '@/core/demo-past'
import { Refused, secret, startSession } from './accounts'
import { query, tx } from './db'
import { announce } from './live'
import { insertHotel, replaceDemo } from './rows'
import { later, sleeps } from './where'

const HOUR = 3_600_000
/** A demo hotel that nobody has looked at for this long is deleted. Its day would be over anyway. */
const KEEP = 30 * HOUR
/** When there are more than this many, the ones that nobody has looked at in the last hour go sooner. One needs about 2.5 MB, and a server that sleeps usually has a small database. */
const most = () => (sleeps() ? 60 : 400)
/** And more than this many are never made. Then the ones go of which no page is open any more. An open one says so every ten minutes. */
const top = () => (sleeps() ? 200 : 2000)
const SHUT = 15 * 60_000
/** After this long the demo's day is mostly over, and it starts again, if nobody is working in it. */
const STALE = 10 * HOUR

/** Makes a demo hotel and signs the visitor in as its manager. Returns the token for the cookie. */
export async function openDemo(): Promise<string> {
  const now = Date.now()
  const full = async () => (await query<{ n: number }>('select count(*) as n from hotels where demo')).rows[0]!.n >= top()
  while (await full()) if (!(await sweepDemos(now, SHUT))) throw new Refused('Many people are looking at the demo right now. Please try again in a few minutes.')
  const id = `demo-${secret(9)}`
  const { data, past } = demoStart(id, now)
  const token = await tx(async sql => {
    await insertHotel(sql, data, now, past)
    return startSession(sql, id, 'lena')
  })
  later(sweepDemos)
  return token
}

/** Deletes some of the oldest ones, and says how many. idle: how long nobody has looked at one that goes sooner. */
export async function sweepDemos(now = Date.now(), idle = HOUR): Promise<number> {
  const old = (await query<{ id: string }>('select id from hotels where demo and (used_at < $1 or (used_at < $2 and id in (select id from hotels where demo order by used_at desc offset $3))) order by used_at limit 5', [now - KEEP, now - idle, most()])).rows
  let gone = 0
  for (const { id } of old)
    await tx(async sql => {
      await sql.query(`set local guest_ai.cleaning = 'on'`)
      await sql.query('delete from hotels where id = $1 and demo', [id])
    }).then(() => gone++, e => console.warn('An old demo hotel could not be deleted:', e))
  return gone
}

/** Starts the visitor's demo hotel from the beginning. */
export async function renewDemo(id: string, { onlyIfOld = false } = {}): Promise<void> {
  await tx(async sql => {
    const h = (await sql.query<{ madeAt: number; savedAt: number }>('select made_at as "madeAt", saved_at as "savedAt" from hotels where id = $1 and demo for update', [id])).rows[0]
    const now = Date.now()
    if (!h || (onlyIfOld && (now - h.madeAt < STALE || now - h.savedAt < HOUR))) return
    const version = await replaceDemo(sql, demoStart(id, now), now)
    await announce(sql, { hotel: id, version, body: undefined })
  })
}
