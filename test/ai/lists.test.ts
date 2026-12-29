// A list of people who are coming, as a file or pasted, becomes bookings with rooms.
import { describe, expect, it } from 'vitest'
import { isList, understand } from '@/ai/reader'
import { iso } from '@/core/days'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { AMIRA, demo, inspect, LENA, NOW } from '../core/kit'

const h = demo()
const look = Look.at(h, NOW)
const day = (n: number) => iso(look.today + n)
/** The list, and the hotel after everybody said yes. */
function book(text: string, file?: string, l = look, by = LENA) {
  const r = understand(text, { look: l, by, context: {}, entries: [], ...(file !== undefined && { file: { name: 'guests.csv', text: file } }) })
  const o = r.steps ? run(l.h, r.steps, { now: NOW, by, seed: 'list', via: 'ai' }) : null
  if (o && !o.ok) throw new Error(o.error)
  if (o?.ok) inspect(o.state)
  const after = o?.ok ? Look.at(o.state, NOW) : l
  const made = after.h.all('bookings').filter(b => !l.h.get('bookings', b.id)).sort((a, b) => a.ref - b.ref).map(b => ({ name: after.name(b), type: after.type(b.typeId).name, room: after.roomOf(b), from: b.from - l.today, to: b.to - l.today, people: b.people, b }))
  return { r, made, after }
}
const table = (...rows: string[]) => ['Guest,Arrival,Departure,Adults,Room type,Room,Notes', ...rows].join('\n')

describe('a list of guests', () => {
  it('gives everybody a booking and a room of their own, and always asks first', () => {
    const { r, made } = book('', table(`Anna Keller,${day(40)},${day(42)},2,King,,Late arrival`, `Bo Ek,${day(40)},${day(43)},4,Two queens,,`, `Cleo Marsh,${day(41)},${day(42)},1,,,`))
    expect(r).toMatchObject({ unsure: true, say: '3 bookings for 7 people, each with a room.' })
    expect(made.map(({ name, type, from, to, people }) => [name, type, from, to, people])).toEqual([['Anna Keller', 'King', 40, 42, 2], ['Bo Ek', 'Two queens', 40, 43, 4], ['Cleo Marsh', 'King', 41, 42, 1]])
    expect(new Set(made.map(m => m.room!.id)).size).toBe(3)
  })
  it('follows what is said about the floor, the type, the people and the nights', () => {
    const names = 'Name\nAnna Keller\nBo Ek\nCleo Marsh'
    const { made, r } = book(`arriving ${day(40)} for 2 nights, two people each, two queens on the second floor, near each other`, names)
    expect(r.lost).toBeUndefined()
    expect(made).toHaveLength(3)
    for (const m of made) expect([m.type, m.room!.floor, m.from, m.to, m.people]).toEqual(['Two queens', 2, 40, 42, 2])
    expect(book(`arriving ${day(40)} for 2 nights, without rooms yet`, names).made.map(m => m.room)).toEqual([null, null, null])
  })
  it('lets the newest wish count, and keeps the older ones', () => {
    const { made } = book(`on floor 1\narriving ${day(40)} for 2 nights, all on floor 2, two people each`, 'Name\nAnna Keller\nBo Ek')
    expect(made.map(m => [m.room!.floor, m.people])).toEqual([[1, 2], [1, 2]])
  })
  it('says which words it left aside, so that Claude or a person can look', () => {
    const { r } = book('put the VIPs on floor 2', table(`Anna Keller,${day(40)},${day(42)},2,King,,`))
    expect(r.lost).toBe(true)
    expect(r.say).toMatch(/^I did not understand "put the VIPs", so nothing of that is in here\./)
  })
  it('leaves out who cannot be booked, with the reason and a form that is filled in', () => {
    const { r, made } = book('', table(`Anna Keller,${day(40)},${day(42)},2,King,,`, `Dan Fox,${day(-9)},${day(-7)},2,King,,`, `Eve Stone,${day(40)},${day(42)},7,,,`))
    expect(made.map(m => m.name)).toEqual(['Anna Keller'])
    expect(r.rows).toMatchObject([{ text: 'Dan Fox', sub: 'That arrival date has passed.', draft: { name: 'Dan Fox', people: 2 } }, { text: 'Eve Stone', sub: 'No room sleeps 7. Make two bookings.' }])
    expect(r.say).toContain('2 are not booked.')
  })
  it('keeps the rooms that the list names, for whoever they are for', () => {
    const [a, b] = look.freeRooms(null, look.today + 40, look.today + 42)
    const { made } = book('', table(`Anna Keller,${day(40)},${day(42)},1,,,`, `Bo Ek,${day(40)},${day(42)},1,,${a!.number},`, `Cleo Marsh,${day(40)},${day(42)},1,,${b!.number},`))
    expect(made.slice(1).map(m => m.room!.number)).toEqual([a!.number, b!.number])
    expect([a!.id, b!.id]).not.toContain(made[0]!.room!.id)
  })
  it('makes one booking of two names in one room', () => {
    const [a] = look.freeRooms(null, look.today + 40, look.today + 42)
    const { made } = book('', table(`Anna Keller,${day(40)},${day(42)},,,${a!.number},`, `Paul Keller,${day(40)},${day(42)},,,${a!.number},`))
    expect(made).toMatchObject([{ name: 'Anna Keller', people: 2 }])
  })
  it('books nobody a second time when the same list comes again', () => {
    const list = table(`Anna Keller,${day(40)},${day(42)},2,King,,`, `Bo Ek,${day(40)},${day(43)},4,Two queens,,`)
    const { after } = book('', list)
    const again = book('', list, after)
    expect(again.r.steps).toBeUndefined()
    expect(again.r.say).toBe('Anna Keller and Bo Ek are booked for these nights already.')
  })
  it('reads lines that somebody has typed', () => {
    const { made, r } = book(`Please book these guests:\n1. Anna Keller, king, 2 people, ${day(40)} to ${day(42)}\n2. Bo Ek - ${day(40)} - ${day(43)} - 1 person`)
    expect(r.unsure).toBe(true)
    expect(made.map(m => [m.name, m.from, m.to, m.people])).toEqual([['Anna Keller', 40, 42, 2], ['Bo Ek', 40, 43, 1]])
  })
  it('says what is missing instead of guessing it', () => {
    expect(book('', 'Name\nAnna Keller\nBo Ek').r).toMatchObject({ lost: true, say: expect.stringContaining('You can say the nights beside it') })
    expect(book('', 'hello').r.steps).toBeUndefined()
    expect(book('', table(`Anna Keller,${day(40)},${day(42)},,King,,`)).r.say).toContain('does not say how many people come')
    expect(understand('', { look, by: LENA, context: {}, entries: [], file: { name: 'a.pdf', type: 'application/pdf', data: 'AA' } })).toMatchObject({ lost: true, say: expect.stringContaining('only when Claude is connected') })
  })
  it('is not for cleaners', () => {
    expect(book('', table(`Anna Keller,${day(40)},${day(42)},2,King,,`), look, AMIRA).r).toEqual({ say: 'Only the front desk can book guests.' })
  })
  it('takes 200 guests in a moment, and no more', () => {
    const many = (n: number) => table(...Array.from({ length: n }, (_, i) => `Guest${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))} Smith,${day(40 + (i % 60))},${day(42 + (i % 60))},2,,,`))
    expect(book('', many(200)).made).toHaveLength(200)
    expect(book('', many(201)).r.say).toContain('up to 200 at once')
  })
})
it('a list is told from everything else that somebody pastes', () => {
  const lists = ['Name\tRoom type\nGina Holt\tKing\nHugo Lind\tKing', 'Anna Keller\nBo Ek\nCleo Marsh', table(`Anna Keller,${day(40)},${day(42)},2,King,,`)]
  const others = ['Dear Elena\nThank you', 'move elena to 110\ncheck out nora', 'Dear hotel,\nwe would like to come on Friday.\nBest, Anna', 'Clean 101\nClean 102\nClean 103', 'Hello', 'charge elena 20 for the bar\ncharge nora 30 for dinner\nclean 204']
  expect(lists.map(t => isList(t, look))).toEqual(lists.map(() => true))
  expect(others.map(t => isList(t, look))).toEqual(others.map(() => false))
})
