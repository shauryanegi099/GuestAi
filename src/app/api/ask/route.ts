import { z } from 'zod'
import { MOST_TEXT } from '@/ai/list/plan'
import { SCREENS } from '@/ai/types'
import { claudeWorks, mayAsk, streamAnswer } from '@/server/ask'
import { claudeIsOn } from '@/server/read'
import { getAs, json, postAs } from '@/server/web'

const zId = z.string().max(80)
const zDay = z.number().int().min(0).max(100_000)
const zQuestion = z.object({
  text: z.string().trim().min(1).max(8000),
  context: z.object({ screen: z.enum(SCREENS), booking: zId, room: zId, thread: zId, day: zDay, nights: z.object({ from: zDay, to: zDay }) }).partial().default({}),
  file: z.union([z.object({ name: z.string().max(200), text: z.string().min(1).max(MOST_TEXT) }), z.object({ name: z.string().max(200), type: z.enum(['application/pdf', 'image/jpeg']), data: z.base64().min(1) })]).optional(),
  before: z.array(z.object({ asked: z.string().max(2000), said: z.string().max(4000) })).max(12).default([]),
})

/** Vercel takes at most 4.5 MB at once. */
const LARGEST = 4_400_000
/** Reading a long list takes minutes. */
export const maxDuration = 300

/** A question for Claude. The answer comes piece by piece. */
export const POST = postAs(zQuestion, async (me, q, r) => {
  if (!claudeIsOn()) return json({ error: 'Claude is not connected here.' }, 404)
  return (await mayAsk(me)) ? streamAnswer(me, q, r) : json({ error: 'Guest AI has answered as many hard questions as it may today. Simple orders still work.' }, 429)
}, LARGEST)
/** Whether the connection works, for the settings. */
export const GET = getAs(async me => (me.role === 'manager' ? claudeWorks() : json({ error: 'Only a manager can see this.' }, 403)))
