import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { zSetup } from '@/core/setup'
import { endSession } from '@/server/accounts'
import { onTime, pursesAt } from '@/server/pace'
import { register } from '@/server/register'
import { addressOf, browserIn, json, post, tokenIn, withSession } from '@/server/web'

/** In bytes. Two thousand rooms with long names are less than half of that. */
const LONG = 1_000_000

export const POST = post(z.object({ setup: z.unknown(), password: zText }), async ({ setup, password }, r) => {
  const s = onTime(pursesAt(addressOf(r)), () => zSetup.safeParse(setup))
  if (!s.success) {
    // Something typed is far too long, or a number is missing. The page shows it at the answer that is wrong.
    const { path: [field, at], message } = s.error.issues[0]!
    return field === undefined ? json({ error: 'Not complete.' }, 400) : { ok: false, field, ...(typeof at === 'number' && { at }), error: /^[A-Z].*\.$/.test(message) ? message : 'Something is missing here.' }
  }
  const x = await register(s.data, password, addressOf(r), browserIn(r))
  if (!x.ok) return x
  await endSession(tokenIn(r))
  return withSession(r, x.keys, { ok: true, code: x.code })
}, LONG)
