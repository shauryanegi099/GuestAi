import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { endSession } from '@/server/accounts'
import { recover } from '@/server/register'
import { browserIn, post, tokenIn, withSession } from '@/server/web'

// For a manager who has forgotten the password but has a recovery code. The answer has the next code, because this one is used up.
export const POST = post(z.strictObject({ email: zText, code: zText, password: zText }), async ({ email, code, password }, r) => {
  const x = await recover(email, code, password, browserIn(r))
  if (!x.ok) return x
  await endSession(tokenIn(r))
  return withSession(r, x.keys, { ok: true, code: x.code })
})
