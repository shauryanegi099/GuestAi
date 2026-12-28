'use client'
// The record as far back as somebody has looked. The newest changes are in the browser from the start. The older ones come page by page, and only those that were asked for.
import { useCallback, useEffect, useEffectEvent, useMemo } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { Entry } from '@/core/types'
import { useApp, useHotel, useLook } from '../../app'
import type { HotelStore } from '../../store'
import { begin, belongs, follow, longer, pathOf, shownOf, type Filter, type Known } from './view'

interface Read {
  known: Known
  state: 'here' | 'coming' | 'failed'
}
class Pages {
  readonly state = createStore<ReadonlyMap<string, Read>>(() => new Map())
  constructor(
    private readonly store: HotelStore,
    readonly demo: number,
  ) {}
  put(key: string, to: Read) {
    this.state.setState(new Map(this.state.getState()).set(key, to), true)
  }
  /** known: everything that is on the screen now. */
  async more(key: string, path: string, known: Known) {
    if (known.end || this.state.getState().get(key)?.state === 'coming') return
    const from = known.mark
    this.put(key, { known, state: 'coming' })
    try {
      const { entries } = (await this.store.ask(path)) as { entries: Entry[] }
      this.put(key, { known: longer(this.state.getState().get(key)!.known, from, entries), state: 'here' })
    } catch {
      this.put(key, { ...this.state.getState().get(key)!, state: 'failed' })
    }
  }
}
/** They stay for as long as the hotel is open in this tab. A demo that starts again has another past. */
const all = new WeakMap<HotelStore, Pages>()
function pagesFor(store: HotelStore, demo: number): Pages {
  const is = all.get(store)
  if (is?.demo === demo) return is
  const made = new Pages(store, demo)
  all.set(store, made)
  return made
}

export interface Seen {
  /** Newest first, with everything that has just happened. */
  entries: readonly Entry[]
  /** There is nothing older. */
  end: boolean
  state: Read['state']
  /** Reads one page more. */
  more(): void
}
/** key: another one for every other filter. */
export function useRecord(f: Filter, key: string): Seen {
  const { store } = useApp()
  const { hotel } = useLook()
  const live = useHotel(n => n.entries)
  const away = useHotel(n => n.status === 'away')
  const pages = useMemo(() => pagesFor(store, hotel.clockShift), [store, hotel.clockShift])
  const is = useMemo(() => belongs(hotel, f), [hotel, f])
  const read = useStore(pages.state, m => m.get(key))
  const known = useMemo(() => (read ? follow(read.known, live, is) : begin(live, is)), [read, live, is])
  const state = read?.state ?? 'here'
  useEffect(() => {
    if (known !== read?.known) pages.put(key, { known, state })
  }, [pages, key, known, read, state])
  const more = useCallback(() => void pages.more(key, pathOf(hotel, f, known.mark), known), [pages, key, hotel, f, known])
  // The connection is back. Nobody should have to press anything for that.
  const again = useEffectEvent(() => state === 'failed' && more())
  useEffect(() => {
    if (!away) again()
  }, [away])
  const entries = useMemo(() => shownOf(known, live, is), [known, live, is])
  const { end } = known
  return useMemo(() => ({ entries, end, state, more }), [entries, end, state, more])
}
