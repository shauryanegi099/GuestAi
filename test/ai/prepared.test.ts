// Work that is ready before anybody asks: in the demo hotel on many days, in hotels where anything can happen, and in quiet ones, where there is none.
import { expect, test } from 'vitest'
import { step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { HotelState } from '@/core/state'
import type { Actor } from '@/core/types'
import { AMIRA, demo, doAll, doOne, inspect, LENA, lively, MARCO, must, NOW, refusal, tiny } from '../core/kit'
import { dice, play } from '../core/play'
import { cardsOf, press, shown, wrongCards, type Moment } from './cards'
import { dune, SALMA, seaside } from './hotels'
import { history, matches } from './kit'

const DAY = 86_400_000
const HOUR = 3_600_000
/** The cards that say this, after a few sentences were carried out. */
function after(said: readonly (string | [string, Actor])[], about: RegExp, { h = demo(), later = 0, by = LENA }: { h?: HotelState; later?: number; by?: Actor } = {}): string[] {
  const x = history(h, said.map(s => (typeof s === 'string' ? [s, LENA] : s)))
  const m = { h: x.h, now: x.now + later * 60_000, by }
  const cards = cardsOf(m)
  expect(wrongCards(cards, m)).toEqual([])
  return cards.filter(c => about.test(c.title)).map(c => shown(c, m))
}
const like = (got: readonly string[], ...want: readonly string[]) => {
  expect(got.filter((g, i) => !matches(g, want[i] ?? ''))).toEqual([])
  expect(got.length).toBe(want.length)
}

test('a list that is too long for today, while somebody else is done earlier', () => {
  const all = ['r1', 'r2', 'r3', 'r4']
  const long = (cleanUntil: number, joel = true) => {
    const h = must(doAll(tiny(), [step('shift', { staff: 'joel', here: false }), ...all.map(room => step('clean', { room, to: 'dirty' }))])).state
    // Joel is back, and everything is still on the list of Amira.
    return must(doAll(h, [...(joel ? [step('shift', { staff: 'joel', here: true }), ...all.map(room => step('cleaner', { room, staff: 'amira' })).filter(s => refusal(doAll(must(doOne(h, 'shift', { staff: 'joel', here: true })).state, [s])).startsWith('(it was done'))] : []), step('setHotel', { cleanUntil })])).state
  }
  const cards = (h: HotelState, by = LENA) => cardsOf({ h, by }).filter(c => c.id.startsWith('long:')).map(c => shown(c, { h, by }))
  like(cards(long(13 * 60 + 10)), 'today: 1 room will not be done today | Amira has too much for today. If Joel takes 4, everything is done by 1:05 pm. | Give 4 to Joel | [Give 4 to Joel]')
  like(cards(long(13 * 60)), 'today: 2 rooms will not be done today | Amira has too much for today. If Joel takes 2 and 4, everything is done by 12:35 pm. | Give 2 to Joel; Give 4 to Joel | [Share out 2 rooms]')
  like(cards(long(12 * 60)), 'today: 3 rooms will not be done today | Amira has too much for today. If Joel takes 2, only 2 are left. | Give 2 to Joel | [Give 2 to Joel]')
  // Everything fits, nobody can help, nobody else is here, and the phone of a cleaner.
  for (const [h, by] of [[long(18 * 60), LENA], [long(11 * 60 + 45), LENA], [long(12 * 60, false), LENA], [long(13 * 60), AMIRA]] as const) expect(cards(h, by)).toEqual([])
})

test('the demo hotel on its first morning', () => {
  const m = { h: demo() }
  like(cardsOf(m).map(c => shown(c, m)),
    'now: Elena Ruiz has a problem in 109 | "The air conditioning in my room stopped again. Can someone help?" | Move Elena Ruiz from 109 to 210; Close 109 until Fri 25 Dec: Air conditioning; Send to Elena Ruiz: "Hello Elena. We are sorry about the air conditioning. Room 210 is ready for you. Please come to the front desk for the new key." | [Move Elena to 210, close 109 and send]',
    'now: Mei Tanaka may have to wait | 215 is ready at 1:30 pm, and they come at 1:00 pm. Cleaned next, 215 is ready at 12:40 pm, in time. Nobody else waits longer for it. | Clean 215 next, by Amira | [Clean 215 next]',
    'today: 2 bookings have no room yet | Callum Reid comes first, tomorrow. Rooms that fit are free, of the type they booked. | Give Callum Reid room 110; Give Nadia Petrov room 220 | [Give 2 guests a room]',
    'today: 2 guests leave today and still have to pay | Ben Achter $112.00 and Amara Okafor $18.00. A short reminder is written for each. | Send to Ben Achter: "Hello Ben. There is still $112.00 to pay on your bill. Please pay at the front desk before you leave."; Send to Amara Okafor: "Hello Amara. There is still $18.00 to pay on your bill. Please pay at the front desk before you leave." | [Send the 2 reminders]',
    'today: Samuel Osei waits for an answer | "We only land at 7 this evening. What time does the front door lock?" | Send to Samuel Osei: "Hello Samuel. The front door locks at 10 pm. After that, ring the bell and the night desk opens it." | [Send this answer]',
    'today: Dana Wirth waits for an answer | … | Send to Dana Wirth: "Hello Dana. For 4 people from Thursday 7 January to Saturday 9 January we have Two queens for $241.00 in total. Would you like us to book it? Until then, nothing is held for you." | [Send this answer]',
    'today: 2 more guests wait for an answer | Oscar Doyle and Priya Nair. | opens something | [Open the messages]',
    'soon: Corner king could cost more on … nights | Only 1 of 8 left today. … | Price Corner king … | [Raise the … prices]',
  )
})

test('a quiet hotel has nothing to say', () => {
  for (const h of [tiny(), lively(), seaside(), dune()]) for (const hour of [0, 1, 2]) expect(cardsOf({ h, now: NOW + hour * HOUR, by: h.hotel.id === 'dune' ? SALMA : LENA }).map(c => c.title)).toEqual([])
})

test('what somebody saw in a room', () => {
  like(after(['the lamp in 118 is broken'], /118/), 'now: Something is broken in 118 | Lena Ortiz reported at 11:20 am: … Priya Nair comes at 1:30 pm. 204 is clean and free now. | Move Priya Nair from 118 to 204; Close 118 until Fri 25 Dec: … | [Move Priya to 204 and close 118]')
  like(after(['the lamp in 110 is broken'], /110/), 'today: Something is broken in 110 | Lena Ortiz reported at 11:20 am: … Nobody needs the room today, so it can be closed until tomorrow. | Close 110 until Fri 25 Dec: … | [Close 110]')
  like(after([['the lamp in 201 is broken', AMIRA]], /201/), 'now: … has a problem in 201 | Amira reported at 11:20 am: … is clean and free now… | Move … from 201 to …; Close 201 until Fri 25 Dec: … | [Move … to … and close 201]')
  // The same trouble in a letter and in a report: she moves only once.
  like(after([['the ac in 109 is broken', AMIRA]], /109/), 'now: Elena Ruiz has a problem in 109 | "The air conditioning … | … | [Move Elena to 210, close 109 and send]')
  like(after([['somebody is in 118', AMIRA]], /118/), 'now: Somebody is in 118 | Amira saw them at 11:20 am, and nobody is checked in there. Priya Nair comes at 1:30 pm. 204 is clean and free now. | Move Priya Nair from 118 to 204 | [Move Priya to 204]')
  like(after([['somebody is still in 105', AMIRA]], /105/), 'now: Somebody is in 105 | Amira saw them at 11:20 am, and nobody is checked in there. | opens something | [Open room 105]')
  like(after([['124 is empty', AMIRA]], /124/), 'today: 124 looks empty | Amira saw it at 11:20 am. Yusuf Demir is checked in there until today. | Check out Yusuf Demir from 124 | [Check out Yusuf]')
  like(after([['103 looks empty', AMIRA]], /103/), 'today: 103 looks empty | Amira saw it at 11:20 am. Amara Okafor is checked in there until today and has $18.00 to pay. | opens something | [Open the bill]')
  // Whoever repaired it closes the report, and the card is gone.
  like(after(['the lamp in 110 is broken', 'the lamp in 110 is repaired'], /110/))
  like(after(['the lamp in 110 is broken', 'close 110 until tomorrow, lamp'], /110/))
  // The next morning the room is open again, and somebody should say whether it is repaired.
  const x = history(demo(), [['the lamp in 110 is broken', AMIRA], ['close 110 until tomorrow, lamp', LENA]])
  const m = { now: NOW + DAY, h: must(doOne(x.h, 'newDay', {}, { now: NOW + DAY })).state }
  like(cardsOf(m).filter(c => /110/.test(c.title)).map(c => shown(c, m)), 'today: 110 is open again | Amira reported on Thu 24 Dec: … Is that repaired? | Mark the report about 110 as done: … | [It is dealt with]')
})

test('guests who stand at the desk', () => {
  // Somebody has just said that Greta waits for 116. Only when nothing has happened for a while it is time to look again.
  like(after(['greta holm is waiting'], /Greta/, { later: 5 }))
  like(after(['greta holm is waiting'], /Greta/, { later: 20 }), 'now: Greta Holm is waiting for 116 | 116 is ready at 1:36 pm, and they have been here since 11:20 am. 204 is clean and free now. | Move Greta Holm from 116 to 204 | [Move Greta to 204]')
  // Somebody is at work already.
  like(after(['priya nair is waiting'], /Priya/, { later: 10 }))
  const [first] = cardsOf({ h: history(demo(), [['greta holm is waiting', LENA]]).h, now: NOW + 20 * 60_000 })
  expect(first?.title).toBe('Greta Holm is waiting for 116')
})

test('people who should have come, and people who should have left', () => {
  const evening = { h: demo(), now: NOW + 3 * HOUR }
  like(cardsOf(evening).filter(c => /should have left/.test(c.title)).map(c => shown(c, evening)),
    'today: 3 guests should have left by now | Nora Pelletier, Yusuf Demir and Clara Voss. Everything is paid. The rooms stay taken until they are checked out. | Check out Nora Pelletier from 116; Check out Yusuf Demir from 124; Check out Clara Voss from 203 | [Check out 3 guests]',
    'today: 2 guests should have left by now | Amara Okafor $18.00 and Ben Achter $112.00 are still to pay. | opens something | [Open the bill of Amara]')
  const now = NOW + DAY
  const m = { now, h: must(doOne(demo(), 'newDay', {}, { now })).state }
  const cards = cardsOf(m)
  expect(wrongCards(cards, m)).toEqual([])
  const all = cards.map(c => shown(c, m))
  for (const want of [
    'now: Carmen Brandt cannot go into 124 yet | Yusuf Demir should have left yesterday and is still in 124. They come at 4:45 pm. … | Move … | …',
    'today: Hannah Boyd did not come yesterday | They booked 2 nights, and 126 is still kept for them. | Mark Hannah Boyd as did not come… | [They did not come]',
    'today: Amara Okafor should have left yesterday | $18.00 is still to pay. | opens something | [Open the bill]',
  ]) expect(all.some(t => matches(t, want)), `${want}\n${all.join('\n')}`).toBe(true)
  // Whoever wrote that they come later is answered, and not given up.
  const wrote = m.h.fork()
  const guest = m.h.all('guests').find(g => g.name === 'Hannah Boyd')!
  wrote.put('threads', 'late', { id: 'late', guestId: guest.id, name: guest.name, via: 'Email', open: true, enquiry: null, at: now, forgotten: false })
  wrote.put('messages', 'late1', { id: 'late1', threadId: 'late', from: 'guest', text: 'We come tomorrow, sorry!', at: now, by: guest.name })
  expect(cardsOf({ h: wrote, now }).some(c => c.title.startsWith('Hannah Boyd did not come'))).toBe(false)
})

test('a door that nobody opened for two days', () => {
  const now = NOW + DAY
  const m = { now, h: must(doOne(demo(), 'newDay', {}, { now })).state }
  like(cardsOf(m).filter(c => /212/.test(c.title)).map(c => shown(c, m)))
  const l = Look.at(m.h, now)
  const quiet = m.h.fork()
  quiet.put('rooms', 'r212', { ...l.room('r212')!, dndSince: l.today - 3 })
  // Twelve cards are enough for one morning, so the urgent ones are out of the way here.
  const x = { now, h: quiet }
  const card = cardsOf(x).find(c => /212/.test(c.title))
  if (card) expect(shown(card, x)).toMatch(/^today: Nobody has been in 212 since Tue 22 Dec \| .* does not want to be disturbed\. A short message asks if everything is all right\. \| Send to .*You asked us not to disturb you, so nobody has been in your room since Tue 22 Dec\. Is everything all right\?"/)
})

/** Somebody works through all cards, one after the other. */
function workThrough(m: Moment): string[] {
  const done: string[] = []
  for (let i = 0; i < 80; i++) {
    const card = cardsOf(m).find(c => c.steps)
    if (!card) return done
    const o = press(card, m)
    if (!o.ok) throw new Error(`${card.title}: ${o.error}`)
    const wrong = inspect(o.state, m.now, m.h)
    if (wrong) throw new Error(`${card.title}: ${wrong}`)
    done.push(card.title)
    m = { ...m, h: o.state }
    // What was done is not offered again.
    const again = cardsOf(m).find(c => c.id === card.id && c.title === card.title)
    if (again) throw new Error(`${card.title} comes again after [${card.button}]`)
  }
  throw new Error(`it never ends: ${done.join('; ')}`)
}
test('every card can be pressed, one after the other, until nothing is left', () => {
  expect(workThrough({ h: demo() }).length).toBeGreaterThan(5)
  expect(workThrough({ h: demo(), by: MARCO }).length).toBeGreaterThan(5)
  expect(workThrough({ h: demo(), now: NOW + 5 * HOUR }).length).toBeGreaterThan(5)
})

test.each([0, 1, 2, 3])('the demo hotel on ten days, part %i', part => {
  const d = dice(part)
  for (let i = 0; i < 10; i++) {
    // Another week, another weekday, another hour.
    const now = NOW + (part * 10 + i) * 9 * DAY + d.int(-11, 16) * HOUR + d.int(0, 59) * 60_000
    const h = demo(now)
    for (const by of [LENA, AMIRA]) {
      const m = { h, now, by }
      const cards = cardsOf(m)
      expect(wrongCards(cards, m), new Date(now).toISOString()).toEqual([])
      if (by === LENA) expect(cards.length).toBeGreaterThan(2)
      // A minute later it is still about the same things.
      const ids = new Set(cards.map(c => c.id))
      const later = cardsOf({ ...m, now: now + 60_000 })
      expect(later.filter(c => !ids.has(c.id)).length, new Date(now).toISOString()).toBeLessThan(3)
    }
    workThrough({ h, now })
  }
})

test.each(Array.from({ length: 12 }, (_, i) => i + 1))('a hotel where anything can happen, %i', seed => {
  const d = dice(seed)
  let turns = 0
  let cards = 0
  play([demo(), lively(), tiny()][seed % 3]!, seed, 90, (h, now) => {
    if (++turns % 4) return ''
    for (const by of d.maybe(0.3) ? [LENA, MARCO, AMIRA] : [LENA]) {
      const m = { h, now, by }
      const all = cardsOf(m)
      cards += all.length
      const wrong = wrongCards(all, m)
      if (wrong.length) return wrong.join('\n')
    }
    return ''
  })
  if (seed % 3 === 0) expect(cards).toBeGreaterThan(0)
})

test('a cleaner sees rooms, and nobody\'s name', () => {
  const h = history(demo(), [['greta holm is waiting', LENA], ['tom is a dnd', LENA]].slice(0, 1) as [string, Actor][]).h
  const m = { h, now: NOW + 20 * 60_000, by: AMIRA }
  const all = cardsOf(m).map(c => shown(c, m))
  expect(all.length).toBeGreaterThan(0)
  const names = new Set(h.all('guests').flatMap(g => g.name.split(' ')).filter(n => n.length > 3))
  for (const t of all) for (const n of names) expect(new RegExp(`\\b${n}\\b`).test(t), `${n} in ${t}`).toBe(false)
})

test('what the hotel does not allow is not offered', () => {
  const never = must(doOne(must(doOne(demo(), 'setRule', { job: 'moveGuest', rule: 'never' })).state, 'setRule', { job: 'setPrice', rule: 'never' })).state
  const m = { h: never }
  const cards = cardsOf(m)
  expect(wrongCards(cards, m)).toEqual([])
  expect(cards.some(c => c.steps?.some(s => s.job === 'moveGuest' || s.job === 'setPrice'))).toBe(false)
  expect(step('moveGuest', { booking: 'x', room: 'y' }).job).toBe('moveGuest')
})
