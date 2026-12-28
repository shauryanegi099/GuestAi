'use client'
// What Guest AI has prepared, for every place that shows it: Today, and the open booking it is about.
import { useCallback, useDeferredValue, useMemo, useState, useSyncExternalStore } from 'react'
import type { Prepared, Screen } from '@/ai/types'
import type { Look } from '@/core/look'
import { sentences } from '@/core/run'
import type { Actor, Booking, Id, Room } from '@/core/types'
import { useApp, useLook, useMe, useReader } from '../app'
import { arrange, atTheDesk, firstSteps, keepLater, readLater, type Card, type Later } from '../cards'
import type { readerNow } from '../mind'
import { stageFor, stageOf } from '../scene'

const NONE: Later = {}
const told = new Set<() => void>()
let kept: { key: string; later: Later } | null = null
const subscribe = (f: () => void) => {
  told.add(f)
  return () => void told.delete(f)
}

type Reader = NonNullable<ReturnType<typeof readerNow>>
/** Today and an open booking ask for the same hotel in the same moment. It is worked out once. */
const known = new WeakMap<Look, readonly Prepared[]>()
function preparedOf(reader: Reader, look: Look, me: Actor) {
  let cards = known.get(look)
  if (!cards) known.set(look, (cards = reader.prepared(look, me)))
  return cards
}

/** Everything that is prepared. A press is answered first, and what it means for the cards follows a moment later. */
function usePrepared(): { look: Look; cards: readonly Card[] } {
  const { cards: first, store } = useApp()
  const me = useMe()
  const look = useDeferredValue(useLook())
  const reader = useReader()
  const cards = useMemo(() => [...atTheDesk(look), ...(reader ? preparedOf(reader, look, me) : first.filter(c => !c.steps || store.preview(c.steps, 'ai').ok)), ...firstSteps(look, me)], [reader, look, me, first, store])
  return { look, cards }
}

/** What needs somebody, the most urgent first. One of it is in the light, the others wait in a short list. */
export function useCards() {
  const me = useMe()
  const { look, cards } = usePrepared()
  const [chosen, setChosen] = useState<string | null>(null)
  const key = `${me.hotelId}:${look.today}`
  const later = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      if (kept?.key !== key) kept = { key, later: readLater(me.hotelId, look.today) }
      return kept.later
    }, [key, me.hotelId, look.today]),
    () => NONE,
  )
  const all = useMemo(() => arrange(cards.filter(c => c.screens.includes('today')), later), [cards, later])
  const put = (c: Card) => c.id in later && !(c.when === 'now' && later[c.id] !== 'now')
  const lit = all.find(c => c.id === chosen) ?? all.find(c => !put(c)) ?? null
  return {
    lit,
    others: all.filter(c => c !== lit),
    choose: setChosen,
    /** Not now: it waits at the end of the list. */
    later: (c: Card) => {
      if (chosen === c.id) setChosen(null)
      kept = { key, later: { ...later, [c.id]: c.when } }
      keepLater(me.hotelId, look.today, kept.later)
      for (const f of told) f()
    },
  }
}

/** What is prepared for a page, the most urgent first. */
export function useCardFor(screen: Screen): Card | null {
  const { cards } = usePrepared()
  return useMemo(() => cards.find(c => c.screens.includes(screen)) ?? null, [cards, screen])
}

/** What is prepared to be done for one booking. */
export function useCardOf(b: Booking): Card | null {
  const { cards } = usePrepared()
  return useMemo(() => cards.find(c => c.show.booking === b.id && c.steps && !c.own && !c.show.thread) ?? null, [cards, b.id])
}

/** Work on the room itself, not only on whoever has it. */
const ON_ROOMS: ReadonlySet<string> = new Set(['block', 'openOn', 'unblock', 'clean', 'cleanFirst', 'cleaner'])
/** What is prepared to be done with one room. */
export function useRoomCard(room: Room): Card | null {
  const { cards } = usePrepared()
  return useMemo(() => cards.find(c => !c.own && c.steps?.some(x => ON_ROOMS.has(x.job) && (x.args as { room?: Id }).room === room.id)) ?? null, [cards, room.id])
}

/** The exact sentences of the hotel for a card, and the rooms it is about. Pressing its button means a yes to these sentences. */
export function useOffer(card: Card | null) {
  const { store } = useApp()
  const look = useLook()
  const via: 'hand' | 'ai' = card?.own ? 'hand' : 'ai'
  const says = useMemo(() => {
    // The same steps can mean something else once the hotel has changed.
    void look
    const plan = card?.steps && store.preview(card.steps, via)
    return plan?.ok ? sentences(plan.done) : []
  }, [card, store, via, look])
  const stage = useMemo(() => (!card ? null : card.steps ? stageOf(look, card.steps) : stageFor(look, card.show)), [card, look])
  return { says, stage, how: { via, yes: true, expect: says } }
}
