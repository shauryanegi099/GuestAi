import { z } from 'zod'
import { AT_ONCE, zMoved } from '@/core/moved'
import { take } from '@/server/move'
import { mayWrite, pursesOf } from '@/server/pace'
import { addressOf, json, postAs, tooFast } from '@/server/web'

const zTake = z.strictObject({ seed: z.string().regex(/^[a-z0-9]{10,40}$/), from: z.string().min(1).max(30), settle: z.boolean(), bookings: z.array(zMoved).min(1).max(AT_ONCE) })

export const POST = postAs(
  zTake,
  async (me, order, r, size) => {
    if (me.role !== 'manager' || me.demo) return json({ ok: false, error: me.demo ? 'A demo hotel cannot bring anything over.' : 'Only a manager can bring bookings over.' })
    if (!mayWrite(me, size)) return tooFast()
    return take(me, order, pursesOf(me, addressOf(r)))
  },
  4_000_000,
)
