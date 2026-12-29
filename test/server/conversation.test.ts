// Talking to Guest AI, with a reader that knows a few sentences and a Claude that says what the test wants. The hotel, the server and the store are the real ones.
import { describe, expect, it } from 'vitest'
import { planMany, zMany } from '@/ai/claude/many'
import type { Context, Reply } from '@/ai/types'
import { iso } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { Asked, Heard, Progress } from '@/hotel/ask'
import { completed, Conversation, outcome, pick, yesOrNo, type Parts, type Read } from '@/hotel/conversation'
import { openDemo } from '@/server/demo'
import { readHotel } from '@/server/hotel'
import { differ } from '../core/kit'
import { anyStep, dice } from '../core/play'
import { browserFor, demoFor, longAgo, pause, Radio, until } from './browsers'
import { ownDatabase, whoHas } from './database'

ownDatabase()

const named = (l: Look, name: string) => l.h.all('bookings').find(b => l.name(b).toLowerCase().includes(name.toLowerCase()) && b.status !== 'cancelled')
const room = (l: Look, n: string) => l.roomNumbered(n)!.id
/** Knows a few sentences, like the real one. */
const seen: { text: string; context: Context }[] = []
const read: Read = (text, { look: l, context, entries }) => {
  seen.push({ text, context })
  const t = text.toLowerCase().replace(/[?!.]+$/, '')
  let m: RegExpExecArray | null
  const steps = (...all: Step[]): Reply => ({ say: '', steps: all })
  if ((m = /^(\w+) is clean$/.exec(t))) return steps(step('clean', { room: room(l, m[1]!), to: 'clean' }))
  if ((m = /^move her to (\w+)$/.exec(t))) return context.booking ? steps(step('moveGuest', { booking: context.booking, room: room(l, m[1]!) })) : { say: 'Who?', lost: true }
  if ((m = /^move (\w+) to (\w+)$/.exec(t)) && named(l, m[1]!)) return steps(step('moveGuest', { booking: named(l, m[1]!)!.id, room: room(l, m[2]!) }))
  if ((m = /^cancel (\w+)$/.exec(t)) && named(l, m[1]!)) return { say: '', steps: [step('cancel', { booking: named(l, m[1]!)!.id })], context: { booking: named(l, m[1]!)!.id } }
  if ((m = /^charge (\w+) (\d+)$/.exec(t))) return steps(step('charge', { booking: named(l, m[1]!)!.id, text: 'Minibar', cents: Number(m[2]) * 100 }))
  if ((m = /^close (\w+)$/.exec(t))) return { say: 'Until when? A closed room needs an end date.', choose: ['tomorrow', 'monday', 'in a week'].map(d => ({ text: d[0]!.toUpperCase() + d.slice(1), ask: `close ${m![1]!} until ${d}` })) }
  if ((m = /^close (\w+) until (tomorrow|monday|friday|in a week)$/.exec(t))) return steps(step('block', { room: room(l, m[1]!), from: l.today, to: l.today + { tomorrow: 1, monday: 2, friday: 3, 'in a week': 7 }[m[2] as 'monday'], why: 'Closed' }))
  if ((m = /^who is (\w+)$/.exec(t)) && named(l, m[1]!)) return { say: `${l.name(named(l, m[1]!)!)} is a guest.`, context: { booking: named(l, m[1]!)!.id }, rows: [{ text: 'A row', sub: 'and more', booking: named(l, m[1]!)!.id }] }
  if (t === 'which freya') return { say: 'Which guest do you mean?', choose: [{ text: 'Freya Park', sub: '208, until Sun 27 Dec', ask: 'who is park' }, { text: 'Freya Brandt', sub: '121, until Fri 25 Dec', ask: 'who is brandt' }] }
  const last = entries.find(e => e.undo === 'yes')
  if (t === 'undo' || t === 'oops') return last ? { say: 'Should I take this back?', undo: last.id, ...(t === 'oops' && { unsure: true }) } : { say: 'There is nothing to take back.' }
  if (t === 'yes') return { say: 'There is nothing waiting for a yes.' }
  if (t === 'nothing new') return { say: 'It is already like that.', steps: [] }
  return { say: `I did not understand "${text}".`, lost: true, examples: ['118 is clean'] }
}
type Claude = (q: Asked, on: (now: Progress) => void, signal: AbortSignal) => Promise<Heard>
async function sit(claude?: Claude, { silent = false, role = 'manager' as 'manager' | 'cleaner', token = '' } = {}) {
  token ||= await demoFor(role)
  const { hotelId } = (await whoHas(token))!
  const radio = new Radio(hotelId, dice(1), 0)
  if (silent) radio.send = () => Promise.resolve()
  const b = await browserFor(token, radio, dice(1))
  if (claude) Object.assign(b.store, { claude: true })
  const c = new Conversation({ store: b.store, read, ...(claude && { claude: claude as Parts['claude'] }) })
  const off = c.open()
  const last = () => c.state.getState().list.at(-1)!
  const settled = () => until('it is saved', () => last().state !== 'done' || last().saved)
  return { c, store: b.store, hotelId, token, radio, last, settled, saved: async () => (await readHotel(hotelId))!, close: () => (off(), b.close()) }
}
const dirty = (l: Look) => l.rooms.find(r => r.clean === 'dirty' && l.stateOf(r) !== 'closed')!

describe('short answers', () => {
  it('are a yes or a no only when nothing else is said', () => {
    for (const t of ['yes', 'Yes!', 'yes please', 'Yes, please do it.', 'ok', 'OK, go ahead', 'do it', 'yep do that', 'sure', 'yes yes', 'send it', 'Yes, thanks', 'all right', "that's right"]) expect(yesOrNo(t), t).toBe('yes')
    for (const t of ['no', 'No.', 'nope', 'no thanks', 'not now', "don't", 'Don’t do it', 'do not', 'wait', 'Stop!', 'never mind', 'leave it', 'no, leave it', 'hold on', 'cancel']) expect(yesOrNo(t), t).toBe('no')
    for (const t of ['', ' ', '!', 'yes but to 210', 'no, 210', 'yes move elena', 'not yes', 'maybe', 'yesterday', 'okay who is here', 'no show', 'stop cleaning 118', 'thanks', 'nobody', 'go to the calendar', 'is it ok', 'cancel callum']) expect(yesOrNo(t), t).toBe(null)
    const cancel = [step('cancel', { booking: 'x' })]
    for (const t of ['cancel', 'Cancel it', 'cancel that']) expect(yesOrNo(t, cancel), t).toBe('unclear')
  })
  it('choose one of what is offered', () => {
    const who = [{ text: 'Freya Park', sub: '208, until Sun 27 Dec', ask: 'a' }, { text: 'Freya Brandt', sub: '121, until Fri 25 Dec', ask: 'b' }]
    for (const [t, ask] of [['park', 'a'], ['Freya Brandt', 'b'], ['the one in 121', 'b'], ['208', 'a'], ['1', 'a'], ['the second one', 'b'], ['last', 'b'], ['bran', 'b'], ['until sunday', undefined], ['freya', undefined], ['3', undefined], ['the one', undefined], ['', undefined], ['somebody else', undefined]] as const) expect(pick(who, t)?.ask, t).toBe(ask)
    expect(pick([{ text: '1', ask: 'x' }, { text: '2', ask: 'y' }, { text: '10', ask: 'z' }], '2')?.ask).toBe('y')
    expect(pick([{ text: '10', ask: 'x' }, { text: '1', ask: 'y' }], '1')?.ask).toBe('y')
  })
  it('complete the sentence before them', () => {
    const until = ['tomorrow', 'monday', 'in a week'].map(d => ({ text: d, ask: `close 109 until ${d}` }))
    expect(completed('close 109', until, 'friday')).toEqual(['close 109 until friday', 'close 109 friday'])
    expect(completed('move freya to 207', [{ text: '', ask: 'move booking 1042 to 207' }, { text: '', ask: 'move booking 1043 to 207' }], 'park')).toEqual(['move booking park to 207', 'move freya to 207 park'])
    expect(completed('close 109?', [], 'until friday')).toEqual(['close 109 until friday'])
  })
})

describe('a sentence', () => {
  it('that is allowed is done at once, and can be taken back', async () => {
    const { c, store, last, settled, saved, close } = await sit()
    const r = dirty(store.look)
    c.ask(`  ${r.number} is clean `)
    // Without waiting for anybody.
    expect(last()).toMatchObject({ state: 'done', saved: false, did: [expect.stringContaining(r.number)] })
    expect(store.look.room(r.id)!.clean).toBe('clean')
    const did = last().did
    await settled()
    expect(last()).toMatchObject({ state: 'done', saved: true, did, error: '' })
    const [e] = store.state.getState().entries
    expect(e).toMatchObject({ id: last().entries[0], via: 'ai', asked: `${r.number} is clean`, undo: 'yes', lines: did })
    c.ask('undo')
    expect(store.look.room(r.id)!.clean).toBe('dirty')
    const back = last().did
    expect(back).toEqual([`Undone: ${did[0]}`])
    await settled()
    expect(last()).toMatchObject({ state: 'done', saved: true, did: back })
    expect(differ(store.look.h, await saved())).toEqual([])
    // With a question first.
    c.ask(`${r.number} is clean`)
    await settled()
    c.ask('oops')
    expect(last()).toMatchObject({ state: 'plan', plan: { button: 'Take it back', says: [] } })
    // Somebody else takes it back in the meantime.
    expect((await store.undo(store.state.getState().entries[0]!.id)).ok).toBe(true)
    expect(last().plan!.error).toBe('That was already taken back.')
    c.ask('yes')
    expect(last().state).toBe('plan')
    c.ask('no')
    expect(last().state).toBe('no')
    close()
  })
  it('that needs a yes waits for it, and is recorded with its words', async () => {
    const { c, store, last, settled, saved, close } = await sit()
    const b = named(store.look, 'callum')!
    c.ask('Cancel Callum')
    expect(last()).toMatchObject({ state: 'plan', plan: { button: 'Cancel the booking', changed: false, error: '' } })
    expect(last().plan!.says).toHaveLength(1)
    expect(c.waiting?.id).toBe(last().id)
    await pause(60)
    expect((await saved()).version).toBe(1)
    // "Cancel" alone could mean both here.
    c.ask('cancel it')
    expect(last()).toMatchObject({ state: 'plan', reply: { say: 'Say "yes" to do it, or "no" to leave it as it is.' } })
    c.ask('Yes, do it!')
    expect(c.state.getState().list).toHaveLength(1)
    expect(store.look.booking(b.id)!.status).toBe('cancelled')
    await settled()
    expect(last()).toMatchObject({ state: 'done', saved: true })
    expect(store.state.getState().entries[0]).toMatchObject({ via: 'ai', asked: 'Cancel Callum' })
    expect(c.waiting).toBeUndefined()
    close()
  })
  it('that is answered with no changes nothing', async () => {
    const { c, store, last, saved, close } = await sit()
    c.ask('cancel callum')
    c.ask('no thanks')
    expect(last().state).toBe('no')
    expect(c.waiting).toBeUndefined()
    c.yes(last().id)
    await pause(40)
    expect((await saved()).version).toBe(1)
    expect(store.look.booking(named(store.look, 'callum')!.id)!.status).toBe('booked')
    // The same once more.
    c.again(last().id)
    expect(last()).toMatchObject({ state: 'plan', asked: 'cancel callum' })
    close()
  })
  it('can be agreed to only when it is on the screen', async () => {
    const { c, last, close } = await sit()
    c.ask('cancel callum')
    const { id } = last()
    c.ask('who is elena')
    expect(last()).toMatchObject({ state: 'answer', reply: { say: 'Elena Ruiz is a guest.' } })
    expect(c.waiting?.id).toBe(id)
    c.ask('yes')
    // It comes back to the screen first.
    expect(c.state.getState()).toMatchObject({ open: id })
    expect(c.waiting?.id).toBe(id)
    c.ask('yes')
    expect(c.get(id)!.state).toBe('done')
    close()
  })
  it('that asks for a second thing replaces the first question', async () => {
    const { c, last, close } = await sit()
    c.ask('cancel callum')
    const first = last().id
    c.ask('cancel nadia')
    expect(c.get(first)!.state).toBe('no')
    expect(c.waiting?.id).toBe(last().id)
    expect(last().plan!.says.join()).toMatch(/Nadia/)
    close()
  })
  it('that is impossible says why', async () => {
    const { c, store, last, close } = await sit()
    const l = store.look
    const [a, b] = l.staying()
    c.ask(`move ${l.name(a!).split(' ')[0]!.toLowerCase()} to ${l.roomOf(b!)!.number}`)
    expect(last().state).toBe('failed')
    expect(last().error).toMatch(/\.$/)
    c.ask('nothing new')
    expect(last()).toMatchObject({ state: 'answer', reply: { say: 'It is already like that.' } })
    c.ask('')
    c.ask('   ')
    expect(c.state.getState().list).toHaveLength(2)
    close()
  })
  it('knows who "her" is', async () => {
    const { c, store, last, close } = await sit()
    c.ask('who is elena')
    const free = store.look.freeRooms(store.look.booking(named(store.look, 'elena')!.id)!.typeId, store.look.today, store.look.today + 2)[0]!
    c.ask(`move her to ${free.number}`)
    expect(last().plan?.says.join() ?? last().did.join()).toMatch(/Elena Ruiz/)
    c.see({ booking: named(store.look, 'priya')!.id, room: undefined })
    c.ask('something')
    expect(seen.at(-1)!.context.booking).toBe(named(store.look, 'priya')!.id)
    close()
  })
})

describe('what waits for a yes', () => {
  it('follows the hotel, and nobody agrees to what they have not read', async () => {
    const token = await openDemo()
    const one = await sit(undefined, { token })
    const l = one.store.look
    const elena = named(l, 'elena')!
    const free = l.freeRooms(elena.typeId, l.today, elena.to)[0]!
    one.c.ask(`move her to ${free.number}`)
    one.c.see({ booking: elena.id })
    // A rule makes moving ask first.
    expect((await one.store.do([step('setRule', { job: 'moveGuest', rule: 'ask' })])).ok).toBe(true)
    one.c.ask(`move her to ${free.number}`)
    const { id, plan } = one.last()
    expect(one.last().state).toBe('plan')
    // Somebody closes the room.
    expect((await one.store.do([step('block', { room: free.id, from: l.today, to: elena.to, why: 'Paint' })])).ok).toBe(true)
    expect(one.c.get(id)!.plan!.error).toMatch(/\.$/)
    one.c.yes(id)
    expect(one.c.get(id)!.state).toBe('plan')
    // And opens it again: the same as before.
    expect((await one.store.undo(one.store.state.getState().entries[0]!.id)).ok).toBe(true)
    expect(one.c.get(id)!.plan).toEqual(plan)
    one.c.yes(id)
    expect(one.c.get(id)!.state).toBe('done')
    await until('saved', () => one.c.get(id)!.saved)
    expect(one.store.look.roomOf(one.store.look.booking(elena.id)!)!.id).toBe(free.id)
    one.close()
  })
  it('is shown again when somebody else was faster and this browser did not know', async () => {
    const token = await openDemo()
    const deaf = await sit(undefined, { token, silent: true })
    const other = await sit(undefined, { token, silent: true })
    const l = deaf.store.look
    const b = named(l, 'callum')!
    deaf.c.ask('charge callum 12')
    const { id } = deaf.last()
    // The rules differ from hotel to hotel. Here it has to be a plan.
    if (deaf.c.get(id)!.state !== 'plan') throw new Error('Charging should ask')
    const before = deaf.c.get(id)!.plan!.says
    const guest = l.guest(b)
    expect((await other.store.do([step('editGuest', { guest: guest.id, name: 'Callum Read' })])).ok).toBe(true)
    deaf.c.yes(id)
    await until('the new sentence', () => deaf.c.get(id)!.state === 'plan' && deaf.c.get(id)!.plan!.changed)
    const after = deaf.c.get(id)!.plan!.says
    expect(after).not.toEqual(before)
    expect(after.join()).toMatch(/Callum Read/)
    await until('the news', () => deaf.store.look.name(deaf.store.look.booking(b.id)!) === 'Callum Read')
    expect(deaf.c.get(id)!.plan!.says).toEqual(after)
    deaf.c.yes(id)
    await until('saved', () => deaf.c.get(id)!.saved)
    expect(deaf.store.look.h.by('lines', 'booking', b.id).at(-1)).toMatchObject({ text: 'Minibar', cents: 1200 })
    deaf.close()
    other.close()
  })
})

describe('a question back', () => {
  it('is completed by what is pressed, or said', async () => {
    const { c, store, last, close } = await sit()
    const [x, y, z] = store.look.rooms.filter(r => !store.look.conflict(r.id, store.look.today, store.look.today + 3)).map(r => r.number)
    expect(z).toBeDefined()
    c.ask(`close ${x}`)
    expect(last().reply!.choose).toHaveLength(3)
    c.choose(last().id, last().reply!.choose![1]!)
    expect(c.state.getState().list).toHaveLength(1)
    expect(last()).toMatchObject({ asked: `close ${x} until monday` })
    expect(['done', 'plan']).toContain(last().state)
    c.ask(`close ${y}`)
    c.ask('Friday')
    expect(c.state.getState().list).toHaveLength(2)
    expect(last().asked).toBe(`close ${y} until Friday`)
    c.ask(`close ${z}`)
    c.ask('tomorrow')
    expect(last().asked).toBe(`close ${z} until tomorrow`)
    c.ask('which freya')
    c.ask('the second one')
    expect(last()).toMatchObject({ asked: 'who is brandt', state: 'answer', reply: { say: expect.stringContaining('Brandt') } })
    c.ask('which freya')
    c.ask('no')
    expect(last()).toMatchObject({ asked: 'which freya', state: 'no' })
    close()
  })
  it('does not swallow a new order', async () => {
    const { c, store, last, close } = await sit()
    const r = dirty(store.look)
    c.ask('close 226')
    c.ask(`${r.number} is clean`)
    expect(c.state.getState().list.map(x => x.asked)).toEqual(['close 226', `${r.number} is clean`])
    expect(last().state).toBe('done')
    c.ask('close 226')
    c.ask('who is elena')
    expect(last()).toMatchObject({ asked: 'who is elena', state: 'answer' })
    close()
  })
})

describe('Claude', () => {
  /** Answers when the test says so. */
  function claude() {
    const calls: { q: Asked; on: (now: Progress) => void; end: (h: Heard) => void; stopped: boolean }[] = []
    const ask: Claude = (q, on, signal) =>
      new Promise((yes, no) => {
        const call = { q, on, end: yes, stopped: false }
        calls.push(call)
        signal.addEventListener('abort', () => {
          call.stopped = true
          no(signal.reason as Error)
        })
      })
    return { ask, calls }
  }
  it('hears what somebody chooses from its own question, and empties the whole hotel after one yes', async () => {
    const asked: Asked[] = []
    const { c, store, last, settled, saved, close } = await sit(async q => {
      asked.push(q)
      if (asked.length === 1) return { reply: { say: 'What should happen?', choose: [{ text: 'Cancel Priya', ask: 'cancel priya', claude: true }, { text: 'Everybody', ask: 'who is priya', claude: true }] } }
      const l = store.look
      const week = { from: iso(l.today), to: iso(l.today + 7) }
      const part = (job: string, who: object, args: object) => ({ job, ...who, args: args as Record<string, unknown> })
      return { reply: planMany(l, { id: store.me.id, name: store.me.name, role: 'manager' }, zMany.parse({ parts: [
        part('checkOut', { bookings: 'in_house' }, { unused: 'off', owes: 'Power cut' }), part('cancel', { bookings: 'missed' }, { fee: '0' }), part('cancel', { bookings: 'arriving', ...week }, { fee: '0' }), part('block', { rooms: ['all'] }, { ...week, why: 'Power cut' }),
      ], anyway: true }), Date.now() + 15_000) }
    })
    c.ask('empty the hotel')
    await until('Claude has asked', () => last().state === 'answer' && !!last().reply?.choose)
    // The reader here knows this sentence. It is for Claude all the same, also when somebody types the answer.
    c.ask('everybody')
    await until('there is a plan', () => last().state === 'plan')
    expect(asked.map(q => q.text)).toEqual(['empty the hotel', 'who is priya'])
    expect(last().plan!.error).toBe('')
    const n = last().plan!.steps.length
    expect(n).toBeGreaterThan(80)
    c.yes(last().id)
    await settled()
    const l = Look.at(await saved(), store.now())
    expect(l.h.by('bookings', 'status', 'in')).toHaveLength(0)
    expect(l.rooms.every(r => l.closedOn(r.id))).toBe(true)
    // One thing in the record, and it can be taken back as a whole.
    c.ask('undo')
    await until('it is taken back', () => last().state === 'failed' || (last().state === 'done' && last().saved))
    expect(last().error).toBe('')
    expect(Look.at(await saved(), store.now()).h.by('bookings', 'status', 'in').length).toBeGreaterThan(20)
    close()
  })
  it('hears only what the reader did not understand, and only proposes', async () => {
    const { ask, calls } = claude()
    const { c, store, last, settled, close } = await sit(ask)
    const r = dirty(store.look)
    c.ask(`${r.number} is clean`)
    expect(calls).toHaveLength(0)
    await settled()
    const b = named(store.look, 'elena')!
    c.see({ screen: 'today', booking: b.id })
    c.ask('make elena happy')
    expect(last()).toMatchObject({ state: 'thinking' })
    expect(calls[0]!.q).toMatchObject({ text: 'make elena happy', context: { screen: 'today', booking: b.id }, before: [{ asked: `${r.number} is clean`, said: `Done:\n${c.state.getState().list[0]!.did[0]}` }] })
    calls[0]!.on({ doing: 'Looking at Elena Ruiz', text: '' })
    expect(last().progress).toMatchObject({ doing: 'Looking at Elena Ruiz', text: '' })
    calls[0]!.end({ reply: { say: 'She likes tea.', steps: [step('note', { booking: b.id, text: 'Likes tea' })], unsure: true } })
    await until('the plan', () => last().state === 'plan')
    expect(last()).toMatchObject({ reply: { say: 'She likes tea.' }, progress: null, plan: { button: 'Add the note' } })
    c.yes()
    await settled()
    expect(store.look.h.by('notes', 'booking', b.id).at(-1)).toMatchObject({ text: 'Likes tea' })
    close()
  })
  it('works through a line, while plain sentences go on', async () => {
    const { ask, calls } = claude()
    const { c, store, last, settled, close } = await sit(ask)
    const r = dirty(store.look)
    c.ask('why is it quiet')
    c.ask('and next week')
    const [one, two] = c.state.getState().list
    expect([one!.state, two!.state]).toEqual(['thinking', 'line'])
    expect(calls).toHaveLength(1)
    c.ask(`${r.number} is clean`)
    expect(last().state).toBe('done')
    calls[0]!.end({ reply: { say: 'It is winter.' } })
    await until('the second one', () => calls.length === 2)
    // Something else is on the screen, so this waits as "answer ready".
    expect(c.get(one!.id)).toMatchObject({ state: 'answer', seen: false, reply: { say: 'It is winter.' } })
    expect(calls[1]!.q.before).toEqual([{ asked: 'why is it quiet', said: 'It is winter.' }])
    expect(c.get(two!.id)!.state).toBe('thinking')
    c.show(two!.id)
    calls[1]!.end({ reply: { say: 'Also.' } })
    await until('the answer', () => c.get(two!.id)!.state === 'answer')
    expect(c.get(two!.id)!.seen).toBe(true)
    c.show(one!.id)
    expect(c.get(one!.id)!.seen).toBe(true)
    await settled()
    close()
  })
  it('can be stopped at any time', async () => {
    const { ask, calls } = claude()
    const { c, last, close, saved } = await sit(ask)
    c.ask('first')
    c.ask('second')
    c.ask('third')
    const [a, b, d] = c.state.getState().list.map(x => x.id) as [number, number, number]
    c.stop(b)
    expect(c.get(b)!.state).toBe('stopped')
    c.stop(a)
    expect(c.get(a)!.state).toBe('stopped')
    await until('the third one', () => c.get(d)!.state === 'thinking')
    expect(calls.map(x => x.q.text)).toEqual(['first', 'third'])
    expect(calls[0]!.stopped).toBe(true)
    // Too late: nobody waits for it any more.
    calls[0]!.end({ reply: { say: 'x' } })
    await pause(5)
    expect(c.get(a)!.state).toBe('stopped')
    c.again(b)
    expect(c.get(b)!.state).toBe('line')
    close()
    expect(calls[1]!.stopped).toBe(true)
    await pause(5)
    expect(last().state).toBe('stopped')
    expect((await saved()).version).toBe(1)
  })
  it('that fails leaves what the reader could say', async () => {
    const { ask, calls } = claude()
    const { c, last, close } = await sit(ask)
    c.ask('blah')
    calls[0]!.end({ error: 'I cannot be reached right now. Nothing was changed.' })
    await until('the error', () => last().state === 'failed')
    expect(last()).toMatchObject({ error: 'I cannot be reached right now. Nothing was changed.', reply: { say: 'I did not understand "blah".', examples: ['118 is clean'] } })
    c.again(last().id)
    expect(last().state).toBe('thinking')
    calls[1]!.end({ reply: { say: 'Now it works.' } })
    await until('the answer', () => last().state === 'answer')
    expect(c.state.getState().list).toHaveLength(1)
    close()
  })
  it('may name a booking that this browser has never seen', async () => {
    const token = await openDemo()
    const me = (await whoHas(token))!
    const h = (await readHotel(me.hotelId))!
    // It is paid, or it would never be forgotten.
    const old = h.all('bookings').find(b => b.status === 'out' && !Look.at(h, Date.now()).bill(b).due && h.by('bookings', 'guest', b.guestId).length === 1)!
    await longAgo(me.hotelId, old.id)
    const { ask, calls } = claude()
    const { c, store, last, settled, close } = await sit(ask, { token })
    expect(store.look.booking(old.id)).toBe(null)
    c.ask('write down that she was nice')
    calls[0]!.end({ reply: { say: '', steps: [step('note', { booking: old.id, text: 'Was nice' })], unsure: true, show: { booking: old.id } } })
    await until('the plan', () => last().state === 'plan')
    expect(last().plan!.says.join()).toContain(h.get('guests', old.guestId)!.name)
    c.ask('yes')
    await settled()
    expect(last()).toMatchObject({ state: 'done', saved: true })
    // Something that never existed is a plain no.
    c.ask('and the other one')
    calls[1]!.end({ reply: { say: '', steps: [step('note', { booking: 'nothing', text: 'x' })], unsure: true } })
    await until('the no', () => last().state === 'failed')
    expect(last().error).toMatch(/\.$/)
    close()
  })
})

describe('the lines above the box', () => {
  it('say what Enter would do', async () => {
    const { c, store, close } = await sit()
    const l = store.look
    const r = dirty(l)
    expect(c.hints('')).toEqual([])
    expect(c.hints(`${r.number} is clean`)[0]).toMatchObject({ kind: 'now', text: expect.stringContaining(r.number) })
    expect(c.hints('cancel callum')[0]).toMatchObject({ kind: 'asks', text: expect.stringContaining('Callum Reid') })
    const elena = c.hints('elena')
    expect(elena[0]).toMatchObject({ kind: 'open', text: 'Elena Ruiz', show: { booking: named(l, 'elena')!.id } })
    expect(elena.at(-1)).toMatchObject({ kind: 'ask', sub: 'elena' })
    expect(c.hints('118')[0]).toMatchObject({ kind: 'open', text: 'Room 118', show: { rooms: [room(l, '118')] } })
    expect(c.hints('who is priya')).toMatchObject([{ key: 'say', kind: 'answer', text: 'Priya Nair is a guest.', sub: '' }])
    expect(c.hints('zorp')).toEqual([{ key: 'ask', kind: 'ask', text: 'Ask Guest AI', sub: 'zorp' }])
    expect(c.hints('a').length).toBeLessThanOrEqual(5)
    c.ask('cancel callum')
    expect(c.hints('yes')).toEqual([{ key: 'yes', kind: 'now', text: 'Cancel the booking', sub: '' }])
    expect(c.hints('no')).toEqual([{ key: 'no', kind: 'answer', text: 'Leave it as it is', sub: '' }])
    // Nothing of this changed anything.
    expect(c.state.getState().list).toHaveLength(1)
    close()
  })
})

describe('many sentences', () => {
  it('never answer a question that is not on the screen, and never leave the browser and the server apart', async () => {
    const d = dice(77)
    const { ask, calls } = (() => {
      const calls: string[] = []
      const ask: Claude = async (q, on) => {
        calls.push(q.text)
        on({ doing: 'Thinking', text: '' })
        await pause(d.int(0, 4))
        if (d.maybe(0.2)) return { error: 'No.' }
        return { reply: { say: 'x', ...(d.maybe(0.5) && { steps: [anyStep(store.look, d)], unsure: true }) } }
      }
      return { ask, calls }
    })()
    const { c, store, saved, close } = await sit(ask)
    const words = ['118 is clean', 'cancel callum', 'yes', 'no', 'undo', 'oops', 'close 226', 'friday', 'monday', 'who is elena', 'which freya', '2', 'something odd', 'charge priya 5', 'do it', 'move elena to 207', 'close 225 until monday', 'nothing new', 'cancel it']
    const done = new Set<number>()
    c.state.subscribe(({ list }) => list.forEach(x => x.state === 'done' && done.add(x.id)))
    let most = 0
    for (let i = 0; i < 400; i++) {
      const before = c.state.getState()
      c.ask(d.one(words))
      const { list, open } = c.state.getState()
      const behind = before.list.filter(x => x.state === 'plan' && x.id !== before.open).map(x => x.id)
      most = Math.max(most, behind.length)
      for (const id of behind) expect(c.get(id)?.state).toBe('plan')
      if (d.maybe(0.15)) c.stop(d.one(list).id)
      if (d.maybe(0.1)) c.show(d.maybe(0.5) ? null : d.one(list).id)
      if (d.maybe(0.1)) c.again(d.one(list).id)
      if (d.maybe(0.1)) c.yes()
      if (d.maybe(0.2)) await pause(d.int(0, 6))
      expect(open === null || list.some(x => x.id === open)).toBe(true)
      for (const x of list) expect(outcome(x)).toMatch(/\S/)
    }
    await until('everything is done', () => !store.state.getState().waiting && c.state.getState().list.every(x => x.state !== 'thinking' && x.state !== 'line' && (x.state !== 'done' || x.saved)))
    expect(calls.length).toBeGreaterThan(3)
    expect(differ(store.look.h, await saved())).toEqual([])
    expect(done.size).toBeGreaterThan(20)
    expect(most).toBeGreaterThan(1)
    close()
  })
})
