import { z } from 'zod'
import { attempt } from '@/server/accounts'
import { noKey } from '@/move/key'
import { theirHotel } from '@/server/cloudbeds'
import { addressOf, post } from '@/server/web'

/** The hotel as it stands in Cloudbeds, for somebody who sets it up here. Nobody is signed in yet, so it is counted by place. */
export const POST = post(z.strictObject({ key: z.string().max(400) }), async ({ key }, r) => {
  const why = noKey(key)
  if (why) return { ok: false, error: why }
  if (!(await attempt([`move ${addressOf(r)}`, 30, 60]))) return { ok: false, error: 'That was tried too often from here. Please try again in an hour.' }
  // Where the hotel is nobody knows yet. Tomorrow is not over anywhere.
  const h = await theirHotel(key, Math.floor(Date.now() / 86_400_000) + 1)
  return h.ok ? { ok: true, hotel: h.value } : { ok: false, error: h.error }
})
