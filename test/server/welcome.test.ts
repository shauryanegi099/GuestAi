// The first conversation with Guest AI: what it answers without Claude, how it asks Claude, and how it speaks with a voice of Google. No question and no sentence ever leaves this computer in a test.
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as speak } from '@/app/api/voice/route'
import { POST as ask } from '@/app/api/welcome/route'
import { factFor } from '@/guide/facts'
import { raw } from '@/server/db'
import { voiceIsOn } from '@/server/voice'
import { ownDatabase } from './database'

ownDatabase()
const HOME = 'http://localhost:3700'
let place = 0
/** Everybody comes from somewhere else, unless the test says who it is. */
const send = (door: (r: Request) => Promise<Response>, body: unknown, from = `10.1.0.${++place}`) => door(new Request(`${HOME}/api/x`, { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:3700', 'x-forwarded-for': from }, body: JSON.stringify(body) }))
const question = (text: string, more: object = {}) => ({ text, asks: 'hotel', met: { name: 'Maya' }, before: [], ...more })
const countOf = async (who: string) => (await raw('questions').findOne({ who }))?.asked ?? 0

// ---- a small Claude
let asked: { headers: IncomingMessage['headers']; body: Record<string, unknown> & { messages: { role: string; content: string }[]; system: { text: string }[] } }[] = []
let answer: { text: string; stop?: string } | number = 500
const server = createServer((q, r) => {
  let text = ''
  q.on('data', d => (text += String(d)))
  q.on('end', () => {
    asked.push({ headers: q.headers, body: JSON.parse(text) as (typeof asked)[number]['body'] })
    if (typeof answer === 'number') return r.writeHead(answer, { 'content-type': 'application/json', 'x-should-retry': 'false' }).end('{"type":"error","error":{"type":"api_error","message":"secret details"}}')
    const event = (type: string, more: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`)
    r.writeHead(200, { 'content-type': 'text/event-stream' })
    event('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
    event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: answer.text } })
    event('content_block_stop', { index: 0 })
    event('message_delta', { delta: { stop_reason: answer.stop ?? 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } })
    event('message_stop', {})
    r.end()
  })
})
const NAMES = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_API_KEY', 'CLAUDE', 'GOOGLE_TTS_KEY', 'GOOGLE_TTS_VOICE']
const old = { ...process.env }
beforeAll(async () => {
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.ANTHROPIC_API_KEY = 'only-a-test'
})
afterAll(() => {
  server.closeAllConnections()
  server.close()
  for (const k of NAMES) if (old[k] === undefined) delete process.env[k]
    else process.env[k] = old[k]
})
let errors: unknown[][] = []
beforeEach(() => {
  for (const k of ['CLAUDE', 'GOOGLE_TTS_KEY', 'GOOGLE_TTS_VOICE']) delete process.env[k]
  asked = []
  errors = []
  vi.spyOn(console, 'error').mockImplementation((...a) => void errors.push(a))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a question on the welcome page', () => {
  it('has a true answer without Claude, and nobody is asked', async () => {
    const r = await send(ask, question('What does it cost?'))
    expect(await r.json()).toEqual({ ok: true, say: factFor('What does it cost?'), answer: '' })
    expect(asked).toEqual([])
    expect(await countOf('welcome')).toBe(0)
  })
  it('goes to Claude with the facts and what was said before, and nothing else', async () => {
    process.env.CLAUDE = 'on'
    answer = { text: JSON.stringify({ say: '  I tidy up\n your day.  ', answer: 'Casa Prova' }) }
    const r = await send(ask, question('Casa Prova. What do you do?', { before: [{ said: 'Who are you?', say: 'I am Guest AI.' }] }))
    expect(await r.json()).toEqual({ ok: true, say: 'I tidy up your day.', answer: 'Casa Prova' })
    expect(asked).toHaveLength(1)
    const { headers, body } = asked[0]!
    expect(headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01')
    expect(body).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', output_config: { effort: 'low', format: { type: 'json_schema' } } })
    expect(body).not.toHaveProperty('tools')
    expect(body.messages.map(m => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(body.messages.at(-1)!.content).toContain('name: Maya')
    expect(body.messages.at(-1)!.content).toContain('They said: Casa Prova. What do you do?')
    expect(body.system[0]!.text).toContain('Never invent a price')
  })
  it('goes to the model that was chosen', async () => {
    process.env.CLAUDE = 'on'
    process.env.CLAUDE_MODEL = 'haiku'
    try {
      answer = { text: '{"say":"Yes.","answer":""}' }
      expect(await (await send(ask, question('Who are you?'))).json()).toMatchObject({ say: 'Yes.' })
      expect(asked[0]!.body).toMatchObject({ model: 'claude-haiku-5-5', output_config: { effort: 'low', format: { type: 'json_schema' } } })
      expect(asked[0]!.body).not.toHaveProperty('fallbacks')
      expect(asked[0]!.headers['anthropic-beta'] ?? '').not.toContain('fallback')
    } finally {
      delete process.env.CLAUDE_MODEL
    }
  })
  it('tells Claude what is asked about Cloudbeds, and that it never wants to hear the key', async () => {
    process.env.CLAUDE = 'on'
    answer = { text: '{"say":"Yes.","answer":"later"}' }
    for (const asks of ['uses', 'bring', 'key']) await send(ask, question('Hm.', { asks }))
    expect(asked.map(a => a.body.messages.at(-1)!.content.split('\n').find(l => l.startsWith('The open question')))).toEqual([expect.stringContaining('whether they use Cloudbeds'), expect.stringContaining('bring everything over'), expect.stringContaining('never ask them to say it')])
  })
  it('is answered from the facts when Claude fails, declines or says something else', async () => {
    process.env.CLAUDE = 'on'
    for (const bad of [500, 429, { text: '{"say":"half', stop: 'max_tokens' }, { text: '', stop: 'refusal' }, { text: 'no json' }, { text: '{"answer":"x"}' }, { text: '{"say":"  "}' }]) {
      answer = bad
      const r = await send(ask, question('Is my data safe?'))
      expect(r.status).toBe(200)
      expect(await r.json()).toEqual({ ok: true, say: factFor('Is my data safe?'), answer: '' })
    }
    // Whoever runs the server reads why. The visitor never does.
    expect(JSON.stringify(errors)).toContain('Claude did not answer')
  })
  it('does not go to Claude endlessly, neither from one place nor in one day', async () => {
    process.env.CLAUDE = 'on'
    answer = { text: '{"say":"Yes.","answer":""}' }
    const says = await Promise.all(Array.from({ length: 14 }, async () => ((await (await send(ask, question('Who are you?'), '10.9.9.9')).json()) as { say: string }).say))
    expect(says.filter(x => x === 'Yes.')).toHaveLength(10)
    await raw('questions').updateMany({ who: 'welcome' }, { $set: { asked: 400 } })
    asked = []
    expect(await (await send(ask, question('Who are you?'))).json()).toEqual({ ok: true, say: factFor('Who are you?'), answer: '' })
    expect(asked).toEqual([])
  })
  it('takes only what the page sends', async () => {
    for (const bad of [question(''), question('x'.repeat(401)), question('Hi', { asks: 'password' }), question('Hi', { met: { name: 'x'.repeat(81) } }), question('Hi', { met: { secret: 'x' } }), question('Hi', { before: Array.from({ length: 5 }, () => ({ said: 'a', say: 'b' })) }), question('Hi', { more: 1 }), null, []]) expect((await send(ask, bad)).status).toBe(400)
  })
})

describe('the voice', () => {
  const google = (reply: () => Response) => {
    const calls: { url: string; headers: Record<string, string>; body: unknown }[] = []
    vi.stubGlobal('fetch', (url: string, o: RequestInit) => {
      calls.push({ url, headers: o.headers as Record<string, string>, body: JSON.parse(o.body as string) })
      return Promise.resolve(reply())
    })
    return calls
  }
  const sound = () => Response.json({ audioContent: Buffer.from('a song').toString('base64') })

  it('is the one of the browser as long as there is no key', async () => {
    const calls = google(sound)
    expect(voiceIsOn()).toBe(false)
    expect((await send(speak, { text: 'Hello.' })).status).toBe(404)
    expect(calls).toEqual([])
  })
  it('is one of Google with a key, which never leaves the server, and the same sentence is asked for once', async () => {
    process.env.GOOGLE_TTS_KEY = 'only-a-test-key'
    const calls = google(sound)
    for (let i = 0; i < 3; i++) {
      const r = await send(speak, { text: 'Hello, I am Guest AI.' })
      expect(r.headers.get('content-type')).toBe('audio/mpeg')
      expect(await r.text()).toBe('a song')
      expect(JSON.stringify([...r.headers])).not.toContain('only-a-test-key')
    }
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://texttospeech.googleapis.com/v1/text:synthesize')
    expect(calls[0]!.url).not.toContain('key')
    expect(calls[0]!.headers['x-goog-api-key']).toBe('only-a-test-key')
    expect(calls[0]!.body).toEqual({ input: { text: 'Hello, I am Guest AI.' }, voice: { languageCode: 'en-US', name: 'en-US-Chirp3-HD-Aoede' }, audioConfig: { audioEncoding: 'MP3' } })
    process.env.GOOGLE_TTS_VOICE = 'en-GB-Neural2-A'
    await send(speak, { text: 'Another voice.' })
    expect(calls[1]!.body).toMatchObject({ voice: { languageCode: 'en-GB', name: 'en-GB-Neural2-A' } })
  })
  it('goes back to the browser when Google says no, and says why only to the server', async () => {
    process.env.GOOGLE_TTS_KEY = 'only-a-test-key'
    for (const bad of [() => Response.json({ error: { message: 'API key not valid' } }, { status: 400 }), () => Response.json({}), () => new Response('<html>', { status: 502 })]) {
      google(bad)
      const r = await send(speak, { text: 'Can you hear me?' })
      expect(r.status).toBe(404)
      expect(await r.text()).not.toContain('key')
    }
    expect(JSON.stringify(errors)).toContain('API key not valid')
    expect(JSON.stringify(errors)).not.toContain('only-a-test-key')
  })
  it('does not speak endlessly', async () => {
    process.env.GOOGLE_TTS_KEY = 'only-a-test-key'
    const calls = google(sound)
    const day = Math.floor(Date.now() / 86_400_000)
    await raw('questions').updateOne({ _id: `voice ${day}` }, { $set: { who: 'voice', day, asked: 3000 } }, { upsert: true })
    expect((await send(speak, { text: 'One more.' })).status).toBe(404)
    expect((await send(speak, { text: 'x'.repeat(401) })).status).toBe(400)
    expect(calls).toEqual([])
  })
})
