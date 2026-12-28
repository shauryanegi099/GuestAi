// A Claude that says what it is told to say, and remembers what it was asked.
import type { Beta } from '@anthropic-ai/sdk/resources/beta/beta'
import { talk, type Desk, type Params, type Piece, type Send, type Turn } from '@/ai/claude/talk'
import type { Context } from '@/ai/types'
import { Look } from '@/core/look'
import { report } from '@/core/report'
import type { HotelState } from '@/core/state'
import type { Actor, Entry } from '@/core/types'
import { LENA, NOW } from '../core/kit'

type Block = Beta.BetaContentBlock
export const text = (text: string) => ({ type: 'text', text, citations: null }) as Block
export const thinking = (signature: string) => ({ type: 'thinking', thinking: '', signature }) as Block
let n = 0
export const call = (name: string, input: unknown, id = `call_${++n}`) => ({ type: 'tool_use', id, name, input }) as Block
export const fallback = () => ({ type: 'fallback', from: { model: 'claude-opus-5-6' }, to: { model: 'claude-opus-4-8' } }) as unknown as Block
type Said = Block[] | { content: Block[]; stop_reason: string } | Error

export const deskOf = (h: HotelState, by: Actor = LENA, entries: Entry[] = [], now = NOW): Desk => {
  const look = Look.at(h, now)
  return { look, by, entries, older: async () => look, report: async (a, b) => report(look, a, b) }
}
/** Talks with a Claude that gives these answers, one after the other. */
export async function talkWith(desk: Desk, said: Said[], { ask = 'What now?', context = {} as Context, before = [] as Turn[] } = {}) {
  const asked: Params[] = []
  const told: Piece[] = []
  const send: Send = async (p, onText) => {
    asked.push(structuredClone(p))
    const a = said[asked.length - 1]
    if (!a) throw new Error('Claude was asked more often than expected')
    if (a instanceof Error) throw a
    const content = Array.isArray(a) ? a : a.content
    for (const c of content) if (c.type === 'text') for (const w of c.text.split(/(?<= )/)) onText(w)
    return { content, stop_reason: Array.isArray(a) ? (a.some(c => c.type === 'tool_use') ? 'tool_use' : 'end_turn') : a.stop_reason } as Beta.BetaMessage
  }
  const reply = await talk({ desk, text: ask, context, before, send, tell: p => told.push(p) })
  return { reply, asked, told }
}
/** What Claude got back for its last look-ups. */
export const answersIn = (p: Params) => {
  const m = p.messages.at(-1)!
  return (m.content as Beta.BetaToolResultBlockParam[]).map(r => ({ id: r.tool_use_id, text: r.content as string, bad: r.is_error === true }))
}
