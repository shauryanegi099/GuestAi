// Sentences to try. Each one was read before it is shown, so all of them work.
import type { Look } from '@/core/look'
import type { Actor } from '@/core/types'
import type { Screen } from '../types'
import { ideas } from './ideas'
import { read } from './understand'

const known = new WeakMap<Look, Map<string, string[]>>()

/** Whether this sentence leads to something right now, and not to a question back. */
export function works(look: Look, screen: Screen, by: Actor, text: string): boolean {
  const r = read(text, { look, by, context: { screen }, entries: [] })
  return !r.lost && !r.choose && !!(r.steps?.length || r.rows?.length || r.papers?.length || (/\?$/.test(text) && r.say))
}
/** Three sentences that work right now. */
export function examples(look: Look, screen: Screen, by: Actor): string[] {
  const all = known.get(look) ?? new Map<string, string[]>()
  known.set(look, all)
  const key = `${screen} ${by.id} ${by.role}`
  const had = all.get(key)
  if (had) return [...had]
  const out: string[] = []
  for (const text of new Set(ideas(look, screen, by))) {
    if (out.length === 3) break
    if (works(look, screen, by, text)) out.push(text)
  }
  all.set(key, out)
  return [...out]
}
