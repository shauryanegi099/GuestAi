import { z } from 'zod'
import { zText } from '@/core/jobs/kit'
import { invite } from '@/server/register'
import { json, postAs } from '@/server/web'

// Makes the link with which a colleague chooses a password. The manager passes it on, so no email has to be sent. When the answer names the field "password", the manager has to enter their own.
export const POST = postAs(z.strictObject({ staff: z.string().min(1).max(80), password: zText.optional() }), async (me, { staff, password }) => {
  if (me.role !== 'manager') return json({ error: 'Only a manager can do that.' }, 403)
  return me.demo ? { ok: false, error: 'Nobody else can sign in to a demo hotel.' } : invite(me, staff, password)
})
