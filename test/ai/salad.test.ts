// Words in any order, halves of two orders, and orders that are not finished: the reader always answers, and it only acts when every word belongs to what it does.
import { describe, expect, test } from 'vitest'
import { VOCABULARY } from '@/ai/reader/words'
import { run } from '@/core/run'
import type { Reply } from '@/ai/types'
import { AMIRA, demo, LENA, lively, MARCO, NOW, tiny } from '../core/kit'
import { dice, type Dice } from '../core/play'
import { dune, HARUKA, KENJI, RAMI, SALMA, seaside } from './hotels'
import { ask, seen, untidy, type Told } from './kit'
import { ASKED_FIRST, DONE_AT_ONCE, hotelOf } from './orders'
import { strange } from './sense'

/** Whether something would happen without a yes. */
function acts(r: Reply, { h = demo(), now = NOW, by = LENA }: Told): boolean {
  if (!r.steps?.length || r.unsure || r.lost) return false
  const o = run(h, r.steps, { now, by, seed: 'salad', via: 'ai' })
  return !o.ok || !o.done.some(d => d.asks)
}
/** What is wrong with the answer to this, or nothing. */
function faults(says: string, told: Told): string[] {
  try {
    const r = ask(says, told)
    const odd = acts(r, told) ? strange(says, r, told) : []
    return [...odd.map(w => `${says} => ${seen(r, told)} (${w})`), ...untidy(r, told).map(x => `${says} => ${x}`)]
  } catch (e) {
    return [`${says} => threw ${String(e)}`]
  }
}

const NUMBERS = ['2', '3', '7', '12', '17', '30', '100', '$20', '15%', '5 pm', '14:30', 'noon', 'friday', 'tomorrow', '8 january', 'until sunday', 'tonight', '2 people', '3 nights', '1.1.', '31 february']
function words(d: Dice, { h = demo() }: Told): string[] {
  const names = [...h.all('guests').map(g => g.name), ...h.all('staff').map(s => s.name)].flatMap(n => n.split(' '))
  const rooms = h.all('rooms').map(r => r.number)
  const types = h.all('types').map(x => x.name)
  const vocabulary = [...VOCABULARY]
  return Array.from({ length: d.int(2, 11) }, () => {
    const kind = d.int(0, 9)
    return kind < 5 ? d.one(vocabulary) : kind < 6 ? d.one(names) : kind < 8 ? d.one(rooms) : kind < 9 ? d.one(NUMBERS) : d.one(types)
  })
}

const hotels: [string, Told][] = [
  ['demo, manager', {}],
  ['demo, desk', { by: MARCO }],
  ['demo, cleaner', { by: AMIRA }],
  ['tiny', { h: tiny() }],
  ['lively', { h: lively() }],
  ['by the sea', { h: seaside(), by: HARUKA }],
  ['by the sea, cleaner', { h: seaside(), by: KENJI }],
  ['in the dunes', { h: dune(), by: SALMA }],
  ['in the dunes, cleaner', { h: dune(), by: RAMI }],
]
describe('words in any order', () => {
  test.each(hotels)('%s', (_, told) => {
    const d = dice(7)
    expect(Array.from({ length: 400 }, () => words(d, told).join(' ')).flatMap(s => faults(s, told))).toEqual([])
  })
})

const all = [...DONE_AT_ONCE, ...ASKED_FIRST].map(o => ({ ...o, told: hotelOf(o), words: o.says.split(' ') }))
const shuffled = (d: Dice, list: readonly string[]) => {
  const left = [...list]
  return Array.from({ length: left.length }, () => left.splice(d.int(0, left.length - 1), 1)[0]!)
}
test('the first half of one order and the second half of another one', () => {
  const d = dice(11)
  const wrong = Array.from({ length: 1500 }, () => {
    const [a, b] = [d.one(all), d.one(all)]
    return faults([...a.words.slice(0, d.int(1, a.words.length)), ...b.words.slice(d.int(0, b.words.length - 1))].join(' '), a.told)
  }).flat()
  expect(wrong).toEqual([])
})
test('the words of an order, shuffled', () => {
  const d = dice(13)
  expect(Array.from({ length: 1000 }, () => {
    const a = d.one(all)
    return faults(shuffled(d, a.words).join(' '), a.told)
  }).flat()).toEqual([])
})
test('orders that are still being typed', () => {
  expect(all.flatMap(a => Array.from({ length: a.says.length }, (_, i) => a.says.slice(0, i + 1)).filter((_, i) => i % 2 === 0).flatMap(s => faults(s, a.told)))).toEqual([])
})
