import { z } from 'zod'
import { endSession, whoHas } from '@/server/accounts'
import { inDemo, madeFor, post, somebodyElse, tokenIn, withSession } from '@/server/web'

export const POST = post(z.strictObject({}), async (_, r) => {
  // An old tab must not sign out whoever has signed in since.
  const me = await whoHas(tokenIn(r), inDemo(r))
  if (me && !madeFor(r, me)) return somebodyElse()
  await endSession(tokenIn(r))
  return withSession(r, null)
})
