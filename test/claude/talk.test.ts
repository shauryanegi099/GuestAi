// The conversation with Claude, with a Claude that says what the test tells it to. Whatever it says, nothing happens to the hotel, and the person always gets an answer.
import { describe, expect, it } from 'vitest'
import { Broken, Stuck } from '@/ai/claude/talk'
import { mentioned, TOOLS, toolsFor } from '@/ai/claude/tools'
import { masked } from '@/ai/claude/mask'
import { iso, sayTime } from '@/core/days'
import { step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { HotelState } from '@/core/state'
import type { Entry } from '@/core/types'
import { dataFor } from '@/core/view'
import { AMIRA, demo, doOne, LENA, MARCO, must, NOW, text as all } from '../core/kit'
import { answersIn, call, deskOf, fallback, talkWith, text, thinking } from './kit'

const h = demo()
const l = Look.at(h, NOW)
const named = (name: string) => l.h.all('bookings').find(b => l.name(b) === name && b.status !== 'out')!
const [elena, priya, mei] = [named('Elena Ruiz'), named('Priya Nair'), named('Mei Tanaka')]
const [e, p, m] = [elena, priya, mei].map(b => `#${b.ref}`) as [string, string, string]
const before = all(h)
const plan = (...steps: [string, Record<string, unknown>][]) => call('propose', { steps: steps.map(([job, args]) => ({ job, args })) })

describe('a question', () => {
  it('is answered after looking things up', async () => {
    const { reply, asked, told } = await talkWith(deskOf(h), [[thinking('a'), call('find', { text: 'Elena' }, 'c1'), call('free_rooms', { from: iso(l.today), to: iso(elena.to) }, 'c2')], [text(`Elena Ruiz ${e} could move to room 110 or 207.`)]])
    expect(reply).toEqual({
      say: `Elena Ruiz ${e} could move to room 110 or 207.`, looked: ['"Elena"', 'Free rooms, 24 Dec to 26 Dec'],
      rows: [{ text: 'Elena Ruiz', sub: 'Room 109, 22 Dec to 26 Dec', booking: elena.id }],
      show: { rooms: [l.roomNumbered('110')!.id, l.roomNumbered('207')!.id], booking: elena.id }, context: { booking: elena.id },
    })
    expect(told.filter(t => 'doing' in t)).toEqual([{ doing: 'Looking at "Elena"' }, { doing: 'Looking at free rooms, 24 Dec to 26 Dec' }])
    expect(told.map(t => ('text' in t ? t.text : '')).join('')).toBe(reply.say)
    // Everything that was asked for comes back in one message, in the same order.
    expect(answersIn(asked[1]!).map(a => [a.id, a.bad])).toEqual([['c1', false], ['c2', false]])
    expect(answersIn(asked[1]!)[0]!.text).toContain(`${e} Elena Ruiz | staying`)
  })
  it('only ever adds to the conversation, and changes nothing else', async () => {
    const { asked } = await talkWith(deskOf(h), [[thinking('a'), call('rooms', {})], [thinking('b'), call('cleaning', {})], [thinking('c'), call('messages', {})], [text('Fine.')]])
    for (let i = 1; i < asked.length; i++) {
      const [a, b] = [asked[i - 1]!, asked[i]!]
      expect(b.messages.slice(0, a.messages.length)).toEqual(a.messages)
      expect(b.messages.length).toBe(a.messages.length + 2)
      expect({ ...b, messages: 0 }).toEqual({ ...a, messages: 0 })
    }
    // The thoughts go back exactly as they came.
    expect(JSON.stringify(asked[3]!.messages)).toMatch(/"signature":"a".*"signature":"b".*"signature":"c"/)
  })
  it('brings what was said before, what is on the screen, and the time', async () => {
    const { asked } = await talkWith(deskOf(h), [[text('Yes.')]], { ask: 'And her?', context: { screen: 'bookings', booking: mei.id, day: l.today + 1 }, before: [{ asked: 'Who is late?', said: 'Nobody is late.' }] })
    const [q] = asked[0]!.messages
    expect(q!.role).toBe('user')
    expect(q!.content).toContain('It is 11:20 am on Thu 2026-12-24')
    expect(q!.content).toContain(`${m} Mei Tanaka`)
    expect(q!.content).toContain('page bookings, at Fri 2026-12-25')
    expect(q!.content).toContain('They said: Who is late?\nYou said: "Nobody is late."')
    expect((q!.content as string).endsWith('\n\nAnd her?')).toBe(true)
    // What belongs to one hotel or one moment stays out of the part that is read only once.
    expect(JSON.stringify(asked[0]!.system)).not.toMatch(/Presque|2026|Lena|Mei/)
  })
  it('can be about somebody from long ago', async () => {
    const desk = deskOf(HotelState.from({ ...h.data(), bookings: h.all('bookings').filter(b => b.id !== elena.id), stays: h.all('stays').filter(s => s.bookingId !== elena.id), lines: h.all('lines').filter(x => x.bookingId !== elena.id), notes: h.all('notes').filter(x => x.bookingId !== elena.id) }, 1))
    let searched = ''
    desk.older = async t => {
      searched = t
      return l
    }
    const { asked, reply } = await talkWith(desk, [[call('bookings', { list: 'arriving' })], [call('find', { text: 'Elena Ruiz' })], [text(`She is in ${e}.`)]])
    expect(searched).toBe('Elena Ruiz')
    expect(answersIn(asked[2]!)[0]!.text).toContain(`${e} Elena Ruiz`)
    expect(reply.show?.booking).toBe(elena.id)
  })
})

describe('a plan', () => {
  it('ends the conversation, waits for a yes, and has changed nothing', async () => {
    const { reply, asked } = await talkWith(deskOf(h), [[call('propose', { steps: [{ job: 'moveGuest', args: { booking: e, room: '207' } }, { job: 'message', args: { booking: e, text: 'You can move to room 207 now.' } }], say: 'Room 207 is on the quiet side.' })]])
    expect(asked).toHaveLength(1)
    expect(reply).toEqual({
      say: 'Room 207 is on the quiet side.', unsure: true, looked: [],
      steps: [step('moveGuest', { booking: elena.id, room: l.roomNumbered('207')!.id }), { job: 'message', args: { booking: elena.id, text: 'You can move to room 207 now.' } }],
      show: { booking: elena.id, rooms: [l.roomNumbered('207')!.id] }, context: { booking: elena.id, room: l.roomNumbered('207')!.id },
    })
    expect(run(h, reply.steps!, { now: NOW, by: LENA, seed: 'x', via: 'ai' }).ok).toBe(true)
    expect(all(h)).toBe(before)
  })
  it('that does not work comes back with the reason and with what would work', async () => {
    const { reply, asked } = await talkWith(deskOf(h), [[plan(['moveGuest', { booking: e, room: '108' }])], [plan(['moveGuest', { booking: e, room: '207' }])]])
    const [no] = answersIn(asked[1]!)
    expect(no!.bad).toBe(true)
    expect(no!.text).toMatch(/^Step 1 \(Give or change a room\) does not work: .*108.*\nThese would work instead of it:\n {2}/)
    expect(reply.steps).toHaveLength(1)
  })
  it('says which step is wrong', async () => {
    const { asked } = await talkWith(deskOf(h), [[plan(['note', { booking: e, text: 'x' }], ['moveGuest', { booking: e, room: '999' }])], [text('No.')]])
    expect(answersIn(asked[1]!)).toMatchObject([{ bad: true, text: 'Step 2: There is no room 999.' }])
  })
  it('never holds what only a person may do, or what the manager has forbidden', async () => {
    const forbidden = must(doOne(h, 'setRule', { job: 'refund', rule: 'never' })).state
    const paid = Look.at(forbidden, NOW).staying().find(b => Look.at(forbidden, NOW).bill(b).paid > 0)!
    const { asked } = await talkWith(deskOf(forbidden), [[plan(['bring', { bookings: m }]), plan(['setRule', { job: 'refund', rule: 'do' }]), plan(['refund', { booking: `#${paid.ref}`, cents: '1', why: 'Sorry' }])], [text('No.')]])
    expect(asked[0]!.messages[0]!.content).toContain('The manager does not want you to do these things: refund a guest.')
    const back = answersIn(asked[1]!)
    expect(back.map(b => b.bad)).toEqual([true, true, true])
    expect(back[0]!.text).toBe('Step 1: bring is not something you can plan here.')
    expect(back[1]!.text).toBe('Step 1: setRule is not something you can plan here.')
    expect(back[2]!.text).toMatch(/^Step 1 \(Refund a guest\) does not work: /)
  })
  it('cannot do more than the person who asks', async () => {
    const h2 = HotelState.from(dataFor('cleaner', h.data()), 1)
    const { asked, reply } = await talkWith(deskOf(h2, AMIRA), [[call('find', { text: 'Elena' }), plan(['moveGuest', { booking: e, room: '207' }]), plan(['clean', { room: '118', to: 'clean' }])]])
    expect(asked[0]!.tools!.map(t => (t as { name: string }).name)).toEqual(['rooms', 'cleaning', 'record', 'propose', 'ask', 'take_back'])
    expect(reply.steps).toEqual([step('clean', { room: l.roomNumbered('118')!.id, to: 'clean' })])
    const marco = await talkWith(deskOf(h, MARCO), [[plan(['setHotel', { name: 'Other' }])], [text('No.')]])
    expect(answersIn(marco.asked[1]!)[0]!.text).toBe('Step 1: setHotel is not something you can plan here.')
  })
  it('can ask back, or offer to take something back', async () => {
    const q = await talkWith(deskOf(h), [[call('ask', { question: 'Which Colin?', answers: [{ text: 'Colin Lindholm', sentence: 'Move Colin Lindholm to 207' }, { text: 'Colin Young', sentence: 'Move Colin Young to 207' }] })]])
    expect(q.reply).toEqual({ say: 'Which Colin?', choose: [{ text: 'Colin Lindholm', ask: 'Move Colin Lindholm to 207', claude: true }, { text: 'Colin Young', ask: 'Move Colin Young to 207', claude: true }], looked: [] })
    const entry = (id: string, undo: Entry['undo'], line: string): Entry => ({ id, version: 2, at: NOW, by: 'Lena Ortiz', via: 'hand', asked: '', jobs: ['charge'], lines: [line], undo, undoes: null }) as unknown as Entry
    const entries = [entry('x1', 'yes', 'Added Taxi, $30.00, to the bill of Elena Ruiz'), entry('x2', 'final', 'Started Thursday'), entry('x3', 'undone', 'Charged')]
    const t = await talkWith(deskOf(h, LENA, entries), [[call('record', {})], [call('take_back', { entry: 'x2' }), call('take_back', { entry: 'x3' }), call('take_back', { entry: 'x9' })], [call('take_back', { entry: 'x1' })]])
    expect(answersIn(t.asked[1]!)[0]!.text).toContain('x1 | Thu 2026-12-24 11:20 am | Lena Ortiz | "Added Taxi, $30.00, to the bill of Elena Ruiz" | can be taken back')
    expect(answersIn(t.asked[2]!).map(a => a.text)).toEqual(['That cannot be taken back.', 'That was already taken back.', 'There is no such entry. Look at the record first.'])
    expect(t.reply).toMatchObject({ undo: 'x1', unsure: true, say: 'Take this back? Added Taxi, $30.00, to the bill of Elena Ruiz, at 11:20 am.' })
  })
})

describe('when Claude does not answer as agreed', () => {
  it('a refusal ends it kindly, and nothing of it is used', async () => {
    const { reply, told } = await talkWith(deskOf(h), [{ content: [text('I would '), plan(['cancel', { booking: m }])], stop_reason: 'refusal' }])
    expect(reply).toEqual({ say: 'I cannot help with that one.', looked: [] })
    expect(told.at(-1)).toEqual({ again: true })
  })
  it('an answer that was cut off, broken or empty is asked for again, and none of it is used', async () => {
    const bad = [{ content: [text('Half a '), plan(['cancel', { booking: m }])], stop_reason: 'max_tokens' }, { content: [plan(['cancel', { booking: m }])], stop_reason: 'schema_enforcement_failed' }, new Broken('the line was cut'), { content: [], stop_reason: 'end_turn' }, { content: [plan(['cancel', { booking: m }])], stop_reason: 'end_turn' }, { content: [], stop_reason: 'tool_use' }]
    for (const one of bad) {
      const { reply, asked } = await talkWith(deskOf(h), [one, one, [text('Good.')]])
      expect(reply).toMatchObject({ say: 'Good.' })
      expect(reply.steps).toBeUndefined()
      expect(asked).toHaveLength(3)
      // Nothing of the broken answers is in the conversation.
      expect(asked[2]!.messages).toEqual(asked[0]!.messages)
      await expect(talkWith(deskOf(h), [one, one, one])).rejects.toThrow(one instanceof Broken ? Broken : Stuck)
    }
    // Words that were shown already are taken off the screen.
    const { told } = await talkWith(deskOf(h), [bad[0]!, [text('Good.')]])
    expect(told).toEqual([{ text: 'Half ' }, { text: 'a ' }, { again: true }, { text: 'Good.' }])
    await expect(talkWith(deskOf(h), [new TypeError('no net')])).rejects.toThrow('no net')
  })
  it('a look-up that makes no sense is explained, not fatal', async () => {
    const wrong: [string, unknown, RegExp][] = [
      ['open_door', {}, /^There is no tool open_door/], ['find', {}, /^Not in the agreed form: text/], ['find', { text: 7 }, /^Not in the agreed form/], ['bookings', {}, /^Give list, or from and to/], ['bookings', { from: 'x', to: 'y' }, /x is not a date/],
      ['booking', { booking: '#1' }, /^There is no booking #1/], ['free_rooms', { from: '2026-12-26', to: '2026-12-25' }, /^to has to be after from/], ['free_rooms', { from: '2026-12-01', to: '2026-12-25' }, /^These nights are over/], ['free_rooms', { from: '2026-12-26', to: '2029-12-25' }, /^Ask for at most 120 nights/],
      ['rooms', { rooms: ['999'] }, /^There is no room 999/], ['nights', { from: '2028-12-26', to: '2029-01-25' }, /^Rooms are sold up to/], ['messages', { conversation: 'nope' }, /^There is no conversation/], ['propose', {}, /^Not in the agreed form: steps/], ['propose', { steps: [] }, /^Not in the agreed form/], ['ask', { question: 'Which?', answers: [] }, /^Not in the agreed form/],
    ]
    for (const [name, input, why] of wrong) {
      const { asked } = await talkWith(deskOf(h), [[call(name, input)], [text('Sorry.')]])
      const [a] = answersIn(asked[1]!)
      expect(a!.bad, name).toBe(true)
      expect(a!.text, name).toMatch(why)
    }
  })
  it('has to come to an end', async () => {
    const { asked, reply } = await talkWith(deskOf(h), [...Array.from({ length: 7 }, () => [call('cleaning', {})]), [text('That is all I can see.')]])
    expect(asked.map(a => a.tool_choice?.type)).toEqual([...Array(7).fill(undefined), 'none'])
    expect(reply.say).toBe('That is all I can see.')
    expect(reply.looked).toEqual(['The cleaning lists'])
  })
  it('a second model that takes over is heard, and the first one no longer counts', async () => {
    const { asked, reply } = await talkWith(deskOf(h), [[thinking('first'), text('Let me see. '), call('find', { text: 'Mei' }, 'old'), fallback(), thinking('second'), call('find', { text: 'Elena' }, 'new')], [text('Here she is.')]])
    const [, said, back] = asked[1]!.messages
    expect((said!.content as { type: string }[]).map(c => c.type)).toEqual(['text', 'fallback', 'thinking', 'tool_use'])
    expect(back!.content).toMatchObject([{ tool_use_id: 'new' }])
    expect(back!.content).toHaveLength(1)
    expect(reply.say).toBe('Here she is.')
  })
})

describe('what Claude gets to see', () => {
  const answers = async (role: 'manager' | 'cleaner', state = h) => {
    const l = Look.at(state, NOW)
    const desk = deskOf(role === 'cleaner' ? HotelState.from(dataFor('cleaner', state.data()), 1) : state, role === 'cleaner' ? AMIRA : LENA)
    const calls: [string, unknown][] = [['rooms', {}], ['rooms', { rooms: l.rooms.slice(0, 40).map(r => r.number) }], ['cleaning', {}], ['record', {}]]
    if (role === 'manager') calls.push(...l.h.all('bookings').map((b): [string, unknown] => ['booking', { booking: `#${b.ref}` }]), ...l.h.all('threads').map((t): [string, unknown] => ['messages', { conversation: t.id }]), ['messages', {}], ...['arriving', 'leaving', 'staying', 'waiting', 'no_room', 'missed', 'owing'].map((list): [string, unknown] => ['bookings', { list }]), ['bookings', { from: '2026-12-01', to: '2027-01-30' }], ['find', { text: 'example.com' }], ['find', { text: '555' }], ['report', { from: '2026-12-01', to: '2026-12-24' }], ['nights', { from: '2026-12-24', to: '2027-01-24' }], ['free_rooms', { from: '2026-12-24', to: '2026-12-29', people: 3 }])
    const out: string[] = []
    for (const [name, input] of calls) {
      const t = toolsFor(role).find(t => t.name === name)!
      const a = t.args.parse(input)
      t.about(a, desk.look)
      out.push((await t.run(a, desk)) as string)
    }
    return out.join('\n')
  }
  it('never holds an email address or a phone number, also when they stand in a note', async () => {
    const said = must(doOne(h, 'note', { booking: elena.id, text: 'Call her at +1 (555) 010-0199 or write to elena.ruiz+trip@example.com!' })).state
    // The program refuses card numbers in notes. A guest can still write one.
    const talk = said.all('threads').find(t => t.guestId === elena.guestId)!
    const state = said.with([{ t: 'messages', id: 'new', was: null, now: { id: 'new', threadId: talk.id, from: 'guest', text: 'Card 4111 1111 1111 1111, 12/27', at: NOW, by: '' } }])
    const seen = await answers('manager', state)
    expect(seen.length).toBeGreaterThan(100_000)
    for (const g of state.all('guests')) {
      if (g.email) expect(seen.includes(g.email), g.email).toBe(false)
      if (g.phone) expect(seen.includes(g.phone), g.phone).toBe(false)
    }
    expect(seen).not.toMatch(/@\w|4111 1111|010-0199|undefined|NaN|\[object/)
    expect(seen).toContain('Call her at (a long number) or write to (an email address)!')
    expect(seen).toContain('Card (a long number), 12/27')
  })
  it('holds no guest and no price when housekeeping asks', async () => {
    const seen = await answers('cleaner')
    for (const b of h.all('bookings')) if (b.status === 'in' || b.from <= l.today) expect(seen.includes(l.name(b)), l.name(b)).toBe(false)
    expect(seen).not.toMatch(/\$|undefined|NaN/)
  })
  it('keeps dates, amounts and room numbers as they are', () => {
    for (const t of ['24.12.2026', '24.12.2026 - 27.12.2026', '2026-12-24 to 2026-12-27', '$1,234,567.00', 'Rooms 101, 102, 103 and 104', '2 people, 3 nights, 450.00', '#1042', '7:30 pm', 'She said "yes" @ noon']) expect(masked(t)).toBe(t)
    for (const [t, x] of [['0171 2345678', '(a long number)'], ['+44 20 7946 0958 please', '(a long number) please'], ['(555) 010-0199', '(a long number)'], ['a.b@c.de, x@y.co.uk', '(an email address), (an email address)'], ['DE89 3704 0044 0532 0130 00', 'DE(a long number)']]) expect(masked(t!)).toBe(x)
  })
  it('gives no time for a room that nobody gets to before cleaning ends', async () => {
    const l = Look.at(h, NOW)
    const state = h.with([{ t: 'hotel', id: l.hotel.id, was: l.hotel, now: { ...l.hotel, cleanUntil: l.time + 60 } }])
    const seen = (await toolsFor('cleaner').find(t => t.name === 'cleaning')!.run({}, deskOf(state, AMIRA))) as string
    expect(seen).toContain(`, not before cleaning ends at ${sayTime(l.time + 60)}`)
    for (let m = l.time + 61; m < 1440; m++) expect(seen).not.toContain(` to ${sayTime(m)}`)
  })
  it('has a name in the open for everything that is looked at', () => {
    for (const t of TOOLS) expect(t.help.length, t.name).toBeGreaterThan(40)
    expect(new Set(TOOLS.map(t => t.name)).size).toBe(TOOLS.length)
  })
})

describe('what an answer names', () => {
  it('can be opened', () => {
    const rooms = (say: string) => (mentioned(l, say).show?.rooms ?? []).map(id => l.room(id)!.number)
    expect(rooms('Room 207 is free.')).toEqual(['207'])
    expect(rooms('Rooms 207, 110 and 204 are free, but not room 999.')).toEqual(['207', '110', '204'])
    expect(rooms('They could have room 110 or 207. In 118 nothing changes.')).toEqual(['110', '207'])
    expect(rooms('There is 1 room for 98 dollars.')).toEqual([])
    expect(rooms('The room is free for 2 nights')).toEqual([])
    expect(mentioned(l, 'Nobody.')).toEqual({ context: {} })
    expect(mentioned(l, `${e} and ${p} and #99999999`).rows?.map(r => r.booking).sort()).toEqual([elena.id, priya.id].sort())
    expect(mentioned(l, `${e} and ${p}`).context).toEqual({})
    expect(mentioned(l, `${e}`).context).toEqual({ booking: elena.id })
  })
})
