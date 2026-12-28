import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { dayOf, type Day } from '@/core/days'
import { press, sayDays, whyNot, type Rules } from '@/ui/span'

const TODAY = dayOf(2026, 12, 24)!
const day = (month: number, date: number, year = 2026) => dayOf(year, month, date)!
const stay: Rules = { mode: 'stay', today: TODAY, min: TODAY }
const none = { from: null, to: null }

test('the first press arrives, the second leaves', () => {
  expect(press(day(12, 28), 'from', none, stay)).toEqual({ from: day(12, 28), to: null, next: 'to' })
  expect(press(day(12, 31), 'to', { from: day(12, 28), to: null }, stay)).toEqual({ from: day(12, 28), to: day(12, 31), next: 'from' })
})

test('who comes another day stays as many nights as before', () => {
  expect(press(day(12, 26), 'from', { from: day(12, 24), to: day(12, 27) }, stay)).toEqual({ from: day(12, 26), to: day(12, 29), next: 'to' })
  // Not beyond the last day there is.
  expect(press(day(12, 30), 'from', { from: day(12, 24), to: day(12, 27) }, { ...stay, max: day(12, 31) })).toMatchObject({ from: day(12, 30), to: day(12, 31) })
})

test('a second press before the first one begins again there', () => {
  expect(press(day(12, 26), 'to', { from: day(12, 28), to: null }, stay)).toMatchObject({ from: day(12, 26), next: 'to' })
  expect(press(day(12, 28), 'to', { from: day(12, 28), to: null }, stay)).toEqual({ why: 'Leaving must be after arriving.' })
})

test('a full day cannot be the first night, but they can still leave on it', () => {
  const rules: Rules = { ...stay, info: d => (d === day(12, 31) ? { full: true } : undefined) }
  expect(press(day(12, 31), 'from', none, rules)).toEqual({ why: 'No room is free on the night of Thu 31 Dec.' })
  expect(press(day(12, 31), 'to', { from: day(12, 29), to: null }, rules)).toMatchObject({ to: day(12, 31) })
  expect(whyNot(day(12, 31), 'from', null, { ...rules, info: () => ({ full: true, says: 'no Two queens room is free' }) })).toBe('Thu 31 Dec: no Two queens room is free.')
})

test('who is here already can only leave another day', () => {
  const here = { from: day(12, 23), to: day(12, 26) }
  expect(press(day(12, 28), 'to', here, stay, true)).toEqual({ from: day(12, 23), to: day(12, 28), next: 'to' })
  expect(press(day(12, 23), 'to', here, stay, true)).toEqual({ why: 'Leaving must be after arriving.' })
})

test('days that are over or too far away say so', () => {
  expect(whyNot(day(12, 20), 'from', null, stay)).toBe('Sun 20 Dec has passed.')
  expect(whyNot(day(12, 26), 'from', null, { ...stay, min: day(12, 28) })).toBe('The earliest day is Mon 28 Dec.')
  // The last night is the one before the last day.
  expect(whyNot(day(12, 31), 'from', null, { ...stay, max: day(12, 31) })).toBe('The latest day is Wed 30 Dec.')
  expect(whyNot(day(12, 31), 'to', day(12, 30), { ...stay, max: day(12, 31) })).toBe(null)
  expect(whyNot(TODAY, 'to', null, stay)).toBe('The earliest day is Fri 25 Dec.')
})

test('from the first to the last day, both count, and it can be one day', () => {
  const span: Rules = { mode: 'span', today: TODAY }
  expect(press(day(12, 28), 'to', { from: day(12, 28), to: null }, span)).toMatchObject({ from: day(12, 28), to: day(12, 28) })
  expect(press(day(12, 28), 'from', none, { ...span, mode: 'day' })).toEqual({ from: day(12, 28), to: day(12, 28), next: 'from' })
})

test('the days in words', () => {
  const say = (from: Day | null, to: Day | null, mode: Rules['mode'] = 'stay') => sayDays({ from, to }, mode, TODAY)
  expect(say(null, null)).toBe('')
  expect(say(day(12, 28), null)).toBe('Mon 28 Dec')
  expect(say(day(12, 28), day(12, 29))).toBe('Mon 28 to Tue 29 Dec, 1 night')
  expect(say(day(12, 28), day(12, 30), 'span')).toBe('Mon 28 to Wed 30 Dec, 3 days')
  expect(say(day(12, 28), day(12, 28), 'span')).toBe('Mon 28 Dec, 1 day')
  expect(say(day(12, 28), day(12, 28), 'day')).toBe('Mon 28 Dec')
  expect(say(day(1, 8, 2027), day(1, 10, 2027))).toBe('Fri 8 to Sun 10 Jan, 2 nights')
  expect(say(day(12, 31), day(1, 2, 2027))).toBe('Thu 31 Dec to Sat 2 Jan, 2 nights')
  // Far away, the year has to be there.
  expect(say(day(12, 30, 2027), day(1, 2, 2028))).toMatch(/2027 to .*2028, 3 nights$/)
})

test('whatever they press, the days stay in order and inside the limits', async () => {
  const some = fc.integer({ min: -5, max: 60 }).map(n => TODAY + n)
  const all = fc.record({
    mode: fc.constantFrom('stay' as const, 'span' as const, 'day' as const),
    presses: fc.array(some, { minLength: 1, maxLength: 12 }),
    full: fc.uniqueArray(some, { maxLength: 20 }),
    max: fc.option(fc.integer({ min: 20, max: 50 }).map(n => TODAY + n), { nil: undefined }),
  })
  await fc.assert(
    fc.property(all, ({ mode, presses, full, max }) => {
      const rules: Rules = { mode, today: TODAY, min: TODAY, max, info: d => ({ full: full.includes(d) }) }
      let now: { from: Day | null; to: Day | null } = none
      let end: 'from' | 'to' = 'from'
      for (const d of presses) {
        const did = press(d, end, now, rules)
        if (did.why !== undefined) {
          expect(did.why).toMatch(/^\p{Lu}.*\.$/u)
          continue
        }
        const { from, to } = did
        expect(from).not.toBe(null)
        expect(from).toBeGreaterThanOrEqual(TODAY)
        expect(full).not.toContain(from)
        if (to !== null) {
          if (mode === 'stay') expect(to).toBeGreaterThan(from!)
          else expect(to).toBeGreaterThanOrEqual(from!)
          if (max !== undefined) expect(to).toBeLessThanOrEqual(max)
        }
        now = { from, to }
        end = mode === 'day' ? 'from' : did.next
      }
    }),
    { numRuns: 3000 },
  )
})
