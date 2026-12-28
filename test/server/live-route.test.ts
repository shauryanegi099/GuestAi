// The live address with real people behind it: who may listen, and what each of them hears.
import { expect, test } from 'vitest'
import { GET } from '@/app/api/live/route'
import { step } from '@/core/jobs'
import type { Saved } from '@/core/types'
import { savedFor } from '@/core/view'
import { endSession, startSession } from '@/server/accounts'
import { query } from '@/server/db'
import { openDemo } from '@/server/demo'
import { act, readHotel } from '@/server/hotel'
import { listeners } from '@/server/live'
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
