// Days and times that somebody types into a field. A wrong day is worse than a question.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { dayOf, iso, sayTime, shortDate, longDay, weekdayName, type Day } from '@/core/days'
import { readDay, readTime } from '@/hotel/parts/when'
import type { Answer } from '@/ui/days'

/** Thursday, 24 December 2026 */
const TODAY = dayOf(2026, 12, 24)!
const day = (a: Answer<Day>) => ('ask' in a ? a.ask.map(d => iso(d)).join(' or ') : a.ok ? iso(a.value) : a.error)
const time = (a: Answer<number>) => ('ask' in a ? a.ask.map(t => sayTime(t)).join(' or ') : a.ok ? `${sayTime(a.value)}${a.value >= 1440 ? ' (next day)' : ''}` : a.error)

describe('a typed day', () => {
  it.each([
    ['8 jan', '2027-01-08'], ['8 January', '2027-01-08'], ['Jan 8', '2027-01-08'], ['january 8th', '2027-01-08'], ['8th of january 2027', '2027-01-08'], ['24 dec', '2026-12-24'],
    ['today', '2026-12-24'], ['tomorrow', '2026-12-25'], ['friday', '2026-12-25'], ['fri', '2026-12-25'], ['2026-12-28', '2026-12-28'],
    ['28.12.2026', '2026-12-28'], ['28.12.', '2026-12-28'], ['5.1.', '2027-01-05'], ['8.1.27', '2027-01-08'], ['28/12', '2026-12-28'], ['12/28', '2026-12-28'], ['12/28/2026', '2026-12-28'],
    // The same number twice has one meaning.
    ['1/1', '2027-01-01'], ['5/5/2027', '2027-05-05'],
    ['+3', '2026-12-27'], ['+ 3 nights', '2026-12-27'], ['+0', '2026-12-24'], [' 8 jan , ', '2027-01-08'],
  ])('%s', (text, want) => expect(day(readDay(text, TODAY))).toBe(want))
  it('counts from the arrival', () => {
    const from = dayOf(2027, 1, 8)!
    expect(day(readDay('+3', TODAY, from))).toBe('2027-01-11')
    expect(day(readDay('10 jan', TODAY, from))).toBe('2027-01-10')
  })
  it('asks when it can mean two days', () => {
    expect(day(readDay('08/01', TODAY))).toBe('2027-01-08 or 2027-08-01')
    expect(day(readDay('3/4/2027', TODAY))).toBe('2027-03-04 or 2027-04-03')
  })
  it.each([
    ['31 feb', 'That date does not exist.'], ['31/2', 'That date does not exist.'], ['45/13', 'That date does not exist.'], ['31.2.2027', 'That date does not exist.'],
    ['zorp', '"zorp" is not a date. Write 8 jan, friday or +3.'], ['', '"" is not a date. Write 8 jan, friday or +3.'], ['8', '"8" is not a date. Write 8 jan, friday or +3.'],
    ['a very long text that is certainly no date at all', '"a very long text that is…" is not a date. Write 8 jan, friday or +3.'],
  ])('says what is wrong with %j', (text, want) => expect(day(readDay(text, TODAY))).toBe(want))
  it('reads back every day in the words that the site itself uses', () => {
    for (let d = TODAY; d < TODAY + 400; d++) {
      expect(day(readDay(shortDate(d, TODAY), TODAY)), shortDate(d, TODAY)).toBe(iso(d))
      expect(day(readDay(`${weekdayName(d, true)} ${shortDate(d, TODAY)}`, TODAY)), longDay(d, TODAY)).toBe(iso(d))
      expect(day(readDay(iso(d), TODAY))).toBe(iso(d))
    }
  })
  it('never breaks, whatever stands in the field', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary', maxLength: 40 }), fc.stringMatching(/^[0-9 ./+a-z-]{0,14}$/)), text => {
        const a = readDay(text, TODAY)
        if ('ask' in a) expect(a.ask).toHaveLength(2)
        else if (a.ok) expect(Number.isInteger(a.value)).toBe(true)
        else expect(a.error.length).toBeLessThan(90)
      }),
      { numRuns: 3000 },
    )
  })
})

describe('a typed time', () => {
  it.each([
    ['3 pm', '3:00 pm'], ['3pm', '3:00 pm'], ['15:00', '3:00 pm'], ['15.30', '3:30 pm'], ['1530', '3:30 pm'], ['3:30 pm', '3:30 pm'], ['noon', '12:00 pm'], ['midnight', '12:00 am'], ['11 am', '11:00 am'], ['0:30', '12:30 am'], ['half past three pm', '3:30 pm'],
  ])('%s', (text, want) => expect(time(readTime(text))).toBe(want))
  it('asks for the half of the day', () => {
    expect(time(readTime('7'))).toBe('7:00 am or 7:00 pm')
    expect(time(readTime('7:15'))).toBe('7:15 am or 7:15 pm')
    expect(time(readTime('930'))).toBe('9:30 am or 9:30 pm')
  })
  it('knows that the small hours still belong to the day before', () => {
    expect(time(readTime('1 am', { late: true }))).toBe('1:00 am (next day)')
    expect(time(readTime('5 am', { late: true }))).toBe('5:00 am')
    expect(time(readTime('1 am'))).toBe('1:00 am')
  })
  it.each([
    ['25:00', 'That time does not exist.'], ['13 pm', 'That time does not exist.'], ['9:75', 'That time does not exist.'], ['zorp', '"zorp" is not a time. Write 3 pm or 15:00.'], ['', '"" is not a time. Write 3 pm or 15:00.'],
  ])('says what is wrong with %j', (text, want) => expect(time(readTime(text))).toBe(want))
  it('reads back every time in the words that the site itself uses', () => {
    for (let t = 0; t < 1440; t += 5) expect(readTime(sayTime(t)), sayTime(t)).toEqual({ ok: true, value: t })
  })
  it('never breaks, whatever stands in the field', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary', maxLength: 30 }), fc.stringMatching(/^[0-9 .:apmh]{0,8}$/)), text => {
        const a = readTime(text, { late: true })
        for (const t of 'ask' in a ? a.ask : a.ok ? [a.value] : []) expect(t >= 0 && t < 1680 && Number.isInteger(t)).toBe(true)
      }),
      { numRuns: 3000 },
    )
  })
})
