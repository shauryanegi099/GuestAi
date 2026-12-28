// The Prices page: how full a night is, which nights are meant, what would change, and that exactly this happens after a yes.
import { expect, test } from 'vitest'
import { isWeekend, weekday } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { Look, rateId } from '@/core/look'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { RoomType } from '@/core/types'
import * as v from '@/hotel/screens/prices/view'
import { book, demo, LENA, lively, must, NOW, tiny } from '../core/kit'
import { dice, play } from '../core/play'

const l = Look.at(demo(), NOW)
const [king, queens, corner] = l.types as [RoomType, RoomType, RoomType]
const { today } = l
const one = (day = today + 3, type = king): v.Choice => ({ types: [type.id], from: day, to: day, week: 'all' })
const typed = (text: string | null, how: v.How = 'set', unit: v.Typed['unit'] = 'percent'): v.Typed => ({ how, text, unit })
const after = (x: Look, steps: readonly Step[]) => Look.at(must(run(x.h, steps, { now: x.now, by: LENA, seed: 'p' })).state, x.now)
/** Prices and shortest stays of all types over the nights anybody can see. */
const all = (x: Look) => new Map(x.types.flatMap(t => Array.from({ length: 70 }, (_, i) => today + i).map(d => [rateId(t.id, d), [x.price(t.id, d), x.minStay(t.id, d)]] as const)))
const fits = (r: v.Result, x: Look) => {
  const [was, is] = [all(x), all(after(x, r.steps))]
  for (const [id, [price, stay]] of was) {
    expect(is.get(id)![0], id).toBe(r.next.get(id) ?? price)
    expect(is.get(id)![1], id).toBe(r.stays.get(id) ?? stay)
  }
}

test('a glass is never fuller than full, and its parts are the rooms', () => {
  const look = (h: HotelState, now = NOW) => {
    const x = Look.at(h, now)
    for (const t of x.types)
      for (let d = x.today - 3; d < x.today + 40; d++) {
        const c = v.cellOf(x, t, d)
        expect(c.sold).toBeGreaterThanOrEqual(0)
        expect(c.sold).toBeLessThanOrEqual(1)
        expect(c.closed).toBeLessThanOrEqual(1)
        expect(c.own).toBe(c.price !== t.price)
        const says = v.cellSays(x, t, d)
        expect(says).not.toMatch(/undefined|NaN|null|Infinity|\u2013|\u2014/)
        expect(says.startsWith(t.name)).toBe(true)
      }
    return ''
  }
  look(demo(), NOW)
  for (let seed = 0; seed < 6; seed++) play(lively(), 7100 + seed, 40, look)
})
test('words for what is left', () => {
  expect([5, 1, 0, -2].map(v.leftText)).toEqual(['5 left', '1 left', 'full', '2 too many'])
  expect(v.cellSays(l, king, today)).toMatch(/^King, tonight, \$\d+/)
})
test('what is heard has the words of the screen in their order', () => {
  const all = l.types.flatMap(t => Array.from({ length: 60 }, (_, i) => ({ t, d: today + i, c: v.cellOf(l, t, today + i) })))
  const [plain, idea, own] = [all.find(x => !x.c.idea && !x.c.own && x.c.left > 0 && x.c.stay === 1)!, all.find(x => x.c.idea && !x.c.own && x.c.stay === 1)!, all.find(x => !x.c.idea && x.c.own && x.c.stay === 1)!]
  const $ = (cents: number) => l.money(cents, true)
  expect(v.cellSays(l, plain.t, plain.d).endsWith(`, ${$(plain.c.price)}, ${plain.c.left} left of ${plain.c.total}`)).toBe(true)
  expect(v.cellSays(l, idea.t, idea.d)).toContain(`, ${$(idea.c.price)}, ${idea.c.left} left, ${$(idea.c.idea!.price)} suggested, `)
  expect(v.cellSays(l, own.t, own.d).endsWith(`, usually ${$(own.t.price)}`)).toBe(true)
  // While somebody types, the cell shows the new price, and says so.
  expect(v.cellSays(l, idea.t, idea.d, { price: 12_300, stay: 2 })).toContain(`, $123, 2+ nights, was ${$(idea.c.price)}, ${idea.c.left} left of ${idea.c.total}`)
  expect(v.cellSays(l, king, today - 1)).toMatch(/^King, [^$]+, (\d+ free of 28|full)$/)
  expect(v.nightSays(l, king, today)).toMatch(/^Tonight, \d+ left, \$\d+/)
  expect(v.nightSays(l, idea.t, idea.d)).toContain(`${idea.c.left} left, ${$(idea.c.price)}, ${$(idea.c.idea!.price)} suggested, `)
})

test('from one night to another one, in every direction', () => {
  const [a, b] = [{ type: corner.id, day: today + 5 }, { type: king.id, day: today + 1 }]
  expect(v.between(l, a, b)).toEqual(v.between(l, b, a))
  expect(v.between(l, a, b)).toMatchObject({ types: l.types.map(t => t.id), from: today + 1, to: today + 5 })
  expect(v.between(l, { type: null, day: today }, { type: null, day: today }).types).toHaveLength(l.types.length)
  expect(v.isOne(v.between(l, a, a))).toBe(true)
})
test('days of the week', () => {
  const c = (week: v.Week): v.Choice => ({ types: [king.id], from: today, to: today + 27, week })
  expect(v.meant(l, c('all')).days).toHaveLength(28)
  expect(v.meant(l, c('weekend')).days).toHaveLength(8)
  expect(v.meant(l, c('work')).days).toHaveLength(20)
  expect(v.meant(l, c('weekend')).days.every(isWeekend)).toBe(true)
  for (const w of v.WEEKS.slice(3)) {
    const { days } = v.meant(l, c(w.key))
    expect(days).toHaveLength(4)
    expect(days.every(d => weekday(d) === Number(w.key))).toBe(true)
  }
  expect(v.WEEKS.map(w => w.text)).toContain('Mondays')
  expect(v.WEEKS[3]!.text).toBe('Mondays')
})
test('nights that are over and types that are gone are not meant', () => {
  expect(v.meant(l, { types: ['gone', king.id], from: today - 4, to: today + 1, week: 'all' })).toMatchObject({ types: [king], days: [today, today + 1] })
  expect(v.resultOf(l, LENA, one(today - 1), typed('90')).error).toBe('That night has passed.')
  expect(v.resultOf(l, LENA, { ...one(), from: today - 5, to: today - 2 }, typed('90')).error).toBe('Those nights have passed.')
  expect(v.resultOf(l, LENA, { ...one(), types: [] }, typed('90')).error).toBe('Choose a room type.')
  expect(v.resultOf(l, LENA, { types: [king.id], from: today, to: today, week: isWeekend(today) ? 'work' : 'weekend' }, typed('90')).error).toBe('No nights match that.')
})
test('names of what is chosen', () => {
  expect(v.typesText(l, [])).toBe('No room type')
  expect(v.typesText(l, [king.id])).toBe('King')
  expect(v.typesText(l, [king.id, queens.id])).toBe('King and Two queens')
  expect(v.typesText(l, l.types.map(t => t.id))).toBe('All room types')
  expect(v.nightsText(l, today, today)).toBe('Tonight')
  expect(v.nightsText(l, today + 8, today + 37)).toBe('Fri 1 to Sat 30 Jan')
  expect(v.nightsText(l, today + 1, today + 8)).toBe('Fri 25 Dec to Fri 1 Jan')
})

test('one price', () => {
  const day = today + 4
  const now = l.price(king.id, day)
  expect(v.firstText(l, one(day), 'set')).toBe(String(now / 100))
  const none = v.resultOf(l, LENA, one(day), typed(null))
  expect(none).toMatchObject({ count: 0, error: '', steps: [] })
  expect(none.says).toMatch(/left\. |Full\. /)
  expect(v.resultOf(l, LENA, one(day), typed('  ')).error).toBe('')
  expect(v.resultOf(l, LENA, one(day), typed(String(now / 100))).error).toBe('That is the price already.')
  const r = v.resultOf(l, LENA, one(day), typed('107.50'))
  expect(r).toMatchObject({ count: 1, error: '', odd: '' })
  expect(r.next.get(rateId(king.id, day))).toBe(10750)
  expect(v.doText(r, 'set', false)).toBe('Change the price')
  fits(r, l)
})
test('something that is no price', () => {
  for (const text of ['abc', '1.2.3', '-5', '0', '.', '1e5', '99999999999999']) {
    const r = v.resultOf(l, LENA, one(), typed(text))
    expect(r.error, text).not.toBe('')
    expect(r.steps).toEqual([])
    expect(r.count).toBe(0)
  }
})
test('a slip is said, and can be done anyway', () => {
  const r = v.resultOf(l, LENA, one(today + 4), typed('12'))
  expect(r).toMatchObject({ count: 1, error: '', odd: '$12 is far from the usual $98 for King.' })
  expect(v.doText(r, 'set', true)).toBe('Change it anyway')
  expect(v.doText(r, 'set', false)).toBe('Change the price')
})
test('up and down, by percent and by money', () => {
  const c: v.Choice = { types: l.types.map(t => t.id), from: today, to: today + 13, week: 'all' }
  const up = v.resultOf(l, LENA, c, typed('10', 'raise'))
  expect(up.count).toBe(42)
  for (const [id, cents] of up.next) expect(cents % 100, id).toBe(0)
  expect(up.says).toMatch(/^Now \$98 to \$154, then \$108 to \$169\.$/)
  expect(v.doText(up, 'raise', false)).toBe('Change 42 prices')
  fits(up, l)
  const down = v.resultOf(l, LENA, c, typed('5', 'lower', 'money'))
  expect(down.next.get(rateId(king.id, today))).toBe(l.price(king.id, today) - 500)
  fits(down, l)
  expect(v.resultOf(l, LENA, c, typed('99', 'lower', 'money')).error).toBe('King costs $98, so it cannot go down by $99.')
  expect(v.resultOf(l, LENA, c, typed('-10', 'raise')).error).toBe('Choose lower instead of a minus.')
  expect(v.resultOf(l, LENA, c, typed('-10', 'lower')).error).toBe('It goes down already, without a minus.')
  expect(v.resultOf(l, LENA, c, typed('100', 'raise')).says).toMatch(/^That is a large change\. .* goes up to \$/)
  expect(v.resultOf(l, LENA, { ...c, to: today, types: [king.id] }, typed('0.1', 'raise')).error).toBe('No price would change with that.')
})
test('the shortest stay', () => {
  const c = { ...one(today + 8), to: today + 9 }
  const r = v.resultOf(l, LENA, c, typed('3', 'stay'))
  expect(r).toMatchObject({ count: 2, error: '', says: 'Guests who arrive then stay at least 3 nights.' })
  expect(v.doText(r, 'stay', false)).toBe('Set the shortest stay')
  fits(r, l)
  const x = after(l, r.steps)
  expect(v.firstText(x, c, 'stay')).toBe('3')
  expect(v.resultOf(x, LENA, c, typed(null, 'stay')).says).toBe('Guests who arrive then stay at least 3 nights now.')
  expect(v.resultOf(x, LENA, c, typed('1', 'stay')).says).toBe('Guests can stay any number of nights then.')
  expect(v.resultOf(x, LENA, { ...c, from: today + 7 }, typed(null, 'stay')).says).toBe('The nights have different shortest stays now.')
  for (const text of ['0', '31', 'two and a half', '2.5']) expect(v.resultOf(l, LENA, c, typed(text, 'stay')).error, text).not.toBe('')
})
test('back to the usual price', () => {
  const day = today + 4
  expect(v.usualOf(l, one(day))).toBeNull()
  const x = after(l, v.resultOf(l, LENA, { ...one(day), to: day + 1 }, typed('120')).steps)
  const back = v.usualOf(x, { ...one(day), to: day + 1 })!
  const y = after(x, back)
  expect([y.price(king.id, day), y.price(king.id, day + 1)]).toEqual([king.price, king.price])
})

test('whatever is chosen and typed, what the table shows is what happens', () => {
  const texts = ['10', '0', '1', '5%', '12.5', '98', '113.00', '250', '1000', '-3', '', ' 7 ', 'x', '99', '0.01', '1,250', '3']
  for (let seed = 0; seed < Number(process.env.SEEDS ?? 5); seed++) {
    const d = dice(8800 + seed)
    play(lively(), 9900 + seed, 14, (h, now = NOW) => {
      const x = Look.at(h, now)
      if (!x.types.length) return ''
      const day = () => x.today + d.int(-3, 30)
      const c = v.between(x, { type: d.maybe(0.2) ? null : d.one(x.types).id, day: day() }, { type: d.one(x.types).id, day: day() }, d.one(v.WEEKS).key)
      const t = typed(d.one(texts), d.one(v.HOWS).key, d.maybe(0.5) ? 'money' : 'percent')
      const r = v.resultOf(x, LENA, c, t)
      expect(`${r.error}${r.says}${r.odd}`).not.toMatch(/undefined|NaN|Infinity|\u2013|\u2014/)
      if (r.error) expect(r.steps).toEqual([])
      if (!r.steps.length) return ''
      const y = Look.at(must(run(h, r.steps, { now, by: LENA, seed: 'q' })).state, now)
      for (const type of x.types)
        for (let i = 0; i < 40; i++) {
          const id = rateId(type.id, x.today + i)
          expect(y.price(type.id, x.today + i), id).toBe(r.next.get(id) ?? x.price(type.id, x.today + i))
          expect(y.minStay(type.id, x.today + i), id).toBe(r.stays.get(id) ?? x.minStay(type.id, x.today + i))
        }
      return ''
    })
  }
})

test('ideas: taking all of them leaves none, and their sentences are whole', () => {
  const ideas = v.ideasOf(l)
  expect(ideas.length).toBeGreaterThan(3)
  for (const i of ideas) expect(v.ideaSays(l, i)).toMatch(/^[\w ]+ (tonight|on \w{3} \d+ \w{3}): \$\d+ instead of \$\d+, .+\.$/)
  const r = v.resultOfIdeas(l, ideas)
  expect(r.count).toBe(ideas.length)
  expect(r.says).toMatch(/^\d+ go(es)? .+\.$/)
  fits(r, l)
  expect(v.ideasOf(after(l, r.steps))).toEqual([])
  expect(v.resultOfIdeas(l, []).error).toMatch(/no ideas/)
})
test('an empty night is no reason to go cheaper while no other night sells either', () => {
  const empty = Look.at(tiny(), NOW)
  expect(v.ideasOf(empty)).toEqual([])
  const [type] = empty.types
  const rooms = empty.rooms.filter(r => r.typeId === type!.id)
  let h = tiny()
  // One good night, and the ones around it have nobody.
  for (const _ of rooms) h = book(h, 'Ann Lee', type!.id, today + 6, today + 7, {}).h
  const ideas = v.ideasOf(Look.at(h, NOW)).filter(i => i.type === type!.id)
  expect(ideas.length).toBeGreaterThan(20)
  expect(ideas.every(i => i.day !== today + 6 && i.cents < type!.price && /still empty$/.test(i.why))).toBe(true)
})
test('what is said in the box stands in the table', () => {
  expect(v.proposedBy(l, undefined)).toBeNull()
  expect(v.proposedBy(l, [step('clean', { room: l.rooms[0]!.id, to: 'clean' })])).toBeNull()
  const p = v.proposedBy(l, [step('setPrice', { cells: [{ type: king.id, day: today + 1, cents: 12000 }, { type: queens.id, day: today + 1, cents: null }, { type: 'gone', day: today + 1, cents: 5 }] })])!
  expect([...p.values()]).toEqual([12000, queens.price])
})
test('somebody else was quicker', () => {
  const c = one(today + 4)
  const seen = l.price(king.id, c.from)
  expect(v.newsOf(l, LENA, c, seen, [])).toBe('')
  const x = after(l, v.resultOf(l, LENA, c, typed('129')).steps)
  expect(v.newsOf(x, LENA, c, seen, [])).toBe('Somebody changed this to $129 a moment ago.')
  expect(v.newsOf(x, LENA, c, null, [])).toBe('')
})
test('an empty hotel has empty glasses', () => {
  const x = Look.at(tiny(), NOW)
  for (const t of x.types) expect(v.cellOf(x, t, x.today)).toMatchObject({ sold: 0, left: x.rooms.filter(r => r.typeId === t.id).length })
})
