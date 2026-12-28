import { describe, expect, it } from 'vitest'
import { dayOf } from '@/core/days'
import { Look } from '@/core/look'
import { report, totals } from '@/core/report'
import { percent } from '@/core/words'
import { understand } from '@/ai/reader'
import { AMIRA, demo, LENA, NOW } from '../core/kit'

const look = Look.at(demo(), NOW)
const { today } = look
const ask = (text: string, nights?: { from: number; to: number }, by = LENA) => understand(text, { look, by, context: { screen: 'reports', nights }, entries: [] })
const december = { from: dayOf(2026, 12, 1)!, to: dayOf(2027, 1, 1)! }
const lastWeek = { from: today - 7, to: today }
const newYear = { from: dayOf(2027, 1, 1)!, to: dayOf(2027, 1, 2)! }

describe('questions about how it goes', () => {
  const week = 'from Thu 17 Dec to Wed 23 Dec'
  it.each([
    ['compare it with the week before', 'from Thu 10 Dec to Wed 16 Dec'],
    ['and the week before?', 'from Thu 10 Dec to Wed 16 Dec'],
    ['compare with the previous week', 'from Thu 10 Dec to Wed 16 Dec'],
    ['is that better than last month', 'from Sun 1 Nov to Mon 30 Nov'],
    ['which room type sells best', `King sold the most ${week}`],
    ['which type sold the least', `Corner king sold the least ${week}`],
    ['revenue per room type', `King brought the most ${week}`],
    ['how much did we earn with king rooms', `King, ${week}`],
    ['how did the kings do last month', 'King, from Sun 1 Nov to Mon 30 Nov'],
    ['how much came in by card', `by card ${week}`],
    ['how much came in by bank transfer', 'No money came in by bank transfer'],
    ['where did our guests come from on weekends in november', 'on 8 nights between Fri 6 Nov and Sat 28 Nov'],
    ['what is our revpar', 'Counted over every room'],
    ['adr this month', 'for a sold night on average'],
    ['total revenue', `for rooms ${week}`],
    ['what will we earn next month', 'from Fri 1 Jan to Sun 31 Jan'],
    ['how is january looking', 'From Fri 1 Jan to Sun 31 Jan, the hotel is'],
    ['what was the worst night', `The worst night ${week} was`],
    ['how long do guests stay', `begin ${week}`],
    ['what is our average stay', 'nights on average'],
    ['give me the numbers for last week', 'from Mon 14 Dec to Sun 20 Dec'],
    ['what was our profit', 'Costs are not kept here'],
    ['how much tax do we owe', 'before tax'],
    ['export this as csv', 'Save a file'],
    ['can i download the report', 'Save a file'],
    ['make me a spreadsheet', 'Save a file'],
  ])('%s', (q, says) => {
    const r = ask(q, lastWeek)
    expect(r.say).toContain(says)
    expect(r.steps).toBeUndefined()
    expect(ask(q, lastWeek, AMIRA).say).not.toMatch(/\$|nights,/)
  })
  it('open the right months', () => {
    const november = { screen: 'reports', from: dayOf(2026, 11, 1)!, to: december.from }
    for (const q of ['show me november', 'show november in the reports', 'open the reports for november', 'show me last month', 'save november as excel']) expect(ask(q, lastWeek).show, q).toMatchObject(november)
    expect(ask('show me the calendar for november').show).toMatchObject({ ...november, screen: 'calendar' })
    expect(ask('show me next week').show).toMatchObject({ screen: 'reports', from: dayOf(2026, 12, 28)! })
    expect(understand('show me next week', { look, by: LENA, context: { screen: 'today' }, entries: [] }).show).toMatchObject({ screen: 'calendar' })
  })
  it('count weekends without the days between them', () => {
    const r = report(look, dayOf(2026, 11, 1)!, december.from)
    const cash = (days: number[]) => days.reduce((n, d) => n + (report(look, d, d + 1).money.find(m => m.text === 'Paid in cash')?.cents ?? 0), 0)
    const weekends = r.days.map(d => d.day).filter(d => [5, 6].includes(((d % 7) + 11) % 7))
    expect(weekends).toHaveLength(8)
    expect(ask('how much was paid in cash on weekends in november').say).toContain(look.money(cash(weekends)))
  })
})

describe('a question that names no time', () => {
  it('means the nights that the page shows', () => {
    for (const q of ['how full are we', 'how full is the hotel?', 'how many nights were sold', 'how much did we earn', 'what is our average price', 'where do our guests come from', 'what was the best night', 'which nights were the busiest'])
      for (const n of [december, lastWeek]) {
        const r = ask(q, n)
        expect(r.show, q).toMatchObject(n)
        expect(r.steps, q).toBeUndefined()
      }
    const t = totals(report(look, lastWeek.from, lastWeek.to).days)
    expect(ask('how full were we', lastWeek).say).toContain(`${percent(t.full!)} full`)
    expect(ask('how much did we earn', lastWeek).say).toContain(look.money(t.room))
    // Without a page that shows any it is about now, as before.
    expect(ask('how full are we').show).toMatchObject({ from: today, to: today + 1 })
  })
  it('but a time in the sentence always counts more', () => {
    for (const q of ['how full are we tonight', 'how full are we today', 'how full are we right now', 'how full are we now', 'how full is the hotel at the moment', 'are we full tonight'])
      expect(ask(q, lastWeek).show, q).toMatchObject({ from: today, to: today + 1 })
    expect(ask('how full were we yesterday', december).show).toMatchObject({ from: today - 1, to: today })
    expect(ask('how much did we earn last month', lastWeek).show).toMatchObject({ from: dayOf(2026, 11, 1)!, to: december.from })
  })
  it('means one night for everything, and many nights only for numbers', () => {
    expect(ask('which rooms are free', newYear).say).toContain('Fri 1 Jan')
    expect(ask('how many rooms are free', newYear).say).toContain('Fri 1 Jan')
    expect(ask('which rooms are free', december).show).toMatchObject({ from: today, to: today + 1 })
    expect(ask('is 210 free', newYear).say).toContain('Fri 1 Jan')
  })
  it('never changes what is done', () => {
    for (const q of ['close 204', '210 is clean', 'check in mei', 'raise the king price by 10%', 'book a king for Ann Lee']) expect(JSON.stringify([ask(q, newYear).steps, ask(q, december).steps]), q).toBe(JSON.stringify([ask(q).steps, ask(q).steps]))
  })
  it('opens the reports only for people who may see them', () => {
    expect(ask('how full are we this month').show?.screen).toBe('reports')
    expect(ask('how full are we this month', undefined, AMIRA).show?.screen).toBeUndefined()
  })
})
