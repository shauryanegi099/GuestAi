import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { changePassword } from '@/server/register'
import { browserIn, postAs, withSession } from '@/server/web'

export const POST = postAs(z.strictObject({ old: zText, next: zText }), async (me, { old, next }, r) => {
  if (me.demo) return { ok: false, error: 'The demo hotel has no passwords.' }
  const x = await changePassword(me, old, next, browserIn(r))
  return x.ok ? withSession(r, x.keys) : x
})
