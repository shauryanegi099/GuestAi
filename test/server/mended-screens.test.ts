// What people found on their screens, each told as a short story. The hotel, the routes, the database, the store and the conversation are the real ones. The network, the clock and Claude do what the story says.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { understand } from '@/ai/reader'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { savedFor } from '@/core/view'
import type { Asked, Heard } from '@/hotel/ask'
import { completed, Conversation, LONGEST, pick, type Read } from '@/hotel/conversation'
import { connectLive, type LiveOptions } from '@/hotel/live-client'
import { Away, browser, Failed, HotelStore, type Io, type Start } from '@/hotel/store'
import { query } from '@/server/db'
import { openDemo } from '@/server/demo'
import { readHotel, savedSince } from '@/server/hotel'
import { differ } from '../core/kit'
import { dice } from '../core/play'
import { knock, longAgo, network, openSession, pause, Radio, until } from './browsers'
import { ownDatabase, whoHas } from './database'

ownDatabase()

const HOUR = 3_600_000
const doors: (() => void)[] = []
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => {
  for (const close of doors.splice(0)) close()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

interface Net {
  ask: Io['ask']
  /** By how much the clock of this computer is wrong. */
  clock: number
  line?: LiveOptions
}
/** Somebody at a screen. hears: what others do arrives by itself. tab: what this tab keeps from one page to the next. */
async function screen(token: string, { hears = true, tab = { text: null as string | null } } = {}) {
  const start = (await (await knock(token, '/api/hotel')).json()) as Start
  const radio = radioOf(start.me.hotelId)
  const left: string[] = []
  const good = network(token, start.me.role, hears ? radio : Object.assign(new Radio(start.me.hotelId, dice(1), 0), { send: () => Promise.resolve() }), dice(1), 0, left)
  const ask: Io['ask'] = async (path, body) => {
    const a = await good.ask(path, body)
    void radio.send()
    return a
  }
  const net: Net = { ask, clock: 0 }
  const store = new HotelStore(start, {
    ...good,
    ask: (path, body) => net.ask(path, body),
    live(o) {
      net.line = o
      return good.live(o)
    },
    now: () => Date.now() + net.clock,
    kept: { read: () => tab.text, write: text => void (tab.text = text) },
  })
  doors.push(store.open())
  return { store, net, left, tab, start, good: ask, last: () => store.state.getState().last }
}
const radios = new Map<Id, Radio>()
const radioOf = (hotel: Id) => radios.get(hotel) ?? radios.set(hotel, new Radio(hotel, dice(1), 0)).get(hotel)!
// Nobody may still read when the database goes.
afterAll(() => Promise.all([...radios.values()].map(r => r.send())))
const hotelOf = async (token: string) => (await whoHas(token))!.hotelId
/** The hotel as the database has it. */
const truth = async (token: string) => (await readHotel(await hotelOf(token)))!
const dead: Io['ask'] = () => Promise.reject(new Away())
const note = (booking: Id, text: string) => step('note', { booking, text })
const clean = (room: Id) => step('clean', { room, to: 'clean' })
const dirty = (l: Look) => l.rooms.filter(r => r.clean === 'dirty' && l.stateOf(r) !== 'closed')

/** Reads "110 is clean", "refund NAME 5", "note NAME" and "which room". */
const read: Read = (text, { look: l }) => {
  const [, what = '', name = '', cents = '0'] = /^(refund|note) (\w+) ?(\d*)$/i.exec(text) ?? []
  const b = l.h.all('bookings').find(b => b.status === 'in' && l.name(b).includes(name))
  const steps = (...all: Step[]) => ({ say: '', steps: all })
  const n = /^(\w+) is clean$/i.exec(text)?.[1]
  if (n) return steps(clean(l.roomNumbered(n)!.id))
  if (b && what === 'refund') return steps(step('refund', { booking: b.id, cents: Number(cents) * 100, why: 'the noise' }))
  if (b && what === 'note') return steps(note(b.id, 'Likes tea'))
  if (text === 'which room') return { say: 'Which room do you mean?', choose: dirty(l).map(r => ({ text: r.number, ask: `${r.number} is clean` })) }
  return { say: 'I did not understand that.', lost: true }
}
/** Guest AI on a screen. Claude answers when the story says so. */
function talkOn(store: HotelStore, reader: Read = read) {
  const calls: { q: Asked; end(h: Heard): void }[] = []
  const claude = (q: Asked, _: unknown, signal: AbortSignal) =>
    new Promise<Heard>((end, fail) => {
      calls.push({ q, end })
      signal.addEventListener('abort', () => fail(signal.reason as Error))
    })
  Object.assign(store, { claude: true })
  const talk = new Conversation({ store, read: reader, claude })
  doors.push(talk.open())
  const now = () => talk.state.getState()
  return { talk, calls, now, open: () => talk.get(now().open), last: () => now().list.at(-1)! }
}

describe('work that is on its way', () => {
  it('is only called "not saved" when it was not saved', async () => {
    const token = await openDemo()
    const { store, net, good, last } = await screen(token, { hears: false })
    // It is saved every time, and every time the server falls over before it can say so.
    net.ask = async (path, body) => {
      const a = await good(path, body)
      if (path === '/api/act') throw new Failed(500)
      return a
    }
    const b = store.look.staying()[0]!
    expect(await store.do([note(b.id, 'Allergic to nuts')])).toMatchObject({ ok: true, entries: [{ lines: [`Added a note to ${store.look.name(b)}`] }] })
    expect(last()).toMatchObject({ state: 'saved', next: 'undo' })
    expect(store.look.h.by('notes', 'booking', b.id).filter(n => n.text === 'Allergic to nuts')).toHaveLength(1)
  })

  it('is not lost while the server starts again behind a proxy', async () => {
    const token = await openDemo()
    const { store, net, good } = await screen(token)
    let n = 0
    net.ask = (path, body) => (++n < 60 ? Promise.reject(new Failed([502, 503, 429][n % 3]!)) : good(path, body))
    const b = store.look.staying()[0]!
    const all = await Promise.all(['one', 'two', 'three'].map(text => store.do([note(b.id, text)])))
    expect(all.map(r => r.ok)).toEqual([true, true, true])
    expect((await truth(token)).by('notes', 'booking', b.id).slice(-3).map(x => x.text)).toEqual(['one', 'two', 'three'])
  })

  it('is saved although no fresh copy of the hotel comes any more', async () => {
    const token = await openDemo()
    const { store, net, good } = await screen(token, { hears: false })
    let bad = 1
    net.ask = (path, body) => (path === '/api/hotel' || bad-- > 0 ? Promise.reject(new Failed(502)) : good(path, body))
    const b = store.look.staying()[0]!
    for (const text of ['one', 'two']) void store.do([note(b.id, text)])
    await until('both are saved', () => !store.state.getState().waiting, 10_000)
    expect((await truth(token)).by('notes', 'booking', b.id).slice(-2).map(x => x.text)).toEqual(['one', 'two'])
  })

  it('gives up something that breaks the server each time, says how to check it, and goes on with the rest', async () => {
    const token = await openDemo()
    const { store, net, good, last } = await screen(token)
    net.ask = (path, body) => (JSON.stringify(body ?? '').includes('Poison') ? Promise.reject(new Failed(500)) : good(path, body))
    const b = store.look.staying()[0]!
    const [bad, fine] = await Promise.all([store.do([note(b.id, 'Poison')]), store.do([note(b.id, 'Fine')])])
    expect(bad).toMatchObject({ ok: false, late: true })
    expect(fine.ok).toBe(true)
    expect(last()).toMatchObject({ state: 'refused', error: 'That could not be saved. Look whether it is there before you do it again.' })
    expect((await truth(token)).by('notes', 'booking', b.id).map(x => x.text)).not.toContain('Poison')
  })

  it('stays on the screen when a copy from before arrives', async () => {
    const token = await openDemo()
    const { store, net, good } = await screen(token)
    let go = () => {}
    net.ask = async (path, body) => {
      const a = await good(path, body)
      if (path === '/api/hotel') await new Promise<void>(r => (go = r))
      return a
    }
    const copy = store.refresh()
    await pause(60)
    const b = store.look.staying()[0]!
    expect((await store.do([note(b.id, 'Late arrival')])).ok).toBe(true)
    go()
    await copy
    expect(store.look.h.version).toBe(2)
    expect(store.look.h.by('notes', 'booking', b.id).at(-1)!.text).toBe('Late arrival')
    expect(store.state.getState().entries[0]!.lines).toEqual([`Added a note to ${store.look.name(b)}`])
  })

  it('goes on although something on the screen fails', async () => {
    const token = await openDemo()
    const { store } = await screen(token)
    store.state.subscribe(() => {
      throw new Error('The picture is broken')
    })
    const b = store.look.staying()[0]!
    for (const text of ['one', 'two']) expect((await store.do([note(b.id, text)])).ok).toBe(true)
    expect((await truth(token)).by('notes', 'booking', b.id).slice(-2).map(x => x.text)).toEqual(['one', 'two'])
  })

  it('may be hundreds of things at once, and with thousands it says that this is too much', async () => {
    const { store } = await screen(await openDemo())
    const b = store.look.staying()[0]!
    const many = (n: number) => Array.from({ length: n }, (_, i) => note(b.id, `Call ${i}`))
    expect(await store.do(many(450))).toMatchObject({ ok: true })
    expect(await store.do(many(2001))).toEqual({ ok: false, error: 'That is too much at once. Do it in smaller parts.' })
    expect(store.state.getState().waiting).toBe(0)
  })

  it('may end with half a picture', async () => {
    const token = await openDemo()
    const { store } = await screen(token)
    const b = store.look.staying()[0]!
    expect((await store.do([note(b.id, 'Birthday \u{1f382}\ud83c')])).ok).toBe(true)
    expect(store.look.h.by('notes', 'booking', b.id).at(-1)!.text).toBe('Birthday \u{1f382}')
    await store.find('Ruiz \ud83c')
    expect(differ(store.look.h, await truth(token))).toEqual([])
  })
})

describe('what could not be saved', () => {
  it('is told one after the other, and stays until somebody decides', async () => {
    const token = await openDemo()
    const { store, last } = await screen(token, { hears: false })
    const other = await screen(token)
    const l = store.look
    const going = l.leaving().filter(b => l.bill(b).due === 0 && b.status === 'in').slice(0, 2)
    expect(going).toHaveLength(2)
    expect((await other.store.do(going.map(b => step('checkOut', { booking: b.id })))).ok).toBe(true)
    const r = await Promise.all(going.map(b => store.do([step('checkOut', { booking: b.id })])))
    expect(r).toMatchObject([{ ok: false, late: true }, { ok: false, late: true }])
    expect(last()).toMatchObject({ state: 'refused', lines: [expect.stringContaining(l.name(going[0]!))] })
    // Something else in between does not hide it.
    const here = l.staying().find(b => !going.includes(b))!
    expect((await store.do([note(here.id, 'x')])).ok).toBe(true)
    store.leaveIt()
    expect(last()).toMatchObject({ state: 'refused', lines: [expect.stringContaining(l.name(going[1]!))] })
    store.leaveIt()
    expect(last()).toMatchObject({ state: 'saved', next: 'undo' })
  })

  it('brings the truth to the screen, also without the line that brings the news', async () => {
    const token = await openDemo()
    const marco = await screen(await openSession(await hotelOf(token), 'desk'), { hears: false })
    const lena = await screen(token)
    const l = marco.store.look
    const guest = l.leaving().find(b => b.status === 'in' && l.bill(b).due === 0)!
    expect((await lena.store.do([step('checkOut', { booking: guest.id })])).ok).toBe(true)
    expect(marco.store.look.booking(guest.id)!.status).toBe('in')
    expect(await marco.store.do([step('checkOut', { booking: guest.id })])).toMatchObject({ ok: false, late: true })
    await until('the screen knows it', () => marco.store.look.booking(guest.id)!.status === 'out')
  })

  it('is tried again under the same name, so it is never done twice', async () => {
    const token = await openDemo()
    const { store, net, good, last } = await screen(token, { hears: false })
    const b = store.look.staying()[0]!
    const seeds = new Set<string>()
    let bad = true
    net.ask = async (path, body) => {
      if (path !== '/api/act') return good(path, body)
      seeds.add((body as { seed: string }).seed)
      // It never arrives at first.
      if (bad) throw new Failed(500)
      return good(path, body)
    }
    expect((await store.do([note(b.id, 'Late arrival')])).ok).toBe(false)
    bad = false
    expect((await store.tryAgain()).ok).toBe(true)
    expect(seeds.size).toBe(1)
    expect(last()).toMatchObject({ state: 'saved' })
  })
})

describe('what was said a while ago', () => {
  /** Amira marks a room as clean, or something else, in a part of the house without a network. */
  async function inTheCellar(says = (room: string) => clean(room)) {
    vi.useFakeTimers({ toFake: ['Date'] })
    const token = await openDemo()
    const amira = await screen(await openSession(await hotelOf(token), 'cleaner'), { hears: false })
    const room = dirty(amira.store.look)[0]!
    const { good } = amira
    amira.net.ask = dead
    const going = amira.store.do([says(room.id)])
    await pause(30)
    const stateOf = async () => (await truth(token)).get('rooms', room.id)!.clean
    return { token, amira, room, going, stateOf, back: () => (amira.net.ask = good) }
  }

  it('is not done two hours later as if it was said now', async () => {
    const { amira, room, going, token, back } = await inTheCellar(room => step('notice', { room, kind: 'broken', text: 'The lamp flickers' }))
    const seen = async () => (await truth(token)).all('notices').filter(n => n.roomId === room.id && n.text === 'The lamp flickers').length
    vi.setSystemTime(Date.now() + 2 * HOUR)
    back()
    expect(await going).toMatchObject({ ok: false, old: true, late: true })
    expect(await seen()).toBe(0)
    expect(amira.last()).toMatchObject({ state: 'refused', old: true, error: 'You said this 2 hours ago.', ask: [expect.stringContaining(room.number)] })
    expect((await amira.store.tryAgain()).ok).toBe(true)
    expect(await seen()).toBe(1)
    expect(amira.last()).toMatchObject({ state: 'saved' })
  })

  it('is done without another question when a room was cleaned and nobody has touched it since', async () => {
    const { amira, going, stateOf, back } = await inTheCellar()
    vi.setSystemTime(Date.now() + 2 * HOUR)
    back()
    expect(await going).toMatchObject({ ok: true })
    expect(await stateOf()).toBe('clean')
    expect(amira.last()).toMatchObject({ state: 'saved' })
  })

  it('is asked again when somebody has worked on the same room since', async () => {
    const { token, amira, room, going, stateOf, back } = await inTheCellar()
    const marco = await screen(await openSession(await hotelOf(token), 'desk'))
    for (const to of ['clean', 'dirty'] as const) expect((await marco.store.do([step('clean', { room: room.id, to })])).ok).toBe(true)
    expect((await marco.store.do([step('dnd', { room: room.id, on: true })])).ok).toBe(true)
    vi.setSystemTime(Date.now() + 20_000)
    back()
    expect(await going).toMatchObject({ ok: false, old: true, error: 'You said this a moment ago.' })
    expect(await stateOf()).toBe('dirty')
    amira.store.leaveIt()
    expect(amira.store.look.room(room.id)!.clean).toBe('dirty')
  })

  it('is not asked again when it was saved and only the answer got lost', async () => {
    const token = await openDemo()
    const id = await hotelOf(token)
    const { store, net, good, start, last } = await screen(token, { hears: false })
    const marco = await screen(await openSession(id, 'desk'))
    const room = dirty(store.look).find(r => !r.dnd)!
    expect((await marco.store.do([step('dnd', { room: room.id, on: true })])).ok).toBe(true)
    // Both are saved, but only the news about Marco gets through before the network breaks.
    let lost = 0
    net.ask = async (path, body) => {
      const a = await good(path, body)
      if (path !== '/api/act' || lost++) return a
      const [news] = await savedSince({ query }, id, start.version)
      net.line!.change({ hotel: id, version: news!.version, body: savedFor('manager', news!) })
      throw new Away()
    }
    const seen: unknown[] = []
    store.state.subscribe(({ last }) => void (last?.state === 'refused' && seen.push(last)))
    expect(await store.do([clean(room.id)])).toMatchObject({ ok: true, entries: [{ lines: [`Marked ${room.number} as "clean"`] }] })
    expect(seen).toEqual([])
    expect(lost).toBe(1)
    expect(last()).toMatchObject({ state: 'saved', next: 'undo' })
  })

  it('never takes the place of something newer: an address, a price, a message to the same guest', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const token = await openDemo()
    const [phone, lena] = [await screen(token, { hears: false }), await screen(token)]
    const l = lena.store.look
    const { id: booking, guestId: guest } = l.find('Elena Ruiz').bookings[0]!
    const price = (cents: number) => step('setPrice', { cells: [{ type: l.types[0]!.id, day: l.today + 9, cents }] })
    const email = (email: string) => step('editGuest', { guest, email })
    const message = step('message', { booking, text: 'Your taxi is here.' })
    for (const [old, newer, asks] of [
      [email('old@example.com'), email('new@example.com'), true], [price(15_000), price(18_000), true], [message, message, true],
      // Somebody else has only corrected something next to it.
      [email('elena@example.com'), step('editGuest', { guest, phone: '+1 555 0123' }), false],
    ] as const) {
      phone.net.ask = dead
      const going = phone.store.do([old])
      await pause(20)
      expect((await lena.store.do([newer])).ok).toBe(true)
      const { version } = await truth(token)
      vi.setSystemTime(Date.now() + 20_000)
      phone.net.ask = phone.good
      expect(await going, old.job).toMatchObject(asks ? { ok: false, old: true, error: 'You said this a moment ago.' } : { ok: true })
      expect((await truth(token)).version).toBe(version + (asks ? 0 : 1))
      if (asks) phone.store.leaveIt()
    }
  })

  it('is done by itself when it was only a moment and nothing has changed', async () => {
    const { amira, going, stateOf, back } = await inTheCellar()
    vi.setSystemTime(Date.now() + 20_000)
    back()
    expect((await going).ok).toBe(true)
    expect(await stateOf()).toBe('clean')
    expect(amira.last()).toMatchObject({ state: 'saved' })
  })

  it('waits for a yes when Guest AI was asked to do it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const token = await openDemo()
    const { store, net, good } = await screen(token)
    const { talk, last } = talkOn(store)
    const [room] = dirty(store.look)
    net.ask = dead
    talk.ask(`${room!.number} is clean`)
    expect(last().state).toBe('done')
    await pause(30)
    vi.setSystemTime(Date.now() + 11 * 60_000)
    net.ask = good
    await until('it asks', () => last().state === 'plan')
    expect(last()).toMatchObject({ reply: { say: 'You said this 11 minutes ago.' }, plan: { says: [`Mark ${room!.number} as "clean"`], changed: false } })
    talk.show(last().id)
    talk.ask('yes')
    await until('it is saved', () => last().saved)
    expect((await truth(token)).get('rooms', room!.id)!.clean).toBe('clean')
  })

  it('goes along to the next page when somebody else signs in', async () => {
    const token = await openDemo()
    const lena = await screen(token)
    const b = lena.store.look.staying()[0]!
    lena.net.ask = dead
    void lena.store.do([note(b.id, 'Allergic to nuts')])
    void lena.store.do([note(b.id, 'Taken back at once')])
    void lena.store.undo(lena.last()!.seed)
    await pause(20)
    // The same tab, after Marco has signed in.
    lena.net.ask = () => Promise.reject(new Failed(409))
    await until('the page is left', () => lena.left.length > 0)
    expect(lena.left).toEqual(['changed'])
    // Another hotel in the same tab hears nothing of it, although the same Lena and the same booking are there.
    expect((await screen(await openDemo(), { tab: lena.tab })).last()?.old).toBeUndefined()
    const marco = await screen(await openSession(await hotelOf(token), 'desk'), { tab: lena.tab })
    expect(marco.last()).toMatchObject({ state: 'refused', old: true, error: 'Lena Ortiz said this a moment ago.', ask: [`Add a note to ${marco.store.look.name(b)}: "Allergic to nuts"`] })
    expect((await marco.store.tryAgain()).ok).toBe(true)
    expect((await truth(token)).by('notes', 'booking', b.id).at(-1)).toMatchObject({ text: 'Allergic to nuts', by: 'Marco Diaz' })
    // Nothing else is left, and the next page knows nothing of it.
    expect(marco.last()!.state).toBe('saved')
    expect((await screen(token, { tab: lena.tab })).last()?.old).toBeUndefined()
  })
})

describe('a page that goes while something is not saved', () => {
  const leave = async (s: Awaited<ReturnType<typeof screen>>) => {
    s.net.ask = () => Promise.reject(new Failed(409))
    await until('the page is left', () => s.left.length > 0)
  }
  it('takes it along, also when a phone throws it away in the pocket', async () => {
    const page = Object.assign(new EventTarget(), { hidden: false })
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', page)
    const token = await openSession(await hotelOf(await openDemo()), 'cleaner')
    const { store, net, tab } = await screen(token)
    const [room] = dirty(store.look)
    net.ask = dead
    void store.do([clean(room!.id)])
    // This is the last thing that a phone says about a page.
    page.hidden = true
    page.dispatchEvent(new Event('visibilitychange'))
    page.hidden = false
    // The next page can be thrown away too, before she has decided.
    for (let i = 0; i < 2; i++) expect((await screen(token, { tab })).last()).toMatchObject({ state: 'refused', old: true, ask: [`Mark ${room!.number} as "clean"`] })
  })

  it('keeps what somebody else has left in the same tab', async () => {
    const hotel = await hotelOf(await openDemo())
    const [desk, housekeeping] = [await openSession(hotel, 'desk'), await openSession(hotel, 'cleaner')]
    const marco = await screen(desk)
    const b = marco.store.look.staying().find(x => marco.store.look.bill(x).due >= 5000)!
    marco.net.ask = dead
    void marco.store.do([step('pay', { booking: b.id, cents: 5000, how: 'cash' })])
    await leave(marco)
    // Housekeeping does not hear about money. It cannot save something either.
    const amira = await screen(housekeeping, { tab: marco.tab })
    expect(amira.last()?.old).toBeUndefined()
    const [room] = dirty(amira.store.look)
    amira.net.ask = dead
    void amira.store.do([clean(room!.id)])
    await leave(amira)
    const again = await screen(desk, { tab: marco.tab })
    expect(again.last()).toMatchObject({ old: true, error: 'You said this a moment ago.', ask: [`Record $50.00 from ${again.store.look.name(b)}, in cash`] })
    again.store.leaveIt()
    expect(again.last()).toMatchObject({ old: true, ask: [`Mark ${room!.number} as "clean"`] })
  })
})

describe('somebody else signs in in another tab', () => {
  /** A page that calls the server as a browser does. All tabs of a browser share one cookie. */
  const page = async (token: string) => {
    let cookie = token
    vi.stubGlobal('fetch', (path: string, { headers, body }: { headers: Record<string, string>; body?: string }) => knock(cookie, path.replace(/[?&]demo$/, ''), body === undefined ? undefined : JSON.parse(body), headers))
    const start = (await (await knock(token, '/api/hotel')).json()) as Start
    const left: string[] = []
    const store = new HotelStore(start, { ...browser(true, start.me), live: () => ({ close() {} }), leave: why => left.push(why), wait: () => pause(2) })
    doors.push(store.open())
    return { store, left, signIn: (other: string) => void (cookie = other) }
  }

  it('and nothing is written under the wrong name', async () => {
    const lena = await openDemo()
    const { store, left, signIn } = await page(lena)
    const b = store.look.staying()[0]!
    expect((await store.do([note(b.id, 'From Lena')])).ok).toBe(true)
    signIn(await openSession(await hotelOf(lena), 'desk'))
    void store.do([step('charge', { booking: b.id, text: 'Dinner', cents: 4000 })])
    await until('the page is left', () => left.length > 0)
    expect(left).toEqual(['changed'])
    expect((await truth(lena)).version).toBe(2)
    expect(await store.do([note(b.id, 'Too late')])).toMatchObject({ ok: false })
  })

  it('or the same person to another hotel of theirs, and nothing is done there', async () => {
    const [here, there] = [await openDemo(), await openDemo()]
    const { store, left, signIn } = await page(here)
    const b = store.look.staying()[0]!
    // The other hotel has the same Lena and the same booking.
    expect((await truth(there)).get('bookings', b.id)).toMatchObject({ status: 'in' })
    signIn(there)
    void store.do([note(b.id, 'Allergic to nuts')])
    await until('the page is left', () => left.length > 0)
    expect(left).toEqual(['changed'])
    expect((await truth(there)).version).toBe(1)
  })

  it('and the old page is loaded again at once', async () => {
    const { net, left, start } = await screen(await openDemo())
    // The line compares it with the name in every sign of life.
    expect(net.line!.who).toBe(`${start.me.id} manager`)
    net.line!.changed!()
    net.line!.changed!()
    expect(left).toEqual(['changed'])
  })

  it('without a question of the browser, which would keep the old page', async () => {
    const window = new EventTarget()
    vi.stubGlobal('window', window)
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
    const { store, net, left } = await screen(await openDemo())
    const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(asks()).toBe(false)
    net.ask = dead
    void store.do([note(store.look.staying()[0]!.id, 'x')])
    expect(asks()).toBe(true)
    net.line!.changed!()
    expect(left).toEqual(['changed'])
    expect(asks()).toBe(false)
  })
})

describe('the clock on the screen', () => {
  const wrong = (s: Awaited<ReturnType<typeof screen>>) => Math.abs(s.store.now() - Date.now())
  it('is the clock of the hotel, whatever the computer thinks', async () => {
    const s = await screen(await openDemo())
    for (const hours of [1, -26, 9]) {
      s.net.clock += hours * HOUR
      expect(wrong(s)).toBeGreaterThan(HOUR / 2)
      // A sign of life can have waited on its way, so one alone does not turn the clock back.
      for (let i = 0; i < 2; i++) s.net.line!.time!(Date.now())
      expect(wrong(s)).toBeLessThan(5000)
      expect(Math.abs(s.store.look.now - Date.now())).toBeLessThan(5000)
    }
    s.net.line!.time!(Date.now() - 9 * HOUR)
    expect(wrong(s)).toBeLessThan(5000)
  })
  it('does not go wrong because an answer took long, or because a page is opened again', async () => {
    const { store, net, good, start } = await screen(await openDemo())
    net.ask = async (path, body) => {
      const a = await good(path, body)
      // Fifteen seconds pass on the way back.
      net.clock += 15_000
      return a
    }
    await store.refresh()
    expect(Math.abs(store.now() - Date.now() - net.clock)).toBeLessThan(1000)
    for (const close of doors.splice(0)) close()
    net.clock += 9 * HOUR
    doors.push(store.open())
    expect(store.now() - start.now).toBeGreaterThan(8 * HOUR)
  })
  it('goes on when two parts of a page hold it open and one of them closes', async () => {
    const { start } = await screen(await openDemo())
    vi.useFakeTimers()
    let closed = 0
    const store = new HotelStore(start, { ...silent(start), live: () => ({ close: () => closed++ }) })
    const [a, b] = [store.open(), store.open()]
    a()
    a()
    const before = store.look.now
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    expect(store.look.now - before).toBeGreaterThan(100_000)
    expect(closed).toBe(0)
    b()
    expect(closed).toBe(1)
  })
})
/** A network for stories without a server: every copy is the first one. */
const silent = (start: Start): Io => ({ ask: async () => start, live: () => ({ close() {} }), leave() {}, now: () => Date.now(), wait: ms => new Promise(r => setTimeout(r, ms)) })

describe('news', () => {
  it('is asked for every minute while the line that brings it is away', async () => {
    const { start } = await screen(await openDemo())
    vi.useFakeTimers()
    let copies = 0
    let line!: LiveOptions
    const store = new HotelStore(start, {
      ...silent(start),
      ask: async () => (copies++, start),
      live(o) {
        line = o
        return { close() {} }
      },
    })
    doors.push(store.open())
    line.status!('live')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(copies).toBe(0)
    line.status!('away')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(copies).toBeGreaterThan(3)
  })

  it('that does not come any more is called that', async () => {
    const { store, net, good } = await screen(await openDemo())
    net.line!.status!('live')
    expect(store.state.getState().status).toBe('live')
    net.ask = dead
    for (let i = 0; i < 3; i++) await store.refresh().catch(() => {})
    expect(store.state.getState().status).toBe('away')
    // Everything is well again. The next sign of life is enough, nobody has to ask.
    net.ask = good
    net.line!.status!('live')
    await until('it is live', () => store.state.getState().status === 'live')
  })

  it('of a new name counts at once', async () => {
    const { store, start } = await screen(await openDemo())
    expect((await store.do([step('setStaff', { staff: start.me.id, name: 'Lena Ortiz Vega' })])).ok).toBe(true)
    const b = store.look.staying()[0]!
    void store.do([note(b.id, 'x')])
    expect(store.look.h.by('notes', 'booking', b.id).at(-1)!.by).toBe('Lena Ortiz Vega')
    expect(store.me.name).toBe('Lena Ortiz Vega')
    await until('it is saved', () => !store.state.getState().waiting)
  })

  it('of a removed guest takes the name off every screen, also when no fresh copy comes', async () => {
    const token = await openDemo()
    const lena = await screen(token)
    const marco = await screen(await openSession(await hotelOf(token), 'desk'))
    const l = lena.store.look
    const who = l.h.all('guests').find(g => lena.store.preview([step('forget', { guest: g.id })]).ok)!
    const said = () => JSON.stringify([marco.store.state.getState().entries, marco.last(), now().list])
    const { talk, calls, now } = talkOn(marco.store)
    talk.ask(`did ${who.name} forget a scarf`)
    calls[0]!.end({ reply: { say: 'Yes, a red one.' } })
    await until('the answer', () => now().list[0]!.state === 'answer')
    talk.ask('who has breakfast')
    calls[1]!.end({ reply: { say: 'Everybody.' } })
    expect((await marco.store.do([note(l.h.by('bookings', 'guest', who.id)[0]!.id, 'Forgot a red scarf')])).ok).toBe(true)
    expect(said()).toContain(who.name)
    marco.net.ask = dead
    expect((await lena.store.do([step('forget', { guest: who.id })])).ok).toBe(true)
    await until('he hears it', () => marco.store.look.h.get('guests', who.id)!.forgotten)
    expect(said()).not.toContain(who.name)
    expect(now().list.map(x => x.asked)).toEqual(['who has breakfast'])
    marco.net.ask = marco.good
    await until('the record is back', () => marco.store.state.getState().entries.length > 1)
  })

  /** Somebody whose booking was cancelled, so that their personal details can be removed. */
  async function past(store: HotelStore, name: string, phone = ''): Promise<Id> {
    const l = store.look
    expect(await store.do([step('newBooking', { name, phone, type: l.types[0]!.id, from: l.today + 30, to: l.today + 31, people: 1, room: null })])).toMatchObject({ ok: true })
    const { id, guestId } = store.look.h.all('bookings').at(-1)!
    expect(await store.do([step('cancel', { booking: id })])).toMatchObject({ ok: true })
    return guestId
  }
  it('of a removed guest also ends what was said about a short name or a telephone number', async () => {
    const { store } = await screen(await openDemo())
    const guest = await past(store, 'Bo Ek', '+49 171 5550142')
    const { talk, calls, now } = talkOn(store)
    for (const [i, text] of ['did Bo Ek forget a scarf', 'call 0171 555 0142', 'who has breakfast'].entries()) {
      talk.ask(text)
      calls[i]!.end({ reply: { say: 'I looked it up.' } })
      await until('the answer', () => now().list[i]!.state === 'answer')
    }
    expect(await store.do([step('forget', { guest })])).toMatchObject({ ok: true })
    expect(now().list.map(x => x.asked)).toEqual(['who has breakfast'])
  })

  it('of a removed guest leaves alone what is about somebody else', async () => {
    const token = await openDemo()
    const lena = await screen(token)
    const guest = await past(lena.store, 'Li')
    const marco = await screen(await openSession(await hotelOf(token), 'desk'))
    marco.net.ask = (path, body) => (path === '/api/act' ? Promise.resolve({ ok: false, error: 'Not now.' }) : marco.good(path, body))
    expect((await marco.store.do([note(marco.store.look.staying()[0]!.id, 'Likes tea')])).ok).toBe(false)
    const waits = marco.last()
    expect(waits).toMatchObject({ state: 'refused' })
    expect(await lena.store.do([step('forget', { guest })])).toMatchObject({ ok: true })
    await until('he hears it', () => marco.store.look.h.get('guests', guest)!.forgotten)
    expect(marco.last()).toEqual(waits)
  })
  it('of a removed guest also counts for what the page before could not save', async () => {
    const token = await openDemo()
    const lena = await screen(token)
    const guest = await past(lena.store, 'Quilian Zorrow')
    const marco = await screen(await openSession(await hotelOf(token), 'desk'))
    const [one, two] = marco.store.look.staying()
    marco.net.ask = dead
    void marco.store.do([note(marco.store.look.h.by('bookings', 'guest', guest)[0]!.id, 'Forgot a red scarf')])
    void marco.store.undo(marco.store.state.getState().entries.find(e => e.jobs.includes('cancel'))!.id)
    void marco.store.do([note(one!.id, 'A friend of Mr Zorrow')])
    void marco.store.do([note(two!.id, 'Likes tea')])
    await pause(20)
    marco.net.ask = () => Promise.reject(new Failed(401))
    await until('the page is left', () => marco.left.length > 0)
    expect(marco.tab.text!.split('Zorrow').length).toBeGreaterThan(3)
    expect(await lena.store.do([step('forget', { guest })])).toMatchObject({ ok: true })
    // The next page never knew the name. It asks only about the tea.
    const next = await screen(await openSession(await hotelOf(token), 'desk'), { tab: marco.tab })
    expect(next.last()).toMatchObject({ state: 'refused', old: true, ask: [`Add a note to ${next.store.look.who(two!)}: "Likes tea"`] })
    next.store.leaveIt()
    expect(next.last()).toBeNull()
  })
  it('of a removed guest is also for a question that Claude still thinks about', async () => {
    const { store } = await screen(await openDemo())
    const guest = await past(store, 'Quilian Zorrow')
    const { talk, calls, now } = talkOn(store)
    talk.ask('did Quilian Zorrow forget a scarf')
    talk.ask('and what did Quilian Zorrow complain about')
    expect(now().list.map(x => x.state)).toEqual(['thinking', 'line'])
    expect(await store.do([step('forget', { guest })])).toMatchObject({ ok: true })
    calls[0]!.end({ reply: { say: 'Quilian Zorrow forgot it.' } })
    await pause(20)
    expect(now().list).toEqual([])
  })
  it('of a removed guest leaves a question about somebody with the same first name', async () => {
    const { store } = await screen(await openDemo())
    const guest = await past(store, 'Xenia Zorrow')
    const { typeId } = store.look.staying()[0]!
    // "Park" is a word as well as a name.
    expect((await store.do([step('newBooking', { name: 'Xenia Park', type: typeId, from: store.look.today + 20, to: store.look.today + 21, people: 1 })])).ok).toBe(true)
    const { talk, open } = talkOn(store, understand)
    talk.ask(`cancel booking ${store.look.find('Xenia Park').bookings.find(b => b.status === 'booked')!.ref}`)
    const asked = open()!
    expect(asked).toMatchObject({ state: 'plan', plan: { says: [expect.stringContaining('Xenia Park')] } })
    expect(await store.do([step('forget', { guest })])).toMatchObject({ ok: true })
    expect(open()).toMatchObject({ id: asked.id, state: 'plan' })
  })
  it('of a removed guest does not bring back what somebody has just taken back', async () => {
    const token = await openDemo()
    const lena = await screen(token)
    const guest = await past(lena.store, 'Quilian Zorrow')
    const { store, net, good } = await screen(await openSession(await hotelOf(token), 'desk'))
    const [one, two] = dirty(store.look)
    expect((await store.do([clean(one!.id)])).ok).toBe(true)
    const first = store.state.getState().entries[0]!.id
    // Both wait: what is taken back, and something that is taken back before it was even saved.
    net.ask = (path, body) => (path === '/api/hotel' ? good(path, body) : Promise.reject(new Away()))
    const all = [store.undo(first), store.do([clean(two!.id)])]
    all.push(store.undo(store.state.getState().entries[0]!.id))
    const seen = () => [one!, two!].map(r => store.look.room(r.id)!.clean)
    expect(seen()).toEqual(['dirty', 'dirty'])
    const was = new Set<string>()
    store.state.subscribe(() => void was.add(seen().join()))
    expect(await lena.store.do([step('forget', { guest })])).toMatchObject({ ok: true })
    await until('she hears it', () => store.look.h.get('guests', guest)!.forgotten)
    net.ask = good
    expect((await Promise.all(all)).map(r => r.ok)).toEqual([true, true, true])
    expect([...was]).toEqual(['dirty,dirty'])
  })
})

describe('stays from years ago', () => {
  it('can be looked through all day, and the one that is open stays', async () => {
    const token = await openDemo()
    const old = (await truth(token)).all('bookings').filter(b => b.status === 'out').slice(0, 60)
    await longAgo(await hotelOf(token), ...old.map(b => b.id))
    const { store, net, good } = await screen(token)
    const [open] = old
    const newest = old.at(-1)!
    expect(store.look.booking(open!.id)).toBeNull()
    expect(await store.bring(open!.id)).toBe(true)
    // A few at a time, because the server has ten lines to the database.
    const left = [...old]
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let b = left.shift(); b; b = left.shift()) await store.find(`#${b.ref}`)
    }))
    await store.find(`#${newest.ref}`)
    expect(store.look.booking(newest.id)).not.toBeNull()
    const asked: [string, unknown][] = []
    net.ask = (path, body) => (asked.push([path, body]), good(path, body))
    await store.refresh()
    const [path, body] = asked[0]!
    expect(path).toBe('/api/hotel')
    const { older } = body as { older: Id[] }
    expect(older).toHaveLength(50)
    expect(older).toEqual(expect.arrayContaining([open!.id, newest.id]))
    for (const b of [open!, newest]) expect(store.look.booking(b.id)).not.toBeNull()
  })

  it('do not vanish when they are opened while a copy is on its way', async () => {
    const token = await openDemo()
    const old = (await truth(token)).all('bookings').find(b => b.status === 'out')!
    await longAgo(await hotelOf(token), old.id)
    const { store, net, good } = await screen(token)
    let go = () => {}
    const gate = new Promise<void>(r => (go = r))
    net.ask = async (path, body) => {
      const a = await good(path, body)
      if (path === '/api/hotel') await gate
      return a
    }
    const copy = store.refresh()
    await pause(60)
    expect(await store.bring(old.id)).toBe(true)
    go()
    await copy
    expect(store.look.booking(old.id)).not.toBeNull()
  })
})

describe('the phone of a housekeeper', () => {
  it('can say that a room is clean while its guest waits for it', async () => {
    const token = await openDemo()
    const lena = await screen(token)
    const l = lena.store.look
    const stays = l.staying().filter(b => b.to > l.today)
    const pair = stays.flatMap(a => stays.map(b => ({ a: a.id, b: b.id }))).find(p => lena.store.preview([step('swapRooms', p)]).ok)!
    expect((await lena.store.do([step('swapRooms', pair)])).ok).toBe(true)
    const amira = await screen(await openSession(await hotelOf(token), 'cleaner'))
    for (const id of [pair.a, pair.b]) {
      const room = lena.store.look.roomOf(lena.store.look.booking(id)!)!
      expect(room.clean).toBe('dirty')
      expect(await amira.store.do([clean(room.id)])).toMatchObject({ ok: true })
    }
  })
})

describe('"undo"', () => {
  it('is about what the person sees, also while that is still being saved', async () => {
    const token = await openDemo()
    const { store, net, good } = await screen(token)
    const { talk, last } = talkOn(store, understand)
    const [a, b] = store.look.staying()
    expect((await store.do([note(a!.id, 'Kept')])).ok).toBe(true)
    let go = () => {}
    const gate = new Promise<void>(r => (go = r))
    net.ask = async (path, body) => {
      await gate
      return good(path, body)
    }
    void store.do([note(b!.id, 'The wrong guest')])
    expect(store.state.getState().entries[0]!.lines).toEqual([`Added a note to ${store.look.name(b!)}`])
    talk.ask('undo')
    expect(last()).toMatchObject({ state: 'done', did: [`Undone: Added a note to ${store.look.name(b!)}`] })
    go()
    await until('it is saved', () => last().saved && !store.state.getState().waiting)
    const h = await truth(token)
    expect(h.by('notes', 'booking', a!.id).at(-1)!.text).toBe('Kept')
    expect(h.by('notes', 'booking', b!.id).map(n => n.text)).not.toContain('The wrong guest')
    expect(differ(store.look.h, h)).toEqual([])
  })

  it('that did not work is told where it was asked for, and only there', async () => {
    const { store, net, good, last: line } = await screen(await openDemo())
    const { talk, last } = talkOn(store, (text, x) => (text === 'undo' ? { say: '', undo: x.entries[0]!.id } : read(text, x)))
    const error = 'It is too late for that.'
    const late: Io['ask'] = (path, body) => (path === '/api/undo' ? Promise.resolve({ ok: false, error }) : good(path, body))
    // Guest AI did it, and the button on the line takes it back.
    talk.ask(`${dirty(store.look)[0]!.number} is clean`)
    await until('it is saved', () => last().saved)
    net.ask = late
    expect(await store.undo(store.state.getState().entries[0]!.id)).toMatchObject({ ok: false, error })
    expect(line()).toMatchObject({ state: 'refused', error })
    store.leaveIt()
    // The other way round.
    net.ask = good
    expect((await store.do([clean(dirty(store.look)[0]!.id)])).ok).toBe(true)
    net.ask = late
    talk.ask('undo')
    await until('the answer', () => last().state === 'failed')
    expect(last()).toMatchObject({ asked: 'undo', error })
    expect(line()?.state).not.toBe('refused')
  })
})

describe('a question of Guest AI', () => {
  const guests = (l: Look) => l.staying().filter(b => l.bill(b).paid > 5000).map(b => ({ id: b.id, name: l.name(b).split(' ').at(-1)! }))
  const refund = (booking: Id, cents: number) => step('refund', { booking, cents, why: 'the noise' })
  /** Last names of more than one guest in the house. */
  const twice = (l: Look) => {
    const all = l.staying().map(b => l.name(b).split(' ').at(-1)!)
    return all.filter((n, i) => all.indexOf(n) !== i)
  }

  it('stays on the screen when another answer arrives, and "yes" means the one that is read', async () => {
    const { store } = await screen(await openDemo())
    const { talk, calls, now, open } = talkOn(store)
    const [a, b] = guests(store.look)
    talk.ask('something for later')
    talk.ask(`refund ${a!.name} 5`)
    const read = open()!
    expect(read).toMatchObject({ state: 'plan', plan: { says: [expect.stringContaining('$5.00')] } })
    calls[0]!.end({ reply: { say: '', steps: [refund(b!.id, 700)], unsure: true } })
    await until('the other one', () => now().list[0]!.state === 'plan')
    expect(open()).toMatchObject({ id: read.id, state: 'plan' })
    talk.ask('yes')
    await until('it is saved', () => talk.get(read.id)!.saved)
    expect(now().list[0]!.state).toBe('plan')
    // Now it is on the screen, and nothing has happened yet.
    talk.ask('yes')
    expect(open()).toMatchObject({ id: now().list[0]!.id, state: 'plan' })
    talk.ask('yes')
    await until('it is saved', () => now().list[0]!.saved)
    expect(store.state.getState().entries.slice(0, 2).map(e => e.lines[0])).toEqual([expect.stringContaining('$7.00'), expect.stringContaining('$5.00')])
  })

  it('is asked with the words of the server when that knows more, and a yes to them is enough', async () => {
    const token = await openDemo()
    const { store, net, good } = await screen(token, { hears: false })
    const other = await screen(token)
    const { talk, calls, last } = talkOn(store)
    const l = store.look
    const b = l.staying().find(b => l.roomsFor(b).length > 1)!
    const [x, y] = l.roomsFor(b)
    talk.ask('a better room for them')
    calls[0]!.end({ reply: { say: '', steps: [step('moveGuest', { booking: b.id, room: y!.id })], unsure: true } })
    await until('the plan', () => last().state === 'plan')
    expect((await other.store.do([step('moveGuest', { booking: b.id, room: x!.id })])).ok).toBe(true)
    // No fresh copy can be loaded here.
    net.ask = (path, body) => (path === '/api/hotel' ? Promise.reject(new Failed(503)) : good(path, body))
    talk.ask('yes')
    await until('the new words', () => last().state === 'plan' && last().plan!.changed)
    expect(last().plan!.says.join()).toContain(`from ${x!.number} to ${y!.number}`)
    talk.show(last().id)
    talk.ask('yes')
    await until('it is saved', () => last().saved)
    expect(Look.at(await truth(token), Date.now()).roomOf((await truth(token)).get('bookings', b.id)!)!.id).toBe(y!.id)
  })

  it('that waits for a yes is never pushed out of the list by others', async () => {
    const { store } = await screen(await openDemo())
    const { talk, calls, now } = talkOn(store)
    const [a] = guests(store.look)
    talk.ask('something for later')
    talk.ask('which room')
    calls[0]!.end({ reply: { say: '', steps: [refund(a!.id, 500)], unsure: true } })
    await until('the plan', () => now().list[0]!.state === 'plan')
    for (let i = 0; i < 80; i++) talk.ask('which room')
    expect(now().list.length).toBeLessThan(70)
    expect(now().list[0]).toMatchObject({ asked: 'something for later', state: 'plan' })
  })

  it('is answered once by a double click', async () => {
    const token = await openDemo()
    const { store } = await screen(token)
    const { talk, last, open } = talkOn(store, (text, x) => (text === 'which guest' ? { say: 'Which guest do you mean?', choose: guests(x.look).slice(0, 3).map(g => ({ text: g.name, ask: `note ${g.name}` })) } : read(text, x)))
    talk.ask('which guest')
    const { id, reply } = open()!
    const [first, second] = reply!.choose!
    talk.choose(id, first!)
    talk.choose(id, first!)
    talk.choose(id, second!)
    await until('all is saved', () => last().saved && !store.state.getState().waiting)
    expect((await truth(token)).version).toBe(2)
  })

  it('is answered by what is typed, and Enter does that before it opens the page of a guest', async () => {
    const { store } = await screen(await openDemo())
    const { talk, open, last } = talkOn(store, (text, x) => (text === 'which guest' ? { say: 'Which guest do you mean?', choose: guests(x.look).slice(0, 3).map(g => ({ text: g.name, ask: `note ${g.name}` })) } : read(text, x)))
    const [name] = guests(store.look).map(g => g.name)
    expect(talk.hints(name!)[0]).toMatchObject({ kind: 'open' })
    talk.ask('which guest')
    const [enter, other] = talk.hints(name!)
    expect(enter).toMatchObject({ kind: 'now', text: expect.stringMatching(new RegExp(`^Add a note to .*${name}`)) })
    expect(other).toMatchObject({ kind: 'open' })
    const { id } = open()!
    talk.ask(name!)
    expect(last()).toMatchObject({ id, state: 'done', did: [expect.stringContaining(name!)] })
  })

  it('gets the number that was typed, not the button that stands in that place', () => {
    const nights = [1, 2, 3, 7].map(n => ({ text: `${n} nights`, ask: `stay ${n}` }))
    expect([3, 4, 7].map(n => pick(nights, `${n}`)?.ask)).toEqual(['stay 3', undefined, 'stay 7'])
    expect(pick([{ text: 'Tonight', ask: '1' }, { text: 'Tomorrow', ask: '2' }, { text: 'Two nights from today', ask: '3' }], '2')).toBe(null)
    // Among names a number can only be the place.
    expect(pick([{ text: 'Rosa Park', ask: 'a' }, { text: 'Yara Park', ask: 'b' }], '2')?.ask).toBe('b')
    expect(pick(nights, 'the last one')?.ask).toBe('stay 7')
    // What stands on the button counts before what stands below it.
    expect(pick([{ text: '2 nights', sub: 'until Sat 26 Dec', ask: 'a' }, { text: '7 nights', sub: 'until Sat 2 Jan', ask: 'b' }], '2')?.ask).toBe('a')
  })

  it('makes one whole sentence of an answer, and adds nothing that nobody said', () => {
    const ends = (...all: string[]) => all.map(ask => ({ text: '', ask }))
    expect(completed('book a room', ends('book a room, Thu 24 Dec to Fri 25 Dec', 'book a room, Fri 25 Dec to Sat 26 Dec'), 'friday')[0]).toBe('book a room, friday')
    expect(completed('close 102 for repair', ends('close 102 until Mon 28 Dec for repair', 'close 102 until Mon 4 Jan for repair'), 'friday')[0]).toBe('close 102 until friday for repair')
    // "How many nights longer?" "4." That is no time of day.
    const longer = [['1 more night', 'Sun 27 Dec'], ['2 more nights', 'Mon 28 Dec']].map(([text, day]) => ({ text: text!, ask: `booking 7 stays until ${day}` }))
    expect(completed('extend elena', longer, '4')).toEqual(['booking 7 stays until 4 more nights', 'extend elena 4 more nights'])
    expect(completed('extend elena', longer, 'monday')).toEqual(['booking 7 stays until monday', 'extend elena monday'])
  })

  it('about what to write takes every text, also one that sounds like an order', async () => {
    const { store } = await screen(await openDemo())
    const { talk, open, last } = talkOn(store, understand)
    const b = store.look.staying().find(b => store.look.roomOf(b)?.clean === 'dirty' && store.look.find(store.look.name(b)).bookings.length === 1)!
    talk.ask(`message ${store.look.name(b)}`)
    expect(open()).toMatchObject({ state: 'answer', plan: null })
    talk.ask('the room is ready')
    expect(open()).toMatchObject({ state: 'plan', plan: { says: [expect.stringMatching(/room is ready/i)] } })
    expect(store.look.roomOf(store.look.booking(b.id)!)!.clean).toBe('dirty')
    talk.ask('no')
    // What is no answer to the question about a note does not get into the note.
    const [name] = twice(store.look)
    talk.ask(`note for ${name}: allergic to nuts`)
    const { id } = open()!
    for (const other of ['hm', 'who is in 107']) {
      talk.ask(other)
      expect(last()).toMatchObject({ asked: other })
      talk.show(id)
    }
    expect(open()).toMatchObject({ asked: `note for ${name}: allergic to nuts`, state: 'answer' })
    expect(store.state.getState().waiting).toBe(0)
  })

  it('about a note takes every word, and about money leaves an order for something else alone', async () => {
    const { store } = await screen(await openDemo())
    const { talk, last } = talkOn(store, understand)
    const elena = store.look.find('Elena Ruiz').bookings[0]!
    const other = dirty(store.look).find(r => !store.look.guestIn(r.id))!
    const notes = () => store.look.h.by('notes', 'booking', elena.id).map(n => n.text)
    for (const text of ['The room is dirty', `${other.number} is clean`, 'Go to the calendar', 'Cancel Mei']) {
      talk.ask('note for Elena')
      talk.ask(text)
      expect(notes()).toContain(text)
    }
    // Nobody writes this down.
    talk.ask('note for Elena')
    talk.ask('undo')
    expect(notes()).toContain('Go to the calendar')
    expect(notes()).not.toContain('Cancel Mei')
    expect(notes()).not.toContain('undo')
    for (const order of [`${other.number} is clean`, 'undo', 'go to the calendar', 'cancel Mei']) {
      talk.ask('charge Elena 20')
      expect(last()).toMatchObject({ asked: 'charge Elena 20', state: 'answer' })
      talk.ask(order)
      expect(last().asked).toBe(order)
    }
    expect(store.look.roomOf(store.look.booking(elena.id)!)!.clean).toBe('clean')
    expect(store.look.room(other.id)!.clean).toBe('dirty')
  })

  it('about a booking goes on with every word that belongs to it, and lets go when somebody else is at the desk', async () => {
    const { store } = await screen(await openDemo())
    const { talk, last } = talkOn(store, understand)
    talk.ask('book a room')
    const question = last().id
    for (const word of ['Ann Lee', 'king']) {
      talk.ask(word)
      expect(last(), word).toMatchObject({ id: question, state: 'answer' })
    }
    expect(last().reply!.draft).toMatchObject({ name: 'Ann Lee', type: 'king', from: null })
    for (const other of ['check out Elena', 'book Bo Ek tomorrow for 2 nights', 'hello']) {
      talk.show(question)
      talk.ask(other)
      expect(last().asked).toBe(other)
    }
    // Somebody starts over: nothing of the first booking is in the second one, and no name is said twice.
    talk.ask('book a king for 4')
    talk.ask('book Bo Ek tomorrow for 2 nights')
    expect(last().reply!.draft).toMatchObject({ name: 'Bo Ek', type: null, people: null })
    talk.ask('book a room for Ann Lee')
    talk.ask('Ann Lee, king, tomorrow, 2 nights')
    expect(last().reply!.draft).toMatchObject({ name: 'Ann Lee', type: 'king' })
  })

  it('that waits behind something else comes back with a yes, and the box says so', async () => {
    const { store } = await screen(await openDemo())
    const { talk, now, open } = talkOn(store, understand)
    talk.ask('refund Elena 20')
    const question = open()!
    expect(question.state).toBe('plan')
    talk.ask('who is Elena')
    for (const word of ['yes', 'no', 'stop']) expect(talk.hints(word), word).toMatchObject([{ key: 'waits', kind: 'asks', text: question.plan!.says[0] }])
    talk.ask('yes')
    // They have to read it once more before it is done.
    expect(open()).toMatchObject({ id: question.id, state: 'plan' })
    // Enter hears the "no", and does not only open her page.
    expect(talk.hints('no, Elena').map(h => h.kind)).not.toContain('open')
    talk.ask('no, Elena')
    expect(now().list.find(x => x.id === question.id)!.state).toBe('no')
    expect(open()).toMatchObject({ asked: 'Elena', state: 'answer' })
  })

  it('that Claude has asked is answered to Claude, also with a name', async () => {
    const { store } = await screen(await openDemo())
    const { talk, calls, last } = talkOn(store)
    talk.ask('move somebody')
    calls[0]!.end({ reply: { say: 'Who should move?' } })
    await until('the answer', () => last().state === 'answer')
    const [name] = guests(store.look).map(g => g.name)
    expect(talk.hints(name!).map(h => h.kind).slice(0, 2)).toEqual(['ask', 'open'])
    talk.ask(name!)
    expect(calls[1]!.q).toMatchObject({ text: name, before: [{ said: 'Who should move?' }] })
  })

  it('may offer something else beside its yes, and that changes the question', async () => {
    const { store } = await screen(await openDemo())
    const [g] = guests(store.look)
    const less = { text: 'Only $5.00', ask: 'less' }
    const { talk, open } = talkOn(store, text => (text === 'less' ? { say: '', steps: [refund(g!.id, 500)] } : { say: '', steps: [refund(g!.id, 700)], choose: [less] }))
    talk.ask('refund something')
    expect(open()).toMatchObject({ state: 'plan', plan: { says: [expect.stringContaining('$7.00')] } })
    talk.choose(open()!.id, less)
    expect(open()).toMatchObject({ state: 'plan', plan: { says: [expect.stringContaining('$5.00')] } })
    // It can also be typed, as it stands there.
    talk.ask('refund something')
    expect(talk.hints('only 5')[0]).toMatchObject({ kind: 'asks', text: expect.stringContaining('$5.00') })
    talk.ask('only 5')
    expect(open()).toMatchObject({ state: 'plan', plan: { says: [expect.stringContaining('$5.00')] } })
    expect(store.state.getState().waiting).toBe(0)
  })

  it('is always asked before something is done that Claude wrote on a button', async () => {
    const token = await openDemo()
    const { store } = await screen(token)
    const { talk, calls, last, open } = talkOn(store)
    const [room] = dirty(store.look)
    talk.ask('have a look at the rooms')
    calls[0]!.end({ reply: { say: 'Shall I?', choose: [{ text: 'Only look', ask: `${room!.number} is clean` }, { text: 'No', ask: 'which room' }] } })
    await until('the answer', () => last().state === 'answer')
    talk.choose(last().id, open()!.reply!.choose![0]!)
    expect(last()).toMatchObject({ state: 'plan', plan: { says: [`Mark ${room!.number} as "clean"`] } })
    await pause(30)
    expect((await truth(token)).version).toBe(1)
    talk.ask('yes')
    await until('it is saved', () => last().saved)
    // Taking something back is no exception.
    const [entry] = store.state.getState().entries
    talk.ask('make it better')
    calls[1]!.end({ reply: { say: '', undo: entry!.id } })
    await until('the plan', () => last().state === 'plan')
    expect(last().plan!.says).toEqual([`Take back: Marked ${room!.number} as "clean"`])
    expect(store.look.room(room!.id)!.clean).toBe('clean')
  })

  it('that Claude has asked is answered to Claude', async () => {
    const { store } = await screen(await openDemo())
    const { talk, calls, last } = talkOn(store, understand)
    talk.ask('qwertz uiop asdf')
    calls[0]!.end({ reply: { say: 'Shall I write that down?' } })
    await until('the answer', () => last().state === 'answer')
    talk.ask('yes')
    expect(calls[1]!.q).toMatchObject({ text: 'yes', before: [{ said: 'Shall I write that down?' }] })
  })
})

describe('an answer that is typed', () => {
  const desk = async () => {
    const { store } = await screen(await openDemo())
    return { store, ...talkOn(store, understand) }
  }
  /** Asks, and types an answer. What the box has promised for it is what Enter does then. */
  const answer = ({ talk, open, last }: Awaited<ReturnType<typeof desk>>, question: string, said: string) => {
    talk.show(null)
    talk.ask(question)
    const asked = open()!
    const [line] = talk.hints(said)
    talk.ask(said)
    const x = open() ?? last()
    const says = x.plan?.says[0]?.split('\n')[0] || x.reply!.say
    if (x.state !== 'no') expect(line!.text, `${question} > ${said}`).toBe(says)
    return { ...x, asked, says }
  }

  it('is the sum itself, and never a button with a sum that only looks like it', async () => {
    const d = await desk()
    const l = d.store.look
    for (const [question, said, sum] of [
      ['refund Elena', '$50', '$50.00'], ['refund Elena', '50', '$50.00'], ['refund Elena', 'only 9', '$9.00'],
      ['discount for Elena', '$20', '$20.00'], ['discount for Elena', '$5', '$5.00'], ['discount for Elena', '35', '35'],
    ] as const) expect(answer(d, question, said).says, `${question} > ${said}`).toContain(sum)
    // Twenty percent are not twenty dollars, and half is what stands on the button.
    const share = answer(d, 'discount for Elena', '20%')
    expect(share.says).toContain(share.asked.reply!.choose!.find(c => c.text === '20%')!.sub)
    const half = answer(d, 'refund Elena', 'half')
    expect(half.says).toContain(half.asked.reply!.choose!.find(c => c.text === 'Half')!.sub)
    const more = answer(d, 'raise the price of king on friday', '$10')
    const { type, day } = (more.plan!.steps[0]!.args as { cells: { type: Id; day: number }[] }).cells[0]!
    expect(more.says).toContain(l.money(l.price(type, day) + 1000))
  })

  it('presses a button only when it says the same', () => {
    const buttons = (...all: [text: string, sub?: string][]) => all.map(([text, sub], i) => ({ text, sub, ask: 'abcd'[i]! }))
    const refund = buttons(['All of it', '$193.00'], ['Half', '$96.50'])
    expect(['$193', '193.00', 'half', 'all of it', '$50', '50', '96', '$96'].map(t => pick(refund, t)?.ask)).toEqual(['a', 'a', 'b', 'a', undefined, undefined, undefined, undefined])
    const off = buttons(['5%', '$20.35'], ['10%', '$40.70'], ['20%', '$81.40'])
    expect(['5%', '20 percent', '$5', '$20', '$81.40'].map(t => pick(off, t)?.ask)).toEqual(['a', 'c', undefined, undefined, 'c'])
    const nights = buttons(['Tonight', 'Until Fri 25 Dec'], ['Tomorrow', 'Until Sat 26 Dec'], ['Two nights from today', 'Until Sat 26 Dec'])
    expect(['tonight', 'two nights', 'one night', 'today', 'night'].map(t => pick(nights, t)?.ask)).toEqual(['a', undefined, undefined, undefined, undefined])
    // "1 free" is not the first one.
    expect(pick(buttons(['King', '12 free'], ['Two queens', '4 free'], ['Corner king', '1 free']), '1')?.ask).toBe('a')
    expect(pick(buttons(['Room 210', 'King, floor 2'], ['Room 110', 'King, floor 1']), '1')?.ask).toBe('a')
  })

  it('is as long as somebody says: one night is one night', async () => {
    const d = await desk()
    const { today } = d.store.look
    expect(answer(d, 'book Bo Ek', 'one night').says).toBe('1 night from which day?')
    expect(answer(d, 'book Bo Ek', 'today').says).toMatch(/^How many nights from /)
    expect(answer(d, 'book Bo Ek', 'today for one night').reply!.draft).toMatchObject({ from: today, to: today + 1 })
  })

  it('is a sum also when a room has that number', async () => {
    const d = await desk()
    expect(answer(d, 'charge Elena for dinner', '110').says).toBe('Add $110.00 for Dinner to the bill of Elena Ruiz')
  })

  it('puts right what is shown: "no, cash", "no, until friday"', async () => {
    const d = await desk()
    const l = d.store.look
    for (const said of ['no, cash', 'no, in cash', 'wait, cash', 'no, she paid cash']) expect(answer(d, 'Mei paid 50', said).says, said).toBe('Record $50.00 from Mei Tanaka, in cash')
    // What was shown first does not wait any more.
    expect(d.now().list.map(x => x.asked)).not.toContain('Mei paid 50')
    expect(d.now().list).toHaveLength(4)
    // Each one in a hotel of its own: three closed rooms can be one too many for the guests who come.
    const day = l.day(l.today + 3)
    for (const said of [`no, until ${day}`, `until ${day}`, `no, only until ${day}`]) {
      const e = await desk()
      const [room] = e.store.look.types.flatMap(t => e.store.look.freeRooms(t.id, l.today, l.today + 5))
      expect(answer(e, `close ${room!.number}`, said).says, said).toContain(`Close ${room!.number} until ${day}`)
    }
  })

  it('says why it does not go that way, and never that it was not understood', async () => {
    const d = await desk()
    const l = d.store.look
    // A room that is free tonight, and that somebody has from a later night on.
    const taken = l.rooms.flatMap(r => (l.freeNow(r) && !l.closure(r.id) ? l.ahead(r.id).filter(s => s.from > l.today + 1).slice(0, 1).map(s => ({ r, s })) : []))
    expect(taken.length).toBeGreaterThan(0)
    for (const { r, s } of taken.slice(0, 4))
      for (const said of [`no, until ${l.day(s.to)}`, `only until ${l.day(s.to)}`]) {
        const x = answer(d, `close ${r.number}`, said)
        if (x.asked.state !== 'plan') continue
        expect(x.says, `${r.number} ${said}`).not.toContain('did not understand')
        // It names somebody who has this room by then.
        expect(l.ahead(r.id).some(y => x.says.includes(l.name(l.booking(y.bookingId)!))), `${r.number} ${said}: ${x.says}`).toBe(true)
      }
  })

  it('can say more than yes or no and is still one', async () => {
    const d = await desk()
    const { talk, open, last } = d
    for (const [question, said, state] of [
      ['refund Elena 20', 'no, cancel it', 'no'], ['refund Elena 20', 'No, thank you very much', 'no'], ['Mei paid 50', 'yes, by card', 'done'], ['message Elena Ruiz: your taxi is here', 'Yes, send it now', 'done'],
    ] as const) {
      talk.show(null)
      talk.ask(question)
      const { id } = open()!
      expect(talk.hints(said)[0]!.key, said).toBe(state === 'no' ? 'no' : 'yes')
      talk.ask(said)
      expect(talk.get(id)!.state, said).toBe(state)
      expect(last().id, said).toBe(id)
    }
  })

  it('is written down as it is, also when it begins like a question or with a no', async () => {
    const d = await desk()
    const { h } = d.store.look
    const [elena] = d.store.look.find('Elena Ruiz').bookings
    for (const text of ['No, the pool is closed today', 'No, but we can offer you a late check-out', 'No, not today', 'Yes, it is ready'])
      expect(answer(d, 'message Elena Ruiz', text).says.toLowerCase(), text).toContain(text.toLowerCase())
    for (const text of ['Is allergic to nuts', 'Does not eat pork', 'No stairs']) {
      answer(d, 'note for Elena', text)
      expect(d.store.look.h.by('notes', 'booking', elena!.id).at(-1)!.text).toBe(text)
    }
    // This could be an order too, so it is shown first.
    expect(answer(d, 'note for Elena', 'When she arrives, give her the letter')).toMatchObject({ state: 'plan', says: 'Add a note to Elena Ruiz: "When she arrives, give her the letter"' })
    const room = d.store.look.rooms.find(r => !h.by('notices', 'room', r.id).length)!
    for (const text of ['is leaking', 'does not flush']) {
      answer(d, `report ${room.number}`, text)
      expect(d.store.look.h.by('notices', 'room', room.id).at(-1)!.text.toLowerCase()).toContain(text)
    }
  })

  it('says what the money is for, also when it sounds like an order', async () => {
    const d = await desk()
    for (const what of ['Late check-out', 'Cleaning', 'Housekeeping', 'Book']) expect(answer(d, 'charge Elena 40', what).says).toBe(`Add $40.00 for ${what} to the bill of Elena Ruiz`)
  })

  it('that only says stop is written down nowhere', async () => {
    const d = await desk()
    const count = () => (['notes', 'notices', 'messages'] as const).map(t => d.store.look.h.all(t).length)
    const before = count()
    for (const [question, said] of [['report 118', 'stop, wrong room'], ['report 118', 'my mistake'], ['note for Elena', 'oops'], ['message Elena Ruiz', 'never mind, wrong guest']] as const) {
      expect(answer(d, question, said), said).toMatchObject({ state: 'no' })
      expect(count(), said).toEqual(before)
    }
  })

  it('that is a yes to something impossible says why, before Enter and after it', async () => {
    const { store, talk, last, open } = await desk()
    talk.ask(`${dirty(store.look)[0]!.number} is clean`)
    await until('it is saved', () => last().saved)
    talk.ask('oops')
    expect((await store.undo(store.state.getState().entries[0]!.id)).ok).toBe(true)
    expect(talk.hints('yes')).toMatchObject([{ kind: 'answer', text: 'That was already taken back.' }])
    talk.ask('yes')
    expect(open()).toMatchObject({ state: 'plan', plan: { error: 'That was already taken back.' } })
  })

  it('"yes" does not say which one, so the question stays', async () => {
    const d = await desk()
    const x = answer(d, 'refund Elena', 'yes')
    expect(x).toMatchObject({ state: 'answer', id: x.asked.id, reply: x.asked.reply })
  })

  it('comes before a guest whose name only looks like it', async () => {
    const { store, talk } = await desk()
    const b = store.look.staying()[0]!
    expect((await store.do([step('newBooking', { name: 'Elena Moves', type: b.typeId, from: store.look.today + 20, to: store.look.today + 21, people: 1 })])).ok).toBe(true)
    expect(store.look.find('move Elena').bookings.map(b => store.look.name(b))).toContain('Elena Moves')
    expect(talk.hints('move Elena')[0]).toMatchObject({ key: 'say', kind: 'answer' })
    // Who only says a name wants to see somebody.
    expect(talk.hints('Elena Moves')[0]).toMatchObject({ kind: 'open', text: 'Elena Moves' })
  })
})

describe('"stop"', () => {
  const lost = 'qwertz uiop asdf'
  it('is about what was done last, not about a question that Claude still thinks about', async () => {
    const { store } = await screen(await openDemo())
    const { talk, now, open, last } = talkOn(store, understand)
    const [room] = dirty(store.look)
    for (const word of ['stop', 'stop, wrong room', 'cancel that', 'no, that was wrong']) {
      talk.ask(lost)
      talk.show(null)
      talk.ask(`${room!.number} is clean`)
      await until('it is saved', () => last().saved)
      const [line] = talk.hints(word)
      expect(line, word).toMatchObject({ key: 'do', kind: 'asks', text: expect.stringContaining(`Marked ${room!.number} as "clean"`) })
      talk.ask(word)
      expect(open(), word).toMatchObject({ state: 'plan', reply: { say: line!.text } })
      expect(now().list.filter(x => x.state === 'thinking')).toMatchObject([{ asked: lost }])
      talk.ask('yes')
      await until('it is saved', () => last().saved && !store.state.getState().waiting)
      expect(store.look.room(room!.id)!.clean).toBe('dirty')
      now().list.forEach(x => talk.stop(x.id))
    }
  })

  it('keeps back a message that waits for the connection, however it is said', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const token = await openDemo()
    const { store, net, good, last: line } = await screen(token)
    const { talk, last } = talkOn(store, understand)
    for (const [word, minutes] of [['stop', 0], ['undo', 0], ['never mind', 0], ['no, wrong guest', 12]] as const) {
      net.ask = dead
      talk.ask('message Elena Ruiz: your taxi is here')
      talk.ask('yes')
      await pause(20)
      expect(store.state.getState()).toMatchObject({ waiting: 1, stuck: true })
      vi.setSystemTime(Date.now() + minutes * 60_000)
      expect(talk.hints(word)[0], word).toMatchObject({ kind: 'now', text: 'Take back: Sent a message to Elena Ruiz' })
      talk.ask(word)
      expect(last()).toMatchObject({ state: 'done', did: ['Undone: Sent a message to Elena Ruiz'] })
      expect(store.look.h.all('messages').some(m => m.text.includes('taxi'))).toBe(false)
      net.ask = good
      await until('all is saved', () => !store.state.getState().waiting)
      expect(last()).toMatchObject({ state: 'done', saved: true })
      expect(line()).toMatchObject({ state: 'saved', lines: ['Undone: Sent a message to Elena Ruiz'] })
    }
    expect((await truth(token)).all('messages').some(m => m.text.includes('taxi'))).toBe(false)
    expect((await truth(token)).version).toBe(1)
  })

  it('says so when the message was out already', async () => {
    const token = await openDemo()
    const { store, net, good } = await screen(token, { hears: false })
    const { talk, last } = talkOn(store, understand)
    // The server gets it. Then the network breaks, and nobody here hears of it.
    net.ask = async (path, body) => {
      await good(path, body)
      net.ask = dead
      throw new Away()
    }
    talk.ask('message Elena Ruiz: your taxi is here')
    talk.ask('yes')
    await until('it waits', () => store.state.getState().stuck)
    talk.ask('stop')
    net.ask = good
    await until('the answer', () => last().state === 'failed')
    expect(last()).toMatchObject({ asked: 'stop', error: 'A message that was sent cannot be taken back.' })
    expect(store.look.h.all('messages').filter(m => m.text.includes('taxi'))).toHaveLength(1)
  })

  it('ends exactly what is being thought about, not what was done before', async () => {
    const token = await openDemo()
    const { store } = await screen(token)
    const { talk, calls, now, open, last } = talkOn(store, understand)
    for (const word of ['stop', 'no, wait', 'Never mind!', 'cancel that', 'stop it please']) {
      talk.ask(`${dirty(store.look)[0]!.number} is clean`)
      await until('it is saved', () => last().saved)
      const { version } = store.look.h
      talk.ask(lost)
      expect(last().state).toBe('thinking')
      talk.ask(word)
      expect(open()).toMatchObject({ asked: lost, state: 'stopped' })
      calls.at(-1)!.end({ reply: { say: 'Too late.' } })
      await pause(10)
      expect(open()!.state).toBe('stopped')
      expect(store.look.h.version).toBe(version)
      expect(now().list.some(x => x.state === 'plan')).toBe(false)
    }
  })

  it('with more words behind it: they are read as a sentence of their own', async () => {
    const { store } = await screen(await openDemo())
    const { talk, calls, now, open } = talkOn(store, understand)
    const [room] = dirty(store.look)
    talk.ask(lost)
    talk.ask(`stop, ${room!.number} is clean`)
    expect(now().list).toMatchObject([{ asked: lost, state: 'stopped' }, { asked: `${room!.number} is clean`, state: 'done' }])
    talk.ask(lost)
    await until('Claude is asked', () => calls.length === 2)
    // Not understood here: "stopped" stays on the screen while Claude reads the rest.
    talk.ask('stop qwertz')
    expect(open()).toMatchObject({ asked: lost, state: 'stopped' })
    await until('Claude is asked', () => calls.length === 3)
    expect(calls[2]!.q.text).toBe('stop qwertz')
  })

  it('and "my mistake" only stops, and does not ask about something older that was done', async () => {
    const { store } = await screen(await openDemo())
    const { talk, now, last, open } = talkOn(store, understand)
    const [room] = dirty(store.look)
    talk.ask(`${room!.number} is clean`)
    await until('it is saved', () => last().saved)
    for (const words of ['stop, my mistake', 'no, sorry, that was wrong', 'no that was wrong', 'stop that was wrong', 'forget about it']) {
      talk.ask(lost)
      talk.ask(words)
      expect(now().list.filter(x => x.asked === lost).map(x => x.state), words).not.toContain('thinking')
      expect(open()!.state, words).toMatch(/stopped|answer/)
    }
    talk.ask(lost)
    expect(talk.hints('no that was wrong')).toMatchObject([{ text: 'Stop', sub: lost }])
    // Whoever says "undo" means it.
    expect(talk.hints('stop, undo')[0]).toMatchObject({ key: 'do', kind: 'asks' })
    talk.ask('stop, undo')
    expect(open()).toMatchObject({ asked: 'undo', state: 'plan', plan: { says: [`Take back: Marked ${room!.number} as "clean"`] } })
  })

  it('that comes too late offers to take back what was done', async () => {
    const token = await openDemo()
    const { store } = await screen(token)
    const { talk, last } = talkOn(store, understand)
    const [room] = dirty(store.look)
    talk.ask(`${room!.number} is clean`)
    talk.ask('stop, wrong room')
    expect(last()).toMatchObject({ state: 'plan', reply: { say: expect.stringContaining(`Marked ${room!.number} as "clean"`) } })
    talk.ask('yes')
    await until('it is saved', () => last().saved && !store.state.getState().waiting)
    expect((await truth(token)).get('rooms', room!.id)!.clean).toBe('dirty')
  })

  it('does not keep an order from being understood that only begins like it', async () => {
    const { store } = await screen(await openDemo())
    const { talk, now, calls } = talkOn(store, understand)
    talk.ask(lost)
    talk.ask('cancel the booking of somebody who wrote yesterday and send them a kind message')
    expect(now().list.map(x => x.state)).toEqual(['thinking', 'line'])
    expect(calls).toHaveLength(1)
  })
})

describe('a long text', () => {
  it('goes to Guest AI as it is, or not at all', async () => {
    const { store } = await screen(await openDemo())
    const { talk, calls, last } = talkOn(store)
    const list = (n: number) => 'Room by room. '.repeat(1000).slice(0, n - 1) + '!'
    talk.ask(list(LONGEST))
    expect(calls[0]!.q.text).toHaveLength(8000)
    talk.ask(list(LONGEST + 1))
    expect(last()).toMatchObject({ state: 'failed', error: 'This is too long to read at once: 8,001 letters. Send it in parts of up to 8,000 letters.' })
    expect(calls).toHaveLength(1)
  })
  it('does not keep the keys waiting', async () => {
    const { store } = await screen(await openDemo())
    const reader = vi.fn(read)
    const { talk } = talkOn(store, reader)
    expect(talk.hints('a'.repeat(5000))).toMatchObject([{ kind: 'ask', text: 'Ask Guest AI' }])
    expect(reader).not.toHaveBeenCalled()
    expect(talk.hints('a'.repeat(9000))[0]!.text).toMatch(/too long/)
    expect(talk.hints('a'.repeat(79) + '\u{1F642}'.repeat(100))[0]!.sub).toBe('a'.repeat(79) + '…')
  })
})

describe('the word "away"', () => {
  it('heals by itself when it was wrong', async () => {
    // Two tabs of one browser. The first one holds the line to the server.
    const queue: (() => Promise<unknown>)[] = []
    const locks = {
      async request(_: string, { signal }: { signal?: AbortSignal }, hold: () => Promise<void>) {
        await new Promise<void>((go, stop) => {
          queue.push(async () => go())
          signal?.addEventListener('abort', () => stop(new DOMException('', 'AbortError')))
          if (queue.length === 1) go()
        })
        await hold()
        queue.shift()
        void queue[0]?.()
      },
    }
    const sources: EventTarget[] = []
    vi.stubGlobal('navigator', { locks })
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
    vi.stubGlobal('EventSource', class extends EventTarget {
      constructor() {
        super()
        sources.push(this)
      }
      close() {}
    })
    const said: string[] = []
    const tab = (status?: (s: string) => void) => connectLive({ hotel: 'rose', who: 'lena manager', version: () => 1, change() {}, refresh: async () => {}, status })
    const one = tab()
    const two = tab(s => said.push(s))
    doors.push(one.close, two.close)
    await until('the line', () => sources.length === 1)
    const sign = () => sources[0]!.dispatchEvent(new MessageEvent('at', { data: JSON.stringify({ hotel: 'rose', who: 'lena manager', version: 1, every: 20_000, now: Date.now() }) }))
    sign()
    await until('live', () => said.at(-1) === 'live')
    // A tab that has just woken up tells everybody what it knew last.
    const stale = new BroadcastChannel('guest-ai live rose lena manager')
    stale.postMessage({ is: 'status', status: 'away', hidden: false })
    await until('away', () => said.at(-1) === 'away')
    sign()
    await until('live again', () => said.at(-1) === 'live')
    stale.close()
  })
})
