'use client'
// Everything a page needs: the hotel, the conversation, and where somebody is.
import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import type { Prepared, Show } from '@/ai/types'
import type { Day } from '@/core/days'
import type { Step } from '@/core/jobs'
import type { Id } from '@/core/types'
import type { Chats, ChatsNow } from './chats'
import type { Conversation, TalkNow } from './conversation'
import type { Kept } from './kept'
import { readerComes, readerNow } from './mind'
import type { Places } from './place'
import { nightsAt, pageOf } from './shows'
import type { HotelNow, HotelStore } from './store'
import type { Light } from './theatre/light'
import type { Theatre } from './theatre/theatre'

export interface App {
  store: HotelStore
  talk: Conversation
  /** What was said before, see chats.ts. */
  chats: Chats
  places: Places
  theatre: Theatre
  light: Light
  /** What pages want to find again when somebody comes back to them. */
  kept: Kept
  /** What needs somebody now, as the server saw it. It counts until the reader is here. */
  cards: readonly Prepared[]
}
/** The words while the server cannot be reached. */
export const AWAY = 'No connection. You can look at everything. Changes are possible again when the connection is back.'
export const AppContext = createContext<App | null>(null)
export const useApp = () => {
  const app = use(AppContext)
  if (!app) throw new Error('This belongs inside <Hotel>')
  return app
}

export const useHotel = <T>(pick: (now: HotelNow) => T): T => useStore(useApp().store.state, pick)
/** The hotel as it is now. New after every change, and every minute. */
export const useLook = () => useHotel(now => now.look)
export const useMe = () => useApp().store.me
export const useTalk = <T>(pick: (now: TalkNow) => T): T => useStore(useApp().talk.state, pick)
export const useChats = <T>(pick: (now: ChatsNow) => T): T => useStore(useApp().chats.state, pick)
export const usePlace = () => {
  const { places } = useApp()
  return useSyncExternalStore(places.subscribe, places.get, places.get)
}

/** The part that understands sentences and prepares work. It arrives a moment after the page, so it is null at first. */
export function useReader() {
  const [here, setHere] = useState(!!readerNow())
  useEffect(() => {
    if (here) return
    let on = true
    const load = () => void readerComes().then(() => on && setHere(true), () => {})
    // First everything that can be seen, then this.
    const idle = window.requestIdleCallback ? window.requestIdleCallback(load, { timeout: 1500 }) : window.setTimeout(load, 500)
    return () => {
      on = false
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle)
      else clearTimeout(idle)
    }
  }, [here])
  return here ? readerNow() : null
}

/** One more when words that were typed before this page have come back. Whatever shows them begins again then. */
export function useLoads() {
  const { kept } = useApp()
  return useSyncExternalStore(kept.subscribe, () => kept.loads, () => 0)
}
/** Like useState, but it is still there when somebody leaves the page and comes back. */
export function useKept<T>(key: string, first: T): [T, (next: T) => void] {
  const { kept } = useApp()
  const [value, setValue] = useState(() => (kept.has(key) ? (kept.get(key) as T) : first))
  const set = useMemo(
    () => (next: T) => {
      kept.set(key, next)
      setValue(next)
    },
    [kept, key],
  )
  return [value, set]
}

/** While a page shows these nights, a question that names no time means them. */
export function useNights(from: Day | null, to: Day | null) {
  const { talk } = useApp()
  useEffect(() => {
    if (from === null || to === null) return
    talk.shows({ from, to })
    return () => talk.shows(undefined)
  }, [talk, from, to])
}
/** Opens what an answer, a card or a list points to. */
export function useOpen() {
  const { places, store } = useApp()
  return useMemo(
    () => ({
      booking: (id: Id, line?: string) => {
        const b = store.look.booking(id)
        if (b) places.open({ b: b.ref, line })
      },
      room: (id: Id) => {
        const r = store.look.room(id)
        if (r) places.open({ room: r.number })
      },
      show: (s: Show) => {
        const b = s.booking ? store.look.booking(s.booking) : null
        const page = pageOf(s, store.me.role)
        if (b && !s.thread) {
          if (page && page !== places.get().page) places.go(page)
          return places.open({ b: b.ref, line: s.part === 'stay' ? null : s.part })
        }
        if (page) return places.go(page, { t: s.thread, ...nightsAt(page, s), ...s.at })
        const room = s.rooms?.length === 1 ? store.look.room(s.rooms[0]) : null
        if (room) places.open({ room: room.number })
      },
    }),
    [places, store],
  )
}

/** Does something by hand. The screen shows it at once. What is wrong comes back as a sentence. */
export function useDo() {
  const { store } = useApp()
  return (steps: readonly Step[], how: { yes?: boolean; expect?: string[] } = {}) => store.do(steps, { via: 'hand', ...how })
}
/** The dark button belongs to the newest question: first to a proposal of Guest AI, then to what is open, then to the page. */
export function useDark(whose: 'answer' | 'open' | 'page'): 'go' | 'quiet' {
  const asked = useTalk(t => t.list.some(x => x.id === t.open && x.state === 'plan'))
  const { params } = usePlace()
  const open = 'b' in params || 'room' in params || 'new' in params
  return whose === (asked ? 'answer' : open ? 'open' : 'page') ? 'go' : 'quiet'
}
