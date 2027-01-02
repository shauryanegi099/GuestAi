// The chats with Guest AI, kept on the server for the person who had them. What is said now is saved a moment later, and an earlier chat can be opened and goes on where it was.
//
// A saved chat says what became of each sentence. It never waits for a yes: the hotel is another one by then, so an open question comes back as "ask me again".
import type { Reply } from '@/ai/types'
import type { Id } from '@/core/types'
import { KEPT, LONGEST, type Conversation, type Exchange } from './conversation'
import type { Kept } from './kept'
import { addressIn, Failed, madeFor, newId, removed, steady, type HotelStore } from './store'

export interface Chat {
  id: Id
  title: string
  /** When something was said last. */
  at: number
}
/** One sentence of the person as it is saved, and what became of it. */
export interface SavedTurn {
  id: Id
  at: number
  asked: string
  /** Only the name. The file itself is not kept. */
  file: string
  state: 'answer' | 'done' | 'no' | 'failed' | 'stopped'
  reply: Pick<Reply, 'say' | 'rows' | 'choose' | 'draft' | 'text' | 'show' | 'go' | 'context' | 'looked' | 'papers' | 'map' | 'examples'> | null
  did: string[]
  error: string
  careful: boolean
}
export interface ChatsNow {
  /** Newest first. Null: not looked up yet. */
  list: readonly Chat[] | null
  /** The one that is on the screen or goes on there. */
  now: Id
  /** This one is on its way. */
  coming: Id | null
  error: string
}
/** Asks the server. Throws Failed when it says no. */
export type AskChats = (path: string, body?: unknown) => Promise<unknown>

const WAITED = 'This still waited for your yes when the page was closed. Nothing was changed.'
const CLOSED = 'The page was closed before the answer was there. Nothing was changed.'
const UNSURE = 'The page was closed before this was confirmed. The record says whether it was done.'
const AWAY = 'The server cannot be reached. Try again.'
/** Somebody who types fast saves once and not for every sentence. */
const SOON = 700
/** Until the next try, when the server did not answer. */
const AGAIN = 10_000
/** So many go at once, and no answer is longer than this. */
const PART = 10
const LARGE = 300_000

/** How a sentence stands in the database. */
export function saved(x: Exchange, id: Id): SavedTurn {
  const base = { id, at: Math.max(0, Math.round(x.at)), asked: x.asked.slice(0, LONGEST), file: x.file?.name.slice(0, 200) ?? '', did: [], error: '', careful: x.careful }
  const failed = (error: string): SavedTurn => ({ ...base, state: 'failed', reply: null, error })
  if (x.state === 'line' || x.state === 'thinking') return failed(CLOSED)
  if (x.state === 'plan') return failed(WAITED)
  if (x.state === 'done' && !x.saved) return failed(UNSURE)
  const { say = '', rows, choose, draft, text, show, go, context, looked, papers, map, examples } = x.reply ?? {}
  const reply = x.reply && { say, ...(rows && { rows }), ...(choose && { choose }), ...(draft && { draft }), ...(text && { text }), ...(show && { show }), ...(go && { go }), ...(context && { context }), ...(looked && { looked }), ...(papers && { papers }), ...(map && { map }), ...(examples && { examples }) }
  const turn: SavedTurn = { ...base, state: x.state, reply, did: x.did.slice(0, 2000), error: x.error }
  return JSON.stringify(turn).length > LARGE ? { ...turn, reply: reply && { say } } : turn
}

/** The network of a browser. The last words are also sent while the page is closing. */
export const askChats = ({ me }: Pick<HotelStore, 'me'>): AskChats => async (path, body) => {
  const text = body === undefined ? undefined : JSON.stringify(body)
  const r = await fetch(addressIn(me.demo, path), {
    headers: { ...madeFor(me), ...(text && { 'Content-Type': 'application/json' }) },
    cache: 'no-store',
    // A browser takes at most 64 KB along then.
    ...(text && { method: 'POST', body: text, keepalive: text.length < 20_000 }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!r.ok) throw new Failed(r.status)
  return r.json()
}

interface Turn {
  chat: Id
  id: Id
  /** What the server has. */
  has: string
  /** The exchange as it was looked at last. */
  x: Exchange | null
}
interface Waiting {
  chat: Id
  turn: SavedTurn
  text: string
  of: Turn
}

export class Chats {
  readonly state = steady<ChatsNow>(() => ({ list: null, now: newId(), coming: null, error: '' }))
  /** Which exchange of the conversation stands where. */
  private turns = new Map<number, Turn>()
  /** What the server does not have yet, by the id of the turn. */
  private waiting = new Map<Id, Waiting>()
  /** Chats that the server knows. */
  private known = new Set<Id>()
  /** Chats that were deleted. Nothing of them is saved again. */
  private gone = new Set<Id>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private work = Promise.resolve()
  private over = false

  constructor(
    private readonly parts: { talk: Conversation; store: HotelStore; kept: Pick<Kept, 'get' | 'set' | 'delete'>; ask?: AskChats },
  ) {
    this.ask = parts.ask ?? askChats(parts.store)
  }
  private readonly ask: AskChats

  /** Saves from now on, and goes on with the chat that this tab had before the page was loaded again. Call the result to stop. */
  open(): () => void {
    this.over = false
    const { talk, kept, store } = this.parts
    const offs = [
      talk.state.subscribe((now, was) => now.list !== was.list && this.soon()),
      // Personal details were removed. What was said about these people is not saved any more.
      store.state.subscribe((now, was) => {
        const about = now.look === was.look ? null : removed(was.look.h, now.look.h)
        if (about) for (const [id, w] of this.waiting) if (about(w.turn)) this.waiting.delete(id)
      }),
    ]
    const hides = () => document.visibilityState === 'hidden' && void this.flush()
    const goes = () => void this.flush()
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', hides)
      window.addEventListener('pagehide', goes)
    }
    const before = kept.get('chat')
    if (typeof before === 'string' && !this.turns.size) void this.bring(before)
    this.soon()
    return () => {
      offs.forEach(off => off())
      void this.flush()
      this.over = true
      clearTimeout(this.timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', hides)
        window.removeEventListener('pagehide', goes)
      }
    }
  }
  private set(now: Partial<ChatsNow>) {
    this.state.setState(now)
  }

  // ---- the list
  /** Looks up all chats of this person. */
  async load() {
    try {
      const { chats } = (await this.ask('/api/chats')) as { chats: Chat[] }
      for (const c of chats) this.known.add(c.id)
      this.set({ list: chats.filter(c => !this.gone.has(c.id)), error: '' })
    } catch {
      this.set({ error: this.state.getState().list ? '' : AWAY })
    }
  }
  private told(c: Chat) {
    const { list } = this.state.getState()
    this.known.add(c.id)
    if (list && !this.gone.has(c.id)) this.set({ list: [c, ...list.filter(x => x.id !== c.id)].sort((a, b) => b.at - a.at) })
  }

  /** Leaves this chat and begins an empty one. What was still being thought about is stopped. */
  begin() {
    this.leave(newId())
    this.parts.kept.delete('chat')
  }
  private leave(next: Id) {
    const { talk } = this.parts
    for (const x of talk.state.getState().list) talk.stop(x.id)
    this.collect()
    talk.clear()
    this.set({ now: next, coming: null, error: '' })
    void this.flush()
  }
  /** Opens an earlier chat. */
  async pick(id: Id) {
    const { now, coming } = this.state.getState()
    if (coming === id) return
    if (now === id) return this.set({ coming: null, error: '' })
    this.set({ coming: id, error: '' })
    try {
      // What was said there a moment ago has to be in it.
      await this.flush()
      const { turns } = (await this.ask(`/api/chats?id=${encodeURIComponent(id)}`)) as { turns: SavedTurn[] }
      if (this.state.getState().coming !== id) return
      this.leave(id)
      this.put(id, turns)
    } catch (e) {
      if (this.state.getState().coming !== id) return
      if (e instanceof Failed && e.status === 404) return this.lost(id, 'This chat was deleted.')
      this.set({ coming: null, error: AWAY })
    }
  }
  /** After the page was loaded again. What is said meanwhile belongs to the same chat. */
  private async bring(id: Id) {
    const first = this.state.getState().now
    this.set({ now: id, coming: id })
    try {
      const { turns } = (await this.ask(`/api/chats?id=${encodeURIComponent(id)}`)) as { turns: SavedTurn[] }
      if (this.state.getState().coming === id) this.put(id, turns)
    } catch {
      // It was never saved, or it is gone. Then this is simply a new one.
      if (this.state.getState().coming === id) this.set({ now: first, coming: null })
      for (const t of this.turns.values()) if (t.chat === id) t.chat = first
      for (const w of this.waiting.values()) if (w.chat === id) w.chat = first
    }
  }
  private put(id: Id, turns: SavedTurn[]) {
    this.known.add(id)
    this.set({ now: id, coming: null, error: '' })
    const shown = turns.slice(-KEPT)
    this.parts.talk.restore(shown).forEach((x, i) => this.turns.set(x.id, { chat: id, id: shown[i]!.id, has: JSON.stringify(shown[i]), x }))
    this.parts.kept.set('chat', id)
  }
  private lost(id: Id, error: string) {
    this.gone.add(id)
    this.drop(id)
    const { list, now, coming } = this.state.getState()
    this.set({ list: list && list.filter(c => c.id !== id), coming: coming === id ? null : coming, error })
    if (now !== id) return
    this.parts.kept.delete('chat')
    this.set({ now: newId() })
  }
  /** Nothing of it is saved any more. */
  private drop(id: Id) {
    for (const [turn, w] of this.waiting) if (w.chat === id) this.waiting.delete(turn)
  }
  /** Deletes a chat for good. */
  async remove(id: Id) {
    const { list, now } = this.state.getState()
    this.gone.add(id)
    this.drop(id)
    if (now === id) this.begin()
    this.set({ list: list && list.filter(c => c.id !== id), error: '' })
    try {
      // What is on its way would put it there again.
      await this.work
      await this.ask('/api/chats', { remove: id })
      this.lost(id, '')
    } catch {
      this.gone.delete(id)
      this.set({ list, error: 'The chat could not be deleted. Try again.' })
    }
  }

  // ---- saving
  private soon(ms = SOON) {
    if (this.over) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), ms)
  }
  /** Looks what is new in the conversation. */
  private collect() {
    const { list } = this.parts.talk.state.getState()
    const { now } = this.state.getState()
    for (const x of list) {
      let of = this.turns.get(x.id)
      if (!of) this.turns.set(x.id, (of = { chat: now, id: newId(), has: '', x: null }))
      if (of.x === x || this.gone.has(of.chat)) continue
      of.x = x
      const turn = saved(x, of.id)
      const text = JSON.stringify(turn)
      if (text === of.has) this.waiting.delete(of.id)
      else this.waiting.set(of.id, { chat: of.chat, turn, text, of })
    }
  }
  /** Saves everything now. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.collect()
    // One after the other, so that the one that is about to end does not miss what was said just now.
    return (this.work = this.work.then(() => this.send()))
  }
  private async send() {
    for (;;) {
      const first = [...this.waiting.values()].find(w => this.worth(w.chat))
      if (!first) return
      const { chat } = first
      const part = [...this.waiting.values()].filter(w => w.chat === chat).slice(0, PART)
      try {
        const r = (await this.ask('/api/chats', { chat, known: this.known.has(chat), version: this.parts.store.look.h.version, turns: part.map(w => w.turn) })) as { chat: Chat } | { gone: true } | { later: true }
        // Personal details were removed. This browser hears of it in a moment, and forgets them too.
        if ('later' in r) return this.soon(2000)
        if ('gone' in r) {
          this.lost(chat, '')
          continue
        }
        this.has(part)
        this.told(r.chat)
        if (this.state.getState().now === chat) this.parts.kept.set('chat', chat)
      } catch (e) {
        // Somebody else is signed in, or it can never be saved: another try would not help.
        if (e instanceof Failed && e.status < 500 && e.status !== 429) {
          if (e.status === 400 || e.status === 413) console.warn('A part of this chat could not be saved.')
          this.has(part)
          if (e.status === 401 || e.status === 409) return
          continue
        }
        return this.soon(AGAIN)
      }
    }
  }
  private has(part: readonly Waiting[]) {
    for (const w of part) {
      w.of.has = w.text
      if (this.waiting.get(w.of.id) === w) this.waiting.delete(w.of.id)
    }
  }
  /** Only to open a page is no chat. */
  private worth(chat: Id) {
    return this.known.has(chat) || [...this.waiting.values()].some(w => w.chat === chat && !w.turn.reply?.go)
  }
}
