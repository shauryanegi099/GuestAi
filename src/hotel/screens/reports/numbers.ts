'use client'
// The numbers of some nights. The last weeks and everything ahead the browser counts itself, so they are there at once, without a connection, and change with every booking. The server counts older ones.
import { useEffect, useMemo } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { Look } from '@/core/look'
import { report, type Report } from '@/core/report'
import { useApp, useHotel, useLook } from '../../app'
import type { HotelStore } from '../../store'
import type { Period } from './view'

/** So many days back the browser knows every bill. */
const KNOWN = 30
/** What the server has counted may have changed since. It is asked again when the hotel has changed, but not more often than this. */
const STALE = 20_000

interface Asked {
  report: Report | null
  state: 'here' | 'coming' | 'failed'
  at: number
  /** The hotel as it was then. */
  version: number
}
class Numbers {
  readonly state = createStore<ReadonlyMap<string, Asked>>(() => new Map())
  constructor(
    private readonly store: HotelStore,
    readonly demo: number,
  ) {}
  async ask(key: string) {
    const was = this.state.getState().get(key)
    if (was?.state === 'coming') return
    const { version } = this.store.look.h
    this.put(key, { report: was?.report ?? null, state: 'coming', at: performance.now(), version })
    const [from, to] = key.split(' ')
    try {
      const found = (await this.store.ask(`/api/report?from=${from}&to=${to}`)) as Report
      this.put(key, { report: found, state: 'here', at: performance.now(), version })
    } catch {
      // What was here stays.
      this.put(key, { report: was?.report ?? null, state: was?.report ? 'here' : 'failed', at: performance.now(), version })
    }
  }
  private put(key: string, to: Asked) {
    this.state.setState(new Map(this.state.getState()).set(key, to), true)
  }
}
/** They stay for as long as the hotel is open in this tab. A demo that starts again has another past. */
const all = new WeakMap<HotelStore, Numbers>()
function numbersFor(store: HotelStore, demo: number): Numbers {
  const is = all.get(store)
  if (is?.demo === demo) return is
  const made = new Numbers(store, demo)
  all.set(store, made)
  return made
}

export interface Found {
  report: Report | null
  state: Asked['state']
  again(): void
}
/** The same count for the same nights of the same hotel. Two parts of the page ask for it. */
const counted = new WeakMap<Look, Map<string, Report>>()
function countHere(l: Look, key: string, p: Period): Report {
  const mine = counted.get(l) ?? counted.set(l, new Map()).get(l)!
  return mine.get(key) ?? mine.set(key, report(l, p.from, p.to)).get(key)!
}
/** null: nobody wants any. */
export function useNumbers(p: Period | null): Found {
  const { store } = useApp()
  const look = useLook()
  const away = useHotel(n => n.status === 'away')
  const { h, today } = look
  const numbers = useMemo(() => numbersFor(store, h.hotel.clockShift), [store, h.hotel.clockShift])
  const key = p ? `${p.from} ${p.to}` : ''
  const mine = !!p && p.from >= today - KNOWN
  const is = useStore(numbers.state, m => (mine || !key ? undefined : m.get(key)))
  const wanted = !!key && !mine && !away
  const [at, version] = [is?.at, is?.version]
  const old = is?.state === 'here' && version !== h.version
  useEffect(() => {
    if (!wanted) return
    // A failed one waits until somebody presses the button, or until the connection is back.
    if (at === undefined) return void numbers.ask(key)
    if (!old) return
    const t = setTimeout(() => void numbers.ask(key), Math.max(0, STALE - (performance.now() - at)))
    return () => clearTimeout(t)
  }, [numbers, key, wanted, at, old])
  const again = () => void (key && !mine && numbers.ask(key))
  if (p && mine) return { report: countHere(look, key, p), state: 'here', again }
  return { report: is?.report ?? null, state: is?.report ? 'here' : is?.state === 'failed' || (away && !!key) ? 'failed' : 'coming', again }
}
