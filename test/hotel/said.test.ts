// What the line above the box says about several changes, and what is read aloud.
import { describe, expect, it } from 'vitest'
import type { Exchange } from '@/hotel/conversation'
import { aloud, fully, gathered, shortly } from '@/hotel/frame/said'

type Said = Parameters<typeof aloud>[0]
const x = (state: Exchange['state'], more: Partial<Said> = {}): Said => ({ state, reply: null, plan: null, did: [], error: '', ...more })

describe('several changes in one line', () => {
  it('names the one that matters, and counts the others', () => {
    expect(shortly([])).toBe('')
    expect(shortly(['Checked in Ann Lee to 1'])).toBe('Checked in Ann Lee to 1')
    expect(shortly(['Saw the ID', 'Checked in Ann Lee to 1'], ['seeId', 'checkIn'])).toBe('Checked in Ann Lee to 1, and 1 more change')
    expect(shortly(['A', 'B', 'C'], ['note', 'pay', 'message'])).toBe('A, and 2 more changes')
    expect(shortly(['Moved Ann Lee from 1 to 2', 'Booked Ida Bell, Small 1'], ['moveGuest', 'newBooking'])).toBe('Booked Ida Bell, Small 1, and 1 more change')
    // Without knowing the jobs, or when they do not belong to these lines, the first one is as good as any.
    expect(shortly(['A', 'B'], ['checkIn'])).toBe('A, and 1 more change')
  })
  it('says the same of several rooms once', () => {
    const type = [208, 209, 210, 211].map(n => `Changed room ${n}: type King`)
    const four = (job: string) => [job, job, job, job]
    expect(shortly(type, four('setRoom'))).toBe('Changed rooms 208 to 211: type King')
    expect(shortly([...type, 'Added a note'], [...four('setRoom'), 'note'])).toBe('Changed rooms 208 to 211: type King, and 1 more change')
    expect(shortly(type)).toBe('Changed room 208: type King, and 3 more changes')
    expect(shortly(['Removed room 9', 'Removed room 12'], ['dropRoom', 'dropRoom'])).toBe('Removed rooms 9 and 12')
    const given = ['Gave 1 to Amira', 'Gave 2 to Amira', 'Gave 3 to Joel', 'Gave 4 to Amira', 'Gave 5 to Amira', 'Gave 6 to Amira', 'Gave 7 to Amira']
    expect(shortly(given, given.map(() => 'cleaner'))).toBe('Gave 1, 2, 4 and 3 more to Amira, and 1 more change')
    expect(fully(given, given.map(() => 'cleaner'))).toBe('Gave 1, 2, 4 and 3 more to Amira. Gave 3 to Joel')
    // A room can be called "Suite 4", and then nobody can tell where its name ends.
    expect(gathered(['Gave Suite 4 to Amira', 'Gave Bar 4 to Amira'], ['cleaner', 'cleaner']).map(x => x.text)).toEqual(['Gave Suite 4 to Amira', 'Gave Bar 4 to Amira'])
    // Nothing else that looks alike is put together.
    expect(shortly(['Moved Ann from 1 to 2', 'Moved Ann from 2 to 3'], ['moveGuest', 'moveGuest'])).toBe('Moved Ann from 1 to 2, and 1 more change')
  })
  it('says all of them as long as that can be read', () => {
    expect(fully(['A.', 'B'])).toBe('A. B')
    expect(fully(['A', 'B', 'C', 'D'])).toBe('A. B. C. D')
    expect(fully(['A', 'B', 'C', 'D', 'E'])).toBe('A. B. C. And 2 more changes')
  })
})
describe('what is read aloud', () => {
  it('asks before it does anything', () => {
    expect(aloud(x('plan', { reply: { say: 'Elena can have 207.' }, plan: { says: ['Move Elena Ruiz from 109 to 207'] } as Exchange['plan'] }))).toBe('Elena can have 207. Move Elena Ruiz from 109 to 207. Shall I do it?')
  })
  it('says what was done, and three lines of a list', () => {
    expect(aloud(x('done', { did: ['Marked 118 as "clean"'] }))).toBe('Marked 118 as "clean".')
    const rows = ['Ann', 'Bob', 'Cleo', 'Dan', 'Eve'].map((text, i) => ({ text, sub: i ? '' : 'room 1' }))
    expect(aloud(x('answer', { reply: { say: '5 guests arrive today:', rows } }))).toBe('5 guests arrive today: Ann, room 1. Bob. Cleo. And 2 more.')
  })
  it('is silent while there is nothing to say', () => {
    for (const state of ['line', 'thinking', 'stopped'] as const) expect(aloud(x(state))).toBe('')
    expect(aloud(x('failed', { error: 'That took too long.' }))).toBe('That took too long.')
    expect(aloud(x('no'))).toBe('Left as it is.')
  })
})
