// One sentence for the whole hotel: Claude says who is meant, and the program makes the steps.
import { beforeAll, describe, expect, it } from 'vitest'
import type { Reply } from '@/ai/types'
import { iso } from '@/core/days'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { HotelState } from '@/core/state'
import { AMIRA, book, demo, doOne, LENA, must, NOW, text as all, tiny, worked } from '../core/kit'
import { answersIn, call, deskOf, talkWith, text } from './kit'

/** 70 rooms, 34 bookings in the house of which some have paid, and 19 that arrive within a week. */
function large(): HotelState {
  const t = tiny().data()
  const rooms = Array.from({ length: 70 }, (_, i) => ({ ...t.rooms[0]!, id: `r${i}`, number: `${i < 35 ? 2 : 3}${String((i % 35) + 1).padStart(2, '0')}`, floor: i < 35 ? 2 : 3, typeId: i % 2 ? 'a' : 'b', slot: i }))
  let h = HotelState.from({ ...t, rooms }, 1)
  const { today } = Look.at(h, NOW)
  for (let i = 0; i < 34; i++) {
    const b = book(h, `Guest Inside${i}`, i % 2 ? 'a' : 'b', today, today + 1 + (i % 9), { room: `r${i}` })
    h = b.h
    if (i % 3) h = must(doOne(h, 'pay', { booking: b.id, cents: Look.at(h, NOW).bill(Look.at(h, NOW).booking(b.id)!).due, how: 'card' } as never)).state
    h = must(run(h, [{ job: 'seeId', args: { booking: b.id, seen: true } } as never, { job: 'checkIn', args: { booking: b.id } } as never], { now: NOW, by: LENA, seed: `in${i}` })).state
  }
  // They have been here for two nights already.
  const d = h.data()
  const longer = <T extends { from: number }>(x: T): T => ({ ...x, from: x.from - 2 })
  h = HotelState.from({ ...d, bookings: d.bookings.map(b => ({ ...longer(b), prices: [b.prices[0]!, b.prices[0]!, ...b.prices] })), stays: d.stays.map(longer) }, 1)
  for (let i = 0; i < 19; i++) h = book(h, `Guest Coming${i}`, i % 2 ? 'a' : 'b', today + (i % 7), today + 3 + (i % 7), { room: `r${40 + i}` }).h
  return h
}
let h: HotelState
let l: Look
let week: { from: string; to: string }
beforeAll(() => {
  h = large()
  l = Look.at(h, NOW)
  week = { from: iso(l.today), to: iso(l.today + 7) }
})
const empty = (owes?: string) => [
  { job: 'checkOut', bookings: 'in_house', args: { unused: 'off', ...(owes && { owes }) } },
  { job: 'cancel', bookings: 'arriving', ...week, args: { fee: '0' } },
  { job: 'block', rooms: ['all'], args: { ...week, why: 'Power cut' } },
]
const plan = async (input: Record<string, unknown>, state = h, by = LENA) => (await talkWith(deskOf(state, by), [[call('for_many', input)], [text('told')]])) as { reply: Reply; asked: Parameters<typeof answersIn>[0][] }
/** What Claude is told when it does not work. */
const told = async (input: Record<string, unknown>, state = h, by = LENA) => answersIn((await plan(input, state, by)).asked[1]!)[0]!

describe('a power cut in a hotel with 70 rooms', () => {
  it('is one plan: everybody leaves, nobody comes, every room is closed', async () => {
    const before = all(h)
    const from = worked()
    const { reply } = await plan({ parts: empty('Power cut') })
    const took = worked() - from
    expect(reply.steps).toHaveLength(34 + 19 + 70)
    expect(reply.unsure).toBe(true)
    expect(reply.say).toMatch(/^This checks out 34 guests and takes \$[\d,.]+ off their bills\. \d+ of them leave without paying, \$[\d,.]+ together\./)
    expect(reply.say).toContain('It cancels 19 bookings.')
    expect(reply.say).toContain('It closes 70 rooms.')
    // Nothing has happened yet.
    expect(all(h)).toBe(before)
    const o = must(run(h, reply.steps!, { now: NOW, by: LENA, seed: 'yes', via: 'ai' }))
    const is = Look.at(o.state, NOW)
    expect(is.h.by('bookings', 'status', 'in')).toHaveLength(0)
    expect(is.h.all('bookings').filter(b => b.status === 'booked' && b.from < l.today + 7)).toHaveLength(0)
    for (const r of is.rooms) for (let d = l.today; d < l.today + 7; d++) expect(is.stayOn(r.id, d)?.bookingId).toBe(null)
    // The sums are those of the bills.
    const left = is.h.all('bookings').filter(b => b.status === 'out')
    const unpaid = left.reduce((n, b) => n + Math.max(0, is.bill(b).due), 0)
    const back = left.reduce((n, b) => n + Math.max(0, -is.bill(b).due), 0)
    expect(unpaid).toBeGreaterThan(0)
    expect(back).toBeGreaterThan(0)
    expect(reply.say).toContain(is.money(unpaid))
    expect(reply.say).toContain(`The hotel then owes guests ${is.money(back)}.`)
    expect(took).toBeLessThan(4000)
  })
  it('says first who still has to pay, when nobody has said what happens with that', async () => {
    const { text, bad } = await told({ parts: empty() })
    expect(bad).toBe(true)
    expect(text).toMatch(/guests still would have to pay when they leave:\n#\d+ Guest Inside0: \$/)
  })
  it('leaves out who is meant to stay, and says whose room cannot be closed then', async () => {
    const [stays] = h.by('bookings', 'status', 'in')
    const parts = empty('Power cut')
    const { text } = await told({ parts: [{ ...parts[0], except: [`#${stays!.ref}`] }, parts[1], parts[2]] })
    expect(text).toMatch(/It works for 121 of them\. It does not work for these:\nRoom \d+: .+ Move them first\./)
    const { reply } = await plan({ parts: [{ ...parts[0], except: [`#${stays!.ref}`] }, parts[1], parts[2]], anyway: true })
    expect(reply.steps).toHaveLength(121)
    expect(reply.rows).toHaveLength(1)
  })
  it('closes only the days on which a room is not closed already', async () => {
    const some = must(doOne(h, 'block', { room: 'r69', from: l.today + 2, to: l.today + 4, why: 'Paint' })).state
    const { reply } = await plan({ parts: [{ job: 'block', rooms: ['335'], args: { ...week, why: 'Power cut' } }] }, some)
    expect(reply.steps!.map(s => [(s.args as { from: number }).from - l.today, (s.args as { to: number }).to - l.today])).toEqual([[0, 2], [4, 7]])
    const shut = must(doOne(h, 'block', { room: 'r69', from: l.today, to: l.today + 9, why: 'Paint' })).state
    expect((await plan({ parts: [{ job: 'block', rooms: ['335', '334'], args: { ...week, why: 'Power cut' } }] }, shut)).reply.say).toBe('It closes 1 room. 1 is closed already.')
  })
  it('can be about one floor or one type, and says what is so already', async () => {
    const { reply } = await plan({ parts: [{ job: 'clean', rooms: ['all'], floor: 3, args: { to: 'dirty' } }] })
    expect(reply.steps!.every(s => l.room((s.args as { room: string }).room)!.floor === 3)).toBe(true)
    const again = run(h, reply.steps!, { now: NOW, by: LENA, seed: 'dirty', via: 'ai' })
    expect((await told({ parts: [{ job: 'clean', rooms: ['all'], floor: 3, args: { to: 'dirty' } }] }, must(again).state)).text).toMatch(/It works for 0 of them.*\nRoom 301: /s)
  })
  it('explains what is wrong with a part', async () => {
    expect((await told({ parts: [{ job: 'cancel', args: {} }] })).text).toContain('Part 1: Give one of bookings, these and rooms.')
    expect((await told({ parts: [{ job: 'cancel', bookings: 'arriving', args: {} }] })).text).toContain('Part 1: arriving needs from and to.')
    expect((await told({ parts: [{ job: 'block', bookings: 'in_house', args: { ...week, why: 'x' } }] })).text).toContain('Part 1: block')
    expect((await told({ parts: [{ job: 'forget', bookings: 'in_house' }] })).text).toContain('forget cannot be done for many at once')
  })
  it('is not there for housekeeping', async () => {
    expect((await told({ parts: [{ job: 'clean', rooms: ['all'], args: { to: 'dirty' } }] }, demo(), AMIRA)).text).toContain('There is no tool for_many')
  })
})

it('can give the money back in the same order', async () => {
  const parts = [...empty('Power cut'), { job: 'refund', bookings: 'owed', args: { cents: 'all', why: 'Power cut' } }]
  const { reply } = await plan({ parts })
  const is = Look.at(must(run(h, reply.steps!, { now: NOW, by: LENA, seed: 'yes', via: 'ai' })).state, NOW)
  expect(is.h.all('bookings').filter(b => b.status === 'out' && is.bill(b).due < 0)).toEqual([])
  expect(reply.say).toMatch(/It gives \$[\d,.]+ back to \d+ guests\./)
  expect(reply.say).not.toContain('owes guests')
})
