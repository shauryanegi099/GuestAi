// Tells every open browser what changed, the moment it is saved.
//
//   the change is saved with announce() ──NOTIFY──► every server process ──server-sent events──► every browser that shows the hotel
//
// What a browser receives:
//   change  { hotel, version, body }  the next change
//   at      { hotel, who, version, every, now }  the newest version there is, and our own time. Sent at once, and then every few seconds as a sign of life.
//                                     A browser that is behind has missed something and loads a fresh copy.
//   bye     { why }                   signed-out: nobody is signed in. restart: come back in a moment. busy: too many lines, so come back later.
import 'server-only'
import { randomUUID } from 'node:crypto'
import { listen, query, type Sql } from './db'
import { sleeps } from './where'

export interface LiveEvent {
  hotel: string
  version: number
  body: unknown
}

export interface Guest {
  hotel: string
  /** The newest version of the hotel. */
  version: number
  person: string
  /** Lines of one session count together. */
  session: string
  /** Everything about this person that decides what they see. When it changes, their pages load again. People of one kind in one hotel hear the same words. */
  kind: string
  /** What this person may see of a change. */
  view: (body: unknown) => unknown
}
/** Decides who may listen: null if nobody is signed in. It is asked again every few seconds, so a person who loses access also stops receiving. */
export type Gate = (request: Request) => Promise<Guest | null>

const CHANNEL = 'live'
/** PostgreSQL carries less than 8000 bytes at a time, so a longer event travels in pieces. */
const PIECE = 7900
/** Above this, the browsers are only told the version, and load a fresh copy. */
const LARGEST = 500_000
const EVERY = 20_000
/** A browser that is slow to read only hears the newest version while this much is waiting for it. It loads the rest when it is ready. */
const PATIENCE = 64_000
/** A line ends after this long and the browser calls again. That also gives it a fresh cookie. */
const LONGEST = 12 * 3_600_000
/** The tabs of a browser share one line, so nobody needs many. When there are more, the oldest one leaves. */
const MOST = { session: 8, hotel: 400, all: 20_000 }

/**
 * Call it in the transaction that saves the change. PostgreSQL sends it when the transaction is saved, in the order in which transactions are saved, and never if it is not.
 */
export async function announce(sql: Sql, { hotel, version, body }: LiveEvent) {
  if (sleeps()) return note(sql, { hotel, version, body })
  let text = plain({ hotel, version, body })
  if (text.length > LARGEST) text = plain({ hotel, version })
  const id = randomUUID().slice(0, 8)
  const count = Math.ceil(text.length / PIECE)
  const pieces = Array.from({ length: count }, (_, i) => `${id} ${i} ${count} ${text.slice(i * PIECE, (i + 1) * PIECE)}`)
  await sql.query(`select pg_notify('${CHANNEL}', piece) from (select piece from unnest($1::text[]) with ordinality as p(piece, n) order by n) as pieces`, [pieces])
}

/** Call it in the transaction that ends somebody's session or changes what they may see. Their lines ask who they are before they hear anything else. */
export const askAgain = async (sql: Sql, hotel: string, person: string) => void (sleeps() || (await sql.query(`select pg_notify('${CHANNEL}', $1)`, [`${randomUUID().slice(0, 8)} 0 1 ${plain({ hotel, person })}`])))

/** JSON in which every character is one byte. */
const plain = (value: unknown) => JSON.stringify(value).replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

// ---- Where the browsers ask
//
// A server that sleeps between two requests cannot call anybody. There the change is written down, and every browser asks every few seconds what is new.

/** Whoever was away for longer than this loads the whole hotel. */
const FRESH = 10 * 60_000
/** And whoever has missed more than this. */
const FEW = 40

async function note(sql: Sql, { hotel, version, body }: LiveEvent) {
  const now = Date.now()
  // Only of this hotel. Its row is locked right now, so nobody else is at the same ones.
  await sql.query('delete from news where hotel_id = $1 and at < $2', [hotel, now - FRESH])
  const text = body === undefined ? '' : JSON.stringify(body)
  // Without it the browser sees that it has missed something, and loads the hotel.
  if (text && text.length <= LARGEST) await sql.query('insert into news (hotel_id, version, at, body) values ($1, $2, $3, $4) on conflict (hotel_id, version) do update set at = excluded.at, body = excluded.body', [hotel, version, now, text])
}

/** What a browser hears when it asks. */
export interface News {
  bye?: 'signed-out'
  at?: { hotel: string; who: string; version: number; every: number; now: number }
  changes?: LiveEvent[]
}
export async function news(request: Request, gate: Gate): Promise<Response> {
  const say = (n: News) => Response.json(n, { headers: { 'Cache-Control': 'no-store' } })
  const guest = await gate(request)
  if (!guest) return say({ bye: 'signed-out' })
  const from = Number(new URL(request.url).searchParams.get('from'))
  const behind = guest.version - from
  const rows = from > 0 && behind > 0 && behind <= FEW ? (await query<{ version: number; body: string }>('select version, body from news where hotel_id = $1 and version > $2 and version <= $3 order by version', [guest.hotel, from, guest.version])).rows : []
  return say({
    at: { hotel: guest.hotel, who: `${guest.person} ${guest.kind}`, version: guest.version, every: EVERY, now: Date.now() },
    changes: rows.map(r => ({ hotel: guest.hotel, version: r.version, body: guest.view(JSON.parse(r.body)) })),
  })
}

// ---- One per process

interface Seat {
  hotel: string
  person: string
  session: string
  /** made: the event as it was written down for others of the same kind. */
  hear(event: LiveEvent, made: Map<string, Uint8Array>): void
  /** doubt: hears nothing more until it is clear who this is. */
  check(doubt?: boolean): Promise<void>
  leave(why?: 'restart' | 'busy'): void
}

class Hall {
  private seats = new Map<string, Set<Seat>>()
  private pieces = new Map<string, string[]>()

  constructor() {
    listen(
      CHANNEL,
      text => this.hear(text),
      // Something may have been announced while we were away.
      again => again && this.all().forEach(s => void s.check()),
    )
    // The server waits for open answers before it ends, and these would never end.
    for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => this.all().forEach(s => s.leave('restart')))
  }

  get size() {
    return this.all().length
  }

  private all() {
    return [...this.seats.values()].flatMap(s => [...s])
  }

  add(seat: Seat) {
    const set = this.seats.get(seat.hotel) ?? new Set()
    this.seats.set(seat.hotel, set.add(seat))
    // A set keeps the order in which they came.
    const [first, ...more] = [...set].filter(s => s.session === seat.session)
    if (more.length >= MOST.session) first!.leave('busy')
    if (set.size > MOST.hotel) [...set][0]!.leave('busy')
  }

  remove(seat: Seat) {
    const set = this.seats.get(seat.hotel)
    if (set?.delete(seat) && !set.size) this.seats.delete(seat.hotel)
  }

  private hear(text: string) {
    const [, id, i, count, piece] = /^(\S+) (\d+) (\d+) (.*)$/s.exec(text) ?? []
    if (!id || piece === undefined) return
    let whole = piece
    if (count !== '1') {
      // The pieces of one transaction arrive together. Half of one is left only if the connection broke in between, and then every browser checks its version.
      if (i === '0') this.pieces.clear()
      const have = this.pieces.get(id) ?? []
      have[Number(i)] = piece
      this.pieces.set(id, have)
      if (Object.keys(have).length < Number(count)) return
      this.pieces.delete(id)
      whole = have.join('')
    }
    const event = JSON.parse(whole) as LiveEvent & { person?: string }
    const made = new Map<string, Uint8Array>()
    for (const seat of this.seats.get(event.hotel) ?? []) {
      try {
        if (event.person === undefined) seat.hear(event, made)
        else if (event.person === seat.person) void seat.check(true)
      } catch (e) {
        // The others still hear it. This one notices with the next sign of life that it missed something.
        console.error('A change could not be passed on:', e)
      }
    }
  }
}

const kept = globalThis as typeof globalThis & { guestAiHall?: Hall }
const hall = () => (kept.guestAiHall ??= new Hall())

/** How many browsers are listening to this process. */
export const listeners = () => kept.guestAiHall?.size ?? 0

// ---- The answer to one browser

const HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  // no-transform: neither Next nor a proxy may collect the events to compress them.
  'Cache-Control': 'no-cache, no-store, no-transform',
  'X-Accel-Buffering': 'no',
  // When the server stops, it closes its door but still answers on lines that are open. A browser would come back on the same line and keep the old server alive.
  Connection: 'close',
}

const encoder = new TextEncoder()
const message = (name: string, data: unknown) => encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
const goodbye = (why: 'signed-out' | 'busy') => new Response(message('bye', { why }), { headers: HEADERS })

export async function live(request: Request, gate: Gate): Promise<Response> {
  const first = await gate(request)
  // Not an error code: a browser does not tell the page which code it got, and would try again for ever.
  if (!first) return goodbye('signed-out')
  // Somebody only wants to know what this address is. Nobody would ever read the line.
  if (request.method === 'HEAD') return new Response(null, { headers: HEADERS })
  if (listeners() >= MOST.all) return goodbye('busy')

  const from = Date.now()
  let over = false
  let doubt = false
  let guest = first
  let newest = first.version
  /** The newest version that was heard while asking who this is. */
  let heard = 0
  let timer: NodeJS.Timeout | undefined
  let out: ReadableStreamDefaultController<Uint8Array>

  /** All bytes so far, and how many of them had been read at the last sign of life. */
  let sent = 0
  let read = -1
  const waiting = () => 0 - (out.desiredSize ?? 0)
  const send = (text: Uint8Array) => {
    if (over) return
    sent += text.byteLength
    out.enqueue(text)
  }
  /** The browser hung up. */
  const gone = () => {
    over = true
    clearInterval(timer)
    hall().remove(seat)
    request.signal.removeEventListener('abort', aborted)
  }
  /** We hang up. */
  const leave = (why?: 'restart' | 'signed-out' | 'busy') => {
    if (!over && why) send(message('bye', { why }))
    if (over) return
    gone()
    out.close()
  }
  const aborted = () => leave()
  const at = () => send(message('at', { hotel: first.hotel, who: `${guest.person} ${guest.kind}`, version: newest, every: EVERY, now: Date.now() }))
  /** A sleeping laptop does not hang up, but it does not read either. */
  const asleep = () => {
    const now = sent - waiting()
    const nobody = waiting() > 0 && now === read
    read = now
    return nobody
  }
  const check = async (sure = false) => {
    doubt ||= sure
    heard = 0
    try {
      const now = await gate(request)
      if (now?.hotel !== first.hotel || now.person !== first.person) return leave('signed-out')
      guest = now
      newest = Math.max(now.version, heard)
      doubt = false
    } catch {
      // The database is away. The connection itself is fine, so say so, and ask again next time.
    }
    if (Date.now() - from > LONGEST) return leave('restart')
    at()
  }
  const seat: Seat = {
    hotel: first.hotel,
    person: first.person,
    session: first.session,
    hear(event, made) {
      newest = Math.max(newest, event.version)
      heard = event.version
      // The next sign of life says how far the hotel is, and then the browser loads what it missed.
      if (doubt) return
      if (event.body === undefined || waiting() > PATIENCE) return at()
      let text = made.get(guest.kind)
      if (!text) made.set(guest.kind, (text = message('change', { ...event, body: guest.view(event.body) })))
      send(text)
    },
    check,
    leave,
  }

  const stream = new ReadableStream<Uint8Array>(
    {
      async start(controller) {
        out = controller
        if (request.signal.aborted) return leave()
        request.signal.addEventListener('abort', aborted)
        // Sit down first and ask for the version after that, so nothing can fall in between.
        hall().add(seat)
        timer = setInterval(() => void (asleep() ? leave() : check()), EVERY)
        await check()
      },
      cancel: gone,
    },
    new ByteLengthQueuingStrategy({ highWaterMark: 0 }),
  )
  return new Response(stream, { headers: HEADERS })
}
