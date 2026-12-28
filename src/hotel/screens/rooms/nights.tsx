'use client'
// The nights at the bottom of the Rooms page: how full the hotel is, one bar each. Whoever slides over them sees the hotel in that night.
import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import { cx } from '@/ui/cx'
import { nightsOf, nightText } from './view'
import s from './rooms.module.css'

const WEEK = 7

export interface NightsProps {
  look: Look
  /** null: right now. */
  night: Day | null
  /** Called for every night on the way. */
  onSlide(night: Day | null): void
  /** The hand has let go. */
  onRest(): void
  hidden?: boolean
}
export function Nights({ look, night, onSlide, onRest, hidden }: NightsProps) {
  const el = useRef<HTMLDivElement>(null)
  const holds = useRef(false)
  const all = useMemo(() => nightsOf(look), [look])
  const first = all[0]!.day
  const at = (night ?? look.today) - first
  const go = (i: number) => {
    const day = first + Math.max(0, Math.min(all.length - 1, i))
    const next = day === look.today ? null : day
    if (next !== night) onSlide(next)
  }
  const under = (e: PointerEvent) => {
    const r = el.current!.getBoundingClientRect()
    go(Math.floor(((e.clientX - r.left) / r.width) * all.length))
  }
  const key = (e: KeyboardEvent) => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, PageUp: at + WEEK, PageDown: at - WEEK, Home: 0, End: all.length - 1 }[e.key]
    if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    go(to)
    onRest()
  }
  const end = () => {
    if (!holds.current) return
    holds.current = false
    onRest()
  }
  return (
    <div
      ref={el}
      role="slider"
      tabIndex={hidden ? -1 : 0}
      aria-label="Night"
      aria-valuemin={first - look.today}
      aria-valuemax={first + all.length - 1 - look.today}
      aria-valuenow={at + first - look.today}
      aria-valuetext={nightText(look, night)}
      className={cx(s.nights, hidden && s.away)}
      style={{ '--many': all.length, '--at': at } as React.CSSProperties}
      onKeyDown={key}
      onPointerDown={e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        holds.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        under(e)
      }}
      onPointerMove={e => holds.current && under(e)}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <span className={s.lens} aria-hidden="true" />
      {all.map((n, i) => (
        <span key={n.day} className={cx(s.night, n.day < look.today && s.gone, i === at && s.chosen, n.day === look.today && s.today)} aria-hidden="true">
          {n.month && <em>{n.month}</em>}
          <i style={{ '--sold': n.sold, '--shut': n.closed } as React.CSSProperties} />
          <b data-round={(n.date === 1 || n.date % 5 === 0) && Math.abs(i - at) > 2 ? '' : undefined}>{n.date}</b>
        </span>
      ))}
    </div>
  )
}
