// Claude books a whole list: from a file the program reads, or from a picture that only Claude can read.
import { describe, expect, it } from 'vitest'
import { toolsFor } from '@/ai/claude/tools'
import type { Attached } from '@/ai/list'
import { iso } from '@/core/days'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { AMIRA, demo, inspect, LENA, NOW } from '../core/kit'
import { answersIn, call, deskOf, talkWith } from './kit'

const h = demo()
const look = Look.at(h, NOW)
const day = (n: number) => iso(look.today + n)
const pdf: Attached = { name: 'group.pdf', type: 'application/pdf', data: 'JVBERi0xLjQ=' }
const csv: Attached = { name: 'group.csv', text: `Guest\tArrival\tDeparture\tAdults\nAnna Keller\t${day(40)}\t${day(42)}\t2\nBo Ek\t${day(40)}\t${day(42)}\t1` }
const made = (reply: Awaited<ReturnType<typeof talkWith>>['reply']) => {
  const o = run(h, reply.steps!, { now: NOW, by: LENA, seed: 'c', via: 'ai' })
  if (!o.ok) throw new Error(o.error)
  inspect(o.state)
  const l = Look.at(o.state, NOW)
  return l.h.all('bookings').filter(b => !h.get('bookings', b.id)).sort((a, b) => a.ref - b.ref).map(b => [l.name(b), b.people, l.roomOf(b)?.floor ?? null])
}

describe('a list, with Claude', () => {
  it('sees the PDF itself, in front of the words, and books what is in it', async () => {
    const { reply, asked } = await talkWith({ ...deskOf(h), file: pdf }, [[call('book_list', { guests: [{ name: 'Anna Keller', people: 2 }, { name: 'Bo Ek', floor: 1 }], from: day(40), to: day(42), floor: 2, people: 1, say: 'One line is cut off.' })]], { ask: 'All on floor 2, but Bo downstairs' })
    expect(asked[0]!.messages[0]!.content).toMatchObject([{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.data } }, { type: 'text', text: expect.stringContaining('Bo downstairs') }])
    expect(reply).toMatchObject({ unsure: true, say: expect.stringMatching(/^One line is cut off\. 2 bookings/) })
    expect(made(reply)).toEqual([['Anna Keller', 2, 2], ['Bo Ek', 1, 1]])
  })
  it('need not write down again what the program has read, only what is different', async () => {
    const { reply, asked } = await talkWith({ ...deskOf(h), file: csv }, [[call('book_list', { changes: [{ name: 'bo ek', people: 2, floor: 1 }], floor: 2 })]])
    expect(asked[0]!.messages[0]!.content).toContain('The program reads 2 guests in it by itself')
    expect(made(reply)).toEqual([['Anna Keller', 2, 2], ['Bo Ek', 2, 1]])
    const less = await talkWith({ ...deskOf(h), file: csv }, [[call('book_list', { changes: [{ name: 'Bo Ek', leave_out: true }] })]])
    expect(made(less.reply)).toHaveLength(1)
  })
  it('is told who cannot be booked before the person sees anything', async () => {
    const guests = [{ name: 'Anna Keller', people: 2 }, { name: 'Eve Stone', people: 9 }]
    const { reply, asked } = await talkWith({ ...deskOf(h), file: pdf }, [[call('book_list', { guests, from: day(40), to: day(42) })], [call('book_list', { guests, from: day(40), to: day(42), anyway: true })]])
    expect(answersIn(asked[1]!)).toMatchObject([{ bad: true, text: expect.stringContaining('Eve Stone: No room sleeps 9') }])
    expect(reply.rows).toMatchObject([{ text: 'Eve Stone' }])
    expect(made(reply)).toHaveLength(1)
  })
  it('hears what is wrong with a line, by its name', async () => {
    const bad = (guests: object[], more = {}) => call('book_list', { guests, ...more })
    const { asked } = await talkWith({ ...deskOf(h), file: pdf }, [[bad([{ name: 'Anna Keller', from: '28.12.' }])], [bad([{ name: 'Anna Keller', from: day(40), to: day(42), type: 'Suite' }])], [bad([{ name: 'Anna Keller', from: day(40), to: day(42) }])]])
    expect(answersIn(asked[1]!)[0]!.text).toContain('Guest 1, Anna Keller')
    expect(answersIn(asked[2]!)[0]!.text).toContain('There is no room type "Suite"')
  })
  it('never sees the number of a card in a file, and cleaners have no such tool', async () => {
    const { asked } = await talkWith({ ...deskOf(h), file: { name: 'x.csv', text: `${csv.text}\nCard 4111 1111 1111 1111` } }, [[call('book_list', {})]])
    expect(JSON.stringify(asked[0])).not.toContain('4111 1111')
    expect(toolsFor(AMIRA.role).map(t => t.name)).not.toContain('book_list')
  })
})
