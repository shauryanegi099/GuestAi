// The booking form: what was typed by hand counts first, then the sentence, then what it began with, then what the hotel proposes.
import { describe, expect, it } from 'vitest'
import { draftFrom } from '@/ai/reader'
import { fromIso, iso } from '@/core/days'
import { Look } from '@/core/look'
import { HotelState } from '@/core/state'
import { HORIZON } from '@/core/types'
import { beginWith, formOf, fromDraft, ideasFor, isEmpty, keyOf, knownFor, lastStay, movedText, NOTHING, planOf, type Begun, type Hand } from '@/hotel/open/new/form'
import { book, demo, doAll, doOne, LENA, must, NOW, tiny } from '../core/kit'
import { dice } from '../core/play'

const form = (l: Look, hand: Hand = {}, said = '', more: Partial<Begun> = {}) => formOf(l, LENA, { ...NOTHING, ...more, said, hand }, said ? draftFrom(said, l) : null)
/** The form as it opens under this address. */
const opened = (what: string, said = '', hand: Hand = {}) => form(L, hand, said, beginWith(L, what))
const wrong = (f: ReturnType<typeof form>) => f.wrong.map(w => `${w.where}: ${w.error}`)
const L = Look.at(demo(), NOW)

describe('the booking form', () => {
  it('begins with one night for two, in the cheapest type that fits, with a room', () => {
    const f = form(L)
    expect([f.from, f.to, f.people, f.type?.name, f.source, f.cost]).toEqual([L.today, L.today + 1, '2', 'King', 'Phone', 98_00])
    expect(f.room?.typeId).toBe(f.type?.id)
    expect(f.free.some(r => r.id === f.room?.id)).toBe(true)
    expect(wrong(f)).toEqual(['name: Who is it for?'])
    expect(f.step).toBeNull()
    expect(isEmpty(NOTHING)).toBe(true)
    // A field that was typed in and emptied again is not an unfinished booking.
    expect(isEmpty({ ...NOTHING, hand: { name: '', email: undefined } })).toBe(true)
    expect(isEmpty({ ...NOTHING, hand: { room: null } })).toBe(false)
  })

  it('takes everything out of a sentence, and never writes over what was typed by hand', () => {
    const said = 'two queens dana wirth 8 to 10 jan 4 people'
    const f = form(L, {}, said)
    expect([iso(f.from!), iso(f.to!), f.people, f.type?.name, f.name, f.cost]).toEqual(['2027-01-08', '2027-01-10', '4', 'Two queens', 'Dana Wirth', 258_00])
    expect(f.step).toMatchObject({ job: 'newBooking', args: { name: 'Dana Wirth', people: 4, room: f.room!.id } })
    expect(must(doOne(L.h, 'newBooking', f.step!.args))).toBeTruthy()
    const mine = form(L, { people: '3', name: 'Dana Wirth-Lee', type: 'corner' }, said)
    expect([mine.people, mine.name, mine.type?.name, iso(mine.from!)]).toEqual(['3', 'Dana Wirth-Lee', 'Corner king', '2027-01-08'])
  })

  it('does not book on days that do not exist, and counts nights from today', () => {
    const f = form(L, {}, 'king 31 february ana lopez')
    expect(f.impossible).toBe('There is no 31 February.')
    expect(wrong(f)).toEqual(['dates: There is no 31 February.'])
    expect(f.step).toBeNull()
    // Whoever chooses the days in the calendar has answered it.
    const chosen = form(L, { from: L.today + 60, to: L.today + 62 }, 'king 31 february ana lopez')
    expect([chosen.impossible, wrong(chosen).length, chosen.step === null]).toEqual(['', 0, false])
    const three = form(L, {}, '3 nights ann lee')
    expect([three.from, three.to, three.name]).toEqual([L.today, L.today + 3, 'Ann Lee'])
  })

  it('goes over from one part of the sentence to the next while it is typed, and is never broken on the way', () => {
    const said = 'room 204 tomorrow 2 nights bob jones 555 123 4567 bob@gmial.com'
    for (let n = 1; n <= said.length; n++) {
      const f = form(L, {}, said.slice(0, n))
      if (f.step) must(doOne(L.h, 'newBooking', f.step.args))
    }
    const f = form(L, {}, said)
    expect([f.room?.number, f.type?.name, f.to! - f.from!, f.name, f.phone, f.email, f.meant]).toEqual(['204', 'Two queens', 2, 'Bob Jones', '555 123 4567', 'bob@gmial.com', 'bob@gmail.com'])
  })

  it('knows guests from before, as long as the name stays theirs', () => {
    const f = form(L, {}, 'mei tanaka 2 nights from friday')
    expect(f.guest?.name).toBe('Mei Tanaka')
    expect(f.email).toBe(f.guest!.email)
    expect(lastStay(L, f.guest!)).toMatch(/^comes Thu 24 to Mon 28 Dec$/)
    const known = knownFor(L, form(L, { name: 'mei t' }))
    expect(known.map(k => k.guest.name)).toEqual(['Mei Tanaka'])
    const g = known[0]!.guest
    expect(form(L, { guest: g.id })).toMatchObject({ name: g.name, email: g.email, phone: g.phone, guest: g })
    // Another name is another guest, and their address does not go along.
    expect(form(L, { guest: g.id, name: 'Mei Tan' })).toMatchObject({ guest: null, email: '', phone: '' })
    expect(form(L, { guest: g.id, email: 'new@example.com' })).toMatchObject({ guest: g, email: 'new@example.com' })
    expect(knownFor(L, form(L, { name: 'm' }))).toEqual([])
    expect(knownFor(L, form(L, { name: '109' }))).toEqual([])
    expect(knownFor(L, form(L, { guest: g.id }))).toEqual([])
  })

  it('begins with a guest or with a room', () => {
    const b = L.bookingNumbered('4795')!
    expect(opened('b4795')).toMatchObject({ guest: L.guest(b), people: String(b.people) })
    const r = opened('r204')
    expect([r.room?.number, r.type?.name, r.from, r.source]).toEqual(['204', 'Two queens', L.today, 'Walk-in'])
    // Somebody sleeps in 109 tonight.
    const t = opened('r109')
    expect(t.room?.number).not.toBe('109')
    expect(t.taken).toBe(`109 is not free that night. ${t.room!.number} is.`)
    for (const what of ['1', 'b1', 'r9999', 'asked7', 'bx']) expect(beginWith(L, what)).toEqual(NOTHING)
    expect([keyOf('1'), keyOf('r204')]).toEqual(['new booking', 'new booking r204'])
    // Nothing would be lost, because it begins the same way again.
    expect([isEmpty(beginWith(L, 'r204'), beginWith(L, 'r204')), isEmpty(beginWith(L, 'r204'))]).toEqual([true, false])
  })

  it('begins with nights that were pressed in the calendar', () => {
    const in3 = `${iso(L.today + 3)}`
    const f = opened(`n${in3}.2.204`)
    expect([f.from, f.to, f.room?.number, f.type?.name]).toEqual([L.today + 3, L.today + 5, f.free.some(r => r.number === '204') ? '204' : f.room?.number, 'Two queens'])
    expect(planOf(f).at(-1)).toMatchObject({ job: 'newBooking', args: { name: 'New booking', from: L.today + 3, to: L.today + 5, room: f.room!.id } })
    // It ends where the hotel sells its last night.
    expect(beginWith(L, `n${iso(L.today + HORIZON - 2)}.30.204`).start).toMatchObject({ from: L.today + HORIZON - 2, to: L.today + HORIZON })
    // An old address, a room that is gone, and things nobody can mean.
    for (const what of [`n${iso(L.today - 1)}.2.204`, `n${in3}.0.204`, `n${in3}.2.9999`, 'n2027-02-31.2.204', `n${in3}.2.`, `n${in3}.-1.204`, 'n']) expect(beginWith(L, what), what).toEqual(NOTHING)
  })

  it('believes a sentence more than what it began with, and the hand more than the sentence', () => {
    const from = L.today + 4
    const at = `n${iso(from)}.2.204`
    const jan9 = fromIso('2027-01-09')!
    // Everything is different.
    const all = opened(at, 'king 3 nights from 9 january ana lopez')
    expect([all.from, all.to, all.type?.name, all.name]).toEqual([jan9, jan9 + 3, 'King', 'Ana Lopez'])
    expect(all.room?.typeId).toBe(all.type?.id)
    expect(planOf(all).at(-1)).toMatchObject({ args: { name: 'Ana Lopez', from: jan9, to: jan9 + 3 } })
    // Only the first day: they still want two nights. Only the nights: they still come on that day.
    expect(opened(at, 'from 9 january')).toMatchObject({ from: jan9, to: jan9 + 2 })
    expect(opened(at, '5 nights')).toMatchObject({ from, to: from + 5 })
    // The same type is no reason for another room, and a name says nothing about nights.
    const one = `n${iso(from)}.1.${opened(`n${iso(from)}.1.204`).room!.number}`
    const was = opened(one)
    expect(opened(one, 'two queens ana lopez')).toMatchObject({ from, to: from + 1, room: was.room, name: 'Ana Lopez', besides: '' })
    // What somebody has pressed counts more than what the guest once wrote, but nobody should overlook it.
    const asks = L.h.all('threads').find(x => x.name === 'Dana Wirth')!.enquiry!
    expect(opened(one, 'two queens dana wirth')).toMatchObject({ from, to: from + 1, name: 'Dana Wirth', besides: 'In their message they ask for Thu 7 to Sat 9 Jan.' })
    expect(opened(one, 'two queens dana wirth 8 to 11 jan')).toMatchObject({ from: jan9 - 1, to: jan9 + 2 })
    expect(form(L, {}, 'dana wirth')).toMatchObject({ from: asks.from, to: asks.to, besides: 'The dates and the number of people are from their message.' })
    expect(opened(at, 'king 3 nights from 9 january ana lopez', { from: from + 1, to: from + 2 })).toMatchObject({ from: from + 1, to: from + 2 })
    // Another guest than the one it began with does not get their address.
    const mei = L.bookingNumbered('4971')!
    expect(opened('b4971').email).toBe(L.guest(mei).email)
    expect(opened('b4971', 'ana lopez 2 nights')).toMatchObject({ guest: null, name: 'Ana Lopez', email: '', phone: '' })
    expect(opened('b4971', '2 nights')).toMatchObject({ guest: L.guest(mei), to: L.today + 2 })
  })

  it('leaves the room open when somebody wants that, and drops a room that does not fit the type', () => {
    const later = form(L, { room: null, name: 'Ann Lee' })
    expect([later.later, later.room, later.step?.args.room]).toEqual([true, null, null])
    const r = L.roomNumbered('204')!
    expect(form(L, { room: r.id }).room?.number).toBe('204')
    expect(form(L, { room: r.id, type: 'king' }).room?.typeId).toBe('king')
  })

  it('asks for what is missing in the order of the call', () => {
    expect(wrong(form(L, { from: null, to: null }))).toEqual(['dates: When do they arrive?', 'name: Who is it for?'])
    expect(wrong(form(L, { to: null, name: 'Ann Lee' }))).toEqual(['dates: When do they leave?'])
    expect(wrong(form(L, { people: '' }))[0]).toBe('people: How many people are coming?')
    expect(wrong(form(L, { people: 'x' }))[0]).toMatch(/^people: /)
    expect(wrong(form(L, { name: 'Ann Lee', from: L.today - 3, to: L.today + 1 }))).toEqual(['dates: That arrival date has passed.'])
    expect(wrong(form(L, { name: 'Ann Lee', from: L.today, to: L.today + HORIZON + 5 }))[0]).toMatch(/^dates: /)
    expect(wrong(form(L, { name: 'ann@example.com', email: 'ann', phone: '12' })).map(w => w.split(':')[0])).toEqual(['name', 'email', 'phone'])
    expect(wrong(form(L, { name: 'Ann Lee', note: 'x'.repeat(501) }))[0]).toMatch(/^note: /)
  })

  it('says why a type does not work', () => {
    const f = form(L, { people: '4' })
    expect(f.types.map(t => `${t.type.name}: ${t.why ?? `${t.left} left`}`)).toEqual(['King: Sleeps 2', 'Two queens: 6 left', 'Corner king: Sleeps 3'])
    expect(f.type?.name).toBe('Two queens')
    const two = form(L, { from: L.today + 3, to: L.today + 5 })
    expect(two.types[0]).toMatchObject({ each: 98_00, cost: 196_00 })
    // Friday costs more than Thursday, so there is no price for one night.
    expect(form(L, { from: L.today, to: L.today + 2 }).types[0]!.each).toBeNull()
  })

  it('offers what works instead', () => {
    const weekend = L.today + 22
    const short = form(L, { type: 'king', from: weekend, to: weekend + 1, name: 'Ann Lee' })
    expect(short.no).toBe('King needs at least 2 nights from Fri 15 Jan.')
    const any = form(L, { from: weekend, to: weekend + 1, name: 'Ann Lee' })
    expect(any.no).toBe('From Fri 15 Jan, a stay is at least 2 nights.')
    const many = form(L, { people: '7' })
    expect(many.no).toBe('No room sleeps 7. Make two bookings.')
    // Two bookings are made at once, so they need the name first.
    expect(ideasFor(L, LENA, many)).toEqual([{ text: '2 × Two queens, $224', steps: null }])
    const [both] = ideasFor(L, LENA, form(L, { people: '7', name: 'Ann Lee', email: 'ann@example.com' }))
    const s = must(doAll(L.h, both!.steps!, { seed: 'two' })).state
    const made = s.all('bookings').filter(b => b.id.startsWith('two-'))
    expect(made.map(b => b.people).sort()).toEqual([3, 4])
    expect(new Set(made.map(b => b.guestId)).size).toBe(1)
    expect(s.get('guests', made[0]!.guestId)).toMatchObject({ name: 'Ann Lee', email: 'ann@example.com' })
  })

  it('adds the nights that are missing', () => {
    const t = Look.at(must(doOne(tiny(), 'minStay', { types: ['a'], days: [Look.at(tiny(), NOW).today + 4], nights: 2 })).state, NOW)
    const f = form(t, { type: 'a', from: t.today + 4, to: t.today + 5 })
    expect(ideasFor(t, LENA, f)[0]).toEqual({ text: 'Add a night, $100.00', hand: { from: t.today + 4, to: t.today + 6, type: 'a' } })
  })

  it('takes over what Guest AI understood somewhere else', () => {
    const { draft } = draftFrom('two queens dana wirth 8 to 10 jan 4 people', L)
    const b = fromDraft(draft)
    expect(b.said).toBe('')
    const [x, y] = [form(L, {}, '', b), form(L, {}, 'two queens dana wirth 8 to 10 jan 4 people')]
    expect([x.from, x.to, x.people, x.type, x.name]).toEqual([y.from, y.to, y.people, y.type, y.name])
    expect(isEmpty(b)).toBe(false)
    expect(isEmpty(fromDraft({ guest: null, name: '', email: '', phone: '', type: null, room: null, from: null, to: null, people: null, note: '' }))).toBe(true)
  })

  it('works in a hotel without rooms, and in a full one', () => {
    const h = tiny()
    const none = form(Look.at(HotelState.from({ ...h.data(), rooms: [] }, h.version), NOW), { name: 'Ann Lee' })
    expect([none.types, none.type, none.step]).toEqual([[], null, null])
    expect(wrong(none)).toEqual(['type: This hotel has no rooms yet.'])
    let full = tiny()
    const { today } = Look.at(full, NOW)
    for (const [room, type] of [['r1', 'a'], ['r2', 'a'], ['r3', 'b'], ['r4', 'b']] as const) full = book(full, `Guest ${room}`, type, today, today + 1, { room }).h
    const l = Look.at(full, NOW)
    const f = form(l, { name: 'Ann Lee' })
    expect(f.no).toBe('No room for 2 people is free that night.')
    expect(ideasFor(l, LENA, f).map(i => i.text)).toEqual(['Small, Fri 25 to Sat 26 Dec, $100.00'])
  })

  it('makes room for a long stay when a room is free every night, but none for all of them', () => {
    // Room 1 is taken at the beginning, room 2 at the end. Both big rooms are free.
    const { today } = Look.at(tiny(), NOW)
    const ann = book(tiny(), 'Ann Lee', 'a', today + 1, today + 3, { room: 'r1' })
    const l = Look.at(book(ann.h, 'Max Berg', 'a', today + 4, today + 6, { room: 'r2' }).h, NOW)
    const days = { from: today + 1, to: today + 6 }
    // Nobody changes rooms as long as another type is free.
    expect(form(l, days).type?.name).toBe('Big')
    const f = form(l, { ...days, type: 'a', name: 'Ida Bell' })
    expect([f.no, f.types[0]!.why, f.types[0]!.left, f.room?.number, f.free.length]).toEqual(['', null, 1, '1', 1])
    expect(movedText(l, f)).toBe('Ann Lee has it from Fri 25 Dec and gets 2 instead.')
    const after = Look.at(must(doAll(l.h, [...f.moves, f.step!])).state, NOW)
    expect(after.roomOf(after.booking(ann.id)!)?.number).toBe('2')
    // It cannot be left open which room they get, because then this one would not be kept for them.
    expect(form(l, { ...days, type: 'a', room: null }).room?.number).toBe('1')
    // The room that was asked for is not free, and neither is another one before Ann has moved.
    expect(form(l, { ...days, type: 'a', room: 'r2' }).taken).toBe('2 is not free for all those nights.')
    expect(movedText(l, form(l, { ...days, type: 'b' }))).toBe('')
    // Fewer nights fit without any of that.
    expect(form(l, { from: today + 1, to: today + 4, type: 'a' }).moves).toEqual([])
  })
  it('says who changes rooms when it takes several', () => {
    const all = Array.from({ length: 30 }, (_, i) => form(L, { from: L.today + 1 + i, to: L.today + 15 + i, type: 'king', people: '2', name: 'Ida Bell' }))
    const f = all.find(f => f.moves.length > 1)!
    expect(f.no).toBe('')
    expect(movedText(L, f)).toMatch(/^\d guests who are not here yet change rooms: .+ \d{3}( before that| after that)?(, .+ \d{3}( before that| after that)?)* and .+ \d{3}( before that| after that)?\.$/)
    must(doAll(L.h, [...f.moves, f.step!]))
  })

  // Whatever is put in: it never throws, a booking that it offers can be made for that price, and what it proposes instead works.
  it('keeps its word for any mixture of hand and sentence', () => {
    const { next: roll, one: pick } = dice(7)
    const SAID = ['', 'king tonight', 'dana wirth friday', 'two queens dana wirth 8 to 10 jan 4 people', '31 february ann', 'room 204 tomorrow 2 nights bob jones', '7 people next weekend ann lee', 'mei tanaka 2 nights from friday', '👩‍👩‍👧 ???', 'corner king 3 people 5 nights ann lee']
    let [made, instead, shuffled] = [0, 0, 0]
    for (let n = 0; n < 250; n++) {
      const from = pick([undefined, undefined, null, L.today - 2, L.today, L.today + 1, L.today + 9, L.today + 22, L.today + HORIZON - 1])
      const hand: Hand = {
        ...(from !== undefined && { from, to: from === null ? null : from + pick([1, 1, 2, 3, 9, 40]) }),
        ...(roll() < 0.4 && { people: pick(['1', '2', '4', '5', '9', '0', '', 'two', '120']) }),
        ...(roll() < 0.3 && { type: pick(['king', 'queens', 'corner', 'gone']) }),
        ...(roll() < 0.3 && { room: pick([null, 'r204', 'r109', 'nothing']) }),
        ...(roll() < 0.6 && { name: pick(['Ann Lee', 'Mei Tanaka', '', '  ', 'x@y.zz', '4111 1111 1111 1111']) }),
        ...(roll() < 0.2 && { guest: pick([null, 'nobody', L.guest(L.bookingNumbered('4971')!).id]) }),
        ...(roll() < 0.2 && { email: pick(['a@b.co', 'a@', '']) }),
      }
      const { start } = beginWith(L, pick(['1', '1', 'b4971', 'r204', 'r109', `n${iso(L.today + 2)}.3.204`, `n${iso(L.today + 9)}.1.109`]))
      const f = form(L, hand, pick(SAID), { start })
      expect(!!f.step).toBe(!f.wrong.length)
      expect(planOf(f).length > 0).toBe(!!f.stay && !f.no)
      if (f.step) {
        const o = must(doAll(L.h, [...f.moves, f.step], { seed: 'made' }))
        shuffled += Number(f.moves.length > 0)
        const l = Look.at(o.state, NOW)
        const b = l.h.all('bookings').find(x => x.id.startsWith('made-'))!
        expect(l.bill(b).charged).toBe(f.cost)
        expect(l.roomOf(b)?.id ?? null).toBe(f.room?.id ?? null)
        made++
      }
      for (const i of ideasFor(L, LENA, f)) {
        if (i.steps) must(doAll(L.h, i.steps))
        if (!i.hand) continue
        expect(form(L, { ...hand, name: 'Ann Lee', ...i.hand, room: undefined }, '', { start }).no).toBe('')
        instead++
      }
    }
    expect([made > 30, instead > 20, shuffled > 0], JSON.stringify({ made, instead, shuffled })).toEqual([true, true, true])
  })
})
