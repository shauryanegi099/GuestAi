// The conversation with Claude: it looks things up until it has an answer or a plan. How the words travel is somebody else's job, see src/server/ask.ts.
import type { Beta } from '@anthropic-ai/sdk/resources/beta/beta'
import type { BetaMessageStreamParams } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { z } from 'zod'
import { upperFirst } from '@/core/words'
import type { Context, Reply } from '../types'
import { masked } from './mask'
import { instructions, question, type Turn } from './prompt'
import { mentioned, toolsFor, type Desk, type Tool } from './tools'
import { Unclear } from './steps'

export type { Desk } from './tools'
export type { Turn } from './prompt'

/** What the person sees while they wait. again: forget the words so far, there is more to look up. */
export type Piece = { doing: string } | { text: string } | { again: true }
export type Params = Omit<BetaMessageStreamParams, 'stream'>
/** Sends one request and gives back the whole answer. Words are handed on as they come. */
export type Send = (p: Params, onText: (words: string) => void) => Promise<Beta.BetaMessage>
/** The answer broke off or cannot be read. Nothing of it was used, so asking again is safe. */
export class Broken extends Error {}
/** There is no usable answer, and another try would not help. */
export class Stuck extends Error {}

const MODEL = 'claude-opus-5-6'
/** How often Claude may look something up before it has to answer. */
const TURNS = 8
/** How often in a row an answer may be unusable. */
const FAILS = 2

function described(tools: readonly Tool[], desk: Desk) {
  return tools.map((t): Beta.BetaTool => {
    const { $schema: _, ...shape } = t.shape?.(desk.by.role) ?? z.toJSONSchema(t.args, { io: 'input' })
    return { name: t.name, description: t.help, input_schema: shape as Beta.BetaTool.InputSchema, eager_input_streaming: true }
  })
}

/** When a second model took over in the middle, what the first one thought and wanted to look up no longer counts. Its words do. */
function counts(content: readonly Beta.BetaContentBlock[]) {
  const at = content.findLastIndex(c => c.type === 'fallback')
  return content.filter((c, i) => i >= at || c.type === 'text' || c.type === 'fallback')
}

export async function talk({ desk, text, context, before, send, tell }: { desk: Desk; text: string; context: Context; before: readonly Turn[]; send: Send; tell: (p: Piece) => void }): Promise<Reply> {
  const tools = toolsFor(desk.by.role)
  const looked: string[] = []
  // Only ever added to. Claude's own thoughts in it belong to exactly this conversation.
  const words = question(desk.look, desk.by, text, context, before, desk.file)
  const { data, type } = desk.file ?? {}
  // A picture or a PDF stands before the words about it.
  const seen: Beta.BetaContentBlockParam[] = !data ? [] : type === 'application/pdf' ? [{ type: 'document', source: { type: 'base64', media_type: type, data } }] : [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }]
  const messages: Beta.BetaMessageParam[] = [{ role: 'user', content: seen.length ? [...seen, { type: 'text', text: words }] : words }]
  const params: Params = {
    model: MODEL, max_tokens: desk.file ? 40_000 : 16_000, output_config: { effort: 'medium' },
    // If a safety check stops the model by mistake, another one answers.
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: [{ type: 'text', text: instructions(desk.by.role), cache_control: { type: 'ephemeral' } }],
    cache_control: { type: 'ephemeral' },
    tools: described(tools, desk), messages,
  }

  let failed = 0
  for (let turn = 1; ; ) {
    let words = ''
    const again = (why: Error) => {
      if (words) tell({ again: true })
      if (++failed > FAILS) throw why
    }
    let m: Beta.BetaMessage
    try {
      m = await send({ ...params, ...(turn >= TURNS && { tool_choice: { type: 'none' as const } }) }, w => {
        words += w
        tell({ text: w })
      })
    } catch (e) {
      if (!(e instanceof Broken)) throw e
      again(e)
      continue
    }
    const content = counts(m.content)
    const calls = content.filter(c => c.type === 'tool_use')
    const say = content.flatMap(c => (c.type === 'text' ? [c.text] : [])).join('').trim()
    if (m.stop_reason === 'refusal') {
      if (words) tell({ again: true })
      return { say: 'I cannot help with that one.', looked }
    }
    if (m.stop_reason === 'end_turn' && say && !calls.length) return { say, ...mentioned(desk.look, say), looked }
    // Cut off, empty, or not in the agreed form. Nothing of it may be used.
    if (m.stop_reason !== 'tool_use' || !calls.length) {
      again(new Stuck(`Claude stopped with ${m.stop_reason}.`))
      continue
    }
    failed = 0
    turn++
    if (words) tell({ again: true })

    messages.push({ role: 'assistant', content })
    const results: Beta.BetaToolResultBlockParam[] = []
    for (const c of calls) {
      const back = (content: string, is_error = false) => results.push({ type: 'tool_result', tool_use_id: c.id, content, ...(is_error && { is_error }) })
      const t = tools.find(t => t.name === c.name)
      const a = t?.args.safeParse(c.input)
      if (!t || !a?.success) {
        back(t ? `Not in the agreed form: ${a?.error?.issues.slice(0, 3).map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}` : `There is no tool ${c.name}.`, true)
        continue
      }
      try {
        const about = t.about(a.data, desk.look)
        if (about) {
          tell({ doing: `Looking at ${about}` })
          if (!looked.includes(upperFirst(about))) looked.push(upperFirst(about))
        }
        const r = await t.run(a.data, desk)
        if (typeof r !== 'string') return { ...r.reply, looked }
        back(r)
      } catch (e) {
        if (!(e instanceof Unclear)) throw e
        back(masked(e.message, desk.look), true)
      }
    }
    messages.push({ role: 'user', content: results })
  }
}
