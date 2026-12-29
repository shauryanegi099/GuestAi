import { z } from 'zod'
import { chatOf, chatsOf, removeChat, saveChat } from '@/server/chats'
import { getAs, json, postAs } from '@/server/web'

const zId = z.string().regex(/^[\w-]{6,40}$/)
const zText = z.string().max(20_000)
const zTurn = z.strictObject({
  id: zId,
  at: z.number().int().min(0),
  asked: zText,
  file: z.string().max(200),
  state: z.enum(['answer', 'done', 'no', 'failed', 'stopped']),
  reply: z.looseObject({ say: zText, go: z.boolean().optional() }).nullable(),
  did: z.array(zText).max(2000),
  error: zText,
  careful: z.boolean(),
})
const zAsk = z.union([
  z.strictObject({ chat: zId, known: z.boolean(), version: z.number().int().min(0), turns: z.array(zTurn).min(1).max(60) }),
  z.strictObject({ remove: zId }),
])
/** Vercel takes at most 4.5 MB at once. */
const LARGEST = 4_400_000

/** All chats of whoever asks, or with ?id= what was said in one of them. */
export const GET = getAs(async (me, q) => {
  const id = q.get('id')
  if (id === null) return { chats: await chatsOf(me) }
  const turns = await chatOf(me, id)
  return turns ? { turns } : json({ error: 'This chat was deleted.' }, 404)
})
/** Saves what is new in a chat, or deletes one. */
export const POST = postAs(zAsk, async (me, q) => ('remove' in q ? (await removeChat(me, q.remove), { ok: true }) : saveChat(me, q)), LARGEST)
