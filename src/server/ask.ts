// The way to Claude. It is closed until whoever runs this server opens it with CLAUDE=on.
import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { modelFrom, USUAL, type Model } from '@/ai/claude/model'
import { Broken, Stuck, talk, type Desk, type Piece, type Send, type Turn } from '@/ai/claude/talk'
import type { Attached } from '@/ai/list'
import type { Context, Reply } from '@/ai/types'
import { Look } from '@/core/look'
import { HotelState } from '@/core/state'
import { dataFor, entriesFor } from '@/core/view'
import { Refused, SignedOut, stillIn, type Me } from './accounts'
import { db } from './db'
import { readHotel, readLog } from './hotel'
import { Busy, inPace } from './pace'
import { oneMore } from './questions'
import { claudeIsOn, find, reportFor } from './read'

/** One person waits for this, so it ends after two minutes, whatever happens. A list of a hundred guests takes longer to read. Vercel stops everything after five minutes. */
const LONGEST = 120_000
const WITH_FILE = 240_000
const PER_MINUTE = 12
/** For one hotel, and for all demo hotels together, because anybody can open many of those. 0 means none. */
const perDay = () => {
  const n = Number(process.env.CLAUDE_PER_DAY || 1000)
  return n >= 0 ? n : 1000
}
let wrong = ''
/** The model that CLAUDE_MODEL names. With a name that nobody knows Claude still answers, and the reason stands in the log once. */
export function chosenModel(): Model {
  const chosen = process.env.CLAUDE_MODEL
  const m = modelFrom(chosen)
  if (!m && wrong !== chosen) {
    wrong = chosen!
    console.error(`CLAUDE_MODEL is "${chosen}", which is not opus, sonnet, haiku or fable. ${USUAL.name} answers instead.`)
  }
  return m ?? USUAL
}
/** How often it is looked up whether somebody may still hear the answer. */
const EVERY = 1000

const kept = globalThis as typeof globalThis & { guestAiClaude?: { client: Anthropic | null; open: Set<AbortController> } }
function state() {
  if (kept.guestAiClaude) return kept.guestAiClaude
  const s = (kept.guestAiClaude = { client: null, open: new Set<AbortController>() })
  // The server waits for open answers before it ends.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => s.open.forEach(o => o.abort()))
  return s
}
/** Finds the key or the sign-in by itself. */
export const client = () => (state().client ??= new Anthropic({ timeout: WITH_FILE, maxRetries: 2 }))

/** Whether this hotel may ask something more today. Counts the question. It stands in the database, so that a restart or a second server does not begin again. */
export async function mayAsk(me: Me, now = Date.now()): Promise<boolean> {
  if (!inPace(`ask ${me.hotelId}`, PER_MINUTE, { now })) throw new Busy()
  const most = perDay()
  const h = await db.of('hotels').one({ _id: me.hotelId }, { fields: { openDay: 1 } })
  return !!h && oneMore(me.demo ? 'demo' : me.hotelId, me.demo ? Math.floor(now / 86_400_000) : h.openDay, Math.floor(most))
}

const sendWith = (signal: AbortSignal): Send => async (params, onText) => {
  let begun = false
  try {
    const stream = client().beta.messages.stream(params, { signal })
    stream.on('streamEvent', () => (begun = true))
    stream.on('text', words => onText(words))
    return await stream.finalMessage()
  } catch (e) {
    // The library has already tried again where that helps, but only until an answer begins.
    if (signal.aborted || !begun || (e instanceof Anthropic.APIError && e.status)) throw e
    throw new Broken(e instanceof Error ? e.message : String(e), { cause: e })
  }
}

export interface Question {
  text: string
  context: Context
  before: Turn[]
  file?: Attached | undefined
}
/** null when the hotel is gone. */
export async function answer(me: Me, q: Question, tell: (p: Piece) => void, send: Send, now = Date.now()): Promise<Reply | null> {
  const h = await readHotel(me.hotelId)
  if (!h) return null
  const by = { id: me.id, name: me.name, role: me.role }
  const desk: Desk = {
    look: Look.at(HotelState.from(dataFor(me.role, h.data()), h.version), now), by,
    entries: entriesFor(me.role, await readLog(db, me.hotelId, { most: 60, role: me.role })),
    async older(text) {
      const mine = desk.look.h
      const more = (await find(me, { text })).rows.filter(c => !mine.get(c.t, c.id))
      return more.length ? Look.at(mine.with(more), now) : desk.look
    },
    report: (from, to) => reportFor(me, from, to),
    ...(q.file && me.role !== 'cleaner' && { file: q.file }),
  }
  // Nothing of the hotel goes out for somebody who was removed in the meantime, not to Claude and not to them.
  const reply = await talk({ desk, text: q.text, context: q.context, before: q.before, tell, model: chosenModel(), send: async (p, onText) => {
    await stillIn(me)
    return send(p, onText)
  } })
  await stillIn(me)
  return reply
}

/** What to say to the person when it did not work. The reason is for whoever runs the server, and stands in its window. */
function sorry(e: unknown, late: boolean): string {
  if (late) return 'That took too long, so I stopped. Nothing was changed.'
  if (e instanceof Stuck) return 'I could not work that out. Try it in smaller steps. Nothing was changed.'
  const busy = e instanceof Broken || e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.APIError && (!e.status || e.status >= 500 || (e.status === 429 && e.errorCode !== 'enforced_spend_limit_reached')))
  if (busy) return 'Claude cannot be reached right now. Try again in a moment. Nothing was changed.'
  if (e instanceof Anthropic.APIError || e instanceof Anthropic.CredentialsError) return 'The connection to Claude does not work. Whoever set up Guest AI has to look at it. Nothing was changed.'
  return 'Something went wrong here. Nothing was changed.'
}

/** Why this person may not hear the answer, when that is the reason. */
const said = (e: unknown) => (e instanceof SignedOut ? { error: 'You are signed out.', signedOut: true as const } : e instanceof Refused ? { error: e.message } : null)

const HEADERS = { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' }
/** Answers piece by piece, one JSON object in each line: { doing }, { text }, { again }, and at the end { reply } or { error }. */
export function streamAnswer(me: Me, q: Question, request: Request, sendFor: (signal: AbortSignal) => Send = sendWith, longest = q.file ? WITH_FILE : LONGEST): Response {
  const here = new AbortController()
  const { open } = state()
  const late = AbortSignal.timeout(longest)
  const out = new AbortController()
  const signal = AbortSignal.any([request.signal, here.signal, late, out.signal])
  const encoder = new TextEncoder()
  return new Response(
    new ReadableStream<Uint8Array>({
      async start(c) {
        open.add(here)
        // When only the database is away for a moment, the next look tells.
        const watch = setInterval(() => void stillIn(me).catch((e: unknown) => said(e) && out.abort(e)), EVERY)
        const write = (piece: Piece | { reply: Reply } | { error: string; signedOut?: true }) => {
          if (!here.signal.aborted && !request.signal.aborted) c.enqueue(encoder.encode(JSON.stringify(piece) + '\n'))
        }
        try {
          write({ doing: 'Thinking' })
          const reply = await Promise.race([answer(me, q, write, sendFor(signal)), new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason as Error), { once: true }))])
          write(reply ? { reply } : { error: 'This hotel is not here any more.' })
        } catch (e) {
          const own = said(e)
          if (own) write(own)
          else if (!here.signal.aborted && !request.signal.aborted) {
            console.error('Claude could not answer:', e)
            write({ error: sorry(e, late.aborted) })
          }
        } finally {
          clearInterval(watch)
          open.delete(here)
          // It is closed already when the person went away.
          try {
            c.close()
          } catch {}
          here.abort()
        }
      },
      cancel: () => here.abort(),
    }),
    { headers: HEADERS },
  )
}

/** Whether Claude would really answer. This asks for the model by its name, which costs nothing. */
export async function claudeWorks(): Promise<{ on: boolean; works: boolean; why: string; model?: string }> {
  if (!claudeIsOn()) return { on: false, works: false, why: '' }
  const { id, name: model } = chosenModel()
  try {
    await client().models.retrieve(id, {}, { timeout: 10_000, maxRetries: 0 })
    return { on: true, works: true, why: '', model }
  } catch (e) {
    console.error('Claude cannot be reached:', e)
    const status = e instanceof Anthropic.APIError ? e.status : undefined
    return { on: true, works: false, model, why: e instanceof Anthropic.CredentialsError || status === 401 ? 'There is no valid sign-in for Claude on this server.' : status === 403 || status === 404 ? 'This account cannot use the model.' : status === 402 ? 'This account has no credit left.' : 'Claude cannot be reached right now.' }
  }
}
