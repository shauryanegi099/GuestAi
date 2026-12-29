import { z } from 'zod'
import { takeRest } from '@/server/move'
import { mayWrite, pursesOf } from '@/server/pace'
import { addressOf, json, postAs, tooFast } from '@/server/web'

const [zId, zDay] = [z.string().min(1).max(80), z.number().int().min(0).max(100_000)]
const zRest = z.strictObject({
  seed: z.string().regex(/^[a-z0-9]{10,40}$/),
  from: z.string().min(1).max(30),
  closed: z.array(z.strictObject({ room: zId, from: zDay, to: zDay, why: z.string().max(500) })).max(500),
  rates: z.array(z.strictObject({ type: zId, day: zDay, cents: z.number().int().min(1).max(2_000_000_000), least: z.number().int().min(1).max(365) })).max(40_000),
  dirty: z.array(zId).max(2000),
})

/** Closed rooms, the prices of the coming nights, and which rooms wait for somebody to clean them. */
export const POST = postAs(
  zRest,
  async (me, order, r, size) => {
    if (me.role !== 'manager' || me.demo) return json({ ok: false, error: 'Only a manager can bring this over.' })
    if (!mayWrite(me, size)) return tooFast()
    return takeRest(me, order, pursesOf(me, addressOf(r)))
  },
  4_000_000,
)
