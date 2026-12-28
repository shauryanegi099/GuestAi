import { z } from 'zod'
import type { Step } from '@/core/jobs'
import { act } from '@/server/hotel'
import { mayWrite, pursesOf } from '@/server/pace'
import { answerFor } from '@/server/read'
import { addressOf, postAs, tooFast } from '@/server/web'

/** As many things as one order can hold. A hotel can have 1,800 rooms, and all of them can change at once. */
const MOST = 2000
/** In bytes. */
const LONG = 4_000_000

/** Letters and digits only, so that it can never look like the entries the server makes by itself. */
const zOrder = z.strictObject({
  seed: z.string().regex(/^[a-z0-9]{10,40}$/),
  expect: z.array(z.string().max(4000)).max(MOST),
  via: z.enum(['hand', 'ai']),
  asked: z.string().max(8000).optional(),
  yes: z.boolean().optional(),
  steps: z.array(z.strictObject({ job: z.string().max(40), args: z.record(z.string().max(40), z.unknown()) })).min(1).max(MOST),
})

export const POST = postAs(zOrder, async (me, { steps, ...order }, r, size) => (mayWrite(me, size) ? answerFor(me, await act(me.hotelId, me, { ...order, steps: steps as Step[] }, pursesOf(me, addressOf(r)))) : tooFast()), LONG)
