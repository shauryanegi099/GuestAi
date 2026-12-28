// The buttons of an open booking. The dark one is always the right next step, and no button ever leads to a "no".
import { describe, expect, it } from 'vitest'
import { step, type ArgsOf, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import type { HotelState } from '@/core/state'
import { carried, confirmation } from '@/hotel/open/booking/letters'
import { after, fixRoom, footAfter, footOf, giveBack, isNew, justBooked, justNow, nextGuest, situation, type Did, type Foot, type Press } from '@/hotel/open/booking/next'
import { book, demo, doAll, doOne, LENA, must, NOW, tiny } from '../core/kit'
import { anyStep, dice } from '../core/play'

const HOUR = 3_600_000
const words = ({ says, go, quiet }: Foot) => [go && `[[${go.text}]]`, ...quiet.map(p => `[${p.text}]`), says].filter(Boolean).join(' ')
const footNow = (h: HotelState, id: string, now = NOW) => words(footOf(Look.at(h, now), Look.at(h, now).booking(id)!, LENA))
const byName = (h: HotelState, name: string, now = NOW) => {
  const l = Look.at(h, now)
  return l.h.all('bookings').find(b => l.name(b) === name && (b.status === 'booked' || b.status === 'in'))!.id
}
/** Everything a press does at once works, whoever presses it. Returns the first one that does not. */
function broken(l: Look): string {
  for (const b of l.h.all('bookings')) {
    const f = footOf(l, b, LENA)
    const all: (Press | null)[] = [f.go, ...f.quiet, b.status === 'booked' && b.from <= l.today ? fixRoom(l, b, LENA) : null]
    const texts = all.filter(p => p !== null).map(p => p.text)
    if (new Set(texts).size !== texts.length) return `${l.name(b)}: the same words twice: ${texts.join(' | ')}`
    if (f.quiet.length > 3) return `${l.name(b)}: too many buttons: ${texts.join(' | ')}`
    if (f.go && f.quiet.includes(f.go)) return `${l.name(b)}: one button twice`
    for (const p of all) {
      if (!p) continue
      if (/undefined|null|NaN/.test(p.text)) return `${l.name(b)}: ${p.text}`
      if ('booking' in p && !l.bookingNumbered(String(p.booking))) return `${l.name(b)}: ${p.text} leads nowhere`
      if (!('steps' in p)) continue
      const o = after(l, p.steps, LENA)
      if (!o.ok) return `${l.name(b)} (${b.status}): "${p.text}" says: ${o.error}`
    }
  }
  return ''
}

describe('the next step', () => {
  it('knows what to do with every kind of guest', () => {
    let h = tiny()
    const l = Look.at(h, NOW)
    const t = l.today
    const add = (name: string, type: string, from: number, to: number, more = {}) => {
      const r = book(h, name, type, from, to, more)
      h = r.h
      return r.id
    }
    const go = (...steps: Step[]) => {
      h = must(doAll(h, steps)).state
    }
    const ida = add('Ida Bell', 'a', t, t + 2, { room: 'r1' })
    expect(footNow(h, ida)).toBe('[[ID seen, check in to 1]]')
    go(step('seeId', { booking: ida, seen: true }))
    expect(footNow(h, ida)).toBe('[[Check in to 1]]')
    go(step('checkIn', { booking: ida }))
    expect(footNow(h, ida)).toBe('[One more night, $100.00] [Change room] [Check out]')

    const per = add('Per Lund', 'b', t, t + 1, { room: 'r3', eta: 900 })
    go(step('clean', { room: 'r3', to: 'dirty' }))
    // They come at 3:00 pm, and it is 11:20 am: nothing has to be decided yet.
    expect(footNow(h, per)).toBe('[Give them 4 now] [They will wait] 4 is free tonight. Same type, same price.')
    expect(footNow(h, per, NOW + 4 * HOUR)).toMatch(/^\[\[Give them 4 now\]\] \[They will wait\] 4 is/)
    go(step('waits', { booking: per, on: true }))
    expect(footNow(h, per)).toMatch(/^\[Give them 4 now\] \[They come back later\]/)
    const una = add('Una Cole', 'b', t, t + 1, { room: 'r4' })
    expect(footNow(h, per)).toBe('[Give them 2 now] [They come back later] 2 is free tonight. Small, at the price they booked.')
    go(step('block', { room: 'r2', from: t, to: t + 1, why: 'Paint' }))
    expect(footNow(h, per)).toBe('[They come back later]')

    const max = add('Max Roth', 'a', t + 3, t + 5, { room: 'r2' })
    expect(footNow(h, max)).toBe('[Change dates] [Cancel booking]')
    const lia = add('Lia Kern', 'a', t + 10, t + 12, { room: null })
    expect(footNow(h, lia)).toBe('[[Give them 2]] [Other rooms] [Change dates] 2 is free for both nights. Same type, same price.')

    go(step('cancel', { booking: max }))
    expect(footNow(h, max)).toBe('[Bring it back] [Book again]')
    go(step('pay', { booking: una, cents: 150_00, how: 'cash' }), step('cancel', { booking: una, fee: 50_00 }))
    expect(footNow(h, una)).toBe('[[Give back $100.00]] [Bring it back] [Book again] Give the money back first, the way they paid: in cash. This only writes it down.')
    const o = after(Look.at(h, NOW), giveBack(Look.at(h, NOW), Look.at(h, NOW).booking(una)!), LENA)
    expect(o.ok && o.look.bill(o.look.booking(una)!)).toMatchObject({ due: 0, paid: 50_00, charged: 50_00 })
  })

  it('takes the money before somebody leaves, and never asks for it twice', () => {
    const made = book(tiny(), 'Ida Bell', 'a', Look.at(tiny(), NOW).today, Look.at(tiny(), NOW).today + 1, { room: 'r1' })
    const { id } = made
    let h = made.h
    const go = (now: number, ...steps: Step[]) => {
      h = must(doAll(h, steps, { now })).state
    }
    go(NOW, step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id }))
    const next = NOW + 24 * HOUR
    expect(footNow(h, id, next)).toBe('[[Take $100.00 and check out]] [One more night, $100.00]')
    go(next, step('pay', { booking: id, cents: 100_00, how: 'card' }))
    expect(footNow(h, id, next)).toBe('[[Check out]] [One more night, $100.00]')
    go(next, step('discount', { booking: id, cents: 20_00, why: 'The noise' }))
    expect(footNow(h, id, next)).toBe('[[Give back $20.00 and check out]] [One more night, $100.00] Give the money back first, the way they paid: by card. This only writes it down.')
    // Two days later nobody has checked them out.
    const late = next + 48 * HOUR
    expect(footNow(h, id, late)).toBe('[[Add 2 nights, $200.00]] [Check out without it]')
    go(late, step('changeDates', { booking: id, to: Look.at(h, late).today }))
    expect(footNow(h, id, late)).toBe('[[Take $180.00 and check out]] [One more night, $100.00]')
  })

  it('does not write off somebody who may still come', () => {
    const today = Look.at(tiny(), NOW).today
    const { h, id } = book(tiny(), 'Sam Osei', 'a', today, today + 3, { room: 'r1' })
    const next = NOW + 24 * HOUR
    expect(footNow(h, id, next)).toBe('[[They did not come]] [ID seen, check in to 1] [They come later]')
    const paid = must(doOne(h, 'pay', { booking: id, cents: 100_00 })).state
    expect(footOf(Look.at(paid, next), Look.at(paid, next).booking(id)!, LENA).go).toEqual({ text: 'They did not come', ask: 'noshow' })
    // Their last night is over, so there is nothing to check in to.
    expect(footNow(h, id, NOW + 96 * HOUR)).toBe('[[They did not come]] [They come later]')
  })

  it('says what the hands have to do after a press, and then who is next', () => {
    const today = Look.at(tiny(), NOW).today
    const made = book(tiny(), 'Ida Bell', 'a', today, today + 2, { room: 'r1' })
    const { id } = made
    let h = made.h
    ;({ h } = book(h, 'Per Lund', 'b', today, today + 1, { room: 'r3', eta: 900 }))
    let last: Did | null = null
    const go = (now: number, ...steps: Step[]) => {
      h = must(doAll(h, steps, { now })).state
      last = { seed: 'did', steps, undoes: null, state: 'saved', at: now }
    }
    const just = (now: number, before: string | null = null) => justNow(Look.at(h, now), Look.at(h, now).booking(id)!, last, before)
    const then = (now: number, later = false, before: string | null = null) => words(footAfter(Look.at(h, now), Look.at(h, now).booking(id)!, just(now, before)!, later, LENA))
    // Nothing was done with it yet, or only something that needs no hands.
    expect(just(NOW)).toBeNull()
    go(NOW, step('seeId', { booking: id, seen: true }))
    expect(just(NOW)).toBeNull()

    go(NOW, step('checkIn', { booking: id }))
    expect(just(NOW)).toEqual({ kind: 'in', says: 'Checked in. Now give them the key to 1.', more: expect.stringMatching(/^Floor 1, .*\.$/) })
    expect(then(NOW)).toBe('[[Take $200.00]] [Later]')
    expect(then(NOW, true)).toBe('[[Next: Per Lund, about 3:00 pm]] [Take $200.00]')
    go(NOW, step('pay', { booking: id, cents: 200_00, how: 'card' }))
    expect(just(NOW)?.kind).toBe('in')
    expect(then(NOW)).toBe('[[Next: Per Lund, about 3:00 pm]]')
    // What was refused or taken back did not happen, and after ten minutes nobody holds a key any more.
    const did = last!
    for (const wrong of [{ ...did, state: 'refused' as const }, { ...did, undoes: 'x' }, { ...did, steps: [step('checkIn', { booking: 'other' })] }]) expect(justNow(Look.at(h, NOW), Look.at(h, NOW).booking(id)!, wrong, null)).toBeNull()
    expect(just(NOW + 11 * 60_000)).toBeNull()

    go(NOW + HOUR, step('moveGuest', { booking: id, room: 'r2' }))
    expect(just(NOW + HOUR, '1')).toMatchObject({ kind: 'moved', says: 'Now give them the key to 2 and take back 1.' })
    expect(then(NOW + HOUR, false, '1')).toBe('[[Done]]')

    const next = NOW + 48 * HOUR
    go(next, step('checkOut', { booking: id }))
    expect(just(next)).toEqual({ kind: 'out', says: 'Checked out. Ask for the key to 2.', more: '' })
    expect(then(next)).toBe('[[Done]]')
  })

  it('offers the confirmation right after a booking, and only the number when there is no way to write', () => {
    const today = Look.at(tiny(), NOW).today
    const make = (more: Partial<ArgsOf<'newBooking'>>, n = 1) => {
      const args: ArgsOf<'newBooking'> = { guest: null, name: 'Ida Bell', type: 'a', from: today + 7, to: today + 9, people: 2, source: 'Phone', ...more }
      const steps = [step('newBooking', args), ...(n === 1 ? [] : [step('newBooking', { ...args, guest: '#1', type: 'b', people: 3 })])]
      const l = Look.at(must(doAll(tiny(), steps, { seed: 'made' })).state, NOW)
      const b = l.h.all('bookings').filter(x => x.id.startsWith('made-')).sort((x, y) => x.ref - y.ref)[0]!
      const just = justBooked(l, b)
      return { l, b, just, foot: just && words(footAfter(l, b, just, false, LENA)) }
    }
    const a = make({ email: 'ida@example.com' })
    expect(a.just).toEqual({ kind: 'booked', says: `Booked. The number is ${a.b.ref}.`, more: '', letter: `Hello Ida, your booking ${a.b.ref} at Tiny is confirmed: Small, 2 people, Thu 31 Dec to Sat 2 Jan, 2 nights, $200.00 in total. Check-in is from 3:00 pm.` })
    expect(a.foot).toBe('[[Send the confirmation]] [Done]')
    // Whoever has booked it has it before them until it is sent, whatever they do in between. It is nothing for anybody else, and not for tomorrow.
    const mine = [{ id: 'later', by: 'Lena Ortiz', undo: 'yes' as const }, { id: 'made', by: 'Lena Ortiz', undo: 'yes' as const }]
    expect(isNew(a.l, a.b, mine, 'Lena Ortiz')).toBe(true)
    expect(isNew(a.l, a.b, mine, 'Marco Bell')).toBe(false)
    expect(isNew(a.l, a.b, [{ ...mine[1]!, undo: 'undone' }], 'Lena Ortiz')).toBe(false)
    expect(isNew(a.l, a.b, [], 'Lena Ortiz')).toBe(false)
    expect(isNew(Look.at(a.l.h, NOW + 10 * 60_000), a.b, mine, 'Lena Ortiz')).toBe(false)
    // An empty letter is still a letter: the button says what is missing.
    expect(words(footAfter(a.l, a.b, { ...a.just!, letter: '' }, false, LENA))).toBe('[[Send the confirmation]] [Done]')
    // Once it is sent, nothing is left to do.
    const sent = [step('message', { booking: a.b.id, text: a.just!.letter! })]
    const l = Look.at(must(doAll(a.l.h, sent)).state, NOW)
    const after = justNow(l, l.booking(a.b.id)!, { seed: 'x', steps: sent, undoes: null, state: 'saved', at: NOW }, null)!
    expect(words(footAfter(l, l.booking(a.b.id)!, after, false, LENA))).toBe('[[Done]]')
    expect(isNew(l, l.booking(a.b.id)!, mine, 'Lena Ortiz')).toBe(false)

    expect(make({})).toMatchObject({ just: { more: 'Read it to the guest. There is no email address or phone number for a confirmation.' }, foot: '[[Done]]' })
    // Whoever stands at the desk gets the key instead.
    expect(make({ source: 'Walk-in', from: today, to: today + 1 }).just).toBeNull()
    expect(make({ source: 'Walk-in' }).just?.kind).toBe('booked')
    const two = make({ phone: '555 123 4567' }, 2)
    expect(two.just?.says).toBe(`Booked. The numbers are ${two.b.ref} and ${two.b.ref + 1}.`)
    expect(two.just?.letter).toContain('confirmed: Small, 2 people; Big, 3 people, Thu 31 Dec to Sat 2 Jan, 2 nights, $500.00 in total.')
    // What was cancelled right away is not confirmed.
    const one = Look.at(must(doOne(two.l.h, 'cancel', { booking: two.b.id })).state, NOW)
    expect(justBooked(one, one.booking(two.b.id)!)).toBeNull()
    expect(justBooked(one, one.bookingNumbered(two.b.ref + 1)!)?.letter).toContain(`your booking ${two.b.ref + 1} at Tiny is confirmed: Big, 3 people, Thu`)
  })

  it('confirms a whole group in one message that a guest can read', () => {
    const l0 = Look.at(demo(), NOW)
    const args = (type: string, n: number): ArgsOf<'newBooking'> => ({ guest: n ? '#1' : null, name: 'Ida Bell', email: 'ida@example.com', type, from: l0.today + 40 + (n % 2), to: l0.today + 42, people: 1 + (n % 2), source: 'Phone' })
    const letter = (all: ArgsOf<'newBooking'>[]) => {
      const l = Look.at(must(doAll(l0.h, all.map(a => step('newBooking', a)), { seed: 'made' })).state, NOW)
      return justBooked(l, l.h.all('bookings').find(b => b.id.startsWith('made-'))!)!.letter!
    }
    expect(letter([0, 1, 2].map(n => ({ ...args('king', n), from: l0.today + 40, people: 2 })))).toMatch(/are confirmed: 3 times King, 2 people, Tue 2 to Thu 4 Feb, 2 nights, \$/)
    // Many rooms with different days, types and people.
    const many = letter(Array.from({ length: 14 }, (_, n) => args(['king', 'queens', 'corner'][n % 3]!, n)))
    expect(many).toMatch(/confirmed: (14 rooms|.{0,400}), \$/)
    expect(many.length).toBeLessThan(900)
  })
  it('keeps a letter right that somebody has changed, when the booking changes afterwards', () => {
    const today = Look.at(tiny(), NOW).today
    const made = book(tiny(), 'Ida Bell', 'a', today + 7, today + 9, { people: 2 })
    const l = Look.at(made.h, NOW)
    const was = confirmation(l, [l.booking(made.id)!])
    const write = (...steps: Step[]) => {
      const l = Look.at(must(doAll(made.h, steps)).state, NOW)
      return confirmation(l, [l.booking(made.id)!])
    }
    const longer = write(step('changeDates', { booking: made.id, to: today + 10 }))
    expect(longer).toContain('Thu 31 Dec to Sun 3 Jan, 3 nights, $300.00 in total.')
    // Words before and after it stay, and also when a sentence in the middle is another one.
    expect(carried(`${was} See you soon.`, was, longer)).toBe(`${longer} See you soon.`)
    expect(carried(was.replace('Hello Ida', 'Dear Ms Bell').replace('Check-in is from 3:00 pm.', 'Come whenever you like.'), was, longer)).toBe(longer.replace('Hello Ida', 'Dear Ms Bell').replace('Check-in is from 3:00 pm.', 'Come whenever you like.'))
    // "2" stands there twice, for the people and for the nights.
    const alone = write(step('editBooking', { booking: made.id, people: 1 }))
    expect(alone).toContain('1 person')
    expect(carried(`${was} 2 dogs are welcome.`, was, alone)).toBe(`${alone} 2 dogs are welcome.`)
    // They have written the dates in their own way, or left them out. Nobody guesses then.
    expect(carried(was.replace(' to Sat 2 Jan', ' until Saturday'), was, longer)).toBeNull()
    expect(carried('See you soon!', was, longer)).toBeNull()
    expect(carried('', was, longer)).toBeNull()
    expect(carried(`${was} ${was}`, was, longer)).toBeNull()
    // A dollar sign in the price is a dollar sign.
    expect(carried(was, was, longer)).toBe(longer)
    // An old letter is not the next step.
    const just = { ...justBooked(l, l.booking(made.id)!)!, letter: 'See you soon!' }
    expect(words(footAfter(l, l.booking(made.id)!, { ...just, old: true }, false, LENA))).toBe('[[Write it again]] [Send it as it is] [Done] The booking has changed since you wrote the confirmation.')
  })

  it('says in a sentence how things are', () => {
    const today = Look.at(tiny(), NOW).today
    const made = book(tiny(), 'Ida Bell', 'a', today + 1, today + 3, { room: 'r1', eta: 900 })
    const { id } = made
    let h = made.h
    const now = (at: number) => situation(Look.at(h, at), Look.at(h, at).booking(id)!)
    const go = (at: number, ...steps: Step[]) => {
      h = must(doAll(h, steps, { now: at })).state
    }
    const DAY = 24 * HOUR
    expect(now(NOW)).toBe('Arrives tomorrow, about 3:00 pm.')
    expect(now(NOW + DAY)).toBe('Arrives today, about 3:00 pm.')
    expect(now(NOW + 2 * DAY)).toBe('Expected on Fri 25 Dec, and not here yet.')
    go(NOW + DAY, step('waits', { booking: id, on: true }))
    expect(now(NOW + DAY + HOUR)).toMatch(/^(Waits for 1 since 11:20 am\.|Arrives today)/)
    go(NOW + DAY, step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id }))
    expect(now(NOW + DAY + HOUR)).toBe('Here since 11:20 am. Leaves on Sun 27 Dec.')
    expect(now(NOW + 2 * DAY)).toBe('Here since Fri 25 Dec. Leaves tomorrow.')
    expect(now(NOW + 3 * DAY - HOUR)).toMatch(/^Here since Fri 25 Dec\. Leaves today by \d+:\d\d [ap]m\.$/)
    expect(now(NOW + 3 * DAY + 6 * HOUR)).toMatch(/^Here since Fri 25 Dec\. Should have left by \d+:\d\d [ap]m\.$/)
    expect(now(NOW + 4 * DAY)).toBe('Booked until Sun 27 Dec, and still here.')
    go(NOW + 3 * DAY, step('pay', { booking: id, cents: 200_00, how: 'card' }), step('checkOut', { booking: id }))
    expect(now(NOW + 3 * DAY)).toBe('Left today at 11:20 am.')
    expect(now(NOW + 4 * DAY)).toBe('Left on Sun 27 Dec at 11:20 am.')
    const r = book(h, 'Per Lund', 'b', today + 5, today + 6)
    h = must(doOne(r.h, 'cancel', { booking: r.id })).state
    expect(situation(Look.at(h, NOW), Look.at(h, NOW).booking(r.id)!)).toBe('Cancelled today at 11:20 am.')
  })

  it('says who is next', () => {
    const l = Look.at(demo(), NOW)
    const mei = l.booking(byName(demo(), 'Mei Tanaka'))!
    expect(nextGuest(l, mei, false).text).toBe('Next: Priya Nair, about 1:30 pm')
    const waits = must(doOne(demo(), 'waits', { booking: byName(demo(), 'Omar Haddad'), on: true })).state
    expect(nextGuest(Look.at(waits, NOW), mei, false).text).toBe('Next: Omar Haddad, is waiting')
    expect(nextGuest(l, l.leaving()[0]!, true).text).toBe(`Next: ${l.name(l.leaving()[1]!)}, leaving`)
    const { h, id } = book(tiny(), 'Ida Bell', 'a', l.today, l.today + 2, { room: 'r1' })
    expect(nextGuest(Look.at(h, NOW), Look.at(h, NOW).booking(id)!, false)).toEqual({ text: 'Done', close: true })
  })

  it('has no button that does not work, at any hour of the demo hotel', () => {
    for (const hours of [0, 4, 9, 13.7, 17, 24, 50]) expect(broken(Look.at(demo(), NOW + hours * HOUR)), `${hours} hours later`).toBe('')
  })

  it('has no button that does not work, whatever happened before', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = dice(seed)
      let h = seed % 3 ? demo() : tiny()
      let now = NOW
      for (let turn = 0; turn < 120; turn++) {
        if (d.maybe(0.08)) now += d.int(1, 9) * HOUR
        const l = Look.at(h, now)
        if (h.hotel.openDay !== l.today) {
          const o = run(h, [step('newDay', {})], { now, by: LENA, seed: `d${seed}.${turn}`, via: 'hand' })
          if (o.ok) h = o.state
        }
        const o = run(h, [anyStep(Look.at(h, now), d)], { now, by: LENA, seed: `n${seed}.${turn}`, via: 'hand' })
        if (!o.ok) continue
        h = o.state
        if (turn % 6 === 0) expect(broken(Look.at(h, now)), `seed ${seed}, turn ${turn}`).toBe('')
      }
    }
  }, 60_000)
})
