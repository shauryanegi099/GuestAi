import { z } from 'zod'
import { ORDER } from '@/guide/script'
import { addressOf, post } from '@/server/web'
import { answerWelcome } from '@/server/welcome'

const word = z.string().max(80).optional()
// A question on the welcome page, from anybody.
export const POST = post(
  z.strictObject({
    text: z.string().trim().min(1).max(400),
    asks: z.enum(ORDER),
    met: z.strictObject({ name: word, hotel: word, uses: word, first: word, heard: word }),
    before: z.array(z.strictObject({ said: z.string().min(1).max(400), say: z.string().min(1).max(420) })).max(4),
  }),
  (q, r) => answerWelcome(q, addressOf(r)),
  20_000,
)
