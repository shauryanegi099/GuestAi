// "Book these guests": a list that came as a file or was pasted, and a sentence about it.
import type { Look } from '@/core/look'
import type { Actor } from '@/core/types'
import { count, list } from '@/core/words'
import type { Reply } from '../types'
import { MOST, NO_WISHES, planList, type Wishes } from './plan'
import { daysIn, guestsIn, isList, listIn, PAGE, type Usual } from './read'
import { lineOf } from '../reader/booking'

export { isList, PAGE }

/** What somebody attaches to a sentence. text: every line of a table, with a tab between two cells, or the words of a letter. data: a picture or a PDF, which only Claude can read. */
export interface Attached {
  name: string
  text?: string
  type?: 'application/pdf' | 'image/jpeg'
  data?: string
}

const CAREFUL = /\b(?:not|no|except|but|if|unless|only|vips?|famil(?:y|ies)|couples?|kids|children|singles?|others?|rest|first|then|half|some|those|who|which|whoever|best|quiet|upgrade|swap)\b/i
const USUAL = new Set('book reserve these those guest guests people person list file everyone everybody all them assign give allocate room rooms in the attached attachment for please make booking bookings reservation reservations according to automatically auto from this each every one a an put arriving arrivals coming come are is here group and import add check with on of at by it have get their my our can you could now new names name into up set same as said take read use hotel system night nights day days stay staying want need should will be there who'.split(' '))
/** What an instruction wants for everybody. rest: the words that nobody here understands. */
export function wishesIn(text: string, look: Look): { wishes: Wishes; rest: string[] } {
  // Every line is something that was said later than the one below it.
  const all = text.split('\n').map(line => inOne(line, look))
  const said = <K extends keyof Wishes>(k: K): Wishes[K] => (all.find(x => x.wishes[k] !== NO_WISHES[k]) ?? all[0]!).wishes[k]
  return { wishes: { type: said('type'), people: said('people'), floor: said('floor'), near: said('near'), rooms: said('rooms') }, rest: all.flatMap(x => x.rest) }
}
function inOne(text: string, look: Look): { wishes: Wishes; rest: string[] } {
  const wishes: Wishes = { ...NO_WISHES }
  let s = text
  const take = (what: RegExp) => {
    const m = what.exec(s)
    if (m) s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`
    return m
  }
  if (take(/\b(?:without|do(?:n'?t| not) (?:assign|give)(?: them)?)(?: any| a)? rooms?(?: yet| numbers?)?\b/i)) wishes.rooms = false
  if (take(/\b(?:(?:close|near|next) to (?:each other|one another)|near (?:each other|one another)|side by side|together|as close as possible|on the same floor|(?:rooms )?in a row)\b/i)) wishes.near = true
  const floors = look.rooms.map(r => r.floor)
  const m = take(/\b(?:on |in )?(?:the )?(?:(ground|first|second|third|fourth|fifth|top|upper|lower|\d{1,2}(?:st|nd|rd|th)?) floor|floor (\d{1,2}))\b/i)
  if (m) {
    const said = (m[1] ?? m[2])!.toLowerCase()
    const n = { ground: Math.min(...floors), lower: Math.min(...floors), top: Math.max(...floors), upper: Math.max(...floors), first: 1, second: 2, third: 3, fourth: 4, fifth: 5 }[said] ?? parseInt(said, 10)
    wishes.floor = floors.includes(n) ? n : null
    if (wishes.floor === null) return { wishes, rest: [m[0].trim()] }
  }
  if (CAREFUL.test(s)) return { wishes, rest: [s.trim()] }
  const x = lineOf(s, look)
  wishes.type = x.draft.type
  wishes.people = x.draft.people
  const rest = [x.draft.name, ...x.rest].flatMap(w => w.split(/\s+/)).map(w => w.replace(/[^\p{L}\p{N}'-]+/gu, '')).filter(w => w && !USUAL.has(w.toLowerCase()))
  return { wishes, rest }
}

/** What this program finds in a file by itself. */
export const fileList = (file: Attached | undefined, look: Look, usual: Usual = { from: null, to: null }) => (file?.text ? guestsIn(file.text, look, usual) : null)

/** The bookings for a list, or a sentence that says what is missing. lost: Claude may understand more of it. null: there is no list here at all. */
export function readGuests(text: string, file: Attached | undefined, look: Look, by: Actor): Reply | null {
  if (by.role === 'cleaner') return file ? { say: 'Only the front desk can book guests.' } : null
  const typed = file ? null : listIn(text, look)
  if (!file && !typed) return null
  const words = typed ? typed.words : text
  if (file?.data) return { say: 'I can read a PDF or a picture only when Claude is connected. Save the list as Excel, CSV or Word, or copy it and paste it here.', lost: true }
  const usual = daysIn(words, look)
  const found = guestsIn(typed ? typed.list : (file?.text ?? ''), look, usual)
  const { wishes, rest } = wishesIn(words, look)
  if (!found.guests.length)
    return { say: found.unclear.length ? `I cannot book from this list yet. ${found.unclear[0]} ${usual.from === null ? 'You can say the nights beside it, for example: arriving Friday for 2 nights.' : ''}`.trim() : 'I find no guests in this. A list needs a name in each line, and the days they arrive and leave.', lost: true }
  if (found.guests.length > MOST) return { say: `These are ${count(found.guests.length, 'guest')}. I can book up to ${MOST} at once, so please send the list in parts.` }
  const p = planList(look, by, found.guests, wishes)
  // What was left aside comes first: nobody should agree to less than they said without knowing it.
  const first = rest.length ? `I did not understand ${list(rest.slice(0, 4).map(w => `"${w}"`))}, so nothing of that is in here.` : ''
  const extra = [
    found.unclear.length ? `${found.unclear.length === 1 ? 'One line is' : `${found.unclear.length} lines are`} left out. ${found.unclear.slice(0, 3).join(' ')}` : '',
    found.cancelled ? `${count(found.cancelled, 'cancelled booking')} left out.` : '',
    found.priced && p.steps.length ? 'The prices are the ones of the hotel, not the ones in the list.' : '',
  ]
  const say = [first, p.say, ...extra].filter(Boolean).join(' ')
  const lost = rest.length > 0 || found.unclear.length > 0
  const nights = { from: Math.min(...found.guests.map(g => g.from)), to: Math.max(...found.guests.map(g => g.to)) }
  return { say, ...(p.steps.length && { steps: p.steps }), unsure: true, ...(p.rows.length && { rows: p.rows }), show: nights, ...(lost && { lost }) }
}
