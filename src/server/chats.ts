// What somebody has said to Guest AI, kept so that it is there again after they sign in, on any computer. Each person sees only their own.
import 'server-only'
import type { Eraser } from '@/core/erase'
import type { Id } from '@/core/types'
import type { Chat, SavedTurn } from '@/hotel/chats'
import type { Me } from './accounts'
import { db, key, tx, type Db, type Kept } from './db'

/** So many chats each person keeps. After that the oldest one goes. */
export const MOST_CHATS = 300
/** So many sentences one chat keeps, and so many letters. MongoDB takes 16 MB in one document. */
const MOST_TURNS = 300
const LARGEST = 4_000_000

const addressOf = (me: Pick<Me, 'hotelId' | 'id'>, chat: Id) => `${key(me.hotelId, me.id)}/${chat}`
const short = ({ _id, title, at }: Pick<Kept['chats'], '_id' | 'title' | 'at'>): Chat => ({ id: _id.slice(_id.lastIndexOf('/') + 1), title, at })
/** A chat is called what was asked first. Only to open a page says little. */
const titleOf = (turns: readonly SavedTurn[]) => [...(turns.find(t => !t.reply?.go) ?? turns[0]!).asked.split('\n')[0]!.trim()].slice(0, 80).join('') || 'A chat'

/** Newest first. */
export const chatsOf = async (me: Me): Promise<Chat[]> =>
  (await db.of('chats').find<Kept['chats']>({ staff: key(me.hotelId, me.id) }, { fields: { title: 1, at: 1 }, sort: { at: -1 }, limit: MOST_CHATS })).map(short)
/** Null: it was deleted. */
export const chatOf = async (me: Me, chat: Id): Promise<SavedTurn[] | null> => (await db.of('chats').one({ _id: addressOf(me, chat) }))?.turns ?? null
export const removeChat = async (me: Me, chat: Id) => void (await db.of('chats').remove({ _id: addressOf(me, chat) }))

export interface Saving {
  chat: Id
  /** This browser has seen it in the database before. */
  known: boolean
  /** The hotel as this browser knew it. */
  version: number
  turns: SavedTurn[]
}
/** gone: it was deleted somewhere else, and stays deleted. later: personal details were removed since, and what was said can still name them. */
export type Saved = { chat: Chat } | { gone: true } | { later: true }
export const saveChat = (me: Me, { chat, known, version, turns }: Saving): Promise<Saved> =>
  tx(async (db): Promise<Saved> => {
    // Nobody's details can be removed while this is written.
    if (!(await db.lock(me.hotelId))) return { gone: true }
    if (await db.of('log').one({ hotel: me.hotelId, version: { $gt: version }, jobs: 'forget' }, { fields: { _id: 1 } })) return { later: true }
    const chats = db.of('chats')
    const mine = { hotel: me.hotelId, staffId: me.id, staff: key(me.hotelId, me.id) }
    const _id = addressOf(me, chat)
    const was = await chats.one({ _id })
    if (known && !was) return { gone: true }
    const news = new Map(turns.map(t => [t.id, t]))
    const old = (was?.turns ?? []).map(t => {
      const now = news.get(t.id)
      news.delete(t.id)
      return now ?? t
    })
    const all = [...old, ...news.values()].slice(-MOST_TURNS)
    for (let size = JSON.stringify(all).length; size > LARGEST && all.length > 1; ) size -= JSON.stringify(all.shift()).length
    const now = { _id, ...mine, title: was?.title ?? titleOf(all), at: Math.max(was?.at ?? 0, ...turns.map(t => t.at)), turns: all }
    await chats.put(now)
    if (!was) {
      const over = (await chats.find({ staff: mine.staff }, { fields: { _id: 1 }, sort: { at: -1 }, limit: MOST_CHATS + 50 })).slice(MOST_CHATS)
      if (over.length) await chats.remove({ _id: { $in: over.map(c => c._id) } })
    }
    return { chat: short(now) }
  }, { hotel: me.hotelId })

/** Takes out what was said about somebody whose personal details are removed, by the same rule as in the browser, see removed() in hotel/store.ts. */
export async function withoutTurns(db: Db, c: Kept['chats'], e: Eraser, ids: readonly Id[]) {
  const about = (t: SavedTurn) => {
    const text = JSON.stringify(t)
    if (ids.some(id => text.includes(`"${id}"`))) return true
    if (!e.maybe(text)) return false
    return (/"(?:booking|thread|guest)":"/.test(text) ? e.other : e.own)(text) !== text
  }
  const turns = c.turns.filter(t => !about(t))
  if (turns.length === c.turns.length && e.own(c.title) === c.title) return
  if (turns.length) await db.of('chats').put({ ...c, title: titleOf(turns), turns })
  else await db.of('chats').remove({ _id: c._id })
}
