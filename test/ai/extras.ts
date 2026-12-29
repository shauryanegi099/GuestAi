// One more word in a plain order. Either the answer shows it, or nothing is simply done.
import { ask, seen, type Told } from './kit'
import { hotelOf, type Order } from './orders'
import { strange } from './sense'

/** Words that turn an order around, or take away that it is one. The same plan as without them would be wrong. */
export const TURNS: readonly string[] = [
  'not', 'never', "don't", 'no', 'nobody', 'nothing', 'maybe', 'perhaps', 'probably', 'possibly', 'i think', 'i guess', 'if', 'if she agrees', 'unless', 'when she pays', 'whether', 'should i', 'can we', 'did we', 'why',
  'later', 'after lunch', 'next week', 'soon', 'tomorrow morning', 'in an hour', 'before noon', 'no wait', 'wait', 'actually', 'sorry', 'make that 212', 'i mean tomas', 'except', 'but', 'but not 118', 'or', 'or 212', 'almost', 'half', 'pretend', 'imagine', 'example', 'yesterday', 'once', 'nearly',
]
/** Something else that nobody asked about: another guest, room, amount, day, or no sense at all. */
export const MORE: readonly string[] = [
  'banana', 'instead', 'xylophone', 'tomas', 'amira', '212', '17', '$30', '20%', 'friday', '3 nights', 'king', 'and', 'and 212', 'and tomas', 'twice', 'without', 'with breakfast', 'for tomas', 'from 209', 'at 9 pm', 'two', 'all', 'everything', 'the others', 'only', 'floor 2', 'by card', 'minus 5', 'too much', 'over and over',
]
/** Where the words can stand: in front, behind, and once in between. Which place that is changes from order to order. */
function placesIn(words: readonly string[], n: number): number[] {
  return [0, words.length, 1 + (n % Math.max(1, words.length - 1))]
}
/** These were read by a person: here the word belongs to the order. */
const RIGHT = new Set(`
  swap elena and tomas from 209
  priya comes later at 5 pm
  raise prices 10% except in january
  set king to $125 except tomorrow
  elena stays until 17 sunday
  set king to $125 tomorrow 3 nights
  king costs the usual price again tomorrow 3 nights
  king costs the usual price again without tomorrow
  delete room no 4
  king costs the usual price again 3 nights tomorrow
  minimum stay 2 nights without on saturday
  minimum stay 2 nights except on saturday
`.split('\n').map(x => x.trim()).filter(Boolean))
const put = (words: readonly string[], at: number, more: string) => [...words.slice(0, at), more, ...words.slice(at)].join(' ')

/** The sentences that were acted on although a word was not understood. */
export function careless(orders: readonly Order[], extras: readonly string[]): { wrong: string[]; tried: number } {
  let tried = 0
  const wrong: string[] = []
  orders.forEach((o, i) => {
    const told: Told = hotelOf(o)
    const words = o.says.split(' ')
    const plain = JSON.stringify(ask(o.says, told).steps)
    extras.forEach((more, k) => {
      for (const at of placesIn(words, i + k)) {
        const says = put(words, at, more)
        const r = ask(says, told)
        tried++
        // Lost, a guess that waits for a yes, a question or an answer: nothing is done.
        if (!r.steps?.length || r.unsure || r.lost) continue
        const odd = strange(says, r, told)
        const same = TURNS.includes(more) && JSON.stringify(r.steps) === plain
        if (RIGHT.has(says)) continue
        if (odd.length || same) wrong.push(`${says} => ${seen(r, told)}${odd.length ? ` (${odd.join(' ')})` : ' (the same as without it)'}`)
      }
    })
  })
  return { wrong, tried }
}
