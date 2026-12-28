// The words on the button of a plan.
import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buttonFor } from '@/ai/button'
import { step, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { demo, doAll, lively, NOW } from '../core/kit'
import { anyStep, dice } from '../core/play'

const PEEK = process.env.PEEK
describe('the words on a button', () => {
  const l = Look.at(demo(), NOW)
  const named = (name: string) => l.h.all('bookings').find(b => l.name(b) === name && b.status !== 'cancelled')!.id
  const room = (number: string) => l.roomNumbered(number)!.id
  it('name the action', () => {
    const elena = step('moveGuest', { booking: named('Elena Ruiz'), room: room('207') })
    const close = step('block', { room: room('109'), from: l.today, to: l.today + 4, why: 'Air conditioning' })
    const tell = step('message', { booking: named('Elena Ruiz'), text: 'Hello' })
    for (const [steps, say] of [
      [[elena], 'Move Elena to 207'],
      [[elena, close], 'Move Elena to 207 and close 109'],
      [[elena, close, tell], 'Move Elena to 207 and 2 more'],
      [[close, tell], 'Close 109 and send the message'],
      [[tell], 'Send the message'],
      [[tell, tell], 'Send 2 messages'],
      [[step('seeId', { booking: named('Priya Nair'), seen: true }), step('checkIn', { booking: named('Priya Nair') })], 'ID seen and check in to 118'],
      [[step('clean', { room: room('118'), to: 'clean' })], '118 is clean'],
      [['118', '119', '120'].map(n => step('clean', { room: room(n), to: 'clean' })), 'Change 3 rooms'],
      [[step('pay', { booking: named('Priya Nair'), cents: 22400, how: 'card' }), step('checkOut', { booking: named('Priya Nair') })], 'Record $224.00 and check out Priya'],
    ] as [Step[], string][]) expect(buttonFor(l, steps)).toBe(say)
  })
  const jobs = new Set<JobName>()
  /** The same 12,000 plans in six parts, so that a busy computer does not run out of time. */
  const PARTS = [1, 2, 3, 4, 5, 6]
  it.each(PARTS)('fit and make sense for every job, also in long plans, part %i', part => {
    const h = part % 2 ? demo() : lively()
    const d = dice(part)
    const look = Look.at(h, NOW)
    for (let i = 0; i < 2000; i++) {
      const steps: Step[] = []
      let now = h
      for (let k = d.int(1, 4); k > 0; k--) {
        const s = anyStep(Look.at(now, NOW), d)
        const o = doAll(now, [s])
        if (!o.ok) continue
        now = o.state
        steps.push(s)
        jobs.add(s.job)
      }
      if (!steps.length) continue
      const say = buttonFor(look, steps)
      if (PEEK) appendFileSync(PEEK, `${say}\n`)
      expect(say.length).toBeGreaterThan(3)
      expect(say.length).toBeLessThanOrEqual(44)
      expect(say).toMatch(/^[\p{Lu}\d\p{Lo}]/u)
      expect(say).not.toMatch(/undefined|null|\[object|NaN/)
    }
    if (part === PARTS.at(-1)) expect(jobs.size).toBeGreaterThan(40)
  })
})
