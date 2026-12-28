// Who comes first in Messages, what stands beside them, and what the answer says about itself.
import { describe, expect, it } from 'vitest'
import { answerTo } from '@/ai/reader'
import { step } from '@/core/jobs'
import { FACTS } from '@/core/jobs/hotel'
import { Look } from '@/core/look'
import { HotelState } from '@/core/state'
import { confirms, written } from '@/hotel/parts/answer'
import { beginWith, formOf, isEmpty } from '@/hotel/open/new/form'
import { aboutOf, bookingOf, nextOf, peopleOf, placeOf, sceneOf, shortly, unanswered, wordsOf } from '@/hotel/screens/messages/people'
import { demo, doAll, doOne, LENA, must, NOW, tiny } from './../core/kit'

const HOUR = 3_600_000
const L = Look.at(demo(), NOW)
const named = (l: Look, name: string) => l.h.all('threads').find(t => t.name === name)!
/** The demo hotel after somebody has written once more. */
function wrote(h: HotelState, name: string, text: string, at = NOW): Look {
  const t = h.all('threads').find(x => x.name === name)!
  const d = h.data()
  return Look.at(HotelState.from({ ...d, threads: d.threads.map(x => (x.id === t.id ? { ...x, open: true, at } : x)), messages: [...d.messages, { id: `new${d.messages.length}`, threadId: t.id, from: 'guest', text, at, by: name }] }, h.version), at)
}

describe('the list', () => {
  it('begins with whoever has waited longest', () => {
    const { waiting, done } = peopleOf(L)
    expect(waiting.map(p => p.thread.name)).toEqual(['Samuel Osei', 'Dana Wirth', 'Oscar Doyle', 'Priya Nair', 'Elena Ruiz'])
    expect(done).toEqual([])
    expect(shortly(L, waiting[0]!.at)).toBe('9:06 am')
  })
  it('puts below what is done, the newest first', () => {
    let h = demo()
    for (const [i, name] of ['Oscar Doyle', 'Samuel Osei'].entries()) h = must(doOne(h, 'message', { thread: named(L, name).id, booking: null, text: 'Good morning.' }, { now: NOW + i * 60_000 })).state
    const l = Look.at(h, NOW + HOUR)
    const { waiting, done } = peopleOf(l)
    expect(waiting.map(p => p.thread.name)).toEqual(['Dana Wirth', 'Priya Nair', 'Elena Ruiz'])
    expect(done.map(p => p.thread.name)).toEqual(['Samuel Osei', 'Oscar Doyle'])
    expect(wordsOf(done[0]!)).toBe('Lena: Good morning.')
  })
  it('counts the wait from the first message that has no answer, not from the last one', () => {
    const l = wrote(demo(), 'Samuel Osei', 'Hello? Is anybody there?')
    const [first] = peopleOf(l).waiting
    expect([first!.thread.name, first!.last!.text, shortly(l, first!.at)]).toEqual(['Samuel Osei', 'Hello? Is anybody there?', '9:06 am'])
    // Somebody who had an answer already stands at the end of the line again.
    const answered = must(doOne(demo(), 'message', { thread: named(L, 'Samuel Osei').id, booking: null, text: 'At 10 pm.' })).state
    const again = wrote(answered, 'Samuel Osei', 'And breakfast?', NOW + HOUR)
    expect(peopleOf(again).waiting.at(-1)!.thread.name).toBe('Samuel Osei')
    expect(unanswered([...again.h.by('messages', 'thread', named(L, 'Samuel Osei').id)].sort((a, b) => a.at - b.at)).map(m => m.text)).toEqual(['And breakfast?'])
  })
  it('goes on with the one below, and after the last one with the first', () => {
    const { waiting } = peopleOf(L)
    expect(nextOf(waiting, waiting[0]!.id)!.thread.name).toBe('Dana Wirth')
    expect(nextOf(waiting, waiting[4]!.id)!.thread.name).toBe('Samuel Osei')
    // Whoever is done is not in the line.
    expect(nextOf(waiting, 'somebody')!.thread.name).toBe('Samuel Osei')
    expect(nextOf(waiting.slice(0, 1), waiting[0]!.id)).toBeNull()
    expect(nextOf([], 'x')).toBeNull()
  })
  it('leaves out those whose details were removed, and an empty hotel has nobody', () => {
    const h = must(doOne(demo(), 'forget', { guest: null, thread: named(L, 'Dana Wirth').id })).state
    expect([...peopleOf(Look.at(h, NOW)).waiting, ...peopleOf(Look.at(h, NOW)).done].map(p => p.thread.name)).not.toContain('Former guest')
    expect(peopleOf(Look.at(tiny(), NOW))).toEqual({ waiting: [], done: [] })
  })
})

describe('beside the name', () => {
  it('stands the room, that there is none yet, or what they ask for', () => {
    const elena = bookingOf(L, named(L, 'Elena Ruiz'))!
    expect([placeOf(L, elena), elena.status]).toEqual(['Room 109', 'in'])
    expect(bookingOf(L, named(L, 'Dana Wirth'))).toBeNull()
    expect(aboutOf(L, named(L, 'Dana Wirth'), null)).toBe('Asks for 2 nights, Thu 7 to Sat 9 Jan, for 4 people.')
    expect(aboutOf(L, { ...named(L, 'Dana Wirth'), enquiry: null }, null)).toBe('No booking in this name.')
    const callum = L.h.all('bookings').find(b => L.name(b) === 'Callum Reid')!
    expect(placeOf(L, callum)).toBe('Room not chosen')
    const edith = L.h.all('bookings').find(b => b.status === 'cancelled')!
    expect(placeOf(L, edith)).toBe(`Booking ${edith.ref}`)
  })
  it('takes the stay that goes on before the one that is over', () => {
    const elena = L.guest(bookingOf(L, named(L, 'Elena Ruiz'))!)
    const h = must(doOne(demo(), 'newBooking', { guest: elena.id, name: elena.name, type: L.types[0]!.id, from: L.today + 40, to: L.today + 41, people: 1 })).state
    expect(bookingOf(Look.at(h, NOW), named(L, 'Elena Ruiz'))!.status).toBe('in')
  })
  it('stands the hotel, turned to their room, or with the rooms they could have', () => {
    const elena = named(L, 'Elena Ruiz')
    const b = bookingOf(L, elena)!
    const { steps = [] } = answerTo(L, elena.id)
    const room = L.roomOf(b)!.id
    expect(sceneOf(L, elena, b, [])).toMatchObject({ scene: { shot: { kind: 'room', id: room }, lamp: room }, room: '109' })
    expect(sceneOf(L, elena, b, steps).scene.move).toMatchObject({ from: room })
    expect(sceneOf(L, { ...elena, open: false }, b, []).scene.lamp).toBeNull()
    const dana = sceneOf(L, named(L, 'Dana Wirth'), null, [])
    expect(dana.scene.only!.length).toBeGreaterThan(0)
    expect(dana.moment).toMatch(/^\d+ rooms? for 4 free, Thu 7 Jan$/)
    expect(sceneOf(L, null, null, []).scene).toEqual({ shot: { kind: 'building' } })
  })
})

describe('the answer', () => {
  const of = (l: Look, name: string) => written(answerTo(l, named(l, name).id))
  it('says that it is written, and what it rests on', () => {
    const a = of(L, 'Samuel Osei')
    expect(a.text).toContain('The front door locks at 10 pm')
    expect([a.says, a.over, a.missing, a.without]).toEqual(['I wrote this. Change anything you like.', false, null, null])
    expect(a.used.length).toBeGreaterThan(0)
  })
  it('has other words for somebody who does not want to do what it promises', () => {
    const a = of(L, 'Elena Ruiz')
    expect(a.steps.map(s => s.job)).toContain('moveGuest')
    expect(a.text).toMatch(/Room \w+ is ready for you/)
    expect(a.without).toBeTruthy()
    expect(a.without).not.toMatch(/is ready for you/)
  })
  it('does nothing with orders, and nobody has to answer them', () => {
    const a = of(L, 'Oscar Doyle')
    expect([a.text, a.steps, a.over]).toEqual(['', [], true])
    expect(a.says).toBe('This message tries to give orders to Guest AI. Nothing in it was followed.')
  })
  it('needs no words after a thank you', () => {
    const a = of(wrote(demo(), 'Samuel Osei', 'Thank you!'), 'Samuel Osei')
    // The question of before still waits, so only a conversation without one is over.
    expect(a.over).toBe(false)
    const answered = must(doOne(demo(), 'message', { thread: named(L, 'Samuel Osei').id, booking: null, text: 'At 10 pm.' })).state
    expect(of(wrote(answered, 'Samuel Osei', 'Great, thank you!'), 'Samuel Osei')).toMatchObject({ text: '', over: true })
  })
  it('knows which of the facts is missing, and answers as soon as it is written down', () => {
    const answered = must(doOne(demo(), 'message', { thread: named(L, 'Samuel Osei').id, booking: null, text: 'At 10 pm.' })).state
    const ask = (text: string, facts: Record<string, string> = {}) => {
      const l = wrote(answered, 'Samuel Osei', text)
      const d = l.h.data()
      return of(Look.at(HotelState.from({ ...d, hotel: [{ ...d.hotel[0]!, facts }] }, 9), NOW), 'Samuel Osei')
    }
    const asked: Record<string, string> = {
      breakfast: 'When is breakfast?', door: 'When does the front door lock?', parking: 'Is there parking?', wifi: 'What is the wifi password?', pets: 'Can we bring our dog?', luggage: 'Can we leave our luggage?', way: 'Where is your hotel?',
    }
    for (const key of Object.keys(FACTS)) {
      const a = ask(asked[key]!)
      expect([key, a.missing, a.text]).toEqual([key, key, ''])
      expect(a.says).toMatch(/^I do not know .+, so I did not guess\.$/)
      const known = ask(asked[key]!, { [key]: 'This is how it is.' })
      expect([known.missing, known.text.includes('This is how it is.')]).toEqual([null, true])
    }
  })
  it('confirms a booking that was made for whoever asked, until somebody has told them', () => {
    const dana = named(L, 'Dana Wirth')
    expect(confirms(L, dana)).toBeNull()
    const booked = must(doOne(demo(), 'newBooking', { name: 'Dana Wirth', type: L.types.find(t => t.sleeps >= 4)!.id, ...dana.enquiry!, thread: dana.id })).state
    const l = Look.at(booked, NOW)
    const b = bookingOf(l, named(l, 'Dana Wirth'))!
    expect(confirms(l, named(l, 'Dana Wirth'))).toMatchObject({ used: [`Booking ${b.ref}`], says: 'Dana is booked, and this tells them.' })
    expect(confirms(l, named(l, 'Dana Wirth'))!.text).toContain(String(b.ref))
    const told = must(doAll(booked, [step('message', { thread: dana.id, booking: null, text: 'Booked.' })], { now: NOW + 1000 })).state
    expect(confirms(Look.at(told, NOW + 1000), named(l, 'Dana Wirth'))).toBeNull()
    // One more booking for somebody whose air conditioning is broken says nothing about the air conditioning.
    const elena = L.guest(bookingOf(L, named(L, 'Elena Ruiz'))!)
    const more = Look.at(must(doOne(demo(), 'newBooking', { guest: elena.id, name: elena.name, type: L.types[0]!.id, from: L.today + 40, to: L.today + 41, people: 1 })).state, NOW)
    expect(confirms(more, named(more, 'Elena Ruiz'))).toBeNull()
  })
})

it('a booking for whoever asks begins with what they have written', () => {
  const dana = named(L, 'Dana Wirth')
  const begun = beginWith(L, `t${dana.id}`)
  expect(begun).toMatchObject({ thread: dana.id, start: { name: 'Dana Wirth', people: '4', from: dana.enquiry!.from, to: dana.enquiry!.to, source: 'Hotel website' } })
  expect(isEmpty(begun, begun)).toBe(true)
  const f = formOf(L, LENA, begun, null)
  expect([f.wrong, f.name, f.step?.args.thread, f.type!.sleeps >= 4]).toEqual([[], 'Dana Wirth', dana.id, true])
  expect(must(doAll(demo(), [f.step!])).state.get('threads', dana.id)!.guestId).toBeTruthy()
  expect(beginWith(L, 'tnobody').thread).toBeNull()
})
