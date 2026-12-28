import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { endSession } from '@/server/accounts'
import { letIn } from '@/server/register'
import { addressOf, browserIn, post, tokenIn, withSession } from '@/server/web'

export const POST = post(z.strictObject({ email: zText, password: zText }), async ({ email, password }, r) => {
  const x = await letIn(email, password, addressOf(r), browserIn(r))
  if (!x.ok) return x
  await endSession(tokenIn(r))
  return withSession(r, x.keys)
})
