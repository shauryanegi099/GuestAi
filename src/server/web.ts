// What every address under /api has in common: who is asking, is the question complete, and how the answer looks.
import 'server-only'
import { isIPv6 } from 'node:net'
import { z } from 'zod'
import { cookieSent, SESSION_DAYS, SignedOut, whoHas, type Keys, type Me } from './accounts'
import { Busy, onTime, pursesAt, pursesOf, type Purse } from './pace'

// ---- cookies
/** guest: the session in a real hotel. demo: the one in a demo hotel. known: somebody has signed in with this browser before. */
type Name = 'guest' | 'demo' | 'known'
/** The proxy in front of us says how the visitor came. Without one, the address does. */
const isSafe = (h: Headers, url?: string) => (h.get('x-forwarded-proto')?.split(',')[0]?.trim() ?? (url && new URL(url).protocol.slice(0, -1))) === 'https'
/** On https the name begins with __Host-, and then no other site on the same domain can plant a cookie here. */
const full = (name: Name, safe: boolean) => `${safe ? '__Host-' : ''}${name}`
function cookieIn(h: Headers, name: Name, url?: string): string | undefined {
  return new RegExp(`(?:^|;\\s*)${full(name, isSafe(h, url))}=([\\w-]{20,100})(?:;|$)`).exec(h.get('cookie') ?? '')?.[1]
}
/** Pages and addresses of the demo hotel say so themselves, so one browser can show both hotels without mixing them up. */
export function inDemo(r: Request): boolean {
  const { pathname, searchParams } = new URL(r.url)
  return pathname.startsWith('/api/demo') || searchParams.has('demo')
}
export const tokenIn = (r: Request) => cookieIn(r.headers, inDemo(r) ? 'demo' : 'guest', r.url)
/** The same for a page. */
export const tokenFor = (h: Headers, demo: boolean) => cookieIn(h, demo ? 'demo' : 'guest')
export const browserIn = (r: Request) => cookieIn(r.headers, 'known', r.url)

function cookie(r: Request, name: Name, token: string, days: number) {
  const safe = isSafe(r.headers, r.url)
  return `${full(name, safe)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86_400}${safe ? '; Secure' : ''}`
}
/** The answer that also signs somebody in, or out with null. */
export function withSession(r: Request, keys: Keys | null, body: unknown = { ok: true }): Response {
  const answer = json(body)
  answer.headers.append('Set-Cookie', cookie(r, inDemo(r) ? 'demo' : 'guest', keys?.token ?? '', keys ? SESSION_DAYS : 0))
  if (keys?.browser) answer.headers.append('Set-Cookie', cookie(r, 'known', keys.browser, 365))
  return answer
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** Where a request comes from, for counting how often somebody tries. The last address is the one our own proxy wrote. Without a proxy a visitor can write anything here, so everything that matters is also counted in another way. */
export const addressOf = (r: Request) => placeOf(r.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim().slice(0, 60) ?? '') || 'here'
/** Whoever has an IPv6 address can choose its second half freely, so only the first half says where somebody is. */
function placeOf(written: string): string {
  // Some proxies also write the port.
  const address = written.replace(/^\[(.*)\](:\d+)?$/, '$1').replace(/^([\d.]+):\d+$/, '$1').replace(/%.*$/, '')
  if (!isIPv6(address)) return address
  // As every browser writes it: small letters, no zeros in front, one gap at most.
  const [left = [], right = []] = new URL(`http://[${address}]`).hostname.slice(1, -1).split('::').map(x => x.split(':').filter(Boolean))
  const all = [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right].map(x => parseInt(x, 16))
  // An older address in the clothes of a new one.
  if (all.slice(0, 6).join() === '0,0,0,0,0,65535') return all.slice(6).flatMap(x => [x >> 8, x & 255]).join('.')
  return `${all.slice(0, 4).map(x => x.toString(16)).join(':')}::/64`
}

/** A page from another site must not be able to ask in the name of somebody who is signed in here. The cookie already stays at home, and this is the second lock. */
function foreign(r: Request): boolean {
  const site = r.headers.get('sec-fetch-site')
  if (site) return site !== 'same-origin' && site !== 'none'
  const origin = r.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).host !== (r.headers.get('x-forwarded-host') ?? r.headers.get('host'))
  } catch {
    return true
  }
}

// ---- what somebody sent
/** In bytes. Only an order and a new hotel can be longer. */
const USUAL = 200_000
/** Stops reading as soon as it is too much. Whoever sends does not have to say how much it will be. */
async function textOf(r: Request, most: number): Promise<string | null> {
  if (Number(r.headers.get('content-length') ?? 0) > most) return null
  const reader = r.body?.getReader()
  const parts: Uint8Array[] = []
  for (let size = 0; reader; ) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > most) {
      await reader.cancel().catch(() => {})
      return null
    }
    parts.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(parts))
}
/** MongoDB keeps no half letters, and this one ends a text in many programs. They simply go, as they do when the browser reads what was typed. Then both understand the same. */
const whole = (t: string) => t.replace(/[\0\p{Surrogate}]/gu, '')
const wholeIn = (v: unknown): unknown => (typeof v === 'string' ? whole(v) : Array.isArray(v) ? v.map(wholeIn) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [whole(k), wholeIn(x)])) : v)

async function read<S extends z.ZodType>(r: Request, schema: S, most: number, purses: readonly Purse[]): Promise<{ body: z.output<S>; size: number } | Response> {
  if (foreign(r) || !r.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Not from here.' }, 403)
  const text = await textOf(r, most)
  if (text === null) return json({ error: 'Too large.' }, 413)
  // A long one with odd things in it takes a while, also when it is refused.
  return onTime(purses, () => {
    let body: unknown
    try {
      body = wholeIn(JSON.parse(text))
    } catch {
      return json({ error: 'Not complete.' }, 400)
    }
    const ok = schema.safeParse(body)
    return ok.success ? { body: ok.data, size: text.length } : json({ error: 'Not complete.' }, 400)
  })
}

async function answered(work: () => Promise<unknown>): Promise<Response> {
  try {
    const x = await work()
    return x instanceof Response ? x : json(x)
  } catch (e) {
    if (e instanceof SignedOut) return signedOut()
    if (e instanceof Busy) return tooFast()
    console.error('A question could not be answered:', e)
    return json({ error: 'Something went wrong here.' }, 500)
  }
}
const signedOut = () => json({ error: 'You are signed out.' }, 401)
export const tooFast = () => json({ error: 'Too much at once. Wait a moment.' }, 429)
/**
 * A page says for whom and for which hotel it was made. All tabs of a browser share one cookie, so somebody else can have signed in since, and then nothing may happen under their name.
 * Whoever has two hotels can be signed in to the other one by now. The people, rooms and types of two hotels can have the same ids, so an order would be done there.
 */
export const madeFor = (r: Request, me: Me) => (r.headers.get('x-staff') ?? me.id) === me.id && (r.headers.get('x-hotel') ?? me.hotelId) === me.hotelId
export const somebodyElse = () => json({ ok: false, changed: true, error: 'Somebody else is signed in now.' }, 409)
/** For somebody who is signed in. A browser throws a cookie away on the day that was written on it, so it gets it again long before that. */
const signedIn = (r: Request, work: (me: Me) => Promise<unknown>) =>
  answered(async () => {
    const token = tokenIn(r)
    const me = await whoHas(token, inDemo(r))
    if (!me) return signedOut()
    if (!madeFor(r, me)) return somebodyElse()
    const answer = await answered(() => work(me))
    if (me.oldCookie && !answer.headers.has('Set-Cookie') && answer.status !== 401) {
      answer.headers.append('Set-Cookie', cookie(r, inDemo(r) ? 'demo' : 'guest', token!, SESSION_DAYS))
      await cookieSent(me)
    }
    return answer
  })

/** A question with details, from anybody. Only for a long one the place where it comes from has to pay. A short one costs nothing, and somebody else at that place must always be able to sign in. */
export const post = <S extends z.ZodType>(schema: S, work: (body: z.output<S>, r: Request) => Promise<unknown>, most = USUAL) => (r: Request) =>
  answered(async () => {
    const x = await read(r, schema, most, most > USUAL ? pursesAt(addressOf(r)) : [])
    return x instanceof Response ? x : work(x.body, r)
  })

/** A question with details, from somebody who is signed in. size: how much they sent. A stranger is sent away before anything is read. Reading can take a while, so what somebody may do is looked up when everything has arrived. */
export const postAs = <S extends z.ZodType>(schema: S, work: (me: Me, body: z.output<S>, r: Request, size: number) => Promise<unknown>, most = USUAL) => (r: Request) =>
  answered(async () => {
    const me = await whoHas(tokenIn(r), inDemo(r))
    if (!me) return signedOut()
    const x = await read(r, schema, most, pursesOf(me, addressOf(r)))
    return x instanceof Response ? x : signedIn(r, me => work(me, x.body, r, x.size))
  })

/** Something to read, for somebody who is signed in. */
export const getAs = (work: (me: Me, query: URLSearchParams, r: Request) => Promise<unknown>) => (r: Request) => signedIn(r, me => work(me, new URLSearchParams([...new URL(r.url).searchParams].map(([k, v]): [string, string] => [k, whole(v)])), r))
