// The chats with Guest AI in the database: the real conversation, the real routes and the real hotel.
import { describe, expect, it } from 'vitest'
import { GET, POST } from '@/app/api/chats/route'
import type { Reply } from '@/ai/types'
import { step } from '@/core/jobs'
import type { Heard } from '@/hotel/ask'
import { Chats, saved, type AskChats, type SavedTurn } from '@/hotel/chats'
import { Conversation, type Parts, type Read } from '@/hotel/conversation'
import { Kept } from '@/hotel/kept'
import { addressIn, Failed } from '@/hotel/store'
import { MOST_CHATS } from '@/server/chats'
import { raw, tx } from '@/server/db'
import { goOn } from '@/server/forget'
import { removeDemo } from '@/server/rows'
import { dice } from '../core/play'
import { browserFor, demoFor, knock, openSession, Radio, until } from './browsers'
import { kept as rowsOf, ownDatabase, whoHas } from './database'

ownDatabase()

const send = (token: string, path: string, body?: unknown) => {
  const url = new URL(addressIn(true, path), 'http://localhost')
  return (body === undefined ? GET : POST)(new Request(url, { method: body === undefined ? 'GET' : 'POST', headers: { cookie: `demo=${token}`, ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) }))
}
const asker = (token: string, net = { down: false, sent: [] as unknown[] }) =>
  Object.assign((async (path, body) => {
    if (net.down) throw new TypeError('no network')
    if (body) net.sent.push(body)
    const r = await send(token, path, body)
    if (!r.ok) throw new Failed(r.status)
    return r.json()
  }) as AskChats, { net })
const read: Read = (text, { look: l }): Reply => {
  const t = text.toLowerCase()
  const named = l.h.all('bookings').find(b => b.status === 'in' && t.includes(l.name(b).toLowerCase()))
  if (t.startsWith('open')) return { say: '', go: true, show: { screen: 'calendar' } }
  if (t.startsWith('who is') && named) return { say: `${l.name(named)} is here.`, rows: [{ text: l.name(named), sub: 'a guest', booking: named.id }], context: { booking: named.id } }
  if (t.startsWith('note')) return { say: '', steps: [step('note', { booking: named!.id, text: 'Late' })] }
  if (t.startsWith('cancel')) return { say: '', unsure: true, steps: [step('cancel', { booking: l.h.all('bookings').find(b => b.status === 'booked')!.id })] }
  if (t.startsWith('hello')) return { say: `You said ${text}` }
  return { say: 'What?', lost: true }
}
/** One page in a browser. tab: what a page before in the same tab has left. */
async function sit(token: string, { tab = new Kept('x'), claude }: { tab?: Kept; claude?: () => Promise<Heard> } = {}) {
  const me = (await whoHas(token))!
  const b = await browserFor(token, new Radio(me.hotelId, dice(1), 0), dice(1))
  if (claude) Object.assign(b.store, { claude: true })
  const ask = asker(token)
  const talk = new Conversation({ store: b.store, read, ...(claude && { claude: claude as Parts['claude'] }) })
  const chats = new Chats({ talk, store: b.store, kept: tab, ask })
  const ends = [talk.open(), chats.open()]
  const list = () => talk.state.getState().list
  return { me, talk, chats, store: b.store, ask, tab, list, now: () => chats.state.getState(), said: () => list().map(x => x.asked), close: () => (ends.forEach(end => end()), b.close()) }
}
const inDb = (hotel: string) => rowsOf('chats', hotel)
const turn = (n: number, more: Partial<SavedTurn> = {}): SavedTurn => ({ id: `turn-${n}`, at: 1000 + n, asked: `hello ${n}`, file: '', state: 'answer', reply: { say: `You said ${n}` }, did: [], error: '', careful: false, ...more })
const body = (more: object = {}) => ({ chat: 'chat-one', known: false, version: 1_000_000, turns: [turn(1)], ...more })

describe('a chat', () => {
  it('is there again for the same person on another computer, and goes on', async () => {
    const token = await demoFor('manager')
    const a = await sit(token)
    const guest = a.store.look.name(a.store.look.h.all('bookings').find(x => x.status === 'in')!)
    a.talk.ask(`who is ${guest}`)
    a.talk.ask('hello there')
    a.talk.ask(`note for ${guest}`)
    await until('the note is saved', () => a.list().at(-1)!.saved)
    await a.chats.flush()
    expect(a.now().list).toBeNull()
    a.close()

    const b = await sit(await openSession(a.me.hotelId, 'manager'))
    await b.chats.load()
    const [chat, ...more] = b.now().list!
    expect(more).toEqual([])
    expect(chat!.title).toBe(`who is ${guest}`)
    expect(b.list()).toEqual([])
    await b.chats.pick(chat!.id)
    expect(b.said()).toEqual([`who is ${guest}`, 'hello there', `note for ${guest}`])
    expect(b.list().map(x => x.state)).toEqual(['answer', 'answer', 'done'])
    expect(b.list()[0]!.reply).toEqual(a.list()[0]!.reply)
    expect(b.list()[2]!.did).toEqual(a.list()[2]!.did)
    // Nothing is sent again only because it was opened.
    await b.chats.flush()
    expect(b.ask.net.sent).toEqual([])
    b.talk.ask('hello again')
    await b.chats.flush()
    expect((await inDb(a.me.hotelId)).map(c => c.turns.map(t => t.asked))).toEqual([[...a.said(), 'hello again']])
    expect(b.list().map(x => x.id)).toEqual([...b.list().map(x => x.id)].sort((x, y) => x - y))
    b.close()
  })

  it('goes on in the same tab after the page was loaded again, also with what is said meanwhile', async () => {
    const a = await sit(await demoFor('manager'))
    a.talk.ask('hello one')
    await a.chats.flush()
    a.close()
    const b = await sit(await openSession(a.me.hotelId, 'manager'), { tab: a.tab })
    b.talk.ask('hello two')
    await until('it is back', () => b.now().coming === null)
    expect(b.said()).toEqual(['hello one', 'hello two'])
    await b.chats.flush()
    expect(await inDb(a.me.hotelId)).toHaveLength(1)
    b.chats.begin()
    expect(b.said()).toEqual([])
    b.talk.ask('hello three')
    await b.chats.flush()
    expect((await inDb(a.me.hotelId)).map(c => c.title).sort()).toEqual(['hello one', 'hello three'])
    b.close()
  })

  it('never brings back something that waits for a yes', async () => {
    const a = await sit(await demoFor('manager'))
    a.talk.ask('cancel it')
    expect(a.list()[0]!.state).toBe('plan')
    await a.chats.flush()
    const b = await sit(await openSession(a.me.hotelId, 'manager'))
    await b.chats.load()
    await b.chats.pick(b.now().list![0]!.id)
    expect(b.list()[0]).toMatchObject({ state: 'failed', plan: null, error: expect.stringContaining('Nothing was changed') as string })
    b.talk.yes()
    expect(b.list()[0]!.state).toBe('failed')
    // Asked once more it is worked out for the hotel as it is now.
    b.talk.again(b.list()[0]!.id)
    expect(b.list()[0]!.state).toBe('plan')
    // And what became of it is saved in the same place.
    a.talk.yes()
    await until('it is saved', () => a.list()[0]!.saved)
    await a.chats.flush()
    expect((await inDb(a.me.hotelId))[0]!.turns.map(t => t.state)).toEqual(['done'])
    a.close()
    b.close()
  })

  it('keeps a question while Claude still thinks, and what was left while it did', async () => {
    let answer: (h: Heard) => void = () => {}
    const a = await sit(await demoFor('manager'), { claude: () => new Promise(done => (answer = done)) })
    a.talk.ask('something hard')
    await a.chats.flush()
    expect((await inDb(a.me.hotelId))[0]!.turns[0]).toMatchObject({ asked: 'something hard', state: 'failed' })
    answer({ reply: { say: 'Easy.' } })
    await until('it has answered', () => a.list()[0]!.state === 'answer')
    a.talk.ask('something harder')
    a.chats.begin()
    await a.chats.flush()
    expect((await inDb(a.me.hotelId))[0]!.turns.map(t => [t.asked, t.state, t.reply?.say])).toEqual([['something hard', 'answer', 'Easy.'], ['something harder', 'stopped', 'What?']])
    a.close()
  })

  it('is not made only by opening pages, and survives a network that is gone for a while', async () => {
    const a = await sit(await demoFor('manager'))
    a.talk.ask('open the calendar')
    await a.chats.flush()
    expect(await inDb(a.me.hotelId)).toEqual([])
    a.ask.net.down = true
    a.talk.ask('hello')
    await a.chats.flush()
    a.chats.begin()
    a.talk.ask('hello new one')
    await a.chats.flush()
    a.ask.net.down = false
    await a.chats.flush()
    expect((await inDb(a.me.hotelId)).map(c => [c.title, c.turns.length])).toEqual(expect.arrayContaining([['hello', 2], ['hello new one', 1]]))
    a.close()
  })

  it('is gone when it was deleted, also for another tab that still has it', async () => {
    const a = await sit(await demoFor('manager'))
    a.talk.ask('hello one')
    await a.chats.flush()
    const b = await sit(await openSession(a.me.hotelId, 'manager'), { tab: a.tab })
    await until('it is back', () => b.said().length === 1)
    await a.chats.load()
    await a.chats.remove(a.now().list![0]!.id)
    expect(a.now().list).toEqual([])
    expect(a.said()).toEqual([])
    expect(await inDb(a.me.hotelId)).toEqual([])
    b.talk.ask('hello two')
    await b.chats.flush()
    expect(await inDb(a.me.hotelId)).toEqual([])
    b.talk.ask('hello three')
    await b.chats.flush()
    expect((await inDb(a.me.hotelId)).map(c => c.turns.map(t => t.asked))).toEqual([['hello three']])
    a.close()
    b.close()
  })
})

describe('the server', () => {
  it('shows nobody the chats of somebody else', async () => {
    const lena = await demoFor('manager')
    const { hotelId } = (await whoHas(lena))!
    expect((await send(lena, '/api/chats', body())).status).toBe(200)
    for (const other of [await openSession(hotelId, 'desk'), await openSession(hotelId, 'cleaner'), await demoFor('manager')]) {
      expect(await (await send(other, '/api/chats')).json()).toEqual({ chats: [] })
      expect((await send(other, '/api/chats?id=chat-one')).status).toBe(404)
      expect((await send(other, '/api/chats', { remove: 'chat-one' })).status).toBe(200)
      // The same name is a chat of their own.
      await send(other, '/api/chats', body({ turns: [turn(7)] }))
    }
    expect((await (await send(lena, '/api/chats?id=chat-one')).json() as { turns: SavedTurn[] }).turns.map(t => t.asked)).toEqual(['hello 1'])
    expect((await send('nobody-nobody-nobody-nobody', '/api/chats')).status).toBe(401)
    expect((await send('nobody-nobody-nobody-nobody', '/api/chats', body())).status).toBe(401)
  })

  it('takes only what looks like a chat', async () => {
    const t = await demoFor('manager')
    for (const wrong of [{}, body({ chat: '../x' }), body({ chat: 'a/b/c/d' }), body({ turns: [] }), body({ turns: [turn(1, { state: 'plan' as never })] }), body({ turns: [{ ...turn(1), staff: 'x' }] }), body({ turns: Array.from({ length: 61 }, (_, i) => turn(i)) }), { remove: { $ne: '' } }, body({ version: -1 })])
      expect((await send(t, '/api/chats', wrong)).status, JSON.stringify(wrong).slice(0, 80)).toBe(400)
    // Odd names of fields do not disturb the database.
    const odd = turn(1, { reply: { say: 'x', $where: 1, 'a.b': { $set: 2 } } as never })
    expect((await send(t, '/api/chats', body({ turns: [odd] }))).status).toBe(200)
    expect(await (await send(t, '/api/chats?id=chat-one')).json()).toEqual({ turns: [odd] })
  })

  it('saves a sentence twice as one, in the order in which they were said', async () => {
    const t = await demoFor('manager')
    const { hotelId } = (await whoHas(t))!
    await Promise.all([1, 2, 3, 4].map(n => send(t, '/api/chats', body({ turns: [turn(n)] }))))
    await send(t, '/api/chats', body({ known: true, turns: [turn(2, { state: 'no' }), turn(5)] }))
    const [c] = await inDb(hotelId)
    expect(c!.turns.map(x => x.id).sort()).toEqual(['turn-1', 'turn-2', 'turn-3', 'turn-4', 'turn-5'])
    expect(c!.turns.at(-1)!.id).toBe('turn-5')
    expect(c!.turns.find(x => x.id === 'turn-2')!.state).toBe('no')
    expect(c!.at).toBe(1005)
  })

  it('keeps the newest ones when there are too many', async () => {
    const t = await demoFor('manager')
    const me = (await whoHas(t))!
    const staff = `${me.hotelId}/${me.id}`
    await raw('chats').insertMany(Array.from({ length: MOST_CHATS }, (_, i) => ({ _id: `${staff}/old-chat-${i}`, hotel: me.hotelId, staffId: me.id, staff, title: `Old ${i}`, at: 100 + i, turns: [turn(i)] })))
    await send(t, '/api/chats', body())
    const { chats } = (await (await send(t, '/api/chats')).json()) as { chats: { id: string }[] }
    expect(chats).toHaveLength(MOST_CHATS)
    expect(chats[0]!.id).toBe('chat-one')
    expect(await raw('chats').countDocuments({ staff })).toBe(MOST_CHATS)
    expect(await raw('chats').findOne({ _id: `${staff}/old-chat-0` })).toBeNull()
  })

  it('forgets a guest in the chats of everybody', async () => {
    const lena = await sit(await demoFor('manager'))
    const { hotelId } = lena.me
    const l = lena.store.look
    const who = l.h.all('guests').find(g => g.name.includes(' ') && lena.store.preview([step('forget', { guest: g.id })]).ok && l.h.by('bookings', 'guest', g.id).length)!
    const booking = l.h.by('bookings', 'guest', who.id)[0]!
    const marco = await openSession(hotelId, 'desk')
    const { version } = l.h
    await send(marco, '/api/chats', body({ version, turns: [turn(1, { asked: `Is ${who.name} here?` }), turn(2), turn(3, { asked: 'and that one', reply: { say: 'Yes.', rows: [{ text: 'x', sub: '', booking: booking.id }] } })] }))
    await send(marco, '/api/chats', body({ version, chat: 'chat-two', turns: [turn(1, { asked: `Print the bill of ${who.name}` })] }))
    await send(marco, '/api/chats', body({ version, chat: 'chat-six', turns: [turn(6)] }))
    lena.talk.ask(`hello ${who.name}`)
    lena.talk.ask('hello you')
    await lena.chats.flush()
    // One sentence is not saved yet at that moment.
    lena.talk.ask(`hello once more ${who.name}`)
    expect((await lena.store.do([step('forget', { guest: who.id })])).ok).toBe(true)
    // A page that has not heard of it yet.
    expect(await (await send(marco, '/api/chats', body({ version, known: true, turns: [turn(9, { asked: who.name })] }))).json()).toEqual({ later: true })
    await goOn()
    await until('this page knows it', () => lena.store.look.h.version > version)
    await lena.chats.flush()
    const all = await inDb(hotelId)
    expect(JSON.stringify(all)).not.toContain(who.name)
    expect(all.map(c => [c.staffId, c.title, c.turns.map(t => t.asked)]).sort()).toEqual([[lena.me.id, 'hello you', ['hello you']], ['marco', 'hello 2', ['hello 2']], ['marco', 'hello 6', ['hello 6']]].sort())
    lena.close()
  })

  it('leaves nothing of a demo hotel that begins again or goes', async () => {
    const t = await demoFor('manager')
    const { hotelId } = (await whoHas(t))!
    await send(t, '/api/chats', body())
    expect(await inDb(hotelId)).toHaveLength(1)
    expect((await knock(t, '/api/demo/again', {})).status).toBe(200)
    expect(await inDb(hotelId)).toEqual([])
    await send(t, '/api/chats', body())
    expect(await tx(db => removeDemo(db, hotelId, Date.now() + 1000))).toBe(true)
    expect(await inDb(hotelId)).toEqual([])
  })
})

it('a very long answer is saved without its lines', () => {
  const x = { id: 1, asked: 'a'.repeat(9000), at: 5, state: 'answer', reply: { say: 'Much', rows: Array.from({ length: 9000 }, () => ({ text: 'x'.repeat(40), sub: '' })) }, did: [], error: '', careful: false, file: { name: 'list.csv', text: 'secret' } }
  const t = saved(x as never, 'turn-1')
  expect(t).toMatchObject({ reply: { say: 'Much' }, file: 'list.csv' })
  expect(t.asked).toHaveLength(8000)
  expect(t.reply!.rows).toBeUndefined()
  expect(JSON.stringify(t)).not.toContain('secret')
})
