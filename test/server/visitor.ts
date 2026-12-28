// A browser at the doors of the server. It keeps cookies the way a real one does, and stands at an address of its own.
import { GET as hotel } from '@/app/api/hotel/route'
import { POST as act } from '@/app/api/act/route'
import { POST as demo } from '@/app/api/demo/route'
import { POST as invite } from '@/app/api/invite/route'
import { POST as join } from '@/app/api/join/route'
import { GET as live } from '@/app/api/live/route'
import { POST as fresh } from '@/app/api/new/route'
import { buildingFrom, numberOf, placesOf } from '@/core/building'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { unpack } from '@/core/pack'
import { run, sentences } from '@/core/run'
import type { Setup } from '@/core/setup'
import { HotelState } from '@/core/state'
import { addressIn, type Answer } from '@/hotel/store'
import { startSession } from '@/server/accounts'
import { query } from '@/server/db'
import type { Start } from '@/server/read'
import { until, whoHas } from './database'

export type Door = (r: Request) => Promise<Response>
export const HOME = 'http://localhost:3700'
export const PASS = 'a long enough pass phrase 7'
let n = 0
export const mail = (who = 'person') => `${who}.${++n}@example.com`
export const seed = () => `s${Date.now().toString(36)}${(++n).toString(36).padStart(6, '0')}`

export function setup(more: Partial<Setup> = {}): Setup {
  const building = buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: 6, roof: 'pitched', shared: ['reception'] })
  return {
    name: 'Hôtel du Lac', timezone: 'Europe/Paris', currency: 'EUR', checkInFrom: 900, checkOutBy: 660, building,
    types: [{ name: 'Double', beds: '1 double bed', sleeps: 2, price: 12_000, cleanMinutes: 40 }],
    rooms: placesOf(building).map(p => ({ number: numberOf(p), type: 0, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })),
    owner: 'Odile Roy', email: mail('odile'), ...more,
  }
}

export class Visitor {
  private cookies = new Map<string, { value: string; until: number }>()
  /** Whether this browser looks at the demo hotel. */
  inDemo = false
  constructor(readonly from = `10.0.${n >> 8}.${++n & 255}`) {}

  cookie(name: string) {
    const c = this.cookies.get(name)
    return c && c.until > Date.now() ? c.value : undefined
  }
  keep(name: string, value: string, days = 30) {
    this.cookies.set(name, { value, until: Date.now() + days * 86_400_000 })
  }
  request(path: string, { body, headers, ...more }: { body?: unknown; headers?: Record<string, string> } & Omit<RequestInit, 'body' | 'headers'> = {}) {
    const cookie = [...this.cookies.keys()].filter(k => this.cookie(k)).map(k => `${k}=${this.cookie(k)}`).join('; ')
    const how = body === undefined ? {} : { method: 'POST', body: body instanceof ReadableStream ? body : typeof body === 'string' ? body : JSON.stringify(body), ...(body instanceof ReadableStream && { duplex: 'half' }) }
    return new Request(HOME + addressIn(this.inDemo, path), { ...how, ...more, headers: { host: 'localhost:3700', 'x-forwarded-for': this.from, ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers } })
  }
  async ask(door: Door, path: string, how: Parameters<Visitor['request']>[1] = {}) {
    const r = await door(this.request(path, how))
    for (const c of r.headers.getSetCookie()) {
      const [, name, value, days] = /^([\w-]+)=([\w-]*);.*Max-Age=(\d+)/.exec(c)!
      if (Number(days)) this.keep(name!, value!, Number(days) / 86_400)
      else this.cookies.delete(name!)
    }
    return r
  }
  async post<T = { ok?: boolean; error?: string; field?: string }>(door: Door, body: unknown, path = '/api/x') {
    const r = await this.ask(door, path, { body })
    return { status: r.status, ...((await r.json()) as T) }
  }
  async get<T = Record<string, unknown>>(door: Door, path: string) {
    const r = await this.ask(door, path)
    return { status: r.status, ...((await r.json()) as T) }
  }
  me = () => whoHas(this.cookie(this.inDemo ? 'demo' : 'guest'))

  /** What this browser sees of its hotel. */
  async look(): Promise<Look> {
    const s = await this.get<Start>(hotel, '/api/hotel')
    if (s.status !== 200) throw new Error(`No hotel: ${s.status}`)
    return Look.at(HotelState.from(unpack(s.data), s.version), s.now)
  }
  /** Does it as the page does: first here, then there, with the sentences that were shown. */
  async does(steps: Step | Step[], l?: Look): Promise<Answer & { status: number }> {
    const all = [steps].flat()
    const look = l ?? (await this.look())
    const [s, me] = [seed(), (await this.me())!]
    const o = run(look.h, all, { now: Date.now(), by: me ?? { id: '', name: '', role: 'manager' }, seed: s })
    return this.sends({ seed: s, steps: all, expect: o.ok ? sentences(o.done) : [] })
  }
  sends = (order: object) => this.post<Answer>(act, { seed: seed(), expect: [], via: 'hand', ...order }, '/api/act')

  /** A visitor who has just opened the demo. */
  static async toDemo(v = new Visitor()) {
    v.inDemo = true
    const a = await v.post(demo, {}, '/api/demo')
    if (!a.ok) throw new Error(JSON.stringify(a))
    return v
  }
  /** Somebody who has just made a hotel. */
  static async withHotel(more: Partial<Setup> = {}, v = new Visitor()) {
    const made = setup(more)
    const a = await v.post<{ ok: boolean; code: string }>(fresh, { setup: made, password: PASS }, '/api/new')
    if (!a.ok) throw new Error(JSON.stringify(a))
    return Object.assign(v, { email: made.email, code: a.code })
  }
}
export { step }

export const ok = <A extends { ok?: unknown }>(a: A) => {
  if (!a.ok) throw new Error(`Refused: ${JSON.stringify(a)}`)
  return a
}
/** One of the team, by the name on the list. */
export const staffOf = (l: Look, name: string) => l.h.all('staff').find(s => s.name === name)!.id
export type Link = { ok: boolean; path: string; field?: string; error?: string }
export const link = async (owner: Visitor, staff: string, secret?: string) => ok(await owner.post<Link>(invite, { staff, ...(secret && { password: secret }) })).path.slice(6)
/** Puts somebody on the team and lets them join. */
export async function colleague(owner: Visitor, name: string, role: 'manager' | 'desk' | 'cleaner') {
  ok(await owner.does(step('addStaff', { name, role })))
  const id = staffOf(await owner.look(), name)
  const v = Object.assign(new Visitor(), { id, email: mail(name.split(' ')[0]!.toLowerCase()) })
  const a = ok(await v.post<{ ok: boolean; code?: string }>(join, { token: await link(owner, id, role === 'manager' ? PASS : undefined), email: v.email, password: PASS }))
  return Object.assign(v, { code: a.code })
}
/** The demo hotel with a browser for each kind of colleague. */
export async function demoTeam() {
  const lena = await Visitor.toDemo()
  const { hotelId } = (await lena.me())!
  const as = async (id: string) => {
    const v = new Visitor()
    v.inDemo = true
    v.keep('demo', await startSession({ query }, hotelId, id))
    return v
  }
  return { id: hotelId, lena, marco: await as('marco'), amira: await as('amira') }
}
/** The live line of a browser, as text. */
export async function listen(v: Visitor) {
  const gone = new AbortController()
  const r = await v.ask(live, '/api/live', { signal: gone.signal })
  const heard = { text: '', ended: false, leave: () => gone.abort() }
  void r.body!.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({ write: t => void (heard.text += t) })).then(() => (heard.ended = true), () => (heard.ended = true))
  await until(() => heard.text.includes('\n\n'))
  return heard
}
/** Everything a hotel has written down, in one text. */
export async function everything(id: string) {
  const all = await Promise.all(['hotels', 'staff', 'rooms', 'types', 'guests', 'bookings', 'stays', 'lines', 'notes', 'notices', 'threads', 'messages', 'log'].map(t => query<{ x: string }>(`select x::text as x from ${t} x where ${t === 'hotels' ? 'id' : 'hotel_id'} = $1`, [id])))
  return all.flatMap(r => r.rows.map(x => x.x)).join('\n')
}
