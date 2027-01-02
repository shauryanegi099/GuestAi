// The rules of the calendar: what it draws has to be what the hotel knows, for every room and every night.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dayOf } from '@/core/days'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import { barOn, barsIn, barsOf, beside, DAYS, freeAround, ghostsOf, headOf, isShown, nightAt, nightSays, nobodyIn, onlyOf, proposed, pulledBy, rowsOf, saysOf, stays, titleOf, walk, wordOf, type At } from '@/hotel/screens/calendar/grid'
import { fitting, fittingThen, moveTo, saidBy, saidThen, shiftOf, shiftTo } from '@/hotel/parts/moving'
import { ROOM } from '@/hotel/screens/calendar/carry'
import { nameIn } from '@/hotel/screens/calendar/names'
import { leanOf } from '@/hotel/screens/calendar/sight'
import { book, demo, LENA, lively, NOW, tiny } from '../core/kit'
import { dice } from '../core/play'

const HOTELS: [string, () => HotelState][] = [['tiny', tiny], ['lively', lively], ['demo', demo]]
const DAY = (y: number, m: number, d: number) => dayOf(y, m, d)!

describe('the calendar', () => {
  it.each(HOTELS)('shows in every room and night of %s what the hotel knows', (_, make) => {
    const l = Look.at(make(), NOW)
    for (const r of l.rooms) {
      const bars = barsOf(l, r.id, l.today, l.today + 40)
      for (let i = 1; i < bars.length; i++) expect(bars[i]!.from, r.number).toBeGreaterThanOrEqual(bars[i - 1]!.to)
      for (let d = l.today; d < l.today + 38; d++) {
        const had = l.hadOn(r.id, d)
        const bar = barOn(bars, d)
        expect(bar ? (bar.booking?.id ?? null) : undefined, `${r.number} on ${l.day(d)}`).toBe(had === undefined ? undefined : (had?.id ?? null))
      }
    }
  })
  it.each(HOTELS)('has a line for every room of %s and for everybody without one', (_, make) => {
    const l = Look.at(make(), NOW)
    for (const least of [1, 2, 4]) {
      const { rows, above, total } = rowsOf(l, least)
      expect(rows.flatMap(r => (r.kind === 'room' ? [r.room.id] : [])).sort()).toEqual(l.rooms.map(r => r.id).sort())
      expect(rows.flatMap(r => (r.kind === 'loose' ? r.bars.map(b => b.key) : [])).sort()).toEqual(l.unplaced().map(b => b.id).sort())
      expect(new Set(rows.map(r => r.key)).size).toBe(rows.length)
      expect(total.heads + total.loose + total.rooms).toBe(rows.length)
      above.forEach((a, i) => expect(a.heads + a.loose + a.rooms).toBe(i))
      for (const r of rows) if (r.kind === 'loose') r.bars.forEach((b, i) => i && expect(b.from).toBeGreaterThanOrEqual(Math.max(r.bars[i - 1]!.to, r.bars[i - 1]!.from + least)))
    }
  })
  it.each(HOTELS)('folds the rooms of a type in %s away, but nobody who still needs one', (_, make) => {
    const l = Look.at(make(), NOW)
    const [first] = l.types
    const [all, one, none] = [rowsOf(l, 2), rowsOf(l, 2, new Set([first!.id])), rowsOf(l, 2, new Set(l.types.map(t => t.id)))]
    const rooms = (r: typeof all) => r.rows.flatMap(x => (x.kind === 'room' ? [x.room] : []))
    expect(rooms(one).map(r => r.id)).toEqual(rooms(all).filter(r => r.typeId !== first!.id).map(r => r.id))
    expect(rooms(none)).toEqual(rooms(all).filter(r => !l.types.some(t => t.id === r.typeId)))
    for (const r of [all, one, none]) {
      expect(r.rows.flatMap(x => (x.kind === 'type' ? [x.type.id] : []))).toEqual(l.types.map(t => t.id))
      expect(r.rows.flatMap(x => (x.kind === 'loose' ? x.bars.map(b => b.key) : [])).sort()).toEqual(l.unplaced().map(b => b.id).sort())
      expect(r.total.heads + r.total.loose + r.total.rooms).toBe(r.rows.length)
    }
    expect(one.rows.flatMap(x => (x.kind === 'type' && x.shut ? [x.type.id] : []))).toEqual(all.rows.some(x => x.kind === 'type' && x.type === first && x.rooms) ? [first!.id] : [])
  })
  it.each(HOTELS)('says how full %s is every night, of the rooms that are open', (_, make) => {
    const l = Look.at(make(), NOW)
    for (let d = l.today - 3; d < l.today + 40; d++) {
      const { sold, closed, total } = l.night(d)
      const { full } = headOf(l, d)
      expect(full, l.day(d)).toMatch(total > closed ? /^(\d|\d\d|100)%$/ : /^$/)
      if (full) expect(Math.abs(parseInt(full) - Math.min(100, (100 * sold) / (total - closed)))).toBeLessThanOrEqual(0.5)
      expect(headOf(l, d, false).full).toBe('')
    }
  })
  it('leans the bars as far as the style sheet does, and marks whoever has a note', () => {
    const css = readFileSync('src/hotel/screens/calendar/calendar.module.css', 'utf8')
    const [least, share, most] = /--lean: clamp\((\d+)px, calc\(var\(--col\) \* ([\d.]+)\), (\d+)px\)/.exec(css)!.slice(1).map(Number)
    for (const col of [0, 24, 44, 78, 88, 176, 300]) expect(leanOf(col)).toBeCloseTo(Math.min(most!, Math.max(least!, col * share!)))
    // The row under a guest in the hand is so much higher.
    expect([...css.matchAll(/(?:, 1\) \* |var\(--rh\) \+ )(\d+)px/g)].map(m => Number(m[1]))).toEqual([ROOM, ROOM])
    const l = Look.at(demo(), NOW)
    const bars = l.rooms.flatMap(r => barsOf(l, r.id, l.today - 5, l.today + 30))
    expect(new Set(bars.filter(b => b.noted).map(b => b.key))).toEqual(new Set(bars.filter(b => b.booking && l.h.by('notes', 'booking', b.booking.id).length).map(b => b.key)))
    expect(bars.some(b => b.noted) && bars.some(b => !b.noted)).toBe(true)
  })
  it('offers a guest in the hand only rooms that take them', () => {
    const l = Look.at(demo(), NOW)
    const some = [...l.unplaced(), ...l.staying().slice(0, 3), ...l.arriving().slice(0, 3)]
    for (const b of some) for (const id of [...fitting(l, b)].slice(0, 6)) {
      const o = run(l.h, [moveTo(b, id)], { now: NOW, by: LENA, seed: 'x' })
      expect(o.ok ? '' : o.error, l.name(b)).toBe('')
      const said = saidBy(l, b, l.room(id)!, o)
      expect(said).toMatch(/^\S+ is free (tonight|that night|for both nights|for all \d+ nights)\. /)
      expect(said).not.toMatch(/undefined|null|NaN| {2}/)
      const { places, leaving } = proposed(o, h => Look.at(h, NOW))
      expect(places.map(p => [p.room, p.text])).toEqual([[id, l.name(b)]])
      expect(leaving.has(b.id)).toBe(!!l.roomOf(b) && b.status === 'booked')
    }
  })
  it('holds on to the first night, then goes from night to night without trembling', () => {
    for (const col of [30, 44, 78, 120]) {
      // On the way to a room further down the hand drifts a little, and nobody gets other nights for that.
      for (const px of [0, 12, -30, 43]) expect(pulledBy(px / col, col, 0), `${px} of ${col}`).toBe(0)
      for (const way of [1, -1]) {
        expect(pulledBy(way * Math.max(0.8, 45 / col), col, 0)).toBe(way * Math.max(1, Math.round(45 / col)))
        expect(pulledBy(way * 3.1, col, way)).toBe(way * 3)
        expect([1.45, 1.55, 1.45].reduce((was, x) => pulledBy(way * x, col, was), way)).toBe(way)
        expect(Object.is(pulledBy(way * 0.1, col, way), 0)).toBe(true)
      }
    }
  })
  it.each(HOTELS)('moves a guest of %s only to nights they can have, and says what that costs', (_, make) => {
    const l = Look.at(make(), NOW)
    const open = l.h.all('bookings').filter(b => (b.status === 'booked' || b.status === 'in') && b.to > l.today).slice(0, 40)
    const [seen, end] = [{ moved: 0, more: 0, refused: 0 }, l.today + 400]
    for (const b of open) for (const by of [-60, -2, -1, 1, 2, 5, 9000]) {
      const far = shiftOf(l, b, by, end)
      if (b.status === 'in') {
        expect(far).toBe(0)
        continue
      }
      expect(b.from + far >= l.today || far === 0, `${l.name(b)} by ${by}`).toBe(true)
      expect(b.to + far).toBeLessThanOrEqual(Math.max(end, b.to))
      if (!far) continue
      const fit = fittingThen(l, b, far)
      const own = l.roomOf(b)
      for (const r of [...l.rooms.filter(x => fit.has(x.id)).slice(0, 3), ...l.rooms.filter(x => !fit.has(x.id)).slice(0, 2), ...(own ? [own] : [null])]) {
        const o = run(l.h, [shiftTo(b, far, r?.id ?? null)], { now: NOW, by: LENA, seed: 'x' })
        if (r) expect(o.ok, `${l.name(b)} by ${far} in ${r.number}: ${o.ok ? '' : o.error}`).toBe(fit.has(r.id))
        const said = saidThen(l, b, far, r, o)
        expect(said).not.toMatch(/undefined|null|NaN| {2}|\.\./)
        if (!o.ok) {
          seen.refused++
          expect(said).toBe(o.error)
          continue
        }
        const then = Look.at(o.state, NOW)
        const after = then.booking(b.id)!
        expect([after.from, after.to]).toEqual([b.from + far, b.to + far])
        expect(then.roomOf(after)?.id).toBe(r?.id)
        const more = then.bill(after).charged - l.bill(b).charged
        expect(said).toContain(more ? `${more > 0 ? 'Adds' : 'Takes off'} ${l.money(Math.abs(more))}.` : 'Same price.')
        seen.moved++
        if (more) seen.more++
      }
    }
    if (make === demo) for (const n of Object.values(seen)) expect(n).toBeGreaterThan(5)
  })
  it.each(HOTELS)('leads the keyboard through %s, from every place to the next and back', (_, make) => {
    const l = Look.at(make(), NOW)
    const { rows } = rowsOf(l, 2)
    const seen = [l.today, l.today + 13] as const
    const all = [l.today - 5, l.today + 60] as const
    const go = (at: At, ...keys: string[]) => keys.reduce((a, k) => walk(l, rows, a, k, seen, all) ?? a, at)
    const { next: roll, one: pick } = dice(3)
    const lines = rows.filter(r => r.kind === 'room' || r.kind === 'loose' || r.kind === 'type')
    let at: At = { row: DAYS, day: l.today }
    for (let n = 0; n < 1500; n++) {
      const key = pick(['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'Home', 'End', 'x'])
      const was = at
      const to = walk(l, rows, at, key, seen, all)
      expect(to === null, key).toBe(key === 'x' || ((key === 'Home' || key === 'End') && rows.some(r => r.key === was.row && r.kind === 'loose')))
      at = to ?? at
      const row = lines.find(r => r.key === at.row)
      expect(row || at.row === DAYS, at.row).toBeTruthy()
      if (at.day !== null) {
        expect(Number.isInteger(at.day)).toBe(true)
        expect(at.day).toBeGreaterThanOrEqual(all[0])
        expect(at.day).toBeLessThanOrEqual(all[1])
      }
      // Nobody can stand on nothing.
      if (at.day === null) expect(['room', 'type']).toContain(row?.kind)
      if (row?.kind === 'type') expect(at.day).toBeNull()
      if (row?.kind === 'loose') expect(barOn(row.bars, at.day!)).toBeTruthy()
      // One line further and back again is the same night, also across a guest without a room, or the name of a type.
      if (row?.kind === 'room' && rows.at(-1) !== row && roll() < 0.3) expect(go(at, 'ArrowDown', 'ArrowUp')).toMatchObject({ row: at.row, day: at.day })
    }
    // Every line can be reached, one after the other.
    let one: At = { row: DAYS, day: l.today }
    for (const r of lines) expect((one = go(one, 'ArrowDown')).row).toBe(r.key)
    expect(go(one, 'ArrowDown').row).toBe(lines.at(-1)!.key)
    expect(go({ row: DAYS, day: l.today + 5 }, 'Home')).toEqual({ row: DAYS, day: l.today })
    expect(go({ row: DAYS, day: l.today + 5 }, 'ArrowUp').row).toBe(DAYS)
  })
  it('goes with the arrows from one guest to the next, and from one empty night to the next', () => {
    const { today } = Look.at(tiny(), NOW)
    const l = Look.at(book(tiny(), 'Ann Lee', 'a', today + 2, today + 5, { room: 'r1' }).h, NOW)
    const { rows } = rowsOf(l)
    const row = rows.find(r => r.kind === 'room' && r.room.id === 'r1')!.key
    const days = (from: number | null, key: string, times: number) => {
      const all: (number | null)[] = []
      let at: At = { row, day: from }
      for (let i = 0; i < times; i++) all.push((at = walk(l, rows, at, key, [today, today + 6], [today - 2, today + 9])!).day)
      return all.map(d => d && d - today)
    }
    // From the number of the room into the nights, over the guest in one step, and it ends at the last night there is.
    expect(days(null, 'ArrowRight', 9)).toEqual([0, 1, 2, 5, 6, 7, 8, 9, 9])
    expect(days(today + 6, 'ArrowLeft', 7)).toEqual([5, 4, 1, 0, -1, -2, -2])
    expect(walk(l, rows, { row, day: null }, 'ArrowLeft', [today, today + 6], [today - 2, today + 9])).toEqual({ row, day: null })
    expect(walk(l, rows, { row, day: today + 3 }, 'Home', [today, today + 6], [today - 2, today + 9])).toEqual({ row, day: null })
    expect(walk(l, rows, { row, day: null }, 'End', [today, today + 6], [today - 2, today + 9])).toEqual({ row, day: today + 6 })
  })
  it('knows the free nights around a night', () => {
    const today = Look.at(tiny(), NOW).today
    const one = book(tiny(), 'Ann Lee', 'a', today + 3, today + 5, { room: 'r1' })
    const l = Look.at(one.h, NOW)
    const bars = barsOf(l, 'r1', today - 5, today + 30)
    expect(freeAround(bars, today, today, today + 30)).toEqual([today, today + 3])
    expect(freeAround(bars, today + 6, today, today + 30)).toEqual([today + 5, today + 30])
    expect(barOn(bars, today + 2)).toBeNull()
    expect(barOn(bars, today + 4)?.text).toBe('Ann Lee')
    expect([beside(bars, today + 2, 1), beside(bars, today + 3, 1), beside(bars, today + 5, -1), beside(bars, today + 4, -1)]).toEqual([today + 3, today + 5, today + 4, today + 2])
    expect([nightAt(today + 0.1, today), nightAt(today + 1.2, today), nightAt(today + 1.6, today)]).toEqual([today, today, today + 1])
    expect(stays(l, bars[0]!)).toBe('')
    expect(wordOf(DAY(2026, 12, 26), DAY(2026, 12, 28), l.room('r1')!)).toBe('n2026-12-26.2.1')
    expect(onlyOf(l).filter(o => isShown(l, l.booking(one.id)!, o.key)).map(o => o.label).slice(0, 2)).toEqual(['Every booking', 'Booked'])
  })
  it('calls the dates by their names', () => {
    const today = DAY(2026, 12, 24)
    expect(titleOf(today, DAY(2027, 1, 6), today)).toBe('24 December to 6 January')
    expect(titleOf(DAY(2027, 1, 3), DAY(2027, 1, 16), today)).toBe('3 to 16 January')
    expect(titleOf(DAY(2027, 12, 24), DAY(2028, 1, 6), today)).toBe('24 December 2027 to 6 January 2028')
    expect([titleOf(today, DAY(2027, 1, 6), today, true), titleOf(today, today + 6, today, true)]).toEqual(['24 Dec to 6 Jan', '24 to 30 Dec'])
  })
  it('says about every bar who it is, until when, and what is still open', () => {
    const l = Look.at(demo(), NOW)
    const says = (name: string, money = false) => {
      const b = l.booking(l.guestsNamed(name).flatMap(g => l.h.by('bookings', 'guest', g.id))[0]!.id)!
      const room = l.roomOf(b)!
      return saysOf(l, barsOf(l, room.id, l.today - 5, l.today + 5).find(x => x.booking?.id === b.id)!, room, money)
    }
    expect(says('Elena Ruiz', true)).toMatch(/^Elena Ruiz, 2 people, \w{3} \d+ Dec to \w{3} \d+ Dec, staying, \$[\d.]+ to pay$/)
    expect(says('Elena Ruiz')).toMatch(/, staying$/)
    for (const r of l.rooms) for (const b of barsOf(l, r.id, l.today - 60, l.today + 90)) expect(saysOf(l, b, r, true)).not.toMatch(/undefined|null|NaN| {2}/)
    for (let d = l.today - 9; d < l.today + 60; d++) expect(nightSays(l, d)).toMatch(d === l.today ? /^Tonight\. .+\.$/ : /^Night of \w+ \d+ \w+( \d+)?\. .+\.$/)
  })
  it('says when nobody is left after a choice, and only then', () => {
    for (const h of [demo(), lively(), tiny()]) {
      const l = Look.at(h, NOW)
      const { rows } = rowsOf(l)
      for (const { key } of [...onlyOf(l), { key: 'from Agoda' as const }]) for (const [from, to] of [[l.today, l.today + 7], [l.today + 3, l.today + 4], [l.today + 40, l.today + 47], [l.today + 300, l.today + 330]] as const) {
        const some = rows.some(r => barsIn(l, r, from, to).some(b => b.from - 0.5 < to && b.to - 0.5 > from && (key === 'all' || (b.booking && isShown(l, b.booking, key)))))
        const said = nobodyIn(l, key, from, to)
        // "Every booking" is no choice, so an empty calendar needs no sentence. Whoever leaves in the morning has none of the nights that follow.
        if (key === 'all' || some) expect(said, `${key} ${l.day(from)}`).toBeNull()
        else expect(said, `${key} ${l.day(from)}`).toMatch(/^Nobody .+\.$/)
      }
    }
  })
  it('takes the whole name, then the last ones, and says nothing in a bar without space', () => {
    const wide = (t: string) => t.length * 7
    expect(nameIn('Mei Tanaka', 0)).toEqual({ text: 'Mei Tanaka', cut: true, rest: 0 })
    expect(nameIn('Mei Tanaka', 86, wide)).toEqual({ text: 'Mei Tanaka', cut: false, rest: 0 })
    expect(nameIn('Mei Tanaka', 85, wide)).toEqual({ text: 'Tanaka', cut: false, rest: 27 })
    expect(nameIn('Maria del Mar', 80, wide)).toEqual({ text: 'del Mar', cut: false, rest: 15 })
    expect(nameIn('Mei Tanaka', 50, wide)).toEqual({ text: 'Tanaka', cut: true, rest: 0 })
    expect(nameIn('Mei Tanaka', 43, wide)).toBeNull()
    expect(nameIn('Madonna', 50, wide)).toEqual({ text: 'Madonna', cut: true, rest: 0 })
  })
})

describe('stays that nobody knows yet', () => {
  it('are the same every time, lie between the two days, and never over each other', () => {
    for (let line = 0; line < 60; line++) {
      const [from, to] = [20_000 + line, 20_000 + line + 3 + (line % 40)]
      const ghosts = ghostsOf(line, from, to)
      expect(ghostsOf(line, from, to)).toEqual(ghosts)
      ghosts.forEach(([a, b], i) => {
        expect(b).toBeGreaterThan(a)
        expect(b).toBeLessThanOrEqual(to)
        if (i) expect(a).toBeGreaterThanOrEqual(ghosts[i - 1]![1])
      })
    }
    expect(ghostsOf(1, 20_000, 20_000)).toEqual([])
  })
})
