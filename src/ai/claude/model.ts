// Which Claude answers. Whoever runs the server chooses it with CLAUDE_MODEL, by its short name or its full one.
import type { BetaMessageStreamParams } from '@anthropic-ai/sdk/resources/beta/messages/messages'

export const MODELS = {
  opus: { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', second: true },
  sonnet: { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', second: true },
  // For this one Anthropic has no second model that could take over, and the request may not ask for one.
  haiku: { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', second: false },
  fable: { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', second: true },
} as const
export type Model = (typeof MODELS)[keyof typeof MODELS]
export const USUAL: Model = MODELS.opus

/** null when no such model is known here. Nothing chosen means the usual one. */
export function modelFrom(chosen: string | undefined): Model | null {
  const c = chosen?.trim().replace(/^["']|["']$/g, '').trim().toLowerCase()
  if (!c) return USUAL
  return Object.entries(MODELS).find(([short, m]) => c === short || c === m.id || c === m.name.toLowerCase() || c === m.name.toLowerCase().replace('claude ', ''))?.[1] ?? null
}

/** The part of a request that depends on the model. If a safety check stops it by mistake, a second one answers, where there is one. */
export const asking = (m: Model): Pick<BetaMessageStreamParams, 'model' | 'betas' | 'fallbacks'> => ({ model: m.id, ...(m.second && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }) })
