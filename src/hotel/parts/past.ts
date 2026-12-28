'use client'
// Nights from before the last two months. The browser fetches them month by month when somebody looks at them, and from then on they are there like all the others.
//   const { look, state, again } = usePast(from, to)
// look is what useLook() gives, and it knows these nights too. Opening one of these bookings needs nothing more: the panel fetches the rest of it.
import { useEffect, useMemo } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { dayOf, partsOf, type Day } from '@/core/days'
import { Look } from '@/core/look'
import { unpack } from '@/core/pack'
import { HotelState } from '@/core/state'
import type { HotelData, Id } from '@/core/types'
import { useApp, useHotel, useLook } from '../app'
import type { HotelStore } from '../store'

/** So many days back the browser knows everything from the start. */
export const BACK = 62
/** After this long a month is fetched again when somebody comes back to it. */
const STALE = 300_000
/** Whoever flies over many months wants to see only the one where it ends. */
const REST = 60

export interface Past {
  look: Look
  /** coming: some of these nights are on their way, and empty so far. */
  state: 'here' | 'coming' | 'failed'
  again(): void
}
interface Month {
  rows: HotelData | null
  state: Past['state']
  at: number
}

const after = (month: Day): Day => {
  const { year, month: m } = partsOf(month)
  return (m === 12 ? dayOf(year + 1, 1, 1) : dayOf(year, m + 1, 1))!
}
/** The first days of all months that these nights touch. */
export function monthsOf(from: Day, to: Day): Day[] {
  if (from >= to) return []
  const { year, month } = partsOf(from)
  const all = [dayOf(year, month, 1)!]
  while (after(all.at(-1)!) < to) all.push(after(all.at(-1)!))
  return all
}

/** The hotel with these months in it. What it knows itself is newer, so of a booking that it has nothing is taken from them. */
export function joined(h: HotelState, months: readonly HotelData[]): HotelState {
  const all = h.data()
  const known = (id: Id | null) => id !== null && !!h.get('bookings', id)
  const add = <T extends 'guests' | 'bookings' | 'stays' | 'lines'>(t: T, old: (row: HotelData[T][number]) => boolean) => {
    const seen = new Set<Id>()
    for (const m of months)
      for (const row of m[t] as HotelData[T][number][])
        if (!seen.has(row.id) && !h.get(t, row.id) && old(row)) {
          seen.add(row.id)
          ;(all[t] as HotelData[T][number][]).push(row)
        }
  }
  add('guests', () => true)
  add('bookings', () => true)
  add('stays', s => !known(s.bookingId))
  add('lines', x => !known(x.bookingId))
  return HotelState.from(all, h.version)
}

class Months {
  readonly state = createStore<ReadonlyMap<Day, Month>>(() => new Map())
  constructor(private readonly store: HotelStore, readonly demo: number) {}

  /** Fetches those that are not here yet. again: also those that did not come the last time. */
  want(months: readonly Day[], again = false) {
    for (const m of months) {
      const is = this.state.getState().get(m)
      if (!is || (is.state === 'failed' && again) || (is.state === 'here' && performance.now() - is.at > STALE)) void this.fetch(m, is?.rows ?? null)
    }
  }
  private async fetch(month: Day, was: HotelData | null) {
    // What was here stays while it is read again.
    this.put(month, { rows: was, state: 'coming', at: 0 })
    try {
      const { rows } = (await this.store.ask(`/api/nights?from=${month}&to=${after(month)}`)) as { rows: string }
      this.put(month, { rows: unpack(rows), state: 'here', at: performance.now() })
    } catch {
      this.put(month, was ? { rows: was, state: 'here', at: performance.now() } : { rows: null, state: 'failed', at: 0 })
    }
  }
  private put(month: Day, to: Month) {
    this.state.setState(new Map(this.state.getState()).set(month, to), true)
  }
}
/** They stay for as long as the hotel is open in this tab. A demo that starts again has another clock, and another past. */
const all = new WeakMap<HotelStore, Months>()
function monthsFor(store: HotelStore, demo: number): Months {
  const is = all.get(store)
  if (is?.demo === demo) return is
  const made = new Months(store, demo)
  all.set(store, made)
  return made
}

/** The hotel, and these nights in it, however long ago they are. */
export function usePast(from: Day, to: Day): Past {
  const { store } = useApp()
  const live = useLook()
  const away = useHotel(n => n.status === 'away')
  const { h, now } = live
  const months = useMemo(() => monthsFor(store, h.hotel.clockShift), [store, h.hotel.clockShift])
  const end = Math.min(to, live.today - BACK)
  const key = monthsOf(from, end).join(' ')
  const wanted = useMemo(() => (key ? key.split(' ').map(Number) : []), [key])
  useEffect(() => {
    if (!wanted.length || away) return
    const t = setTimeout(() => months.want(wanted, true), REST)
    return () => clearTimeout(t)
  }, [months, wanted, away])

  const known = useStore(months.state)
  const is = wanted.map(m => known.get(m))
  const rows = is.flatMap(m => m?.rows ?? [])
  /** The same months as in the last picture. */
  const same = wanted.map(m => `${m}:${known.get(m)?.rows ? known.get(m)!.at : ''}`).join(' ')
  const then = useMemo(() => (rows.length ? joined(h, rows) : h), [h, same]) // eslint-disable-line react-hooks/exhaustive-deps
  const look = useMemo(() => (then === h ? live : Look.at(then, now)), [then, h, live, now])
  const missing = is.filter(m => !m?.rows)
  return { look, state: !missing.length ? 'here' : away || missing.some(m => m?.state === 'failed') ? 'failed' : 'coming', again: () => months.want(wanted, true) }
}
