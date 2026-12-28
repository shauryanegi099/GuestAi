import { expect, it } from 'vitest'
import { JOBS } from '@/core/jobs'
import { inspect, lively } from './kit'
import { play } from './play'

it('thousands of random things leave a small hotel correct', () => {
  const start = lively()
  expect(inspect(start)).toBe('')
  const all = new Map<string, number>()
  for (let seed = 1; seed <= 140; seed++) for (const [k, n] of play(start, seed, 60)) all.set(k, (all.get(k) ?? 0) + n)
  // A test that never reaches a job proves nothing about it.
  for (const k of Object.keys(JOBS)) expect(all.get(k) ?? 0, `${k} was never done`).toBeGreaterThan(3)
}, 60_000)
