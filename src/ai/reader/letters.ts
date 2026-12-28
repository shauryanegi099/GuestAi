// Turning what somebody says about a guest into words for the guest: "tell her that her room is ready" becomes "Hello Elena. Your room is ready."
import type { Booking } from '@/core/types'
import { first } from './help'
import type { Talk } from './talk'

const upper = (s: string) => s.replace(/^\s*\p{Ll}/u, c => c.toUpperCase())
const ended = (s: string) => (/[\p{L}\p{N})%$€£¥₹']$/u.test(s) ? s + '.' : s)
/** Without the quotes around it. */
export const unquoted = (text: string) => /^(["'])(.+)\1$/s.exec(text.trim())?.[2]!.trim() ?? text.trim()
/** "wants" → "want", "goes" → "go", "carries" → "carry" */
const base = (verb: string) => verb.replace(/ies$/, 'y').replace(/(sh|ch|ss|x|o|zz)es$/, '$1').replace(/([^s])s$/, '$1')
const IRREGULAR: Record<string, string> = { is: 'are', was: 'were', has: 'have', does: 'do' }
// After these, "her" is the person. Before anything else it is something she has.
const AFTER_HER = /^(to|at|in|on|for|by|with|and|or|but|if|when|that|the|a|an|not|now|today|tomorrow|tonight|soon|back|about|as|until|before|after|from|it|up|out|here|there|later|again|we|you|i|please)$/i
const MODAL = /^(can|could|will|would|should|must|may|might|shall|cannot|can't|won't|did|had|does|didn't|hadn't|also|just|still|already|only|never|always|now|then)$/i

/** From "she" to "you". Only pronouns and the verbs right after them change, all other words stay as they were typed. */
function toYou(text: string, many = false): string {
  const parts = text.split(/(\s+)/)
  const word = (i: number) => (parts[i] ?? '').replace(/[.,!?;:]+$/, '')
  const out = [...parts]
  for (let i = 0; i < parts.length; i += 2) {
    const w = word(i).toLowerCase()
    const mark = (parts[i] ?? '').slice(word(i).length)
    const next = word(i + 2)
    if (w === 'she' || w === 'he' || w === 'they') {
      out[i] = 'you' + mark
      const verb = next.toLowerCase()
      const skip = MODAL.test(verb) && !['does', 'did', 'had'].includes(verb)
      if (Object.hasOwn(IRREGULAR, verb)) out[i + 2] = IRREGULAR[verb] + (parts[i + 2] ?? '').slice(next.length)
      else if (w !== 'they' && !skip && /[^s]s$/.test(verb)) out[i + 2] = base(next) + (parts[i + 2] ?? '').slice(next.length)
    } else if (/^(she|he)'s$/.test(w) || w === "they're") out[i] = 'you are' + mark
    else if (/^(she|he|they)'ll$/.test(w)) out[i] = 'you will' + mark
    else if (/^(she|he|they)'d$/.test(w)) out[i] = 'you would' + mark
    else if (w === "they've") out[i] = 'you have' + mark
    else if (w === 'him' || w === 'them') out[i] = 'you' + mark
    else if (w === 'her') out[i] = (mark || !next || AFTER_HER.test(next) ? 'you' : 'your') + mark
    else if (w === 'his' || w === 'their') out[i] = 'your' + mark
    else if (w === 'hers' || w === 'theirs') out[i] = 'yours' + mark
    else if (w === 'herself' || w === 'himself' || w === 'themselves') out[i] = 'yourself' + mark
    else if (w === 'i' || w === "i'm" || w === "i'll" || w === "i've" || w === "i'd") out[i] = 'I' + (parts[i] ?? '').slice(1)
  }
  const said = out.join('')
  // "their rooms are ready", said to each of them
  return many ? said.replace(/\byour rooms are\b/gi, 'your room is') : said
}

/** The words themselves, as a sentence for the guest. Text in quotes is left exactly as it is. */
export function sentence(text: string, many = false): string {
  const quoted = unquoted(text)
  if (quoted !== text.trim()) return quoted
  const said = text.trim().replace(/^(that|saying|:|,)\s+/i, '')
  return ended(upper(toYou(said, many)))
}
export const hello = (name: string, text: string) => `Hello ${name}. ${text}`
export const letter = (t: Talk, b: Booking, text: string, many = false) => hello(first(t, b), sentence(text, many))
const GREETS = /^(hello|hi|hey|dear|good (morning|afternoon|evening|day))\b/i
/** What somebody has written word by word goes out like that. Only its first letter and its end are put right, and nobody is greeted twice. */
export function asWritten(name: string, text: string): string {
  const said = ended(upper(unquoted(text)))
  const calls = said.toLowerCase().startsWith(name.toLowerCase()) && /^\s*[,:!.]/.test(said.slice(name.length))
  return calls || GREETS.test(said) ? said : hello(name, said)
}

/** "ask her if she wants breakfast" becomes "Do you want breakfast?" */
export function asQuestion(text: string): string {
  const said = toYou(text.trim().replace(/[?.!]+$/, ''))
  const asked = (s: string) => upper(s.trim()) + '?'
  const turned = (rest: string): string | null => {
    const m = /^(you|your\s+\S+|we|it|there|the\s+\S+)\s+(are|were|is|was|can|could|will|would|should|must|may|have to|have been|have got)\b\s*(.*)$/is.exec(rest)
    if (m) return /^have to$/i.test(m[2]!) ? `do ${m[1]} have to ${m[3]}` : /^have /i.test(m[2]!) ? `have ${m[1]} ${m[2]!.slice(5)} ${m[3]}` : `${m[2]} ${m[1]} ${m[3]}`
    return /^you\s/i.test(rest) ? `do ${rest}` : null
  }
  const yesNo = /^(if|whether)\s+(.*)$/is.exec(said)
  if (yesNo) {
    const q = turned(yesNo[2]!)
    return q ? asked(q) : `We would like to know if ${yesNo[2]}.`
  }
  const open = /^((?:when|where|why|who|what|how|which)(?:\s+(?:time|many|much|long|late|early|people|day|room))*)\s+(.*)$/is.exec(said)
  if (open) {
    const q = turned(open[2]!)
    return asked(`${open[1]} ${q ?? open[2]}`)
  }
  const to = /^(not\s+)?to\s+(.*)$/is.exec(said)
  if (to) return to[1] ? `Please do not ${to[2]}.` : `Could you please ${to[2]}?`
  const something = /^(for|about)\s+(.*)$/is.exec(said)
  if (something) return something[1]!.toLowerCase() === 'for' ? `Could you please give us ${something[2]}?` : `We have a question about ${something[2]}.`
  return asked(said)
}
