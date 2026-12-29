import { z } from 'zod'
import { knownOf } from '@/server/move'
import { json, postAs } from '@/server/web'

const zKnown = z.strictObject({ from: z.string().min(1).max(30), ids: z.array(z.string().min(1).max(60)).max(5000) })

/** Which of these bookings are here already, also those from long ago, which the browser does not have. */
export const POST = postAs(
  zKnown,
  async (me, a) => (me.role === 'manager' && !me.demo ? { ok: true, ...(await knownOf(me, a.from, a.ids)) } : json({ ok: false, error: 'Only a manager can bring bookings over.' })),
  1_000_000,
)
