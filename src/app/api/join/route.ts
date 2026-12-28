import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { endSession } from '@/server/accounts'
import { join } from '@/server/register'
import { browserIn, post, tokenIn, withSession } from '@/server/web'

// Nobody can guess a link, so there is no limit here. A whole team may join from one address. Whoever joins as a manager also gets a recovery code of their own.
export const POST = post(z.strictObject({ token: z.string().max(100), email: zText, password: zText }), async (a, r) => {
  const x = await join(a.token, a.email, a.password, browserIn(r))
  if (!x.ok) return x
  await endSession(tokenIn(r))
  return withSession(r, x.keys, { ok: true, ...(x.code && { code: x.code }) })
})
