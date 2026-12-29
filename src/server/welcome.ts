// What Guest AI answers on the welcome page when somebody asks it something else than it has asked. With Claude it may talk freely, but only about what stands in guide/facts.ts. Nobody is signed in there, so there is nothing of any hotel to look up, and nothing it could do.
import 'server-only'
import { FACTS, factFor } from '@/guide/facts'
import type { Met } from '@/guide/met'
import type { Asks } from '@/guide/script'
import { client } from './ask'
import { query } from './db'
import { inPace } from './pace'
import { claudeIsOn } from './read'

export interface Welcomed {
  ok: true
  say: string
  /** What they have said to the question that was asked, in as few words as a button. Empty: nothing. */
  answer: string
}
const PER_MINUTE = 10
/** For the whole website and one day, because anybody can open the page. */
const PER_DAY = 400
const SLOW = 15_000
const LONGEST = 420

const WANTED: Record<Asks, string> = {
  name: 'their name',
  hotel: 'the name of their hotel',
  uses: 'whether they use Cloudbeds today: "yes", "no", "Paper or Excel", "Nothing yet", or the name of another program',
  bring: 'whether you shall bring everything over from Cloudbeds: "yes" or "later"',
  key: 'their key for Cloudbeds. They paste it into a field that you never see, so never ask them to say it or to write it to you. The answer can only be "later", if they do not want to do it now, or "practice", if they would rather see it with a practice hotel',
  first: 'what takes most of their time: "Messages from guests", "Cleaning", "Prices", "Bookings and check-in", or a few words of their own',
  heard: 'where they heard about Guest AI: "A friend", "Google", "Social media", "An event", or a few words of their own',
  end: 'where they want to go: "show me around" or "set up my hotel"',
}
const RULES = `You are Guest AI, the assistant inside a hotel management website with the same name. Somebody has just opened the welcome page. They are most likely the owner or manager of a hotel. You are getting to know them with five short questions, and they said something that was not a plain answer to the last one. Your words are read aloud by a voice and shown in large letters.

How you speak:
- One or two short sentences, at most 45 words together. Plain, warm and direct, like a good colleague at the front desk. No lists, no markdown, no emoji, no exclamation marks in a row.
- Answer what they asked and stop there. The question that is still open is repeated after your words by the page itself, so do not repeat it.
- Only what is written under "What is true" may be promised. If something is not there, say that you do not know it, or that it is not there yet. Never invent a price, a date, a customer or a feature.
- You cannot see, change or book anything here. All of that begins when they look around the demo hotel or set up their own.
- If they ask about something that has nothing to do with hotels or with you, say in one friendly sentence that hotels are what you know about.

What is true:
${FACTS.map(f => `- ${f.say}`).join('\n')}`

const SHAPE = {
  type: 'object',
  properties: {
    say: { type: 'string', description: 'What you say to them now.' },
    answer: { type: 'string', description: 'If their words also contain the answer to the open question, the answer itself in as few words as possible. Otherwise an empty string.' },
  },
  required: ['say', 'answer'],
  additionalProperties: false,
}

async function mayAsk(now: number): Promise<boolean> {
  return (await query(`insert into questions (who, day, asked) values ('welcome', $1, 1) on conflict (who, day) do update set asked = questions.asked + 1 where questions.asked < $2 returning asked`, [Math.floor(now / 86_400_000), PER_DAY])).rows.length > 0
}

export interface Asked {
  text: string
  asks: Asks
  met: Met
  before: { said: string; say: string }[]
}
export async function answerWelcome(q: Asked, from: string, now = Date.now()): Promise<Welcomed> {
  const own: Welcomed = { ok: true, say: factFor(q.text), answer: '' }
  if (!claudeIsOn() || !inPace(`welcome ${from}`, PER_MINUTE, { now }) || !(await mayAsk(now))) return own
  const known = Object.entries(q.met).map(([k, v]) => `${k}: ${v}`).join('\n')
  try {
    const m = await client()
      .beta.messages.stream(
        {
          model: 'claude-opus-5-6', max_tokens: 2000,
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
          output_config: { effort: 'low', format: { type: 'json_schema', schema: SHAPE } },
          system: [{ type: 'text', text: RULES, cache_control: { type: 'ephemeral' } }],
          messages: [
            ...q.before.flatMap(b => [{ role: 'user' as const, content: `They said: ${b.said}` }, { role: 'assistant' as const, content: JSON.stringify({ say: b.say, answer: '' }) }]),
            { role: 'user', content: `${known ? `What you know about them:\n${known}\n\n` : ''}The open question is ${WANTED[q.asks]}.\n\nThey said: ${q.text}` },
          ],
        },
        { signal: AbortSignal.timeout(SLOW) },
      )
      .finalMessage()
    if (m.stop_reason !== 'end_turn') return own
    const said = JSON.parse(m.content.flatMap(c => (c.type === 'text' ? [c.text] : [])).join('')) as Partial<Welcomed>
    if (typeof said.say !== 'string' || !said.say.trim()) return own
    return { ok: true, say: said.say.trim().replace(/\s+/g, ' ').slice(0, LONGEST), answer: typeof said.answer === 'string' ? said.answer.trim().slice(0, 80) : '' }
  } catch (e) {
    console.error('Claude did not answer on the welcome page:', e instanceof Error ? e.message : e)
    return own
  }
}
