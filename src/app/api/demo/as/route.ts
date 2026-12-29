import { z } from 'zod'
import { endSession, startSession } from '@/server/accounts'
import { db, key } from '@/server/db'
import { postAs, tokenIn, withSession } from '@/server/web'

const PEOPLE = { manager: 'lena', desk: 'marco', cleaner: 'amira' } as const

// In the demo, a visitor can look at the hotel as each kind of colleague.
export const POST = postAs(z.strictObject({ role: z.enum(['manager', 'desk', 'cleaner']) }), async (me, { role }, r) => {
  // Somebody may have removed that colleague while trying things out.
  const there = await db.of('staff').one({ _id: key(me.hotelId, PEOPLE[role]), active: true, role }, { fields: { _id: 1 } })
  if (!there) return { ok: false, error: 'That colleague is no longer in the demo hotel. Start the demo again to bring them back.' }
  const token = await startSession(db, me.hotelId, PEOPLE[role])
  await endSession(tokenIn(r))
  return withSession(r, { token })
})
