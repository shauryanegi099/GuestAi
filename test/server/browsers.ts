// Browsers for tests, without a browser: the real store, the real routes, and a network that can be as bad as it likes.
import { POST as act } from '@/app/api/act/route'
import { POST as demoAs } from '@/app/api/demo/as/route'
import { POST as again } from '@/app/api/demo/again/route'
import { GET as find } from '@/app/api/find/route'
import { GET as hotel, POST as hotelWith } from '@/app/api/hotel/route'
import { POST as undo } from '@/app/api/undo/route'
import type { Id, Role } from '@/core/types'
import { savedFor } from '@/core/view'
import { inOrder } from '@/hotel/live-client'
import { addressIn, Away, Failed, HotelStore, type Io, type Start } from '@/hotel/store'
import { startSession } from '@/server/accounts'
import { query, tx } from '@/server/db'
import { openDemo } from '@/server/demo'
import { savedSince } from '@/server/hotel'
import type { Dice } from '../core/play'

export const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** What was saved, passed on to every browser: late, twice, in the wrong order or not at all. */
export class Radio {
  private seen = 1
  private work = Promise.resolve()
  private all: { role: Role; order: ReturnType<typeof inOrder> }[] = []
  /** From now on nothing gets lost any more, here and in the network. */
  good = false
  constructor(
    private id: string,
    private d: Dice,
    private bad: number,
  ) {}
  join(role: Role, order: ReturnType<typeof inOrder>) {
    const one = { role, order }
    this.all.push(one)
    return () => (this.all = this.all.filter(x => x !== one))
  }
  send() {
    return (this.work = this.work.then(async () => {
      const news = await savedSince({ query }, this.id, this.seen)
      for (const s of news) {
        this.seen = Math.max(this.seen, s.version)
        for (const { role, order } of this.all) {
          const event = { hotel: this.id, version: s.version, body: savedFor(role, s) }
          for (let n = !this.good && this.d.maybe(this.bad) ? this.d.int(0, 2) : 1; n > 0; n--) setTimeout(() => order.heard(structuredClone(event)), this.d.int(0, 25))
        }
      }
    }))
  }
  /** The sign of life that also says the newest version. */
  beat() {
    for (const { order } of this.all) order.at(this.seen)
  }
}

const DOORS: Record<string, (r: Request) => Promise<Response>> = { '/api/act': act, '/api/undo': undo, '/api/hotel': hotel, '/api/find': find, '/api/demo/as': demoAs, '/api/demo/again': again }
export async function knock(token: string, path: string, body?: unknown, more: Record<string, string> = {}): Promise<Response> {
  const url = new URL(addressIn(true, path), 'http://localhost')
  const door = url.pathname === '/api/hotel' && body !== undefined ? hotelWith : DOORS[url.pathname]!
  return door(new Request(url, { method: body === undefined ? 'GET' : 'POST', headers: { cookie: `demo=${token}`, ...(body !== undefined && { 'content-type': 'application/json' }), ...more }, ...(body !== undefined && { body: JSON.stringify(body) }) }))
}

export function network(token: string, role: Role, radio: Radio, d: Dice, bad: number, left: string[]): Io {
  const lost = (p = bad) => !radio.good && d.maybe(p)
  return {
    async ask(path, body) {
      await pause(d.int(0, 6))
      if (lost()) throw new Away()
      if (lost(bad / 4)) throw new Failed(503)
      const r = await knock(token, path, body)
      void radio.send()
      // It was done, but nobody hears about it.
      if (lost()) throw new Away()
      if (!r.ok) throw new Failed(r.status)
      return r.json()
    },
    live(o) {
      const order = inOrder(o)
      const close = radio.join(role, order)
      return { close: () => (close(), order.close()) }
    },
    leave: why => left.push(why),
    now: () => Date.now(),
    wait: () => pause(d.int(1, 8)),
  }
}

export async function browserFor(token: string, radio: Radio, d: Dice, bad = 0) {
  const start = (await (await knock(token, '/api/hotel')).json()) as Start
  const left: string[] = []
  const store = new HotelStore(start, network(token, start.me.role, radio, d, bad, left))
  return { store, left, close: store.open() }
}
/** One more person in a demo hotel. demoFor(role, token) ends the session before, as in the browser. */
export const openSession = (hotelId: Id, role: Role) => startSession({ query }, hotelId, { manager: 'lena', desk: 'marco', cleaner: 'amira' }[role])
export async function demoFor(role: Role, first?: string) {
  const token = first ?? (await openDemo())
  if (role === 'manager') return token
  const r = await knock(token, '/api/demo/as', { role })
  return /demo=([\w-]+)/.exec(r.headers.get('set-cookie')!)![1]!
}
/** Puts some stays and their bills 900 days into the past. */
export const longAgo = (hotelId: Id, ...bookings: Id[]) =>
  tx(async sql => {
    // A bill only ever grows, and the database sees to it. The program itself may only do this for old demo hotels.
    await sql.query("set local guest_ai.cleaning = 'on'")
    for (const change of ['stays set from_day = from_day - 900, to_day = to_day - 900 where booking_id', 'bookings set from_day = from_day - 900, to_day = to_day - 900 where id', 'lines set at = at - 900 * 86400000::bigint where booking_id']) await sql.query(`update ${change} = any($2) and hotel_id = $1`, [hotelId, bookings])
    // So the program reads it again.
    await sql.query('update hotels set version = version + 1 where id = $1', [hotelId])
  })
/** Waits until something is true. The computer can be busy with something else. */
export async function until(what: string, f: () => boolean, ms = 30_000) {
  for (const from = Date.now(); !f(); await pause(10)) if (Date.now() - from > ms) throw new Error(`Never happened: ${what}`)
}
