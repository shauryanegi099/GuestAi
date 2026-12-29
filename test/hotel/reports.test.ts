import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { dayOf, iso, partsOf, type Day } from '@/core/days'
import { isLive, Look } from '@/core/look'
import { report, totals, type DayNumbers } from '@/core/report'
import { count, percent } from '@/core/words'
import {
  answerOf, barLabel, barsOf, beforeText, beginsAt, csv, datesOf, figuresOf, fileOf, fullest, grainOf, MOST, monthsIn, nameOf, paramsOf, partsFrom, periodOf, PRESETS, readPeriod, same, shifted, standsOut, stepText, sum, tenseOf, typeName, whyNot,
  type Period, type Preset,
} from '@/hotel/screens/reports/view'
import { book, demo, doOne, lively, must, NOW, tiny } from '../core/kit'
import { dice, play } from '../core/play'

const day = (y: number, m: number, d: number): Day => dayOf(y, m, d)!
const TODAY = day(2026, 12, 24)
const at = (from: Day, to: Day): Period => ({ from, to })

describe('the nights of a report', () => {
  it('have names, and the arrows move by the same length', () => {
    expect(periodOf('month', TODAY)).toEqual(at(day(2026, 12, 1), day(2027, 1, 1)))
    expect(periodOf('before', day(2027, 1, 3))).toEqual(at(day(2026, 12, 1), day(2027, 1, 1)))
    expect(periodOf('last7', TODAY)).toEqual(at(day(2026, 12, 17), TODAY))
    expect(periodOf('next7', TODAY)).toEqual(at(TODAY, day(2026, 12, 31)))
    expect(periodOf('year', TODAY)).toEqual(at(day(2026, 1, 1), day(2027, 1, 1)))
    // February is shorter, and March is whole again.
    const [jan, feb] = [at(day(2028, 1, 1), day(2028, 2, 1)), at(day(2028, 2, 1), day(2028, 3, 1))]
    expect(shifted(jan, 1)).toEqual(feb)
    expect(shifted(feb, -1)).toEqual(jan)
    expect(shifted(at(day(2026, 1, 1), day(2027, 1, 1)), -1)).toEqual(at(day(2025, 1, 1), day(2026, 1, 1)))
    expect(shifted(at(TODAY - 7, TODAY), -1)).toEqual(at(TODAY - 14, TODAY - 7))
    expect([monthsIn(feb), monthsIn(at(TODAY, TODAY + 30)), monthsIn(at(day(2026, 10, 1), day(2027, 1, 1)))]).toEqual([1, 0, 3])
  })
  it('there and back is the same place, whatever was chosen', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: TODAY - 900, max: TODAY + 700 }), fc.integer({ min: 1, max: MOST }), (from, n) => {
        const p = at(from, from + n)
        const [on, back] = [shifted(p, 1), shifted(p, -1)]
        expect(on.from).toBe(p.to)
        expect(back.to).toBe(p.from)
        // 30 nights can land on exactly one month. From there on it goes month by month.
        if (!!monthsIn(on) === !!monthsIn(p)) expect(shifted(on, -1)).toEqual(p)
        if (!!monthsIn(back) === !!monthsIn(p)) expect(shifted(back, 1)).toEqual(p)
      }),
      { numRuns: 400 },
    )
  })
  it('are said in words', () => {
    const say = (p: Period) => datesOf(p, TODAY)
    expect(say(at(day(2026, 12, 21), day(2026, 12, 28)))).toBe('21 to 27 December')
    expect(say(at(day(2026, 12, 28), day(2027, 1, 4)))).toBe('28 December to 3 January')
    expect(say(periodOf('month', TODAY))).toBe('December')
    expect(say(shifted(periodOf('month', TODAY), -1))).toBe('November')
    expect(say(at(day(2025, 11, 1), day(2025, 12, 1)))).toBe('November 2025')
    expect(say(periodOf('year', TODAY))).toBe('2026')
    expect(say(at(TODAY, TODAY + 1))).toBe('Thu 24 Dec')
    expect(stepText(periodOf('month', TODAY), -1)).toBe('The month before')
    expect(stepText(periodOf('year', TODAY), 1)).toBe('The year after')
    expect(stepText(periodOf('last7', TODAY), -1)).toBe('7 nights back')
    expect(stepText(at(TODAY, TODAY + 1), 1)).toBe('1 night on')
    expect(beforeText(shifted(periodOf('month', TODAY), -1), TODAY)).toBe('in November')
    expect(beforeText(at(TODAY - 14, TODAY - 7), TODAY)).toBe('the 7 nights before')
    expect(beforeText(at(TODAY - 1, TODAY), TODAY)).toBe('the night before')
    expect(beforeText(at(day(2025, 1, 1), day(2026, 1, 1)), TODAY)).toBe('in 2025')
  })
  it('come from the address, and what makes no sense there is not there', () => {
    const l = Look.at(demo(), NOW)
    const month = { ...periodOf('month', l.today), preset: 'month' }
    expect(readPeriod({}, l, null)).toEqual(month)
    expect(readPeriod({}, l, 'last7')).toEqual({ ...periodOf('last7', l.today), preset: 'last7' })
    expect(readPeriod({ show: 'next14' }, l, 'last7').preset).toBe('next14')
    for (const bad of [{ show: 'toString' }, { from: '2026-12-21' }, { from: '2026-12-21', to: '2026-12-20' }, { from: 'x', to: 'y' }, { from: '1990-01-01', to: '1990-01-05' }, { from: '2026-01-01', to: '2028-01-01' }, { from: '2032-01-01', to: '2032-01-02' }])
      expect(readPeriod(bad, l, null), JSON.stringify(bad)).toEqual(month)
    const own = readPeriod({ from: '2026-12-02', to: '2026-12-09' }, l, null)
    expect(own).toEqual({ from: day(2026, 12, 2), to: day(2026, 12, 10), preset: null })
    expect(nameOf(own, l.today)).toBe('2 to 9 December')
    expect(paramsOf(own)).toEqual({ from: '2026-12-02', to: '2026-12-09' })
    // The arrows lead back to where "This month" begins, and then it is called that again.
    for (const k of Object.keys(PRESETS) as Preset[]) expect(nameOf(readPeriod(paramsOf(periodOf(k, l.today)) as Record<string, string>, l, null), l.today)).toBe(PRESETS[k])
  })
  it('begin where the hotel begins, and end where nobody can book', () => {
    const l = Look.at(tiny(), NOW)
    const first = beginsAt(l)
    expect(whyNot(l, at(first, first + 7), -1)).toContain('The first night here is')
    expect(whyNot(l, at(first + 1, first + 8), -1)).toBeNull()
    expect(whyNot(l, at(l.today, l.today + 7), 1)).toBeNull()
    expect(whyNot(l, at(l.today + 724, l.today + 731), 1)).toContain('later')
  })
})

/** The same numbers in the plainest way there is: every room on every night, and every bill line by line. */
function byHand(l: Look, p: Period) {
  let [rooms, sold, closed, cents] = [0, 0, 0, 0]
  const [types, sources] = [new Map<string, number>(), new Map<string, number>()]
  const add = (m: Map<string, number>, k: string) => void m.set(k, (m.get(k) ?? 0) + 1)
  for (let d = p.from; d < p.to; d++) {
    for (const r of l.h.all('rooms')) {
      if (d < r.since || (r.until !== null && d >= r.until)) continue
      rooms++
      const b = l.hadOn(r.id, d)
      if (b === null) closed++
      if (!b) continue
      sold++
      add(types, l.typeOn(r, d))
      add(sources, b.source)
    }
    for (const b of l.unplaced())
      if (d >= Math.max(b.from, l.today) && d < b.to) {
        sold++
        add(types, b.typeId)
        add(sources, b.source)
      }
  }
  for (const b of l.h.all('bookings').filter(isLive)) for (const n of l.bill(b).nights) if (n.day >= p.from && n.day < p.to) cents += n.cents
  return { rooms, sold, closed, cents, types, sources }
}
const check = (l: Look, p: Period) => {
  const r = report(l, p.from, p.to)
  const [t, hand] = [totals(r.days), byHand(l, p)]
  expect([t.rooms, t.sold, t.closed, t.room]).toEqual([hand.rooms, hand.sold, hand.closed, hand.cents])
  // What is shown adds up: the bars, the rooms, the sources, the table.
  const bars = barsOf(r.days, l.today)
  expect([bars.reduce((n, b) => n + b.sold, 0), bars.reduce((n, b) => n + b.cents, 0), bars.reduce((n, b) => n + b.to - b.from, 0)]).toEqual([hand.sold, hand.cents, p.to - p.from])
  for (const [slices, counted] of [[r.types, hand.types], [r.sources, hand.sources]] as const) {
    const { rows, unused } = partsFrom(slices, k => k)
    expect(rows.reduce((n, x) => n + x.cents, 0) + unused).toBe(hand.cents)
    expect(unused).toBe(t.unused)
    expect(Object.fromEntries(rows.filter(x => x.nights).map(x => [x.key, x.nights]))).toEqual(Object.fromEntries(counted))
    if (hand.sold) expect(rows.reduce((n, x) => n + x.share, 0)).toBeCloseTo(1, 9)
    for (const x of rows) if (x.average !== null) expect(Math.abs(x.average * x.nights - x.cents)).toBeLessThanOrEqual(x.nights / 2)
  }
  return ''
}

describe('the numbers of a report', () => {
  it('are the same when every room and every bill is counted by hand', () => {
    const l = Look.at(demo(), NOW)
    for (const k of Object.keys(PRESETS) as Preset[]) if (k !== 'year') check(l, periodOf(k, l.today))
    check(l, at(l.today - 3, l.today + 4))
  })
  it('also after any day at the desk', () => {
    for (const seed of [3, 11, 27]) {
      const d = dice(seed)
      play(lively(), seed, 60, (h, now = NOW) => {
        const l = Look.at(h, now)
        const from = l.today - d.int(0, 20)
        return check(l, at(from, from + d.int(1, 40)))
      })
    }
  })
  it('are explained with the numbers themselves', () => {
    const l = Look.at(demo(), NOW)
    const p = periodOf('last7', l.today)
    const [t, was] = [totals(report(l, p.from, p.to).days), totals(report(l, p.from - 7, p.from).days)]
    const f = Object.fromEntries(figuresOf(t, was, 'USD').map(x => [x.key, x]))
    expect(f.sold!.value).toBe(`${t.sold} of ${t.rooms - t.closed}`)
    expect(f.perSold!.how).toContain(`${sum(t.room - t.unused, 'USD')} divided by ${count(t.sold, 'night')} sold.`)
    expect(f.perSold!.value).toBe(l.money(Math.round((t.room - t.unused) / t.sold)))
    expect(f.perRoom!.how).toContain(`divided by all ${count(t.rooms - t.closed, 'night')}`)
    expect(f.room!.was).toBe(sum(was.room, 'USD'))
    expect(answerOf(t, was, p, l.today)).toEqual({ main: `${percent(t.full!)} full`, more: expect.stringMatching(/^, (up from|down from|as before)/) as string })
    expect(answerOf(t, was, { from: p.from, to: p.to + 1 }, l.today)).toEqual({ main: `${percent(t.full!)} full so far`, more: '' })
    expect([sum(98_50, 'USD'), sum(999_99, 'USD'), sum(1234_56, 'USD'), sum(123456, 'JPY')]).toEqual(['$98.50', '$999.99', '$1,235', '¥123,456'])
  })
  it('never say that it was full when one room was empty, or empty when one was sold', () => {
    expect([percent(1), percent(0.999), percent(0.5), percent(0.001), percent(0)]).toEqual(['100%', '99%', '50%', '1%', '0%'])
  })
  it('are easy to read, also when they are large', () => {
    expect([count(1, 'night'), count(999, 'night'), count(1715, 'night'), count(1234567, 'night'), count(1000, 'person', 'people')]).toEqual(['1 night', '999 nights', '1,715 nights', '1,234,567 nights', '1,000 people'])
    const month: DayNumbers = { day: TODAY - 1, rooms: 1800, sold: 1362, closed: 85, room: 15371600, unused: 0, other: 0, taxes: 0, received: 0 }
    expect(barLabel(barsOf([month], TODAY)[0]!, 'USD')).toBe('Wed 23 Dec: 79% full, 1,362 of 1,715 rooms, 85 closed, $153,716')
    expect(figuresOf(totals([month]), null, 'USD').map(f => f.value)).toEqual(['$153,716', '$112.86', '$89.63', '1,362 of 1,715'])
  })
  it('of a hotel without rooms, and of one where every room is closed', () => {
    const none = totals([])
    expect(answerOf(none, null, at(TODAY - 1, TODAY), TODAY).main).toBe('No rooms yet')
    const shut: DayNumbers = { day: TODAY - 1, rooms: 4, sold: 0, closed: 4, room: 0, unused: 0, other: 0, taxes: 0, received: 0 }
    expect(answerOf(totals([shut]), null, at(TODAY - 1, TODAY), TODAY).main).toBe('All rooms closed')
    expect(barLabel(barsOf([shut], TODAY)[0]!, 'USD')).toBe('Wed 23 Dec: Closed, 4 rooms')
    expect(figuresOf(none, null, 'USD').map(f => f.value)).toEqual(['$0', '$0', '$0', '0 of 0'])
  })
})

describe('the bars', () => {
  const l = Look.at(demo(), NOW)
  const days = (p: Period) => report(l, p.from, p.to).days
  it('are nights, weeks or months, and every night is in exactly one', () => {
    expect([1, 31, 62, 63, 189, 190, 366].map(grainOf)).toEqual(['night', 'night', 'night', 'week', 'week', 'month', 'month'])
    const year = barsOf(days(periodOf('year', l.today)), l.today)
    expect(year.map(b => b.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    expect(year.at(-1)).toMatchObject({ name: 'December', when: 'now', from: day(2026, 12, 1), to: day(2027, 1, 1) })
    const weeks = barsOf(days(at(l.today - 50, l.today + 30)), l.today)
    expect(weeks.every((b, i) => i === 0 || (partsOf(b.from).weekday === 1 && b.from === weeks[i - 1]!.to))).toBe(true)
    expect(Math.max(...weeks.map(b => b.to - b.from))).toBe(7)
  })
  it('say their night, and the fullest one speaks first', () => {
    const bars = barsOf(days(periodOf('last7', l.today)), l.today)
    const top = bars[fullest(bars)]!
    expect(bars.every(b => b.full! <= top.full!)).toBe(true)
    expect(barLabel(top, 'USD')).toBe(`${l.day(top.from)}: ${percent(top.full!)} full, ${top.sold} of ${top.rooms - top.closed} rooms${top.closed ? `, ${top.closed} closed` : ''}, ${sum(top.cents, 'USD')}`)
    const month = barsOf(days(periodOf('month', l.today)), l.today)
    expect(month.filter(b => b.month).map(b => b.month)).toEqual(['Dec'])
    expect(month.find(b => b.when === 'now')!.from).toBe(l.today)
    expect(fullest([])).toBe(0)
  })
  it('what stands out is true', () => {
    for (const k of Object.keys(PRESETS) as Preset[]) {
      const p = periodOf(k, l.today)
      const found = standsOut(l, days(p), p)
      if (tenseOf(p, l.today) === 'over' && found) expect(found.night).toBeNull()
      if (found?.night == null) continue
      const low = days(p).find(d => d.day === found.night)!
      expect(low.day).toBeGreaterThanOrEqual(l.today)
      for (const d of days(p)) if (d.day >= l.today) expect(low.sold / (low.rooms - low.closed)).toBeLessThanOrEqual(d.sold / (d.rooms - d.closed))
    }
    expect(standsOut(l, days(at(l.today + 600, l.today + 607)), at(l.today + 600, l.today + 607))).toBeNull()
  })
})

describe('the files for a spreadsheet', () => {
  it('cannot do anything there, whatever a name is', () => {
    const lines = csv([['=1+1', '+49 30', '-5', '@SUM(A1)', '\tx', '  =cmd|calc', '＝1', 'Müller, "Bo"', 'two\nlines', -12.5, 3]]).slice(1)
    expect(lines).toBe(`'=1+1,'+49 30,'-5,'@SUM(A1),"'\tx",'  =cmd|calc,'＝1,"Müller, ""Bo""","two\nlines",-12.5,3\r\n`)
  })
  it('have every night, and add up to what the page says', () => {
    const l = Look.at(demo(), NOW)
    const p = periodOf('last7', l.today)
    const r = report(l, p.from, p.to)
    const { name, text } = fileOf(l, r, 'nights')
    expect(name).toBe(`Presque Isle Hotel, every night, ${iso(p.from)} to ${iso(p.to - 1)}.csv`)
    const [heads, ...rows] = text.slice(1).trim().split('\r\n').map(x => x.split(','))
    expect(rows).toHaveLength(7)
    // The names of the columns have a comma in them, and stand in quotes.
    expect(heads!.join(',')).toBe('Night,Sold,Free,Closed,"From rooms, USD","Of that paid and not slept, USD","Other on the bills, USD","Money that came in, USD"')
    const t = totals(r.days)
    expect(rows.reduce((n, x) => n + Number(x[1]), 0)).toBe(t.sold)
    expect(Math.round(rows.reduce((n, x) => n + Number(x[4]), 0) * 100)).toBe(t.room)
    expect(rows.every(x => Number(x[1]) + Number(x[2]) + Number(x[3]) === l.rooms.length)).toBe(true)
  })
  it('of the room types keep a dangerous name harmless, and the name of the hotel fits a file', () => {
    let h = tiny()
    h = must(doOne(h, 'setType', { type: 'a', name: '=HYPERLINK("x")' } as never)).state
    h = must(doOne(h, 'setHotel', { name: 'A/B: "Hotel"' })).state
    const today = Look.at(h, NOW).today
    h = book(h, 'Ann Lee', 'a', today, today + 3, { room: 'r1', source: 'Phone' }).h
    const l = Look.at(h, NOW)
    const { name, text } = fileOf(l, report(l, today, today + 3), 'types')
    expect(name).toBe(`A B Hotel, room types, ${iso(today)} to ${iso(today + 2)}.csv`)
    expect(text).toContain(`"'=HYPERLINK(""x"")",3,300,100`)
    expect(typeName(l)('gone')).toBe('A type that is gone')
    expect(fileOf(l, report(l, today, today + 3), 'sources').text).toContain('Phone,3,300,100')
  })
  it('two periods are the same only when both ends are', () => {
    expect([same(at(1, 2), at(1, 2)), same(at(1, 2), at(1, 3))]).toEqual([true, false])
  })
})
