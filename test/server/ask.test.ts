// The way to Claude, with a small server on this computer in the place of Claude. No question ever leaves this computer in a test.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as works, POST as ask } from '@/app/api/ask/route'
import { POST as demo } from '@/app/api/demo/route'
import { POST as demoAs } from '@/app/api/demo/as/route'
import { iso } from '@/core/days'
import { Look } from '@/core/look'
import { askClaude, type Heard, type Progress } from '@/hotel/ask'
import { type Me } from '@/server/accounts'
import { raw } from '@/server/db'
import { mayAsk, streamAnswer } from '@/server/ask'
import { readHotel } from '@/server/hotel'
import { startFor } from '@/server/read'
import { longAgo } from './browsers'
import { addressAs, cookieOf, ownDatabase, until, whoHas } from './database'

ownDatabase()
const HOME = 'http://localhost:3700'

// ---- a small Claude
interface Asked {
  path: string
  headers: IncomingMessage['headers']
  body: { model: string; stream: boolean; system: { text: string }[]; messages: { role: string; content: unknown }[]; tools: { name: string }[]; [more: string]: unknown }
  gone: boolean
}
type Answer = (r: ServerResponse, asked: Asked) => void | Promise<void>
let asked: Asked[] = []
let answers: Answer[] = []
const server = createServer((q, r) => {
  let text = ''
  q.on('data', d => (text += String(d)))
  q.on('end', () => {
    const a: Asked = { path: q.url!, headers: q.headers, body: (text ? JSON.parse(text) : {}) as Asked['body'], gone: false }
    asked.push(a)
    r.on('close', () => (a.gone = !r.writableFinished))
    const next = answers.shift()
    if (next) void next(r, a)
    else r.writeHead(500, { 'content-type': 'application/json', 'x-should-retry': 'false' }).end('{"type":"error","error":{"type":"api_error","message":"not expected"}}')
  })
})
const event = (r: ServerResponse, type: string, more: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`)
type Part = { text: string } | { tool: string; input: string }
/** An answer in the pieces in which it really comes. cut: the line breaks before the end. */
const says = (parts: Part[], { stop = 'end_turn', cut = false } = {}): Answer => r => {
  r.writeHead(200, { 'content-type': 'text/event-stream' })
  event(r, 'message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })
  parts.forEach((p, index) => {
    event(r, 'content_block_start', { index, content_block: 'text' in p ? { type: 'text', text: '' } : { type: 'tool_use', id: `t${index}`, name: p.tool, input: {} } })
    const whole = 'text' in p ? p.text : p.input
    for (let i = 0; i < whole.length; i += 7) event(r, 'content_block_delta', { index, delta: 'text' in p ? { type: 'text_delta', text: whole.slice(i, i + 7) } : { type: 'input_json_delta', partial_json: whole.slice(i, i + 7) } })
    if (cut && index === parts.length - 1) return
    event(r, 'content_block_stop', { index })
  })
  // What was said so far still arrives.
  if (cut) return void setTimeout(() => r.destroy(), 20)
  event(r, 'message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } })
  event(r, 'message_stop', {})
  r.end()
}
const fails = (status: number, type: string, code?: string): Answer => r => void r.writeHead(status, { 'content-type': 'application/json', 'retry-after-ms': '1' }).end(JSON.stringify({ type: 'error', error: { type, message: 'secret details', ...(code && { details: { error_code: code } }) } }))

const old = { ...process.env }
beforeAll(async () => {
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.ANTHROPIC_API_KEY = 'only-a-test'
})
afterAll(() => {
  server.closeAllConnections()
  server.close()
  for (const k of ['ANTHROPIC_BASE_URL', 'ANTHROPIC_API_KEY', 'CLAUDE', 'CLAUDE_MODEL', 'CLAUDE_PER_DAY']) if (old[k] === undefined) delete process.env[k]
    else process.env[k] = old[k]
})
let errors: unknown[][] = []
beforeEach(() => {
  process.env.CLAUDE = 'on'
  delete process.env.CLAUDE_PER_DAY
  delete process.env.CLAUDE_MODEL
  asked = []
  answers = []
  errors = []
  vi.spyOn(console, 'error').mockImplementation((...a) => void errors.push(a))
})
afterEach(() => vi.restoreAllMocks())

// ---- a browser
const send = (door: (r: Request) => Promise<Response>, body: unknown, as = '', signal?: AbortSignal) => door(new Request(HOME + addressAs(as, door === demo || door === demoAs ? '/api/demo' : '/api/x'), { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:3700', cookie: as }, body: JSON.stringify(body), ...(signal && { signal }) }))
const open = async () => cookieOf(await send(demo, {}))
const visit = async (text: string, as: string, signal = new AbortController().signal): Promise<{ heard: Heard; seen: Progress[] }> => {
  const seen: Progress[] = []
  const heard = await askClaude({ text, context: { screen: 'today' } }, p => seen.push(p), signal, (_, o) => send(ask, JSON.parse(o!.body as string), as, o!.signal!))
  return { heard, seen }
}

describe('Claude, through the server', () => {
  it('is never asked unless it was switched on', async () => {
    const as = await open()
    for (const off of [undefined, '', 'off', '1', 'true']) {
      if (off === undefined) delete process.env.CLAUDE
      else process.env.CLAUDE = off
      const r = await send(ask, { text: 'Hello' }, as)
      expect(r.status).toBe(404)
      expect((await startFor((await whoHas(as))!))!.claude).toBe(false)
      expect(await (await works(new Request(HOME + addressAs(as, '/api/ask'), { headers: { cookie: as } }))).json()).toEqual({ on: false, works: false, why: '' })
    }
    expect(asked).toEqual([])
    process.env.CLAUDE = 'on'
    expect((await startFor((await whoHas(as))!))!.claude).toBe(true)
  })
  it('answers word by word, after looking things up', async () => {
    const as = await open()
    const me = (await whoHas(as))!
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    const b = l.staying()[0]!
    answers = [says([{ tool: 'find', input: JSON.stringify({ text: l.name(b) }) }], { stop: 'tool_use' }), says([{ text: `${l.name(b)} #${b.ref} stays in room ${l.roomOf(b)!.number}. Größe: 😀` }])]
    const { heard, seen } = await visit('Where is she?', as)
    expect(heard).toMatchObject({ reply: { say: `${l.name(b)} #${b.ref} stays in room ${l.roomOf(b)!.number}. Größe: 😀`, show: { booking: b.id } } })
    expect(seen[0]).toEqual({ doing: 'Thinking', text: '' })
    expect(seen).toContainEqual({ doing: `Looking at "${l.name(b)}"`, text: '' })
    expect(seen.length).toBeGreaterThan(6)
    expect(seen.at(-1)!.text).toBe('reply' in heard && heard.reply.say)

    expect(asked).toHaveLength(2)
    const [first, second] = asked
    expect(first!.path).toBe('/v1/messages')
    expect(first!.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01')
    expect(first!.body).toMatchObject({ model: 'claude-opus-5-6', stream: true, fallbacks: 'default', output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' } })
    for (const bad of ['temperature', 'top_p', 'thinking', 'tool_choice']) expect(first!.body).not.toHaveProperty(bad)
    expect(JSON.stringify(second!.body.messages.at(-1))).toContain(`#${b.ref} ${l.name(b)}`)
    expect(second!.body.messages.slice(0, 1)).toEqual(first!.body.messages)
    // Whoever asks, the address in their own account stays here.
    const all = JSON.stringify(asked)
    for (const g of l.h.all('guests')) if (g.email) expect(all.includes(g.email)).toBe(false)
  })
  it('hands over a plan that works, and nothing has happened', async () => {
    const as = await open()
    const me = (await whoHas(as))!
    const h = (await readHotel(me.hotelId))!
    const b = Look.at(h, Date.now()).staying()[0]!
    answers = [says([{ tool: 'propose', input: JSON.stringify({ steps: [{ job: 'note', args: { booking: `#${b.ref}`, text: 'Likes tea' } }] }) }], { stop: 'tool_use' })]
    const { heard } = await visit('She likes tea', as)
    expect(heard).toMatchObject({ reply: { unsure: true, steps: [{ job: 'note', args: { booking: b.id, text: 'Likes tea' } }] } })
    expect((await readHotel(me.hotelId))!.version).toBe(h.version)
  })
  it('takes a file along, and books everybody in it', async () => {
    const as = await open()
    const me = (await whoHas(as))!
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    const file = { name: 'group.pdf', type: 'application/pdf' as const, data: Buffer.from('%PDF-1.4 '.repeat(60_000)).toString('base64') }
    answers = [says([{ tool: 'book_list', input: JSON.stringify({ guests: [{ name: 'Anna Keller' }, { name: 'Bo Ek' }], from: iso(l.today + 40), to: iso(l.today + 42), people: 2 }) }], { stop: 'tool_use' })]
    const heard = await askClaude({ text: 'Book them', file }, () => {}, new AbortController().signal, (_, o) => send(ask, JSON.parse(o!.body as string), as, o!.signal!))
    expect(heard).toMatchObject({ reply: { unsure: true, steps: [{ job: 'newBooking' }, { job: 'newBooking' }] } })
    expect(asked[0]!.body.messages[0]!.content).toMatchObject([{ type: 'document', source: { data: file.data } }, { type: 'text' }])
    for (const bad of [{ ...file, type: 'text/html' }, { ...file, data: 'not base64!' }, { name: 'x' }]) expect((await send(ask, { text: 'Hi', file: bad }, as)).status).toBe(400)
  })
  it('finds a guest from years ago', async () => {
    const as = await open()
    const me = (await whoHas(as))!
    const h = (await readHotel(me.hotelId))!
    const out = h.all('bookings').find(b => b.status === 'out' && !Look.at(h, Date.now()).bill(b).due && h.by('bookings', 'guest', b.guestId).length === 1)!
    const name = h.get('guests', out.guestId)!.name
    const nights = out.to - out.from
    await longAgo(me.hotelId, out.id)
    ;(globalThis as { guestAiHotels?: Map<string, unknown> }).guestAiHotels!.delete(me.hotelId)
    expect((await readHotel(me.hotelId))!.get('bookings', out.id)).toBeFalsy()
    answers = [says([{ tool: 'find', input: JSON.stringify({ text: name }) }], { stop: 'tool_use' }), says([{ text: `#${out.ref} was here.` }])]
    const { heard } = await visit(`When was ${name} here?`, as)
    expect(JSON.stringify(asked[1]!.body.messages.at(-1))).toMatch(new RegExp(`#${out.ref} ${name} \\| left \\| .*, ${nights} night`))
    expect(heard).toMatchObject({ reply: { show: { booking: out.id } } })
  })
  it('hears about housekeeping only what housekeeping may see', async () => {
    const as = cookieOf(await send(demoAs, { role: 'cleaner' }, await open()))
    const me = (await whoHas(as))!
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    answers = [says([{ tool: 'rooms', input: '{}' }, { tool: 'cleaning', input: '{}' }, { tool: 'record', input: '{}' }], { stop: 'tool_use' }), says([{ text: 'Start with 118.' }])]
    await visit('What is next?', as)
    const all = JSON.stringify(asked)
    for (const b of [...l.staying(), ...l.arriving(), ...l.leaving()]) expect(all.includes(l.name(b)), l.name(b)).toBe(false)
    expect(asked[0]!.body.tools.map(t => t.name)).not.toContain('find')
    expect((await works(new Request(HOME + addressAs(as, '/api/ask'), { headers: { cookie: as } }))).status).toBe(403)
  })
})

describe('when something is wrong with the line', () => {
  it('asks again after an answer that broke off, and takes its words back', async () => {
    const as = await open()
    answers = [says([{ text: 'Half a sent' }], { cut: true }), says([{ tool: 'find', input: '{"text": "Ele' }], { stop: 'tool_use' }), says([{ text: 'Whole.' }])]
    const { heard, seen } = await visit('Hello', as)
    expect(heard).toMatchObject({ reply: { say: 'Whole.' } })
    expect(seen.some(s => s.text.startsWith('Half'))).toBe(true)
    expect(seen.at(-1)!.text).toBe('Whole.')
    expect(asked).toHaveLength(3)
  })
  it('says in plain words what is wrong, and keeps the details for the server', async () => {
    const as = await open()
    const DOWN = 'Claude cannot be reached right now. Try again in a moment. Nothing was changed.'
    const BAD = 'The connection to Claude does not work. Whoever set up Guest AI has to look at it. Nothing was changed.'
    const cases: [Answer, number, string][] = [
      [fails(529, 'overloaded_error'), 3, DOWN], [fails(500, 'api_error'), 3, DOWN], [fails(429, 'rate_limit_error'), 3, DOWN],
      [fails(401, 'authentication_error'), 1, BAD], [fails(402, 'billing_error'), 1, BAD], [fails(403, 'permission_error'), 1, BAD], [fails(404, 'not_found_error'), 1, BAD], [fails(400, 'invalid_request_error'), 1, BAD],
    ]
    for (const [a, times, say] of cases) {
      asked = []
      answers = [a, a, a, a]
      const { heard } = await visit('Hello', as)
      expect(heard).toEqual({ error: say })
      expect(asked.length).toBe(times)
    }
    expect(errors.length).toBe(cases.length)
    // It gives up in the end.
    for (const [a, say] of [[says([{ text: 'x' }], { cut: true }), DOWN], [says([{ text: 'x' }], { stop: 'max_tokens' }), 'I could not work that out. Try it in smaller steps. Nothing was changed.']] as const) {
      asked = []
      answers = [a, a, a, a]
      expect((await visit('Hello', as)).heard).toEqual({ error: say })
      expect(asked).toHaveLength(3)
    }
    // Too much work for Claude in the middle of an answer. The next try works.
    answers = [r => {
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      event(r, 'message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
      event(r, 'error', { error: { type: 'overloaded_error', message: 'Overloaded' } })
      r.end()
    }, says([{ text: 'Now.' }])]
    expect((await visit('Hello', as)).heard).toMatchObject({ reply: { say: 'Now.' } })
  })
  it('stops when the person goes away, also at Claude', async () => {
    const as = await open()
    const stop = new AbortController()
    answers = [(r, a) => {
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      event(r, 'ping', {})
      void a
    }]
    const waits = visit('Hello', as, stop.signal)
    await until(() => asked.length === 1)
    stop.abort(new Error('gone'))
    await expect(waits).rejects.toThrow('gone')
    await until(() => asked[0]!.gone)
    expect(errors).toEqual([])
  })
  it('stops after a while by itself, and when the server ends', async () => {
    const as = await open()
    const me = (await whoHas(as)) as Me
    const silent: Answer = r => void r.writeHead(200, { 'content-type': 'text/event-stream' }).write('event: ping\ndata: {"type":"ping"}\n\n')
    answers = [silent]
    const r = streamAnswer(me, { text: 'Hello', context: {}, before: [] }, new Request(`${HOME}/api/ask`), undefined, 300)
    expect(r.headers.get('cache-control')).toContain('no-transform')
    expect((await r.text()).trim().split('\n').map(x => JSON.parse(x) as unknown)).toEqual([{ doing: 'Thinking' }, { error: 'That took too long, so I stopped. Nothing was changed.' }])
    // On a busy computer the time can be over before the question has arrived at Claude.
    await until(() => asked.every(a => a.gone))

    answers = [silent, silent]
    const waits = visit('Hello from next door', as)
    const second = () => asked.find(a => JSON.stringify(a.body.messages).includes('Hello from next door'))
    await until(second)
    const before = process.listeners('SIGTERM')
    before.forEach(f => (f as () => void)())
    expect((await waits).heard).toEqual({ error: 'The server cannot be reached. Nothing was changed.' })
    await until(() => second()!.gone)
  })
  it('does not wait for a hotel that is gone', async () => {
    const as = await open()
    const me = (await whoHas(as)) as Me
    const r = streamAnswer({ ...me, hotelId: 'nowhere' }, { text: 'Hello', context: {}, before: [] }, new Request(`${HOME}/api/ask`))
    expect(await r.text()).toContain('This hotel is not here any more.')
    expect(asked).toEqual([])
  })
})

describe('who may ask, and how often', () => {
  it('only somebody who is signed in, with a complete question', async () => {
    expect((await visit('Hello', '')).heard).toEqual({ error: 'You are signed out.', signedOut: true })
    const as = await open()
    for (const bad of [{}, { text: '' }, { text: '   ' }, { text: 'x'.repeat(8001) }, { text: 'x', context: { screen: 'nowhere' } }, { text: 'x', context: { day: 1.5 } }, { text: 'x', before: Array(13).fill({ asked: 'a', said: 'b' }) }, { text: 'x', before: [{ asked: 1 }] }]) expect((await send(ask, bad, as)).status, JSON.stringify(bad).slice(0, 60)).toBe(400)
    expect(asked).toEqual([])
  })
  it('not more than a hotel needs, so that nobody can run up a bill', async () => {
    const as = await open()
    const [a, b] = [(await whoHas(as))!, (await whoHas(await open()))!]
    const t = Date.now()
    const often = async (me: Me, times: number, now = t) => {
      const all: unknown[] = []
      for (let i = 0; i < times; i++) all.push(await mayAsk(me, now).catch((e: Error) => e.constructor.name))
      return all
    }
    await raw('questions').deleteMany({})
    expect(await often(a, 14)).toEqual([...Array(12).fill(true), 'Busy', 'Busy'])
    process.env.CLAUDE_PER_DAY = '20'
    // 12 of the 20 that all demo hotels have today are used. The ones that were refused do not count.
    expect(await often(b, 10)).toEqual([...Array(8).fill(true), false, false])
    expect(await often(a, 1, t + 86_400_000)).toEqual([true])
    for (const none of ['0', '0.5']) {
      process.env.CLAUDE_PER_DAY = none
      const r = await send(ask, { text: 'Hello' }, await open())
      expect(r.status).toBe(429)
      expect(await r.json()).toEqual({ error: 'Guest AI has answered as many hard questions as it may today. Simple orders still work.' })
    }
    expect(asked).toEqual([])
  })
  it('a manager can see whether it works', async () => {
    const as = await open()
    const see = async () => (await works(new Request(HOME + addressAs(as, '/api/ask'), { headers: { cookie: as } }))).json()
    answers = [r => void r.writeHead(200, { 'content-type': 'application/json' }).end('{"type":"model","id":"claude-opus-5-6"}')]
    expect(await see()).toEqual({ on: true, works: true, why: '', model: 'Claude Opus 5.6' })
    expect(asked[0]!.path).toMatch(/^\/v1\/models\/claude-opus-5-6/)
    for (const [status, why] of [[401, 'There is no valid sign-in for Claude on this server.'], [402, 'This account has no credit left.'], [404, 'This account cannot use the model.'], [500, 'Claude cannot be reached right now.']] as const) {
      answers = [fails(status, 'x')]
      expect(await see()).toEqual({ on: true, works: false, why, model: 'Claude Opus 5.6' })
    }
  })
  it('is the model that whoever runs the server has chosen', async () => {
    const as = await open()
    const see = async () => (await works(new Request(HOME + addressAs(as, '/api/ask'), { headers: { cookie: as } }))).json()
    for (const [chosen, id, model, second] of [['sonnet', 'claude-sonnet-5-6', 'Claude Sonnet 5.6', true], [' Haiku ', 'claude-haiku-5-5', 'Claude Haiku 5.5', false], ['claude-fable-5-2', 'claude-fable-5-2', 'Claude Fable 5.2', true], ['Claude Opus 5.6', 'claude-opus-5-6', 'Claude Opus 5.6', true], ['', 'claude-opus-5-6', 'Claude Opus 5.6', true]] as const) {
      process.env.CLAUDE_MODEL = chosen
      asked = []
      answers = [says([{ text: 'Good morning.' }]), r => void r.writeHead(200, { 'content-type': 'application/json' }).end(`{"type":"model","id":"${id}"}`)]
      expect((await visit('Tell me something nice', as)).heard).toMatchObject({ reply: { say: 'Good morning.' } })
      expect(asked[0]!.body).toMatchObject({ model: id, output_config: { effort: 'medium' } })
      expect(asked[0]!.body).toHaveProperty('tools')
      // Haiku has no second model, and a request that asks for one is wrong.
      expect('fallbacks' in asked[0]!.body).toBe(second)
      expect(String(asked[0]!.headers['anthropic-beta'] ?? '').includes('server-side-fallback')).toBe(second)
      expect(await see()).toEqual({ on: true, works: true, why: '', model })
      expect(asked[1]!.path).toContain(`/v1/models/${id}`)
    }
    expect(errors).toEqual([])
  })
  it('answers with the usual model when the chosen one is not known, and says so once in the log', async () => {
    const as = await open()
    process.env.CLAUDE_MODEL = 'gpt'
    answers = [says([{ text: 'Yes.' }]), says([{ text: 'Yes.' }])]
    for (const q of ['Tell me something nice', 'And one more']) expect((await visit(q, as)).heard).toMatchObject({ reply: { say: 'Yes.' } })
    expect(asked.map(a => a.body.model)).toEqual(['claude-opus-5-6', 'claude-opus-5-6'])
    expect(errors).toHaveLength(1)
    expect(String(errors[0])).toContain('CLAUDE_MODEL is "gpt"')
  })
})
