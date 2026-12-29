// The live address with real people behind it: who may listen, and what each of them hears.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { GET } from '@/app/api/live/route'
import { step } from '@/core/jobs'
import type { Saved } from '@/core/types'
import { savedFor } from '@/core/view'
import { endSession, startSession } from '@/server/accounts'
import { query } from '@/server/db'
import { openDemo } from '@/server/demo'
import { act, readHotel } from '@/server/hotel'
import { listeners, type News } from '@/server/live'
import { ownDatabase, until, whoHas } from './database'

ownDatabase()

/** Opens the address the way a browser does, and collects what it says. */
async function listenAs(cookie: string) {
  const gone = new AbortController()
  const answer = await GET(new Request(`http://localhost:3700/api/live${cookie.includes('demo=') ? '?demo' : ''}`, { headers: { cookie }, signal: gone.signal }))
  const heard = { text: '', leave: () => gone.abort() }
  void answer.body!.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({ write: t => void (heard.text += t) }))
  await until(() => heard.text.includes('\n\n'))
  return heard
}
const last = (text: string) => JSON.parse(text.trimEnd().split('\ndata: ').at(-1)!) as { version: number; body: Saved }

test('nobody hears anything without a session', async () => {
  for (const cookie of ['', 'guest=', 'guest=nonsense', `guest=${'x'.repeat(43)}`]) expect((await listenAs(cookie)).text).toBe('event: bye\ndata: {"why":"signed-out"}\n\n')
  const token = await openDemo()
  await endSession(token)
  expect((await listenAs(`demo=${token}`)).text).toContain('signed-out')
  expect(listeners()).toBe(0)
})

test('a manager hears everything, a cleaner nothing about guests, and another hotel nothing at all', async () => {
  const [token, other] = [await openDemo(), await openDemo()]
  const lena = (await whoHas(token))!
  const [manager, cleaner, stranger] = await Promise.all([listenAs(`theme=1; demo=${token}`), listenAs(`demo=${await startSession({ query }, lena.hotelId, 'amira')}`), listenAs(`demo=${other}`)])
  expect(manager.text.replace(/"now":\d{13}/, '"now":0')).toBe(`event: at\ndata: {"hotel":"${lena.hotelId}","who":"lena manager","version":1,"every":20000,"now":0}\n\n`)
  expect(cleaner.text).toContain('"who":"amira cleaner"')

  const booking = (await readHotel(lena.hotelId))!.all('bookings').find(b => b.status === 'in')!
  const order = { seed: 'a1b2c3d4e5f6g7', expect: [] as string[], via: 'hand' as const, steps: [step('note', { booking: booking.id, text: 'Allergic to nuts' })] }
  // The first answer is the sentence, the second one does it.
  const asked = await act(lena.hotelId, lena, order)
  const done = await act(lena.hotelId, lena, { ...order, expect: asked.ok ? [] : asked.ask! })
  expect(done.ok).toBe(true)
  await until(() => manager.text.includes('event: change') && cleaner.text.includes('event: change'))

  expect(last(manager.text)).toMatchObject({ version: 2, body: done.ok && done.saved[0] })
  expect(manager.text).toContain('Allergic to nuts')
  expect(last(cleaner.text)).toEqual({ ...last(manager.text), body: savedFor('cleaner', last(manager.text).body) })
  expect(cleaner.text).not.toContain('Allergic')
  expect(stranger.text).not.toContain('change')
  for (const x of [manager, cleaner, stranger]) x.leave()
  await until(() => listeners() === 0)
})

describe('where the server sleeps between two answers, the browsers ask', () => {
  afterEach(() => void vi.unstubAllEnvs())

  /** What a browser hears that has the hotel as it was in this version. */
  const askAs = async (cookie: string, from: number | string) => {
    const answer = await GET(new Request(`http://localhost:3700/api/live?${cookie.includes('demo=') ? 'demo&' : ''}from=${from}`, { headers: { cookie, accept: 'application/json' } }))
    expect(answer.headers.get('cache-control')).toBe('no-store')
    return (await answer.json()) as News
  }
  async function hotel() {
    vi.stubEnv('LIVE', 'asks')
    const token = await openDemo()
    const lena = (await whoHas(token))!
    const booking = (await readHotel(lena.hotelId))!.all('bookings').find(b => b.status === 'in')!
    let n = 0
    const note = async (text: string) => {
      const order = { seed: `a1b2c3d4e5f6g${n++}`, expect: [] as string[], via: 'hand' as const, steps: [step('note', { booking: booking.id, text })] }
      const asked = await act(lena.hotelId, lena, order)
      const done = await act(lena.hotelId, lena, { ...order, expect: asked.ok ? [] : asked.ask! })
      if (!done.ok) throw new Error(done.error)
      return done.saved[0]!
    }
    return { lena, manager: `demo=${token}`, cleaner: `demo=${await startSession({ query }, lena.hotelId, 'amira')}`, note }
  }

  test('nobody hears anything without a session', async () => {
    vi.stubEnv('LIVE', 'asks')
    for (const cookie of ['', 'guest=nonsense', `demo=${'x'.repeat(43)}`]) expect(await askAs(cookie, 1)).toEqual({ bye: 'signed-out' })
  })

  test('each hears what is new since their version, cut to what they may see', async () => {
    const { lena, manager, cleaner, note } = await hotel()
    expect(await askAs(manager, 1)).toEqual({ at: { hotel: lena.hotelId, who: 'lena manager', version: 1, every: 20_000, now: expect.any(Number) }, changes: [] })
    const saved = [await note('Allergic to nuts'), await note('Comes by train')]

    const heard = await askAs(manager, 1)
    expect(heard.at!.version).toBe(3)
    expect(heard.changes).toEqual(saved.map(body => ({ hotel: lena.hotelId, version: body.version, body })))
    expect((await askAs(manager, 2)).changes!.map(c => c.version)).toEqual([3])
    expect((await askAs(manager, 3)).changes).toEqual([])
    const less = await askAs(cleaner, 1)
    expect(less.changes!.map(c => c.body)).toEqual(saved.map(body => savedFor('cleaner', body)))
    expect(JSON.stringify(less)).not.toContain('Allergic')
    // Nobody keeps a line open.
    expect(listeners()).toBe(0)
  })

  test('whoever is far behind, ahead, or says nonsense only hears how far the hotel is', async () => {
    const { lena, manager, note } = await hotel()
    await note('Allergic to nuts')
    for (const from of [0, -5, 2, 9, 1e300, 'x', '1;drop', '']) expect(await askAs(manager, from)).toMatchObject({ at: { version: 2 }, changes: [] })
    await query('update hotels set version = 100 where id = $1', [lena.hotelId])
    expect(await askAs(manager, 1)).toMatchObject({ at: { version: 100 }, changes: [] })
  })

  test('only the last minutes are kept, and nothing of somebody whose details were removed', async () => {
    const { lena, note } = await hotel()
    const kept = async () => (await query<{ version: number }>('select version from news where hotel_id = $1 order by version', [lena.hotelId])).rows.map(r => r.version)
    await note('Allergic to nuts')
    await note('Comes by train')
    expect(await kept()).toEqual([2, 3])
    await query('update news set at = at - 700000 where hotel_id = $1 and version = 2', [lena.hotelId])
    await note('Likes tea')
    expect(await kept()).toEqual([3, 4])

    const h = (await readHotel(lena.hotelId))!
    const guest = h.all('guests').find(g => h.by('bookings', 'guest', g.id).length > 0 && h.by('bookings', 'guest', g.id).every(b => b.status === 'out') && !g.forgotten)!
    const order = { seed: 'z1b2c3d4e5f6g7', expect: [] as string[], via: 'hand' as const, steps: [step('forget', { guest: guest.id })] }
    const asked = await act(lena.hotelId, lena, order)
    const done = await act(lena.hotelId, lena, { ...order, expect: asked.ok ? [] : asked.ask! })
    expect(done).toMatchObject({ ok: true })
    await until(async () => (await query('select 1 from removals where hotel_id = $1', [lena.hotelId])).rows.length === 0)
    expect((await kept()).every(v => v >= 5)).toBe(true)
    expect(JSON.stringify((await query('select body from news where hotel_id = $1', [lena.hotelId])).rows)).not.toContain(guest.name)
  })
})
