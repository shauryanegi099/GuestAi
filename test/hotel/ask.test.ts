// Reading the answer of Claude in the browser, however the network cuts it up.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askClaude, type Progress } from '@/hotel/ask'

const bytes = (text: string) => new TextEncoder().encode(text)
const lines = (...all: object[]) => all.map(x => JSON.stringify(x) + '\n').join('')
/** A server that sends this, in pieces of so many bytes. */
const server = (text: string, piece = 1e9, status = 200) => (async (_: unknown, o?: RequestInit) => {
  sent = JSON.parse(o!.body as string) as Record<string, unknown>
  const all = bytes(text)
  let at = 0
  return new Response(new ReadableStream<Uint8Array>({ pull: c => (at < all.length ? c.enqueue(all.slice(at, (at += piece))) : c.close()) }), { status })
}) as typeof fetch
let sent: Record<string, unknown> = {}
const AWAY = { error: 'The server cannot be reached. Nothing was changed.' }
const quiet = () => {}
const never = new AbortController().signal
/** A server that never says a word. */
const hangs: typeof fetch = (_, o) => new Promise((_, no) => o!.signal!.addEventListener('abort', () => no(o!.signal!.reason as Error)))
afterEach(() => void vi.useRealTimers())

describe('the answer of Claude', () => {
  it('is whole again, wherever the network cuts it', async () => {
    const text = lines({ doing: 'Thinking' }, { text: 'Zimmer für ' }, { text: '李小龍 😀\n' }, { again: true }, { doing: 'Looking at “Zoë”' }, { text: 'Größe' }, { reply: { say: 'Größe' } })
    for (const piece of [1, 2, 3, 5, 7, 64, 1000]) {
      const seen: Progress[] = []
      expect(await askClaude({ text: 'x' }, p => seen.push(p), never, server(text, piece))).toEqual({ reply: { say: 'Größe' } })
      expect(seen).toEqual([{ doing: 'Thinking', text: '' }, { doing: 'Thinking', text: 'Zimmer für ' }, { doing: 'Thinking', text: 'Zimmer für 李小龍 😀\n' }, { doing: 'Thinking', text: '' }, { doing: 'Looking at “Zoë”', text: '' }, { doing: 'Looking at “Zoë”', text: 'Größe' }])
    }
  })
  it('is not guessed when the end is missing or makes no sense', async () => {
    for (const text of ['', '\n\n', lines({ doing: 'Thinking' }), lines({ doing: 'Thinking' }) + '{"reply":{"say":"Ye', '<html>Bad gateway</html>']) expect(await askClaude({ text: 'x' }, quiet, never, server(text, 4))).toEqual(AWAY)
    // The last line may come without its end.
    expect(await askClaude({ text: 'x' }, quiet, never, server('{"reply":{"say":"Yes"}}', 4))).toEqual({ reply: { say: 'Yes' } })
    expect(await askClaude({ text: 'x' }, quiet, never, async () => Promise.reject(new TypeError('Failed to fetch')))).toEqual(AWAY)
  })
  it('gives the reason of the server', async () => {
    expect(await askClaude({ text: 'x' }, quiet, never, server('{"error":"Too much at once. Wait a moment."}', 9, 429))).toEqual({ error: 'Too much at once. Wait a moment.' })
    expect(await askClaude({ text: 'x' }, quiet, never, server('{"error":"You are signed out."}', 9, 401))).toEqual({ error: 'You are signed out.', signedOut: true })
    expect(await askClaude({ text: 'x' }, quiet, never, server('<html>', 9, 502))).toEqual(AWAY)
  })
  it('sends only the last things that were said', async () => {
    const before = Array.from({ length: 15 }, (_, i) => ({ asked: `q${i}`, said: `a${i}` }))
    await askClaude({ text: 'x', before, context: { screen: 'today' } }, quiet, never, server(lines({ reply: { say: 'y' } })))
    expect(sent).toEqual({ text: 'x', context: { screen: 'today' }, before: before.slice(3) })
  })
  it('stops when nobody waits any more', async () => {
    const stop = new AbortController()
    const waits = askClaude({ text: 'x' }, quiet, stop.signal, hangs)
    stop.abort()
    await expect(waits).rejects.toThrow(/abort/i)
  })
  it('ends by itself when the network is dead and nobody says so', async () => {
    vi.useFakeTimers()
    const waits = askClaude({ text: 'x' }, quiet, never, hangs)
    await vi.advanceTimersByTimeAsync(140_000)
    expect(await waits).toEqual(AWAY)
  })
  it('is only for whom the page was made', async () => {
    let headers: HeadersInit | undefined
    const other: typeof fetch = async (_, o) => {
      headers = o!.headers
      return new Response('{"error":"Somebody else is signed in now."}', { status: 409 })
    }
    expect(await askClaude({ text: 'x', me: { id: 'lena', hotelId: 'h-1' } }, quiet, never, other)).toEqual({ error: 'Somebody else is signed in now.', signedOut: true })
    expect(headers).toMatchObject({ 'x-staff': 'lena', 'x-hotel': 'h-1' })
    // It can also turn out in the middle of an answer.
    expect(await askClaude({ text: 'x' }, quiet, never, server(lines({ text: 'Let me' }, { error: 'You are signed out.', signedOut: true })))).toEqual({ error: 'You are signed out.', signedOut: true })
  })
})
