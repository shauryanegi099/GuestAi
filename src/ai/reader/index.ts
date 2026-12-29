// The reader: turns what a person says into an answer, a plan, a question back, or "lost". It runs in the browser and on the server.
import type { Look } from '@/core/look'
import type { Actor, Entry } from '@/core/types'
import type { Context, Reply } from '../types'
import { readGuests, type Attached } from '../list'
import { examples, works } from './examples'
import { remember } from './follow'
import { read } from './understand'

export function understand(text: string, x: { look: Look; by: Actor; context: Context; entries: readonly Entry[]; file?: Attached }): Reply {
  let r: Reply
  try {
    // A list of guests is no sentence.
    const all = x.file || text.includes('\n') ? readGuests(text, x.file, x.look, x.by) : null
    if (all) return all
    // "And tomorrow?" may come next.
    r = remember(read(text, x), text)
  } catch (e) {
    // Whatever went wrong, nobody should be left without an answer, and nothing may be done.
    console.error(e)
    r = { say: 'I did not understand that. Try it in other words, please.', lost: true }
  }
  // Somebody who was not understood, or who asks how something is done, sees how it could be said.
  if (!r.examples && (!r.lost || r.choose || r.draft)) return r
  const screen = x.context.screen ?? 'today'
  const own = (r.examples ?? []).filter(text => works(x.look, screen, x.by, text))
  return { ...r, examples: own.length ? own : examples(x.look, screen, x.by) }
}
export { answerTo } from './answer'
export { isList } from '../list'
export { draftFrom, type Found, type Missing } from './booking'
export { examples, works } from './examples'
export { offers } from './ideas'
export { prepared } from './prepared'
