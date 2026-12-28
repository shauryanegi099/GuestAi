import { z } from 'zod'
import { undoEntry } from '@/server/hotel'
import { mayWrite, pursesOf } from '@/server/pace'
import { answerFor } from '@/server/read'
import { addressOf, postAs, tooFast } from '@/server/web'

const zUndo = z.strictObject({ seed: z.string().regex(/^[a-z0-9]{10,40}$/), entry: z.string().min(1).max(80) })

export const POST = postAs(zUndo, async (me, { seed, entry }, r, size) => (mayWrite(me, size) ? answerFor(me, await undoEntry(me.hotelId, me, seed, entry, pursesOf(me, addressOf(r)))) : tooFast()))
