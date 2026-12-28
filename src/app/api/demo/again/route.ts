import { z } from 'zod'
import { renewDemo } from '@/server/demo'
import { inPace } from '@/server/pace'
import { postAs, tooFast } from '@/server/web'

export const POST = postAs(z.strictObject({}), async me => {
  if (!inPace(`again ${me.hotelId}`, 6)) return tooFast()
  await renewDemo(me.hotelId)
  return { ok: true }
})
