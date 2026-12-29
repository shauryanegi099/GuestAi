// The hotel for practising, behind a real address. It refuses whatever the documentation of Cloudbeds does not allow, because a real one does so too.
import { createServer, type Server } from 'node:http'
import { answerOf, atTheDoor, pretendHotel, type Answer, type TheirHotel } from '@/server/practice'

export const KEY = 'cbat_this-is-only-for-tests-0123456789'
/** It may read the bookings, but neither prices nor closed rooms. */
export const SMALL_KEY = 'cbat_small-key-for-tests-0123456789'

/** asked: every question that has come. says: another answer than usual to some of them, or null for the usual one. A test can change it at any time. */
export type Asked = TheirHotel & { asked: string[]; says: Record<string, (q: URLSearchParams) => Answer | null> }
export const theirHotel = (...how: Parameters<typeof pretendHotel>): Asked => ({ ...pretendHotel(...how), asked: [], says: {} })

/** Listens at this port. tired: every so many questions it says that it is asked too much. */
export async function openCloudbeds(h: Asked, port = 0, { tired = 0 } = {}): Promise<{ url: string; close(): Promise<void> }> {
  const server: Server = createServer((r, a) => {
    const url = new URL(r.url!, 'http://x')
    const [name, key] = [url.pathname.split('/').pop()!, r.headers['x-api-key']]
    h.asked.push(name)
    const say = (status: number, body: unknown, more = {}) => a.writeHead(status, { 'content-type': status < 400 ? 'application/json' : 'application/problem+json', ...more }).end(JSON.stringify(body))
    // Word for word what the real door says.
    if (key !== KEY && key !== SMALL_KEY) return say(401, atTheDoor(401).body)
    if (tired && h.asked.length % tired === 0) return say(429, { success: false, message: 'Too many requests' }, { 'retry-after': '0' })
    const { status, body } = h.says[name]?.(url.searchParams) ?? answerOf(h, name, url.searchParams, key === SMALL_KEY)
    return say(status, body)
  })
  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => new Promise(done => (server.closeAllConnections(), server.close(() => done()))) }
}
