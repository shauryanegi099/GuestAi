// Another guest, room, amount or day, or a word without any sense: it is never left out in silence.
import { describe, expect, test } from 'vitest'
import { careless, MORE } from './extras'
import { ASKED_FIRST, DONE_AT_ONCE } from './orders'

const all = [...DONE_AT_ONCE, ...ASKED_FIRST]
describe('one more thing in an order', () => {
  const size = Math.ceil(MORE.length / 4)
  for (let i = 0; i < 4; i++) test(MORE.slice(i * size, (i + 1) * size).join(', ').slice(0, 60), () => {
    const { wrong, tried } = careless(all, MORE.slice(i * size, (i + 1) * size))
    expect(tried).toBeGreaterThan(1000)
    expect(wrong).toEqual([])
  })
})
