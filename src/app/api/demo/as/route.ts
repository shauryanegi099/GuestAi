import { z } from 'zod'
import { endSession, startSession } from '@/server/accounts'
import { query } from '@/server/db'
import { postAs, tokenIn, withSession } from '@/server/web'

const PEOPLE = { manager: 'lena', desk: 'marco', cleaner: 'amira' } as const

// In the demo, a visitor can look at the hotel as each kind of colleague.
export const POST = postAs(z.strictObject({ role: z.enum(['manager', 'desk', 'cleaner']) }), async (me, { role }, r) => {
  // Somebody may have removed that colleague while trying things out.
  const there = (await query('select 1 from staff where hotel_id = $1 and id = $2 and active and role = $3', [me.hotelId, PEOPLE[role], role])).rows[0]
  if (!there) return { ok: false, error: 'That colleague is no longer in the demo hotel. Start the demo again to bring them back.' }
  const token = await startSession({ query }, me.hotelId, PEOPLE[role])
  await endSession(tokenIn(r))
  return withSession(r, { token })
})
