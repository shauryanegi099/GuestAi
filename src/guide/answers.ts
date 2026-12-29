// What it says when somebody asks something while they are shown around. The hotel is here already, so it can answer about the hotel too.
import type { Reply } from '@/ai/types'
import { aloud } from '@/hotel/frame/said'
import { factFor } from './facts'

const LATER = 'Yes, I can do that. I first show you what would happen, and you say yes. Try it as soon as we are through.'
const LONGEST = 260
/** reply: how the hotel's own reader has understood it, or null as long as that is not here yet. */
export function answerIn(text: string, reply: Reply | null): string {
  if (!reply || reply.lost) return factFor(text)
  if (reply.steps?.length || reply.choose?.length || reply.draft || reply.text) return LATER
  const says = aloud({ state: 'answer', reply, plan: undefined, did: [], error: '' } as unknown as Parameters<typeof aloud>[0])
  return says && says.length <= LONGEST ? says : reply.say || factFor(text)
}
/** They have seen enough. */
export const endsTour = (text: string) => /\b(?:(?:skip|stop|end|leave|finish|close|quit|cancel) (?:the |this )?tour|(?:that'?s|that is|i have seen|i'?ve seen) enough|no more|let me (?:try|do) it(?: myself)?|i want to try(?: it)?(?: myself)?|good ?bye|bye)\b/i.test(text)
