import { z } from 'zod'
import { attempt, Refused, whoHas } from '@/server/accounts'
import { openDemo, renewDemo } from '@/server/demo'
import { addressOf, post, tokenIn, withSession } from '@/server/web'

// Opens the demo hotel. Whoever has one already gets it back. Somebody who is signed in to a real hotel stays signed in there.
export const POST = post(z.strictObject({}), async (_, r) => {
  const me = await whoHas(tokenIn(r), true)
  if (me) {
    await renewDemo(me.hotelId, { onlyIfOld: true })
    return { ok: true }
  }
  if (!(await attempt([`demo ${addressOf(r)}`, 20, 60]))) return { ok: false, error: 'Too many demo hotels were opened from here. Please try again in an hour.' }
  try {
    return withSession(r, { token: await openDemo() })
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message }
    throw e
  }
})
