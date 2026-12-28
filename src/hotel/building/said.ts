// A whole building in one sentence, such as "3 floors, 14 rooms on each, corner building, pool". It is read again with every letter, so the hotel grows while somebody types.
import { MOST_FLOORS, SHARED_PARTS, type Form, type SharedPart } from '@/core/building'
import { readCount } from '@/core/read'
import { count, lowerFirst } from '@/core/words'
import { FORM_NAMES, MOST_ON_FLOOR, PART_NAMES, type Answers } from './plan'

const SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
/** "Twenty-four stories" becomes "24 stories". */
const inDigits = (text: string) =>
  text
    .replace(new RegExp(String.raw`\b(${TENS.join('|')})(?:[\s-]+(${SMALL.slice(1, 10).join('|')}))?\b`, 'g'), (_, ten: string, one?: string) => String((TENS.indexOf(ten) + 2) * 10 + (one ? SMALL.indexOf(one) : 0)))
    .replace(new RegExp(String.raw`\b(${SMALL.join('|')})\b`, 'g'), word => String(SMALL.indexOf(word)))
    .replace(/\ba dozen\b/g, '12')

const FLOOR = String.raw`(?:floors?|levels?|stor(?:e?y(?:ed|s)?|ied|ies))`
const ROOM = String.raw`(?:(?:guest|hotel|bed)?[\s-]?rooms?|units?|keys?|suites?)`
const FLOORS = new RegExp(String.raw`(\d+)[\s-]*${FLOOR}\b`)
const UPPER = /\bground[\s-]floor (?:and|plus|\+|with) (\d+)/
/** "3 x 14" */
const TIMES = new RegExp(String.raw`(\d+)\s*(?:${FLOOR})?\s*[x×*]\s*(\d+)`)
/** "14 rooms on each", "14 per floor", "14 rooms a floor" */
const EACH = new RegExp(String.raw`(\d+)\s*${ROOM}?\s*(?:(?:on|in|at|for)\s+)?(?:(?:each|every|per)(?:\s+(?:${FLOOR}|1))?|a\s+${FLOOR})\b`)
/** "each floor has 14" */
const EACH_HAS = new RegExp(String.raw`\b(?:each|every|per)\s*(?:${FLOOR}|1)?\s*(?:has|have|with|of|:)?\s*(\d+)`)
const TOTAL = new RegExp(String.raw`(\d+)\s*${ROOM}\b`)

const FORMS: readonly [Form, RegExp][] = [
  ['corner', /\bcorner\b|\bl[\s-]?shaped?\b|\bangled?\b/],
  ['u', /\bu[\s-]?shaped?\b|\bhorseshoe\b/],
  ['courtyard', /\bcourt\s?yard\b|\bpatio\b|\batrium\b|\bquadrangle\b|\bsquare\b/],
  ['tower', /\btowers?\b|\bhigh[\s-]?rise\b|\bskyscraper\b/],
  ['straight', /\bstraight\b|\blong\b|\brow\b|\bmotel\b|\brectang\w+/],
]
const PARTS: Record<SharedPart, string> = {
  reception: String.raw`reception|lobby|front[\s-]desk`,
  restaurant: String.raw`restaurants?|dining(?:\s?room)?|bar|cafe|bistro|breakfast\s(?:room|area)`,
  pool: String.raw`pools?|swimming`,
  hall: String.raw`ballroom|(?:event|conference|banquet|wedding|function|meeting)s?(?:\s(?:halls?|rooms?|spaces?|cent(?:er|re)))?`,
}

export interface Heard {
  answers: Answers
  /** So many rooms in all, when they do not fill the floors evenly. */
  rooms: number | null
  /** In the words of the questions, so that somebody sees what was understood. */
  heard: string[]
  error: string | null
}
export function heardIn(sentence: string, was: Answers): Heard {
  const text = inDigits(sentence.slice(0, 2000).toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu, ''))
  const answers = { ...was }
  const heard: string[] = []
  let error: string | null = null
  const take = (n: string | number, max: number, what: string): number | null => {
    const r = readCount(String(n), 1, max, what)
    if (!r.ok) error ??= r.error
    return r.ok ? r.value : null
  }

  const [times, upper, on] = [TIMES.exec(text), UPPER.exec(text), EACH.exec(text) ?? EACH_HAS.exec(text)]
  const floorsSaid = times?.[1] ?? (upper ? Number(upper[1]) + 1 : (FLOORS.exec(text)?.[1] ?? (/\bsingle[\s-]stor/.test(text) ? 1 : null)))
  const floors = floorsSaid === null ? null : take(floorsSaid, MOST_FLOORS, 'Floors')
  if (floors) {
    answers.floors = floors
    heard.push(count(floors, 'floor'))
  }
  const eachSaid = times?.[2] ?? on?.[1]
  const each = eachSaid ? take(eachSaid, MOST_ON_FLOOR, 'Rooms on each floor') : null
  let rooms: number | null = null
  if (each) {
    answers.perFloor = each
    heard.push(`${count(each, 'room')} on each`)
  } else if (!eachSaid) {
    const all = TOTAL.exec(text)?.[1]
    const total = all ? take(all, MOST_FLOORS * MOST_ON_FLOOR, 'Rooms') : null
    if (total) {
      // Without a word about the floors, their number only changes when so many rooms would look strange on them.
      if (!floors && (total < 4 * was.floors || total > MOST_ON_FLOOR * was.floors)) answers.floors = total < 4 * was.floors ? Math.max(1, Math.round(total / 8)) : Math.ceil(total / 40)
      const most = Math.ceil(total / answers.floors)
      if (most > MOST_ON_FLOOR) error ??= `At most ${MOST_ON_FLOOR} rooms fit on one floor.`
      else {
        answers.perFloor = most
        if (most * answers.floors > total) rooms = total
        heard.push(count(total, 'room'))
      }
    }
  }

  const form = FORMS.find(([, words]) => words.test(text))?.[0]
  if (form) {
    answers.form = form
    heard.push(lowerFirst(FORM_NAMES[form]))
  }
  if (/\bflat\b/.test(text)) {
    answers.roof = 'flat'
    heard.push('flat roof')
  } else if (/\b(?:pitched|gabled?|sloping|sloped|pointed|tiled)\b/.test(text)) {
    answers.roof = 'pitched'
    heard.push('pitched roof')
  }
  const shared = new Set(was.shared)
  for (const part of SHARED_PARTS) {
    if (new RegExp(String.raw`\b(?:no|not|without)(?:\s(?:an?|any))?\s(?:${PARTS[part]})\b`).test(text)) {
      shared.delete(part)
      heard.push(`no ${lowerFirst(PART_NAMES[part])}`)
    } else if (new RegExp(String.raw`\b(?:${PARTS[part]})\b`).test(text)) {
      shared.add(part)
      heard.push(lowerFirst(PART_NAMES[part]))
    }
  }
  answers.shared = SHARED_PARTS.filter(p => shared.has(p))
  return { answers, rooms, heard, error }
}
