import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { replaceCode } from '@/server/register'
import { json, postAs } from '@/server/web'

// Another recovery code, for a manager who is signed in.
export const POST = postAs(z.strictObject({ password: zText }), async (me, { password }) => {
  if (me.role !== 'manager') return json({ error: 'Only a manager can do that.' }, 403)
  return me.demo ? { ok: false, error: 'The demo hotel has no passwords.' } : replaceCode(me, password)
})
