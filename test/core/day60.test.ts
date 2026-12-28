// One whole day at the front desk of the demo hotel, from 11:20 am until 8:30 the next morning, in the order things happen in a real hotel.
import { expect, it } from 'vitest'
import { dayOf } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { promiseHolds } from '@/core/place'
import { report } from '@/core/report'
import { undo, type Outcome } from '@/core/run'
import { AMIRA, demo, doAll, inspect, LENA, MARCO, must, NOW } from './kit'

it('a day in 60 steps', () => {
  let h = demo()
  let now = NOW
  const T0 = Look.at(h, NOW).today
  const start = Look.at(h, NOW).time
  const look = () => Look.at(h, now)
  /** Minutes since midnight of the first day. */
  const at = (minutes: number) => (now = NOW + (minutes - start) * 60_000)
  const room = (n: number | string) => look().rooms.find(r => r.number === String(n))!
  const who = (name: string) => {
    const all = h.all('bookings').filter(b => look().name(b) === name)
    return all.find(b => b.status === 'in') ?? all.find(b => b.status === 'booked') ?? all.at(-1)!
  }
  const id = (name: string) => who(name).id
  const in_ = (name: string) => look().roomOf(who(name))?.number
  const due = (name: string) => look().bill(who(name)).due / 100
  const charged = (name: string) => look().bill(who(name)).charged / 100

  /** The four states, rooms sold tonight, and how many are arriving and leaving. */
  const state = () => {
    const c = look().counts()
    return `${c.occupied}/${c.available}/${c.service}/${c.closed}, ${look().night(look().today).sold} sold, ${look().arriving().length} arriving, ${look().leaving().length} leaving`
  }
  const correct = (was: typeof h) => {
    expect(inspect(h, now, was)).toBe('')
    const l = look()
    const c = l.counts()
    expect(c.occupied + c.available + c.service + c.closed).toBe(l.rooms.length)
    const lists = [l.arriving(), l.missed(), l.staying(), l.leaving()]
    for (const b of h.all('bookings')) if (b.status === 'in' || (b.status === 'booked' && b.from <= l.today)) expect(lists.filter(x => x.includes(b)).length, l.name(b)).toBe(1)
    for (const t of l.types) expect(promiseHolds(l, t.id)).toBe(true)
  }
  let last: Extract<Outcome, { ok: true }> | null = null
  const does = (steps: Step | Step[], by = LENA) => {
    const o = must(doAll(h, [steps].flat(), { now, by }))
    const was = h
    h = o.state
    last = o
    correct(was)
    return o.done.map(d => d.past)
  }
  const refuses = (s: Step, more: Parameters<typeof doAll>[2] = {}) => {
    const o = doAll(h, [s], { now, ...more })
    return o.ok ? `(it was done: ${o.done[0]!.past})` : o.error
  }
  const seen = (name: string) => step('seeId', { booking: id(name), seen: true })
  const enter = (name: string) => [seen(name), step('checkIn', { booking: id(name) })]
  const clean = (n: number, to: 'clean' | 'cleaning' = 'clean') => step('clean', { room: room(n).id, to })

  // 1 to 7: a guest pays and leaves, another one is checked out by mistake.
  expect(state()).toBe('34/13/6/3, 37 sold, 8 arriving, 5 leaving')
  expect(look().unplaced().map(b => look().name(b))).toEqual(['Callum Reid', 'Nadia Petrov'])
  at(681)
  expect(look().find('okafor').bookings.map(b => [look().name(b), in_('Amara Okafor'), look().bill(b).due])).toEqual([['Amara Okafor', '103', 18_00]])
  at(682)
  expect(refuses(step('checkOut', { booking: id('Amara Okafor') }))).toBe('Amara Okafor still has $18.00 to pay.')
  at(683)
  does(step('pay', { booking: id('Amara Okafor'), cents: 18_00, how: 'cash' }))
  does(step('checkOut', { booking: id('Amara Okafor') }))
  expect([state(), room(103).clean, !!room(103).cleanerId]).toEqual(['33/13/7/3, 37 sold, 8 arriving, 4 leaving', 'dirty', true])
  at(684)
  const before = h
  does(step('checkOut', { booking: id('Nora Pelletier') }))
  expect(state()).toBe('32/13/8/3, 37 sold, 8 arriving, 3 leaving')
  const back = must(undo(h, { changes: last!.changes, jobs: ['checkOut'], at: now }, { now, by: LENA, seed: 'u' }))
  h = back.state
  correct(before)
  expect([state(), h.get('rooms', room(116).id)]).toEqual(['33/13/7/3, 37 sold, 8 arriving, 4 leaving', before.get('rooms', room(116).id)])

  // 8 to 13: rooms for two guests, a broken air conditioning, an answer, an extra.
  at(686)
  does([step('moveGuest', { booking: id('Callum Reid'), room: look().roomsFor(who('Callum Reid')).find(r => r.typeId === 'king')!.id }), step('moveGuest', { booking: id('Nadia Petrov'), room: look().roomsFor(who('Nadia Petrov')).find(r => r.typeId === 'queens')!.id })])
  expect(look().unplaced()).toEqual([])
  at(688)
  const other = look().roomsFor(who('Elena Ruiz')).find(r => look().isReady(r))!
  does([step('moveGuest', { booking: id('Elena Ruiz'), room: other.id }), step('block', { room: room(109).id, from: T0, to: T0 + 4, why: 'Air conditioning' }), step('message', { booking: id('Elena Ruiz'), text: `Hello Elena, room ${other.number} is ready for you now.` })])
  expect([state(), due('Elena Ruiz')]).toEqual(['33/12/7/4, 37 sold, 8 arriving, 4 leaving', 214])
  // Somebody who arrives today was given this room a minute ago, so it is not free for her.
  expect(other.number).not.toBe(in_('Callum Reid'))
  at(690)
  expect(look().readyAt(room(118))).toBe(700)
  does(step('message', { booking: id('Priya Nair'), text: 'Hello Priya, your room is ready from 11:40 am.' }))
  at(692)
  does(step('thread', { thread: h.all('threads').find(t => t.name === 'Oscar Doyle')!.id, open: false }))
  expect(h.all('threads').filter(t => t.open)).toHaveLength(2)
  at(693)
  does(step('charge', { booking: id('Elena Ruiz'), text: 'Breakfast', cents: 12_50 }))
  expect(due('Elena Ruiz')).toBe(226.5)

  // 14 to 21: a new booking, a room that gets clean, an ID that only a person can see.
  const ana = { name: '  Ana\u200b  Bell ', type: 'queens', from: T0, to: T0 + 2, people: 2, email: 'ana@gmail.com', phone: '+1 555 0142' }
  expect(refuses(step('newBooking', { ...ana, people: 5 }))).toBe('No room sleeps 5. Make two bookings.')
  at(696)
  expect(does(step('newBooking', { ...ana, room: look().pickRoom('queens', T0, T0 + 2)!.id }))[0]).toMatch(/^Booked Ana Bell, Two queens \d+, Thu 24 Dec to Sat 26 Dec, 2 people, \$241\.00$/)
  expect(state()).toBe('33/12/7/4, 38 sold, 9 arriving, 4 leaving')
  at(700)
  does(clean(118), AMIRA)
  expect(state()).toBe('33/13/6/4, 38 sold, 9 arriving, 4 leaving')
  at(701)
  does(step('cleanFirst', { room: room(215).id }))
  does(clean(215, 'cleaning'), AMIRA)
  expect([look().readyAt(room(215)), look().order('amira')[0]!.number]).toEqual([761, '215'])
  at(705)
  expect(refuses(step('checkIn', { booking: id('Priya Nair') }))).toBe('Nobody has seen their ID.')
  at(706)
  does(seen('Priya Nair'))
  expect(refuses(seen('Priya Nair'))).toBe('The ID is already marked as seen.')
  does(step('checkIn', { booking: id('Priya Nair') }))
  expect(refuses(step('checkIn', { booking: id('Priya Nair') }))).toBe('Priya Nair is already marked "staying".')
  expect([state(), due('Priya Nair')]).toEqual(['34/12/6/4, 38 sold, 8 arriving, 4 leaving', 370])
  expect(refuses(seen('Omar Haddad'), { via: 'ai' })).toBe('Only a person can do that.')

  // 22 to 28: one more night, two people leave, one comes early.
  at(725)
  expect(refuses(step('changeDates', { booking: id('Nora Pelletier'), to: T0 + 1 }))).toBe('116 is taken by Greta Holm from Thu 24 Dec. Move one of them first.')
  at(726)
  does([step('moveGuest', { booking: id('Greta Holm'), room: look().roomsFor(who('Greta Holm'))[0]!.id }), step('changeDates', { booking: id('Nora Pelletier'), to: T0 + 1 })])
  expect([state(), room(116).cleanerId, in_('Greta Holm')]).toEqual(['34/12/6/4, 39 sold, 8 arriving, 3 leaving', null, '207'])
  at(730)
  does(step('checkOut', { booking: id('Clara Voss') }))
  expect(state()).toBe('33/12/7/4, 39 sold, 8 arriving, 2 leaving')
  at(735)
  expect(refuses(step('checkOut', { booking: id('Ben Achter') }))).toBe('Ben Achter still has $112.00 to pay.')
  does(step('checkOut', { booking: id('Ben Achter'), owes: 'The company pays' }))
  expect([state(), look().unsettled().map(u => [look().name(u.booking), u.due])]).toEqual(['32/12/8/4, 39 sold, 8 arriving, 1 leaving', [['Ben Achter', 112_00]]])
  at(750)
  does(seen('Mei Tanaka'))
  expect(refuses(step('checkIn', { booking: id('Mei Tanaka') }))).toBe('Room 215 is ready at 12:41 pm.')
  at(761)
  does(clean(215), AMIRA)
  does(step('checkIn', { booking: id('Mei Tanaka') }))
  expect(state()).toBe('33/12/7/4, 39 sold, 7 arriving, 1 leaving')
  at(765)
  does(step('pay', { booking: id('Mei Tanaka'), cents: 370_00 }))
  expect(refuses(step('pay', { booking: id('Mei Tanaka'), cents: 113_00 }))).toBe('Mei Tanaka only owes $112.00.')
  does(step('pay', { booking: id('Mei Tanaka'), cents: 112_00 }))
  expect(refuses(step('pay', { booking: id('Mei Tanaka'), cents: 1_00 }))).toBe('Mei Tanaka has nothing to pay.')

  // 29 to 34: two sisters, a price that changes while somebody reads it, a shortest stay.
  at(770)
  const april = dayOf(2027, 4, 5)!
  const sister = (name: string, n: number) => step('newBooking', { name, type: 'king', from: april, to: april + 2, people: 1, room: room(n).id, phone: '+1 555 0150' })
  does([sister('Ivy Stone', 207), sister('Eve Stone', 210)])
  does(step('swapRooms', { a: id('Ivy Stone'), b: id('Eve Stone') }))
  const inApril = (name: string) => look().room(look().stays(who(name))[0]!.roomId)!.number
  expect([inApril('Ivy Stone'), inApril('Eve Stone'), charged('Ivy Stone'), charged('Eve Stone')]).toEqual(['210', '207', 196, 196])
  expect(dayOf(2027, 4, 31)).toBeNull()
  at(780)
  const jan1 = dayOf(2027, 1, 1)!
  const noah = step('newBooking', { name: 'Noah Reed', type: 'king', from: jan1, to: jan1 + 1, people: 1, phone: '+1 555 0160' })
  const shown = must(doAll(h, [noah], { now, by: MARCO })).done.map(d => d.now)
  expect(shown[0]).toMatch(/\$113\.00$/)
  does(step('setPrice', { cells: [{ type: 'king', day: jan1, cents: 125_00 }] }))
  expect(must(doAll(h, [noah], { now, by: MARCO })).done.map(d => d.now)).not.toEqual(shown)
  does(noah, MARCO)
  expect([charged('Noah Reed'), charged('Callum Reid')]).toEqual([125, 226])
  at(790)
  const eve = dayOf(2026, 12, 31)!
  does(step('minStay', { types: ['king'], days: [eve], nights: 2 }))
  expect(refuses(step('newBooking', { name: 'One Night', type: 'king', from: eve, to: eve + 1, people: 1 }))).toBe('King needs at least 2 nights from Thu 31 Dec.')
  expect(refuses(step('changeDates', { booking: id('Noah Reed'), from: eve, to: eve + 1 }))).toBe('King needs at least 2 nights from Thu 31 Dec.')

  // 35 to 42: the afternoon. Somebody cancels, a cleaner goes home, a room is late.
  at(811)
  does(clean(205), AMIRA)
  expect(state()).toBe('33/13/6/4, 39 sold, 7 arriving, 1 leaving')
  at(840)
  does(enter('Jonah Whitlock'))
  at(845)
  does(step('dnd', { room: room(205).id, on: true }))
  expect(refuses(clean(205, 'cleaning'), { by: AMIRA })).toBe('205 does not want to be disturbed.')
  at(850)
  expect(does(step('cancel', { booking: id('Lucas Ferreira') }))[0]).toMatch(/\$112\.00 already paid is kept, unless you refund it$/)
  expect(state()).toBe('34/12/6/4, 38 sold, 5 arriving, 1 leaving')
  at(852)
  const lucas = id('Lucas Ferreira')
  expect(refuses(step('refund', { booking: lucas, cents: 200_00, why: 'Sick child' }))).toBe('Lucas Ferreira has only paid $112.00.')
  does(step('refund', { booking: lucas, cents: 112_00, why: 'Sick child' }))
  expect([charged('Lucas Ferreira'), due('Lucas Ferreira')]).toEqual([0, 0])
  at(860)
  const his = look().order('joel').map(r => r.number)
  expect(room(126).clean).toBe('cleaning')
  does(step('shift', { staff: 'joel', here: false }), MARCO)
  expect([room(126).clean, look().order('joel')]).toEqual(['dirty', []])
  for (const n of his) expect(room(n).cleanerId, n).toBe('amira')
  for (const n of [109, 116]) expect(room(n).cleanerId, String(n)).toBeNull()
  at(861)
  does(['203', '103', '227'].map(n => step('cleanFirst', { room: room(n).id })), MARCO)
  expect(look().order('amira').slice(0, 3).map(r => r.number)).toEqual(['227', '103', '203'])
  at(900)
  // Every clean room is taken from tomorrow, and she stays two nights. So she waits, and hers comes first.
  expect(look().roomsFor(who('Hannah Boyd')).some(r => look().isReady(r))).toBe(false)
  does([seen('Hannah Boyd'), step('waits', { booking: id('Hannah Boyd'), on: true })])
  expect([look().atTheDesk().map(b => look().name(b)), look().order('amira')[0]!.number, look().readyAt(room(126))]).toEqual([['Hannah Boyd'], '126', 950])
  at(905)
  does(clean(126, 'cleaning'), AMIRA)
  at(950)
  does(clean(126), AMIRA)
  does(step('checkIn', { booking: id('Hannah Boyd') }))
  expect([state(), due('Hannah Boyd'), look().atTheDesk()]).toEqual(['35/12/5/4, 38 sold, 4 arriving, 1 leaving', 113, []])

  // 43 to 46: a request becomes a booking, two people with the same name, a walk-in.
  at(953)
  const dana = h.all('threads').find(t => t.name === 'Dana Wirth')!
  does([step('newBooking', { name: 'Dana Wirth', type: 'queens', from: dana.enquiry!.from!, to: dana.enquiry!.to!, people: 4, source: 'Hotel website', email: 'dana@example.com' }), step('message', { thread: dana.id, text: 'Hello Dana, your room is booked.' })])
  expect([charged('Dana Wirth'), h.all('threads').filter(t => t.open).length]).toEqual([241, 1])
  at(954)
  does(step('newBooking', { name: 'Ana Bell', type: 'corner', from: april, to: april + 1, people: 1, phone: '+1 555 0177' }))
  expect(look().find('ana bell').bookings).toHaveLength(2)
  at(955)
  does(step('newBooking', { name: 'Zoë Łukasiewicz', type: 'king', from: april, to: april + 1, people: 1, phone: '+1 555 0178' }))
  expect([look().find('zoe').bookings.length, look().find('lukasiewicz').bookings.length]).toEqual([1, 1])
  at(956)
  const free = look().pickRoom('queens', T0, T0 + 1)!
  does(step('newBooking', { name: 'Theo Day', type: 'queens', from: T0, to: T0 + 1, people: 1, room: free.id, source: 'Walk-in' }))
  does([...enter('Theo Day'), step('pay', { booking: id('Theo Day'), cents: 112_00 })])
  expect(state()).toBe('36/11/5/4, 39 sold, 4 arriving, 1 leaving')

  // 47 to 54: a leak, the evening arrivals, somebody who has to leave again.
  at(960)
  does(step('block', { room: room(105).id, from: T0, to: T0 + 1, why: 'Leak' }))
  expect(state()).toBe('36/10/5/5, 39 sold, 4 arriving, 1 leaving')
  at(990)
  does(step('unblock', { room: room(105).id }))
  expect([state(), room(105).clean, room(105).cleanerId]).toEqual(['36/10/6/4, 39 sold, 4 arriving, 1 leaving', 'dirty', 'amira'])
  at(1020)
  does([227, 218, 103].map(n => clean(n)), AMIRA)
  does(enter('Omar Haddad'))
  expect([in_('Omar Haddad'), state()]).toEqual(['227', '37/12/3/4, 39 sold, 3 arriving, 1 leaving'])
  at(1080)
  does(enter('Greta Holm'))
  at(1085)
  does(step('checkOut', { booking: id('Theo Day') }))
  expect([state(), who('Theo Day').to - who('Theo Day').from, charged('Theo Day'), room(free.number).clean]).toEqual(['37/11/4/4, 38 sold, 2 arriving, 1 leaving', 0, 112, 'dirty'])
  at(1110)
  expect(does(step('changeDates', { booking: id('Omar Haddad'), to: T0 + 3 }))[0]).toBe("Changed Omar Haddad's dates: Thu 24 Dec to Sun 27 Dec, takes off $268.00")
  expect(charged('Omar Haddad')).toBe(442)
  at(1170)
  does([step('editBooking', { booking: id('Samuel Osei'), eta: 1500 }), step('message', { booking: id('Samuel Osei'), text: 'Hello Samuel, ring the bell.' })])
  does(clean(203), AMIRA)
  expect([look().arriving().map(b => look().name(b)).at(-1), h.all('threads').filter(t => t.open).length]).toEqual(['Samuel Osei', 0])
  at(1200)
  expect(refuses(step('newBooking', { name: 'Too Many', type: 'corner', from: T0, to: T0 + 2, people: 1 }))).toBe('No room of the type Corner king is free for all those nights.')

  // 55 to 60: the night. It is still the 24th until four in the morning.
  at(1500)
  expect(look().today).toBe(T0)
  does(enter('Samuel Osei'))
  // Yusuf Demir should have left at noon. It is after midnight, so he has the room tonight as well.
  expect([state(), who('Samuel Osei').from, charged('Samuel Osei')]).toEqual(['38/11/3/4, 39 sold, 1 arriving, 1 leaving', T0, 370])
  at(1530)
  does(step('newBooking', { name: 'Night Walker', type: 'king', from: T0, to: T0 + 1, people: 1, room: look().pickRoom('king', T0, T0 + 1)!.id, source: 'Walk-in' }))
  does(enter('Night Walker'))
  expect(state()).toBe('39/10/3/4, 40 sold, 1 arriving, 1 leaving')
  at(1680)
  does(step('newDay', {}))
  expect([look().today, look().missed().map(b => look().name(b)), look().leaving()[0] && look().name(look().leaving()[0]!), look().overstays(room(124).id)]).toEqual([T0 + 1, ['Ana Bell'], 'Yusuf Demir', true])
  expect(look().freeRooms('king', T0 + 1, T0 + 2).some(r => r.number === '124')).toBe(false)
  expect(refuses(step('newDay', {}))).toMatch(/\.$/)
  at(1920)
  does(enter('Ana Bell'))
  expect([in_('Ana Bell'), who('Ana Bell').from, due('Ana Bell')]).toEqual(['204', T0, 241])
  at(1950)
  does([step('changeDates', { booking: id('Yusuf Demir'), to: T0 + 1 }), step('pay', { booking: id('Yusuf Demir'), cents: 98_00 }), step('checkOut', { booking: id('Yusuf Demir') })])
  expect([charged('Yusuf Demir'), due('Yusuf Demir')]).toEqual([392, 0])

  const r = report(look(), T0, T0 + 1)
  const sum = (x: { nights: number; cents: number }[]) => [x.reduce((n, y) => n + y.nights, 0), x.reduce((n, y) => n + y.cents, 0) / 100]
  expect(r.days[0]).toMatchObject({ sold: 40, room: 4480_00 })
  expect([sum(r.types), sum(r.sources)]).toEqual([[40, 4480], [40, 4480]])
  expect(Object.fromEntries(r.types.map(t => [look().type(t.key)!.name, t.nights]))).toEqual({ King: 20, 'Two queens': 13, 'Corner king': 7 })
  expect(look().unsettled().map(u => [look().name(u.booking), u.due])).toEqual([['Ben Achter', 112_00]])
  const beds = new Set<string>()
  for (const s of h.all('stays')) for (let d = s.from; d < s.to; d++) {
    expect(beds.has(`${s.roomId} ${d}`)).toBe(false)
    beds.add(`${s.roomId} ${d}`)
  }
})
