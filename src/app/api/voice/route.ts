import { z } from 'zod'
import { LONGEST_SENTENCE, spoken } from '@/server/voice'
import { addressOf, json, post } from '@/server/web'

// One sentence as sound. Without a key for Google's voices there is none, and the browser reads by itself.
export const POST = post(z.strictObject({ text: z.string().trim().min(1).max(LONGEST_SENTENCE) }), async ({ text }, r) => {
  const sound = await spoken(text, addressOf(r))
  return sound ? new Response(sound, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } }) : json({ ok: false, error: 'There is no voice here.' }, 404)
})
