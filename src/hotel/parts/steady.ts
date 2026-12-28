'use client'
// A list that never moves under somebody's pointer. Whoever has left stays where they were until the pointer goes, and new ones wait at the end.
import { useState, type FocusEvent, type PointerEvent } from 'react'

export interface Steady<T> {
  rows: readonly { row: T; gone: boolean }[]
  /** So many came in the meantime and are not shown yet. */
  more: number
  bind: { onPointerEnter(e: PointerEvent): void; onPointerLeave(): void; onFocus(e: FocusEvent): void; onBlur(e: FocusEvent): void }
  /** Shows the list as it is now. */
  renew(): void
}
/** key: another list, for example of another tab, never waits. */
export function useSteady<T extends { id: string }>(rows: readonly T[], key: string): Steady<T> {
  const [held, setHeld] = useState<{ key: string; rows: readonly T[] } | null>(null)
  const kept = held?.key === key ? held.rows : null
  const now = new Map(rows.map(r => [r.id, r]))
  const known = new Set(kept?.map(r => r.id))
  const hold = () => setHeld(was => (was?.key === key ? was : { key, rows }))
  return {
    rows: kept ? kept.map(r => ({ row: now.get(r.id) ?? r, gone: !now.has(r.id) })) : rows.map(row => ({ row, gone: false })),
    more: kept ? rows.filter(r => !known.has(r.id)).length : 0,
    bind: {
      onPointerEnter: e => e.pointerType === 'mouse' && hold(),
      onPointerLeave: () => setHeld(null),
      onFocus: e => e.target.matches(':focus-visible') && hold(),
      onBlur: e => !e.currentTarget.contains(e.relatedTarget) && setHeld(null),
    },
    renew: () => setHeld({ key, rows }),
  }
}
