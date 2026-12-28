// An open room: what it says, which buttons it has, and the plan for closing it. No button ever leads to a "no", and nobody loses their bed.
import { describe, expect, it } from 'vitest'
import { step, type ArgsOf, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { HotelState } from '@/core/state'
import type { Actor, Room } from '@/core/types'
import { after, type Foot } from '@/hotel/open/booking/next'
import { closeText, closing, movesText, otherDays, usualEnds, type Wish } from '@/hotel/open/room/closing'
import { before, brief, footOf, keysText, linesFor, LINES, opened, situation, textOf, type RoomLine } from '@/hotel/open/room/state'
import { AMIRA, book, demo, doAll, doOne, inspect, LENA, must, NOW, tiny } from '../core/kit'
import { anyStep, dice } from '../core/play'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const words = ({ go, quiet }: Foot<RoomLine>) => [go && `[[${go.text}]]`, ...quiet.map(p => `[${p.text}]`)].filter(Boolean).join(' ')
const roomOf = (l: Look, number: string): Room => l.roomNumbered(number)!
const footNow = (h: HotelState, number: string, by: Actor = LENA, now = NOW) => {
  const l = Look.at(h, now)
  return words(footOf(l, roomOf(l, number), by))
}
const saysNow = (h: HotelState, number: string, by: Actor = LENA, now = NOW) => {
  const l = Look.at(h, now)
  const { says, more } = situation(l, roomOf(l, number), by)
  return `${says}${more ? ` | ${more}` : ''}`
}
/** Everything that a room says and offers, for everybody. Returns the first thing that is wrong. */
function broken(l: Look): string {
  for (const by of [LENA, AMIRA])
    for (const r of l.rooms) {
      const f = footOf(l, r, by)
      const all = [f.go, ...f.quiet].filter(p => p !== null)
      const texts = all.map(p => p.text)
      const s = situation(l, r, by)
      const lines = linesFor(by).map(x => textOf(l, r, x).text)
      const said = [s.says, s.more, ...texts, ...lines].filter(Boolean).join(' | ')
      if (/undefined|null|NaN|\.\.| {2}| ,/.test(said)) return `${r.number}: ${said}`
      if (new Set(texts).size !== texts.length) return `${r.number}: the same words twice: ${texts.join(' | ')}`
      if (f.quiet.length > 3) return `${r.number}: too many buttons: ${texts.join(' | ')}`
      for (const p of all) {
        if ('booking' in p && !l.bookingNumbered(String(p.booking))) return `${r.number}: ${p.text} leads nowhere`
        if (by.role === 'cleaner' && ('booking' in p || 'again' in p || ('line' in p && p.line !== 'problems'))) return `${r.number}: "${p.text}" is not for housekeeping`
        if (!('steps' in p)) continue
        const o = after(l, p.steps, by)
        if (!o.ok) return `${r.number}: "${p.text}" says: ${o.error}`
      }
    }
  return ''
}
/** The plan for closing works, nobody loses their bed, and the days that are offered instead work too. */
function closes(l: Look, r: Room, w: Wish): string {
  const c = closing(l, LENA, r, w)
  if (c.steps) {
    const o = after(l, c.steps, LENA)
    if (!o.ok) return `${r.number}: the plan is refused: ${o.error}`
    if (!o.look.closure(r.id)) return `${r.number} is not closed`
    for (const m of c.moves) {
      const b = o.look.booking(m.b.id)!
      const at = o.look.roomOf(b)
      if (!at || at.id === r.id || at.id !== m.to!.id) return `${l.name(b)} is in ${at?.number ?? 'no room'}, and should be in ${m.to!.number}`
      if (l.bill(m.b).due !== o.look.bill(b).due) return `${l.name(b)} pays another price`
    }
    if (/undefined|null|NaN/.test(closeText(l, r, w, c) + movesText(l, r, c))) return `${r.number}: ${closeText(l, r, w, c)}`
    return inspect(o.look.h, l.now)
  }
  if (!c.error || /undefined|null|NaN/.test(c.error)) return `${r.number}: refused without a reason`
  for (const d of otherDays(l, LENA, r, w)) {
    const again = closing(l, LENA, r, { ...w, from: d.from, to: d.to })
    if (!again.steps) return `${r.number}: "${d.text}" says: ${again.error}`
  }
  return ''
}

describe('an open room', () => {
  it('says what is, and offers the next step', () => {
    let h = tiny()
    const t = Look.at(h, NOW).today
    const go = (...steps: Step[]) => {
      h = must(doAll(h, steps)).state
    }
    expect(saysNow(h, '1')).toBe('It is free tonight, and ready.')
    expect(footNow(h, '1')).toBe('[[Book it for tonight, $100.00]] [Close the room]')

    const { h: next, id: ida } = book(h, 'Ida Bell', 'a', t, t + 2, { room: 'r1', eta: 15 * 60 })
    h = next
    const ref = Look.at(h, NOW).booking(ida)!.ref
    expect(saysNow(h, '1')).toBe('It is clean and ready. | Ida Bell comes today, about 3:00 pm.')
    expect(footNow(h, '1')).toBe('[Open Ida Bell] [Close the room]')
    go(step('clean', { room: 'r1', to: 'dirty' }))
    expect(footNow(h, '1')).toMatch(/^\[\[Clean it next\]\] \[It is clean\] \[Open Ida Bell\]|^\[It is clean\] \[Open Ida Bell\] \[Close the room\]/)
    go(step('cleaner', { room: 'r1', staff: null }))
    expect(saysNow(h, '1')).toBe('It needs cleaning, and nobody has it yet. | Ida Bell comes today, about 3:00 pm.')
    expect(footNow(h, '1')).toMatch(/^\[\[Give it to (Amira|Joel), ready about 11:\d\d am\]\] \[It is clean\] \[Open Ida Bell\]/)
    go(step('cleaner', { room: 'r1', staff: 'amira' }), step('clean', { room: 'r1', to: 'cleaning' }))
    expect(saysNow(h, '1')).toBe('Amira is cleaning it now, ready about 11:50 am. | Ida Bell comes today, about 3:00 pm.')
    expect(footNow(h, '1')).toBe('[[It is clean]] [Open Ida Bell] [Close the room]')
    expect(saysNow(h, '1', AMIRA)).toBe('Amira is cleaning it now, ready about 11:50 am. | The next guest comes today, about 3:00 pm.')
    expect(footNow(h, '1', AMIRA)).toBe('[[It is clean]] [Report something]')
    go(step('clean', { room: 'r1', to: 'clean' }), step('seeId', { booking: ida, seen: true }), step('checkIn', { booking: ida }))
    expect(saysNow(h, '1')).toBe(`Ida Bell is here until ${Look.at(h, NOW).day(t + 2)}.`)
    expect(footNow(h, '1')).toBe('[Open Ida Bell] [Change room] [Close the room]')
    expect(footOf(Look.at(h, NOW), roomOf(Look.at(h, NOW), '1'), LENA).quiet[1]).toEqual({ text: 'Change room', booking: ref, part: 'room' })
    expect(saysNow(h, '1', LENA, NOW + 2 * DAY)).toBe('Ida Bell leaves today by 12:00 pm.')
    expect(saysNow(h, '1', LENA, NOW + 2 * DAY + HOUR)).toBe('Ida Bell should have left by 12:00 pm.')
    expect(saysNow(h, '1', LENA, NOW + 3 * DAY)).toMatch(/^Ida Bell should have left on Sat 26 Dec\./)

    go(step('block', { room: 'r2', from: t, to: t + 3, why: 'Paint' }))
    expect(saysNow(h, '2')).toBe('Closed until Sun 27 Dec: Paint.')
    expect(footNow(h, '2')).toBe('[Open it and have it cleaned] [Change the end]')
    expect(footNow(h, '2', AMIRA)).toBe('[Report something]')
    // The works end, by the calendar or by hand. The reason stays in sight, because it may not be fixed yet.
    const later = NOW + 3 * DAY
    const h2 = must(doOne(h, 'newDay', {}, { now: later })).state
    expect(opened(Look.at(h2, later), roomOf(Look.at(h2, later), '2'))?.reason).toBe('Paint')
    expect(saysNow(h2, '2', LENA, later)).toMatch(/^Open again since today\. (It needs cleaning, and nobody|\w+ cleans it).* \| It was closed since Thu 24 Dec: Paint\.$/)
    expect(footNow(h2, '2', LENA, later)).toMatch(/\[Close it again\] \[It is clean\]$/)
    const h3 = must(doOne(h, 'unblock', { room: 'r2' }, { now: NOW + 2 * DAY })).state
    expect(saysNow(h3, '2', LENA, NOW + 2 * DAY)).toMatch(/^Open again since today\. \w+ cleans it, ready about .* \| It was closed since Thu 24 Dec: Paint\.$/)
    go(step('block', { room: 'r4', from: t + 5, to: t + 7, why: 'Water' }))
    expect(saysNow(h, '4')).toBe('It is free tonight, and ready.')
    expect(footNow(h, '4')).toBe('[[Book it for tonight, $150.00]]')
    expect(textOf(Look.at(h, NOW), roomOf(Look.at(h, NOW), '4'), 'closing').text).toBe('Tue 29 to Thu 31 Dec: Water')
  })

  it('has lines that already say the one thing', () => {
    let h = tiny()
    const l = () => Look.at(h, NOW)
    const line = (number: string, x: RoomLine) => textOf(l(), roomOf(l(), number), x).text
    const t = l().today
    expect(LINES.map(x => line('1', x))).toEqual(['Nobody booked', 'Clean', 'Nothing reported', 'Not planned', 'Who did what, and when'])
    h = book(h, 'Ida Bell', 'a', t + 1, t + 2, { room: 'r1' }).h
    expect(line('1', 'guests')).toBe('Ida Bell from Fri 25 Dec')
    h = must(doAll(h, [step('notice', { room: 'r1', kind: 'broken', text: 'The lamp' }), step('notice', { room: 'r1', kind: 'inside', text: '' })])).state
    expect(line('1', 'problems')).toMatch(/^(The lamp|Somebody is still inside), and 1 more$/)
    h = must(doAll(h, [step('clean', { room: 'r3', to: 'dirty' }), step('cleaner', { room: 'r3', staff: 'joel' })])).state
    expect(line('3', 'cleaning')).toBe('Needs cleaning, Joel has it')
  })

  it('never offers what the hotel refuses, at any hour of the demo day', () => {
    for (const hours of [-11, -5, -2, 0, 3, 6, 9, 11, 13, 15]) {
      const now = NOW + hours * HOUR
      expect(broken(Look.at(demo(), now)), `at ${hours}`).toBe('')
    }
    // Some days later nobody has touched anything.
    for (const days of [1, 2, 5]) {
      const now = NOW + days * DAY
      expect(broken(Look.at(must(doOne(demo(), 'newDay', {}, { now })).state, now)), `after ${days} days`).toBe('')
    }
  })

  it('never does while anything happens', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const d = dice(seed)
      let h = seed % 2 ? tiny() : demo()
      let now = NOW
      for (let i = 0; i < 60; i++) {
        const s = anyStep(Look.at(h, now), d)
        const o = doAll(h, [s], { now })
        if (o.ok) h = o.state
        if (d.maybe(0.1)) now += d.int(1, 20) * HOUR
        if (d.maybe(0.05)) {
          const o = doOne(h, 'newDay', {}, { now })
          if (o.ok) h = o.state
        }
        if (i % 6 === 0 || i > 54) expect(broken(Look.at(h, now)), `seed ${seed}, turn ${i}`).toBe('')
      }
    }
  })
})

describe('closing a room', () => {
  const l = Look.at(demo(), NOW)
  const wish = (from: number, to: number, more: Partial<Wish> = {}): Wish => ({ why: 'Air conditioning', from: l.today + from, to: l.today + to, ...more })

  it('moves whoever is in it, and tells them', () => {
    const room = roomOf(l, '109')
    const w = wish(0, 4)
    const c = closing(l, LENA, room, w)
    const [m] = c.moves
    expect(l.name(m!.b)).toBe('Elena Ruiz')
    expect(movesText(l, room, c)).toBe('Elena Ruiz is in 109 until Sat 26 Dec.')
    expect(closeText(l, room, w, c)).toBe('Move Elena, close 109 and send')
    expect(m!.words).toBe(`Hello Elena, I am sorry about that. Room ${m!.to!.number} is clean and ready for you now, at the same price. We will help you move your things.`)
    expect(c.steps!.map(s => s.job)).toEqual(['moveGuest', 'block', 'message'])
    const o = must(doAll(demo(), c.steps!))
    const then = Look.at(o.state, NOW)
    expect(situation(then, roomOf(then, '109'), LENA).says).toBe('Closed until Mon 28 Dec: Air conditioning.')
    expect(keysText(then, roomOf(then, '109'), c.steps!)).toBe(`Now give Elena the key to ${m!.to!.number}, and take back the one to 109.`)
    expect(keysText(then, roomOf(then, '110'), c.steps!)).toBe('')
    // Another room, own words, or no message at all.
    const other = m!.rooms[1]!
    const own = closing(l, LENA, room, { ...w, rooms: { [m!.b.id]: other.id }, words: { [m!.b.id]: 'Please come to the desk.' } })
    expect(own.moves[0]!.to!.id).toBe(other.id)
    expect((own.steps!.at(-1)!.args as ArgsOf<'message'>).text).toBe('Please come to the desk.')
    const quiet = closing(l, LENA, room, { ...w, words: { [m!.b.id]: null } })
    expect(quiet.steps!.map(s => s.job)).toEqual(['moveGuest', 'block'])
    expect(closeText(l, room, w, quiet)).toBe('Move Elena and close 109')
  })

  it('closes an empty room at once', () => {
    const room = l.rooms.find(r => !l.guestIn(r.id) && l.ahead(r.id).every(s => s.from >= l.today + 4))!
    const c = closing(l, LENA, room, wish(0, 4))
    expect(c.moves).toEqual([])
    expect(closeText(l, room, wish(0, 4), c)).toBe(`Close ${room.number} until Mon 28 Dec`)
    expect(closeText(l, room, wish(2, 4), c)).toBe(`Close ${room.number} from Sat 26 Dec until Mon 28 Dec`)
  })

  it('offers the days on which it is possible when there is no other room', () => {
    let h = tiny()
    const t = Look.at(h, NOW).today
    const names = ['Ida Bell', 'Per Lund', 'Una Cole', 'Max Roth']
    names.forEach((n, i) => (h = book(h, n, i < 2 ? 'a' : 'b', t + 2, t + 4, { room: `r${i + 1}` }).h))
    const now = Look.at(h, NOW)
    const w: Wish = { why: 'Water', from: t, to: t + 5 }
    const c = closing(now, LENA, roomOf(now, '1'), w)
    expect(c.steps).toBeNull()
    expect(c.error).toBe('Ida Bell has 1 then, and no other room fits. 1 is still open.')
    expect(otherDays(now, LENA, roomOf(now, '1'), w).map(d => d.text)).toEqual(['Until Sat 26 Dec', 'From Mon 28 Dec until Sat 2 Jan'])
  })

  it('works for every room of the demo on many days, and nobody loses their bed', () => {
    const d = dice(7)
    for (const r of l.rooms) {
      const from = d.maybe(0.6) ? 0 : d.int(1, 30)
      expect(closes(l, r, wish(from, from + d.int(1, 20))), `${r.number} from ${from}`).toBe('')
    }
  })

  it('works while anything happens', () => {
    for (let seed = 20; seed < 25; seed++) {
      const d = dice(seed)
      let h = seed % 2 ? tiny() : demo()
      for (let i = 0; i < 50; i++) {
        const o = doAll(h, [anyStep(Look.at(h, NOW), d)])
        if (o.ok) h = o.state
        if (i % 7) continue
        const now = Look.at(h, NOW)
        if (!now.rooms.length) continue
        const from = d.maybe(0.5) ? 0 : d.int(1, 9)
        expect(closes(now, d.one([...now.rooms]), { why: 'Water', from: now.today + from, to: now.today + from + d.int(1, 9) }), `seed ${seed}, turn ${i}`).toBe('')
      }
    }
  })

  it('knows the days that people mean', () => {
    // Thursday 24 December
    expect(usualEnds(l, l.today).map(x => `${x.text}: ${l.day(x.to)}`)).toEqual(['Tomorrow: Fri 25 Dec', 'Monday: Mon 28 Dec', 'In a week: Thu 31 Dec'])
    // On a Sunday tomorrow is Monday, and on a Monday it is the one in a week.
    expect(usualEnds(l, l.today + 3).map(x => x.text)).toEqual(['The next day', 'A week later'])
    expect(usualEnds(l, l.today + 4).map(x => `${x.text}: ${l.day(x.to)}`)).toEqual(['The next day: Tue 29 Dec', 'Monday: Mon 4 Jan'])
  })

  it('remembers who had it before, the last one first', () => {
    const had = l.rooms.map(r => before(l, r)).find(x => x.length > 1)!
    expect(had.every((x, i) => !i || x.to <= had[i - 1]!.to)).toBe(true)
  })
})

describe('the room under the pointer', () => {
  const l = Look.at(demo(), NOW)
  const says = (number: string, by: Actor = LENA, night?: number) => brief(l, roomOf(l, number), by, night)
  it('says what the open room says, in one line', () => {
    expect(says('109')).toBe('109: Elena Ruiz is here until Sat 26 Dec')
    expect(says('122')).toMatch(/^122: Closed until .+: Bathroom refit$/)
    for (const r of l.rooms) expect(says(r.number)).toBe(`${r.number}: ${situation(l, r, LENA).says.slice(0, -1)}`)
  })
  it('knows other nights, and names nobody to housekeeping', () => {
    expect(says('109', LENA, l.today + 1)).toBe('109: Elena Ruiz')
    expect(says('109', LENA, l.today + 25)).toBe('109: free')
    expect(says('122', LENA, l.today + 1)).toBe('122: closed')
    expect(says('109', AMIRA)).toBe('109: The guest is here until Sat 26 Dec')
    expect(says('109', AMIRA, l.today + 1)).toBe('109: The guest')
  })
})
