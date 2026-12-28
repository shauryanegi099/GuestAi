// "Not", "maybe", "if", "later", "no wait": with a word like that, no order is simply done.
import { describe, expect, test } from 'vitest'
import { careless, TURNS } from './extras'
import { ASKED_FIRST, DONE_AT_ONCE } from './orders'

const all = [...DONE_AT_ONCE, ...ASKED_FIRST]
describe('a word that turns an order around', () => {
  const size = Math.ceil(TURNS.length / 4)
  for (let i = 0; i < 4; i++) test(TURNS.slice(i * size, (i + 1) * size).join(', ').slice(0, 60), () => {
    const { wrong, tried } = careless(all, TURNS.slice(i * size, (i + 1) * size))
    expect(tried).toBeGreaterThan(1000)
    expect(wrong).toEqual([])
  })
})
