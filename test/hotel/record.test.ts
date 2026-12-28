// The page of all changes: nothing is ever missing from it or there twice, whatever comes in while somebody reads.
import { describe, expect, it } from 'vitest'
import { epochAt } from '@/core/days'
import { demoStart } from '@/core/demo-past'
import { GROUPS } from '@/core/entries'
import { JOBS, step, type JobName } from '@/core/jobs'
import { Look } from '@/core/look'
import { HotelState } from '@/core/state'
import { RULE, type Entry, type Id } from '@/core/types'
import type { Reply } from '@/ai/types'
import type { Exchange } from '@/hotel/conversation'
import { howIt } from '@/hotel/screens/record/how'
import { adviceOf, columnsOf } from '@/hotel/screens/record/rules'
import {
  begin, belongs, daysOf, dayName, eachOf, endOfIt, endText, floorOf, follow, isUndone, longer, mayUndo, nearOf, opensOf, pathOf, peopleOf, readFilter, roomsOf, saysOf, shownOf, sizeOf, timeOf, titleOf, toParams, whoOf, whyOf,
  type Filter, type Known,
} from '@/hotel/screens/record/view'
import { demo, doOne, LENA, must, NOW, tiny } from '../core/kit'
import { dice, type Dice } from '../core/play'

const { data, past } = demoStart('demo', NOW)
const h = HotelState.from(data, 1)
const l = Look.at(h, NOW)
const PAST: Entry[] = past.map(p => ({ id: p.id, version: 1, at: p.at, by: p.by, byId: p.staffId, via: p.via, asked: p.asked, lines: p.lines, jobs: p.jobs, undo: p.undo, undoes: null, about: p.about }))
const ALL: Filter = { who: null, what: null, room: null, day: null }
const HOUR = 3_600_000
let n = 0
const entry = (more: Partial<Entry> = {}): Entry => ({ id: `t${++n}`, version: 1, at: NOW - HOUR, by: 'Lena Ortiz', byId: 'lena', via: 'hand', asked: '', lines: ['Checked out Ann Lee from 118'], jobs: ['checkOut'], undo: 'yes', undoes: null, about: [], ...more })
const room = (number: string) => l.roomNumbered(number)!

describe('what somebody wants to see', () => {
  it('stands in the address, and words that nobody knows count as nothing', () => {
    const f: Filter = { who: 'marco', what: 'Money', room: room('118').id, day: l.today - 1 }
    const p = Object.fromEntries(Object.entries(toParams(l, f)).filter(([, v]) => v !== null)) as Record<string, string>
    expect(p).toEqual({ who: 'marco', what: 'Money', in: '118', day: '2026-12-23' })
    expect(readFilter(l, p)).toEqual(f)
    expect(readFilter(l, { who: 'ai' })).toEqual({ ...ALL, who: 'ai' })
    for (const bad of [{}, { who: 'nobody' }, { what: 'money' }, { in: '999' }, { in: '' }, { day: '2026-12-24' }, { day: '2030-01-01' }, { day: 'soon' }, { day: '2026-02-31' }, { who: '__proto__' }]) expect(readFilter(l, bad as Record<string, string>)).toEqual(ALL)
    expect(toParams(l, { room: null })).toEqual({ in: null })
  })

  it('is the same for the browser and for the server', () => {
    const f: Filter = { who: 'ai', what: 'Rooms', room: 'r&1', day: l.today - 1 }
    const q = new URLSearchParams(pathOf(l.hotel, f, { version: 7, id: 'a b+1' }).split('?')[1])
    // The hotel's day ends at four in the morning.
    expect(Object.fromEntries(q)).toEqual({ before: '7', id: 'a b+1', who: 'ai', what: 'Rooms', room: 'r&1', until: String(epochAt(l.hotel.timezone, l.today, 240)) })
    const is = belongs(l.hotel, { ...ALL, day: l.today - 1 })
    expect(is(entry({ at: epochAt(l.hotel.timezone, l.today, 239) }))).toBe(true)
    expect(is(entry({ at: epochAt(l.hotel.timezone, l.today, 240) }))).toBe(false)
    // Whatever Guest AI did for somebody was done by both.
    const both = entry({ via: 'ai' })
    expect([belongs(l.hotel, { ...ALL, who: 'ai' })(both), belongs(l.hotel, { ...ALL, who: 'lena' })(both), belongs(l.hotel, { ...ALL, who: 'marco' })(both)]).toEqual([true, true, false])
    // Every kind of change is in one group, and only in one.
    for (const e of PAST) if (e.jobs.length === 1) expect(GROUPS.filter(g => belongs(l.hotel, { ...ALL, what: g })(e)), e.lines[0]).toHaveLength(1)
  })
})

/** A server with a record, and a browser that hears of it the way a real one does. */
function world(d: Dice) {
  let saved: Entry[] = []
  let version = 0
  const order = (a: Entry, b: Entry) => b.version - a.version || (a.id < b.id ? -1 : 1)
  const back = (all: readonly Entry[], e: Entry) => all.map(x => (e.undoes === x.id ? { ...x, undo: 'undone' as const } : x))
  const some = () => entry({ via: d.maybe(0.4) ? 'ai' : 'hand', byId: d.one(['lena', 'marco']), jobs: [d.one(['checkIn', 'pay', 'clean', 'message'])], about: [d.one(['r1', 'r2', 'r3'])], at: NOW - 100 * HOUR + version * 60_000 })
  const write = (): Entry[] => {
    version++
    const old = d.maybe(0.15) && saved.length ? d.one(saved.slice(0, 90)) : null
    const news = old?.undo === 'yes' ? [{ ...some(), undo: 'undo' as const, undoes: old.id, about: old.about }] : Array.from({ length: d.maybe(0.1) ? 3 : 1 }, some)
    const made = news.map((e, i) => ({ ...e, id: `v${String(version).padStart(4, '0')}${i ? `+${i}` : ''}`, version }))
    saved = [...made, ...made.reduce(back, saved)].sort(order)
    return made
  }
  return {
    write,
    all: () => saved,
    newest: () => saved.slice(0, 60),
    /** What an open page has after hearing this. */
    hears: (live: readonly Entry[], news: readonly Entry[]) => [...news, ...news.reduce<readonly Entry[]>(back, live)].slice(0, 200),
    page: (is: (e: Entry) => boolean, k: Known) => saved.filter(e => is(e) && (!k.mark || e.version < k.mark.version || (e.version === k.mark.version && e.id > k.mark.id))).slice(0, 60),
    down: (is: (e: Entry) => boolean, k: Known) => saved.filter(e => is(e) && (k.end || (!!k.mark && (e.version > k.mark.version || (e.version === k.mark.version && e.id <= k.mark.id))))),
  }
}

describe('what is known of the record', () => {
  it('has every change once, in order, with what was taken back, whatever comes in while somebody reads', () => {
    let [ends, gaps] = [0, 0]
    for (let seed = 1; seed <= 150; seed++) {
      const d = dice(seed)
      const w = world(d)
      for (let i = d.int(0, 400); i > 0; i--) w.write()
      const f: Filter = { who: d.one([null, 'ai', 'lena']), what: d.one([null, 'Money', 'Rooms'] as const), room: d.one([null, 'r1']), day: null }
      const is = belongs(l.hotel, f)
      let live: readonly Entry[] = w.newest()
      let known = begin(live, is)
      const right = () => expect(shownOf(known, live, is).map(e => `${e.id} ${e.undo}`), `seed ${seed}`).toEqual(w.down(is, known).map(e => `${e.id} ${e.undo}`))
      right()
      for (let i = 0; i < 25; i++) {
        const kind = d.next()
        if (kind < 0.5) {
          live = w.hears(live, w.write())
          known = follow(known, live, is)
        } else if (kind < 0.9) {
          // The answer takes a while, and something else happens meanwhile.
          const from = known.mark
          const page = known.end ? [] : w.page(is, known)
          for (let k = d.int(0, 3); k > 0; k--) {
            live = w.hears(live, w.write())
            known = follow(known, live, is)
          }
          known = follow(longer(known, from, page), live, is)
          // What the page brought was true when it was asked for. What was taken back since then is in the newest ones.
        } else {
          // Away for a while. Only the newest ones come back.
          for (let k = d.int(0, 150); k > 0; k--) w.write()
          const before = known
          live = w.newest()
          known = follow(known, live, is)
          gaps += Number(before !== known && known.entries.length < before.entries.length)
        }
        right()
      }
      ends += Number(known.end)
    }
    expect(ends).toBeGreaterThan(30)
    expect(gaps).toBeGreaterThan(10)
  })

  it('keeps an answer out that belongs to an older question, and forgets what had personal details in it', () => {
    const live = [entry({ version: 9 }), entry({ version: 8 })]
    const known = begin(live, () => true)
    expect(longer(known, { version: 3, id: 'x' }, [entry({ version: 2 })])).toBe(known)
    const far = longer(known, known.mark, Array.from({ length: 60 }, (_, i) => entry({ version: 7 - i / 100 })))
    expect([far.entries.length, far.end]).toEqual([62, false])
    expect(longer(far, far.mark, []).end).toBe(true)
    // The names in what was read before are not true any more.
    const gone = follow(far, [entry({ version: 10, jobs: ['forget'], undo: 'final' }), ...live], () => true)
    expect(gone.entries).toHaveLength(3)
    // What the server does not know yet stands on top and is no part of what is known.
    const mine = entry({ version: 0 })
    expect(shownOf(known, [mine, ...live], () => true)[0]).toBe(mine)
    expect(follow(known, [mine, ...live], () => true)).toBe(known)
    expect(shownOf(known, [entry({ version: 0, undo: 'undo', undoes: live[1]!.id }), ...live], () => true).map(e => e.undo)).toEqual(['undo', 'yes', 'undone'])
  })
})

describe('the days', () => {
  it('have every change of the demo once, at the time that the clock of the hotel showed', () => {
    for (const end of [true, false]) {
      const parts = daysOf(l, PAST, end)
      expect(parts.map(p => p.day)).toEqual([l.today, l.today - 1])
      expect(parts.map(p => p.whole)).toEqual([true, end])
      expect(parts.flatMap(p => p.entries)).toEqual(PAST)
      for (const p of parts) {
        expect(new Set(p.rows.flatMap(r => r.entries)).size).toBe(p.entries.length)
        for (const r of p.rows) for (const [i, e] of r.entries.entries()) expect(r.times[i], e.lines[0]).toBe(l.clock(e.at).minutes)
      }
    }
    const [today, yesterday] = daysOf(l, PAST, true)
    expect([dayName(l, today!.day), dayName(l, yesterday!.day), dayName(l, l.today - 5)]).toEqual(['Today', 'Yesterday', 'Saturday 19 December'])
    expect(sizeOf(today!)).toMatch(/^\d+ changes, \d+ by Guest AI$/)
    expect(floorOf([today!, yesterday!], null, 14)).toBe(l.today)
    expect(floorOf([today!, yesterday!], null, today!.entries.length + 1)).toBe(l.today - 1)
    expect(floorOf([today!, yesterday!], l.today, 1)).toBe(l.today - 1)
    expect(floorOf([today!, yesterday!], null, 9999)).toBe(null)
  })

  it('end at four in the morning, and are right in the night when the clocks change', () => {
    // On 1 November 2026 the clocks in New York go back at two in the morning, on 14 March 2027 they go forward.
    for (const change of [Date.UTC(2026, 10, 1, 6), Date.UTC(2027, 2, 14, 7)]) {
      const at = Look.at(h, change + 40 * HOUR)
      const all = Array.from({ length: 60 }, (_, i) => entry({ at: change + 25 * HOUR - i * 50 * 60_000, lines: ['Saw the ID of Ann Lee'], jobs: ['seeId'] }))
      const parts = daysOf(at, all, true)
      expect(parts.flatMap(p => p.rows.flatMap(r => r.times))).toEqual(all.map(e => at.clock(e.at).minutes))
      for (const p of parts) for (const e of p.entries) expect(p.day).toBe(at.clock(e.at).minutes < 240 ? at.clock(e.at).day - 1 : at.clock(e.at).day)
    }
  })

  it('put what somebody marked in the same hour in one line, as one sentence', () => {
    const at = epochAt(l.hotel.timezone, l.today, 600)
    const mark = (room: string, how: string, minute: number, more: Partial<Entry> = {}) => entry({ at: at + minute * 60_000, by: 'Joel', byId: 'joel', lines: [`Marked ${room} as "${how}"`], jobs: ['clean'], about: [room], ...more })
    const all = [mark('126', 'being cleaned', 40), mark('104', 'clean', 39), entry({ at: at + 30 * 60_000 }), mark('104', 'being cleaned', 20), mark('102', 'clean', 19)]
    const [day] = daysOf(l, all, true)
    expect(day!.rows.map(saysOf)).toEqual([['Cleaned 102 and 104, and began with 126'], ['Checked out Ann Lee from 118']])
    expect(day!.rows[0]!.entries).toHaveLength(4)
    expect(timeOf(day!.rows[0]!)).toBe('10:40 am')
    expect(eachOf(day!.rows[0]!).map(r => [...saysOf(r), timeOf(r)])).toEqual([['Began to clean 126', '10:40 am'], ['Cleaned 104', '10:39 am'], ['Began to clean 104', '10:20 am'], ['Cleaned 102', '10:19 am']])
    // What was taken back is not said any more, until nothing else is left.
    const some = daysOf(l, all.map((e, i) => (i === 1 ? { ...e, undo: 'undone' as const } : e)), true)[0]!.rows[0]!
    expect([saysOf(some), isUndone(some)]).toEqual([['Cleaned 102, and began with 104 and 126'], false])
    const none = daysOf(l, all.map(e => ({ ...e, undo: 'undone' as const })), true)[0]!.rows[0]!
    expect([saysOf(none), isUndone(none)]).toEqual([['Cleaned 102 and 104, and began with 126'], true])
    // Two are no crowd. Neither is another hour, another colleague, or what Guest AI did.
    expect(daysOf(l, [all[0]!, all[1]!], true)[0]!.rows).toHaveLength(2)
    expect(daysOf(l, [mark('1', 'clean', 70), all[0]!, all[1]!], true)[0]!.rows).toHaveLength(3)
    expect(daysOf(l, [mark('1', 'clean', 45, { by: 'Amira' }), all[0]!, all[1]!], true)[0]!.rows).toHaveLength(3)
    expect(daysOf(l, [mark('1', 'clean', 45, { via: 'ai' }), all[0]!, all[1]!], true)[0]!.rows).toHaveLength(3)
    expect(saysOf(daysOf(l, ['1', '2', '3'].map(r => mark(r, 'being cleaned', 5)), true)[0]!.rows[0]!)).toEqual(['Began to clean 3, 2 and 1'])
    expect(saysOf(daysOf(l, ['1', '2', '3'].map(r => mark(r, 'dirty', 5)), true)[0]!.rows[0]!)).toHaveLength(3)
  })
})

describe('one line', () => {
  it('says who, and why, and what can still be done', () => {
    const [hand, ai, pressed, clock] = [entry(), entry({ via: 'ai', asked: 'check out ann' }), entry({ via: 'ai' }), entry({ via: 'clock', by: 'Guest AI', byId: null })]
    expect([hand, ai, pressed, clock].map(whoOf)).toEqual(['Lena Ortiz', 'Guest AI', 'Guest AI', 'By itself'])
    expect([hand, ai, pressed, clock].map(whyOf)).toEqual(['', 'Lena Ortiz asked: "check out ann"', 'Lena Ortiz said yes to it.', ''])
    expect((['yes', 'final', 'undone', 'undo'] as const).map(undo => endOfIt(entry({ undo })))).toEqual(['', '', 'Undone', ''])
    expect(endOfIt(entry({ undo: 'final', jobs: ['message'] }))).toBe('Sent')
    // Whoever may not do it may not take it back either.
    expect(mayUndo(entry(), 'desk')).toBe(true)
    expect(mayUndo(entry({ jobs: ['checkOut', 'setPrice', 'setHotel'] }), 'desk')).toBe(false)
    expect(mayUndo(entry({ jobs: ['checkOut', 'setHotel'] }), 'manager')).toBe(true)
    expect(mayUndo(entry({ jobs: ['signIn'], undo: 'final' }), 'manager')).toBe(false)
    expect(mayUndo(entry({ version: 0 }), 'manager')).toBe(false)
  })

  it('opens what it is about, and nothing when that would be a guess', () => {
    const [a, b] = l.staying()
    const thread = h.all('threads')[0]!
    const r = room('118')
    expect(opensOf(l, entry({ about: [r.id, a!.id, a!.guestId] }))).toEqual({ booking: a!.id })
    expect(opensOf(l, entry({ about: [a!.id, b!.id] }))).toEqual({ booking: a!.id })
    expect(opensOf(l, entry({ about: [thread.id] }))).toEqual({ thread: thread.id })
    expect(opensOf(l, entry({ about: [r.id] }))).toEqual({ room: '118' })
    expect(opensOf(l, entry({ about: ['b long ago', r.id] }))).toEqual({ unknown: 'b long ago' })
    expect(opensOf(l, entry({ about: l.staying().slice(0, 9).map(x => x.id) }))).toBe(null)
    expect(opensOf(l, entry({ about: l.rooms.map(x => x.id) }))).toBe(null)
    expect(opensOf(l, entry({ about: [] }))).toBe(null)
    expect(opensOf(l, entry({ about: undefined }))).toBe(null)
    expect(roomsOf(l, [entry({ about: [a!.id, r.id] }), entry({ about: [r.id, 'gone'] })])).toEqual([r.id])
    // Every line of the demo leads somewhere, or is about nobody.
    for (const e of PAST) expect(!!opensOf(l, e) || !e.about?.length || e.about.length > 3, e.lines[0]).toBe(true)
  })

  it('is what a room says under the pointer', () => {
    const near = nearOf(l, [entry({ about: [room('118').id], lines: ['Recorded $18.00 from Ann Lee, by card'], jobs: ['pay'] }), entry({ about: [room('118').id] })])
    expect(near(room('118').id)).toBe('118: Recorded $18.00 from Ann Lee, by card')
    expect(near(room('119').id)).toBe('119: nothing in this list')
  })
})

describe('the words around the list', () => {
  it('name what is shown', () => {
    const title = (f: Partial<Filter>, me = 'lena') => titleOf(l, { ...ALL, ...f }, me)
    expect(title({})).toBe('Every change, and who made it')
    expect(title({ who: 'ai' })).toBe('What Guest AI did')
    expect(title({ who: 'lena' })).toBe('What you did')
    expect(title({ who: 'lena', room: room('215').id }, 'marco')).toBe('What Lena Ortiz did in 215')
    expect(title({ room: room('215').id, what: 'Money' })).toBe('What happened in 215')
    for (const what of GROUPS) expect(title({ what })).toMatch(/^(Ever|Changes)/)
    expect(peopleOf(l, 'marco').slice(0, 3)).toEqual([{ key: '', text: 'Everybody' }, { key: 'ai', text: 'Guest AI', second: 'For whoever asked' }, { key: 'marco', text: 'Only me', second: 'Marco Diaz' }])
    expect(endText(l, ALL, true)).toMatch(/demo/)
    expect(endText(Look.at(tiny(), NOW), ALL, true)).toBe('The record begins here.')
    expect(endText(l, ALL, false)).toMatch(/^Nothing has been changed yet/)
    expect(endText(l, { ...ALL, room: room('215').id }, false)).toBe('Nothing has happened in 215 yet.')
    expect(endText(l, { ...ALL, room: room('215').id, who: 'ai' }, false)).toBe('There is nothing like that in the record.')
  })
})

describe('what Guest AI may do', () => {
  const names = (at: Look) => columnsOf(at).map(c => c.groups.flatMap(g => g.jobs.map(j => j.name)))
  it('lists every job once, and never offers to loosen what waits for a person', () => {
    expect(names(l).flat().filter(x => x !== 'removeEntry').sort()).toEqual(Object.keys(JOBS).sort())
    for (const c of columnsOf(l))
      for (const j of c.groups.flatMap(g => g.jobs)) {
        const { locked, personOnly } = (JOBS as Record<string, { locked?: true; personOnly?: true }>)[j.name] ?? { personOnly: true }
        expect(j.rules, j.name).toEqual(personOnly ? [] : locked ? ['ask', 'never'] : ['do', 'ask', 'never'])
        expect(!!j.fixed, j.name).toBe(!!(locked || personOnly))
        expect(j.text, j.name).toMatch(/^[A-Z][^:]*$/)
        expect(j.help, j.name).toMatch(/^$|^[A-Z][^:]*\.$/)
      }
  })
  it('moves a job to the column of its rule, with the words that the record writes down', () => {
    const o = must(doOne(demo(), 'setRule', { job: 'checkIn', rule: 'never' }))
    expect(o.done[0]!.past).toBe(`Set "Check a guest in" to "${RULE.never}"`)
    expect(names(Look.at(o.state, NOW)).map(c => c.includes('checkIn'))).toEqual([false, false, true])
  })
  it('gives advice only after it has seen enough, and never where a manager has decided', () => {
    const did = (job: JobName, yes: number, back: number) => [...Array.from({ length: yes }, () => entry({ via: 'ai', jobs: [job] })), ...Array.from({ length: back }, () => entry({ via: 'ai', jobs: [job], undo: 'undone' }))]
    expect(adviceOf(l, did('setPrice', 4, 0))).toBe(null)
    expect(adviceOf(l, did('setPrice', 5, 0))).toMatchObject({ job: 'setPrice', to: 'do', button: 'Do it at once' })
    expect(adviceOf(l, did('setPrice', 9, 1))).toBe(null)
    expect(adviceOf(l, did('moveGuest', 6, 3))).toMatchObject({ job: 'moveGuest', to: 'ask', button: 'Show it first' })
    expect(adviceOf(l, did('moveGuest', 0, 2))).toBe(null)
    // Money always waits, however often somebody said yes.
    expect(adviceOf(l, did('pay', 40, 0))).toBe(null)
    expect(adviceOf(l, did('setPrice', 5, 0).map(e => ({ ...e, via: 'hand' as const })))).toBe(null)
    const chosen = Look.at(must(doOne(must(doOne(demo(), 'setRule', { job: 'setPrice', rule: 'never' })).state, 'setRule', { job: 'moveGuest', rule: 'never' })).state, NOW)
    expect(adviceOf(chosen, [...did('setPrice', 5, 0), ...did('moveGuest', 0, 5)])).toBe(null)
    // Whoever does what it advises does not hear it again.
    for (const all of [did('setPrice', 5, 0), did('moveGuest', 0, 5)]) {
      const a = adviceOf(l, all)!
      expect(adviceOf(Look.at(must(doOne(demo(), 'setRule', { job: a.job, rule: a.to })).state, NOW), all)).toBe(null)
    }
    expect(adviceOf(l, PAST)).toBe(null)
  })
})

describe('how a request was handled', () => {
  const b: Id = l.staying()[0]!.id
  const reply = (more: Partial<Reply>): Reply => ({ say: '', ...more })
  const plan = { steps: [step('waits', { booking: b, on: true })], says: [], button: 'Yes', changed: false, error: '' }
  const x = (state: Exchange['state'], more: Partial<Exchange> = {}): Exchange => ({ id: 1, asked: 'do it', at: NOW, state, reply: null, progress: null, plan: null, did: [], saved: false, entries: [], error: '', seen: true, careful: false, from: {}, fresh: true, line: null, ...more })
  it('has six steps, and says nothing that did not happen', () => {
    const cases: [Exchange | null, Entry | null, RegExp | null][] = [
      [null, null, /list/],
      [null, entry({ via: 'ai', asked: 'check out 118' }), /Check a guest out/],
      [null, entry({ via: 'ai', jobs: ['pay'] }), /Record a payment/],
      [x('thinking'), null, null],
      [x('stopped'), null, null],
      [x('answer', { reply: reply({ say: 'Four.' }) }), null, /only had to answer/],
      [x('answer', { reply: reply({ go: true, show: { booking: b } }) }), null, /only had to show/],
      [x('answer', { reply: reply({ lost: true }) }), null, /Nothing in the list fits/],
      [x('answer', { reply: reply({ choose: [{ text: 'Ann', ask: 'ann' }] }) }), null, /waits for you to choose/],
      [x('answer', { reply: reply({ text: 'note for Ann:' }) }), null, /waits for your words/],
      [x('plan', { reply: reply(plan), plan }), null, /Guest is here and waiting/],
      [x('no', { reply: reply(plan), plan }), null, /Guest is here and waiting/],
      [x('done', { reply: reply(plan), plan }), null, /Guest is here and waiting/],
      [x('failed', { reply: reply(plan), error: 'Room 118 is taken.' }), null, /Guest is here and waiting/],
    ]
    for (const [exchange, last, picked] of cases) {
      const { title, stages } = howIt(l, exchange, last)
      expect(title).toMatch(/handled$/)
      expect(stages.map(s => s.title)).toEqual(['Hears you', 'Looks things up', 'Picks from the list below', 'Tries it on a copy', 'Asks, or does it', 'Writes it down'])
      // Everything up to where it is now has words, and nothing after that is called done.
      const here = stages.findIndex(s => s.state === 'here')
      stages.forEach((s, i) => {
        if (s.state !== 'open') expect(s.text, `${exchange?.state} ${s.title}`).toMatch(/[.…"m]$/)
        if (here >= 0) expect(s.state).toBe(i < here ? 'done' : i === here ? 'here' : 'open')
      })
      if (picked) expect(stages[2]!.text).toMatch(picked)
      expect(stages.map(s => s.text).join()).not.toMatch(/undefined|null|NaN|\[object/)
    }
  })
  it('says that it asked first when the rule says so', () => {
    const asked = must(doOne(demo(), 'setRule', { job: 'waits', rule: 'ask' }, { by: LENA })).state
    const how = (at: Look) => howIt(at, x('done', { reply: reply(plan), plan }), null).stages[4]!.text
    expect([how(l), how(Look.at(asked, NOW))]).toEqual(['It did it at once, because you can take it back.', 'It showed it first, and you said yes.'])
  })
})
