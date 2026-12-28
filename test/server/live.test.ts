import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { query, tx } from '@/server/db'
import { announce, askAgain, listeners, live, type Gate, type Guest } from '@/server/live'
import { ownDatabase, until } from './database'

const db = ownDatabase({ empty: true })

/** One browser: opens the stream and collects what arrives. */
async function browser(gate: Gate) {
  const gone = new AbortController()
  const answer = await live(new Request('http://hotel.test/api/live', { signal: gone.signal }), gate)
  const got: [string, unknown][] = []
  let ended = false
  const reader = answer.body!.pipeThrough(new TextDecoderStream()).getReader()
  void (async () => {
    let text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      text += value
      for (let end = text.indexOf('\n\n'); end >= 0; end = text.indexOf('\n\n')) {
        const [, name, data] = /^event: (.*?)\ndata: (.*)$/s.exec(text.slice(0, end))!
        const said = JSON.parse(data!) as { now?: number }
        // The time of the server comes with every sign of life, and is never the same twice.
        if (name === 'at' && Math.abs(said.now! - Date.now()) < 60_000) delete said.now
        got.push([name!, said])
        text = text.slice(end + 2)
      }
    }
    ended = true
  })()
  return { got, answer, leave: () => gone.abort(), cancel: () => reader.cancel(), ended: () => ended }
}
// Every test has hotels of its own, because an announcement can still be on its way when a test ends.
let rose = 'rose'
beforeEach(() => void (rose = `rose ${randomUUID()}`))
const guest = (hotel: string, version = 1): Guest => ({ hotel, version, person: 'lena', session: randomUUID(), kind: 'manager', view: body => body })
const at =
  (hotel: string, version = 1): Gate =>
  async () => guest(hotel, version)
/** What a browser is told about the newest version. */
const newest = (version: number, who = 'lena manager') => ['at', { hotel: rose, who, version, every: 20_000 }]
const say = (hotel: string, version: number, body: unknown) => tx(sql => announce(sql, { hotel, version, body }))
const open: { leave: () => void }[] = []
const visit = async (gate: Gate) => {
  const b = await browser(gate)
  open.push(b)
  await until(() => b.got.length > 0 || b.ended())
  return b
}
afterEach(async () => {
  vi.useRealTimers()
  open.splice(0).forEach(b => b.leave())
  await until(() => listeners() === 0)
})

test('a change reaches every browser of that hotel, in order, and no other', async () => {
  const [a, b, c] = await Promise.all([visit(at(rose, 4)), visit(at(rose, 4)), visit(at('lily', 9))])
  await wait(100) // the first listener also opens the connection to PostgreSQL
  await say(rose, 5, { text: 'Zoë moved to 215' })
  await say(rose, 6, [1, null])
  await until(() => a.got.length === 3 && b.got.length === 3)
  expect(a.got).toEqual([
    newest(4),
    ['change', { hotel: rose, version: 5, body: { text: 'Zoë moved to 215' } }],
    ['change', { hotel: rose, version: 6, body: [1, null] }],
  ])
  expect(b.got).toEqual(a.got)
  expect(c.got).toHaveLength(1)
  expect(a.answer.headers.get('content-type')).toContain('text/event-stream')
})

test('long changes and every kind of letter arrive whole', async () => {
  const a = await visit(at(rose))
  const body = { text: 'Ünï → 日本 👩‍👩‍👧 "quoted" \\ back {a,b} \n\r\t \u0000 \u2028 '.repeat(2000), list: Array.from({ length: 3000 }, (_, i) => i) }
  await Promise.all([say(rose, 2, body), say('lily', 2, body)])
  await say(rose, 3, 'after')
  await until(() => a.got.length === 3)
  expect(a.got[1]).toEqual(['change', { hotel: rose, version: 2, body }])
  expect(a.got[2]).toEqual(['change', { hotel: rose, version: 3, body: 'after' }])
})

test('a change that is too large to send is announced without its content', async () => {
  const a = await visit(at(rose))
  await say(rose, 2, 'x'.repeat(600_000))
  await until(() => a.got.length === 2)
  expect(a.got[1]).toEqual(newest(2))
})

test('everybody receives only what they may see, and one who cannot be served does not disturb the others', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = await visit(async () => ({
    ...guest(rose),
    kind: 'broken',
    view: () => {
      throw new Error('no')
    },
  }))
  const cleaner = await visit(async () => ({ ...guest(rose), person: 'amira', kind: 'cleaner', view: body => ({ room: (body as { room: string }).room }) }))
  const manager = await visit(at(rose))
  await say(rose, 2, { room: '215', guest: 'Zoë' })
  await until(() => cleaner.got.length === 2 && manager.got.length === 2)
  expect(cleaner.got).toEqual([newest(1, 'amira cleaner'), ['change', { hotel: rose, version: 2, body: { room: '215' } }]])
  expect(manager.got[1]).toEqual(['change', { hotel: rose, version: 2, body: { room: '215', guest: 'Zoë' } }])
  expect(broken.got).toHaveLength(1)
  expect(error).toHaveBeenCalledTimes(1)
  error.mockRestore()
})

test('what was not saved is not announced', async () => {
  const a = await visit(at(rose))
  await tx(async sql => {
    await announce(sql, { hotel: rose, version: 2, body: 'never' })
    throw new Error('no')
  }).catch(() => {})
  await say(rose, 2, 'saved')
  await until(() => a.got.length === 2)
  expect(a.got[1]).toEqual(['change', { hotel: rose, version: 2, body: 'saved' }])
})

test('nobody signed in: says so and ends', async () => {
  const a = await visit(async () => null)
  await until(a.ended)
  expect(a.got).toEqual([['bye', { why: 'signed-out' }]])
  expect(listeners()).toBe(0)
})

test('gives a sign of life with the newest version, and stops for a person who lost access', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  let seat: Awaited<ReturnType<Gate>> = guest(rose)
  let away = false
  const a = await visit(async () => {
    if (away) throw new Error('no database')
    return seat
  })
  // By now she has become a cleaner. Her pages learn that from the name.
  seat = { ...guest(rose, 7), kind: 'cleaner', view: () => 'less' }
  vi.advanceTimersByTime(20_000)
  await until(() => a.got.length === 2)
  expect(a.got[1]).toEqual(newest(7, 'lena cleaner'))

  // The database is away for a moment. That is no reason to hang up.
  away = true
  vi.advanceTimersByTime(20_000)
  await until(() => a.got.length === 3)
  expect(a.got[2]).toEqual(a.got[1])
  await say(rose, 8, 'everything')
  await until(() => a.got.length === 4)
  expect(a.got[3]).toEqual(['change', { hotel: rose, version: 8, body: 'less' }])

  away = false
  seat = null
  vi.advanceTimersByTime(20_000)
  await until(a.ended)
  expect(a.got.at(-1)).toEqual(['bye', { why: 'signed-out' }])
})

test('a browser that leaves is forgotten, however it leaves', async () => {
  const all = await Promise.all(Array.from({ length: 30 }, () => visit(at(rose))))
  expect(listeners()).toBe(30)
  all.slice(15).forEach(b => b.leave())
  await Promise.all(all.slice(0, 15).map(b => b.cancel()))
  await until(() => listeners() === 0)

  // Gone before the answer was even there.
  const early = new AbortController()
  const answer = live(new Request('http://hotel.test/api/live', { signal: early.signal }), async () => {
    early.abort()
    return guest(rose)
  })
  await (await answer).body!.cancel()
  expect(listeners()).toBe(0)
})

test('a browser that does not read is let go', async () => {
  const stays = await live(new Request('http://hotel.test/api/live'), at(rose))
  await stays.body!.cancel()
  expect(listeners()).toBe(0)

  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const answer = await live(new Request('http://hotel.test/api/live'), at(rose))
  const late = await live(new Request('http://hotel.test/api/live'), at(rose))
  const good = await visit(at(rose))
  await until(() => listeners() === 3)
  for (let v = 2; v < 12; v++) await say(rose, v, 'x'.repeat(200_000))
  await until(() => good.got.some(([, x]) => (x as { version: number }).version === 11))
  expect(good.got.filter(([name]) => name === 'change')).toHaveLength(10)
  // Only the first change waits for a browser that does not read, and after that nothing but numbers.
  const reader = late.body!.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  while (!text.includes('"version":11')) text += (await reader.read()).value
  expect(text.match(/event: change/g)).toHaveLength(1)
  expect(text.length).toBeLessThan(202_000)
  await reader.cancel()
  vi.advanceTimersByTime(20_000)
  await until(() => good.got.some(([name], i) => i && name === 'at'))
  expect(listeners()).toBe(2)
  vi.advanceTimersByTime(20_000)
  await until(() => listeners() === 1)
  expect(good.ended()).toBe(false)
  await answer.body!.cancel()
})

test('one browser cannot open lines without end, and a line does not stay for ever', async () => {
  const session = randomUUID()
  const mine: Gate = async () => ({ ...guest(rose), session })
  const other = await visit(at(rose))
  const lines: Awaited<ReturnType<typeof browser>>[] = []
  for (let i = 0; i < 20; i++) lines.push(await visit(mine))
  await until(() => lines.filter(l => l.ended()).length === 12)
  expect(listeners()).toBe(9)
  // The oldest ones went, and nobody else's.
  expect(lines.map(l => l.ended())).toEqual(Array.from({ length: 20 }, (_, i) => i < 12))
  expect(lines[0]!.got.at(-1)).toEqual(['bye', { why: 'busy' }])
  expect(other.ended()).toBe(false)
  expect((await live(new Request('http://hotel.test/api/live', { method: 'HEAD' }), mine)).body).toBeNull()
  expect(listeners()).toBe(9)

  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  const late = await visit(at(rose))
  vi.setSystemTime(Date.now() + 13 * 3_600_000)
  vi.advanceTimersByTime(20_000)
  await until(late.ended)
  expect(late.got.at(-1)).toEqual(['bye', { why: 'restart' }])
})

test('whoever loses a right hears nothing more from that moment on', async () => {
  let is: Guest | null = guest(rose)
  const open: (() => void)[] = []
  let slow = false
  const a = await visit(async () => {
    if (slow) await new Promise<void>(done => open.push(done))
    return is
  })
  const b = await visit(async () => ({ ...guest(rose), person: 'marco' }))
  await say(rose, 2, 'before')
  await until(() => a.got.length === 2)
  slow = true
  is = null
  await tx(async sql => {
    await askAgain(sql, rose, 'lena')
    await announce(sql, { hotel: rose, version: 3, body: 'lena was removed' })
  })
  await say(rose, 4, 'secret')
  await until(() => b.got.length === 4)
  // Nobody knows yet who she is, and until then she hears nothing.
  expect(a.got).toHaveLength(2)
  open.forEach(done => done())
  await until(a.ended)
  expect(a.got.slice(2)).toEqual([['bye', { why: 'signed-out' }]])
  expect(b.ended()).toBe(false)
})

test('whoever gets another role learns at once how far the hotel is', async () => {
  let is = guest(rose)
  const a = await visit(async () => is)
  is = { ...is, version: 2, kind: 'cleaner', view: () => 'less' }
  await tx(async sql => {
    await askAgain(sql, rose, 'lena')
    await announce(sql, { hotel: rose, version: 2, body: 'lena is a cleaner now' })
  })
  await until(() => a.got.length > 1)
  await say(rose, 3, 'names')
  await until(() => a.got.some(([, x]) => (x as { version: number }).version === 3))
  expect(JSON.stringify(a.got)).not.toMatch(/names|is a cleaner now/)
  expect(a.got).toContainEqual(newest(2, 'lena cleaner'))
  expect(a.got.at(-1)).toEqual(['change', { hotel: rose, version: 3, body: 'less' }])
})

test('when the connection to PostgreSQL was lost, every browser is told where things stand', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  let version = 1
  const a = await visit(async () => guest(rose, version))
  await query(`select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'guest-ai listen' and datname = $1`, [db.name])
  version = 2
  await until(() => a.got.length === 2)
  expect(a.got[1]).toEqual(newest(2))
  await say(rose, 3, 'and on it goes')
  await until(() => a.got.length === 3)
  expect(a.got[2]![0]).toBe('change')
  warn.mockRestore()
})
