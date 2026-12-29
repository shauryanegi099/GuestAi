import { expect, it } from 'vitest'
import { JOBS, step } from '@/core/jobs'
import { Look } from '@/core/look'
import { doAll, inspect, lively, must, NOW } from './kit'
import { play } from './play'

it('thousands of random things leave a small hotel correct', () => {
  const plain = lively()
  expect(inspect(plain)).toBe('')
  // Every second hotel charges taxes and a fee from the start.
  const from = Look.at(plain, NOW).today
  const taxed = must(doAll(plain, [
    step('setTax', { name: 'Sales tax', per: 'percent', amount: 8875, extras: true, from }),
    step('setTax', { name: 'City tax', per: 'person', amount: 1_50, most: 3, from }),
    step('setTax', { name: 'Resort fee', per: 'night', amount: 10_00, fee: true, from }),
    step('setExtra', { name: 'Breakfast', price: 14_00, per: 'both' }),
  ])).state
  expect(inspect(taxed)).toBe('')
  const all = new Map<string, number>()
  for (let seed = 1; seed <= 140; seed++) for (const [k, n] of play(seed % 2 ? plain : taxed, seed, 60)) all.set(k, (all.get(k) ?? 0) + n)
  // A test that never reaches a job proves nothing about it.
  for (const k of Object.keys(JOBS)) expect(all.get(k) ?? 0, `${k} was never done`).toBeGreaterThan(3)
}, 60_000)
