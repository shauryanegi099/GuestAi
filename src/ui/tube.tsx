// The day of one room as a thin glass: who is in it, when it is prepared, when it is ready, and the small light that comes on when the next guest arrives.
import type { CSSProperties } from 'react'
import type { Minutes } from '@/core/days'
import { cx } from './cx'
import s from './tube.module.css'

const vars = (values: Record<`--${string}`, number>) => values as CSSProperties
const placed = (from: Minutes, to: Minutes) => (at: Minutes) => Math.min(1, Math.max(0, (at - from) / Math.max(1, to - from)))

export interface TubePart {
  /** coming: the next guest is in it, and nobody knows yet for how long, so the colour fades out. */
  kind: 'occupied' | 'service' | 'available' | 'coming'
  from: Minutes
  to: Minutes
}
export interface TubeProps {
  from: Minutes
  to: Minutes
  parts: readonly TubePart[]
  /** When the next guest arrives. */
  comes?: Minutes | null
  /** Higher and in strong colours, for the one room it is about. */
  big?: boolean
  /** The light also shines on what is around it. Only for the one thing on a page that matters most. */
  glow?: boolean
  className?: string
}
/** What it shows also stands in words beside it, so it is not read aloud. */
export function Tube({ from, to, parts, comes = null, big, glow, className }: TubeProps) {
  const at = placed(from, to)
  const light = comes !== null && comes >= from && comes <= to ? vars({ '--at': at(comes) }) : null
  return (
    <span className={cx(s.tube, big && s.big, className)} aria-hidden="true">
      {glow && light && <span className={s.glow} style={light} />}
      <span className={s.inside}>
        {parts.map((p, i) => (
          <span
            key={`${p.kind} ${parts.slice(0, i).filter(q => q.kind === p.kind).length}`}
            className={s[p.kind]}
            style={vars({ '--at': at(p.from), '--long': Math.max(0, at(p.to) - at(p.from)) })}
          />
        ))}
      </span>
      {light && <span className={s.light} style={light} />}
    </span>
  )
}

/** The scale of hours under a tube or above it. It says as many hours as there is room for: every one, every second, every fourth, or noon and midnight. */
export function Hours({ from, to, now, className }: { from: Minutes; to: Minutes; now?: boolean; className?: string }) {
  const at = placed(from, to)
  const first = Math.ceil(from / 60)
  const hours = Array.from({ length: Math.max(0, Math.floor(to / 60) - first + 1) }, (_, i) => first + i)
  return (
    <span className={cx(s.hours, className)} aria-hidden="true">
      {now && <span className={s.first}>Now</span>}
      {hours.map(h => {
        const place = at(h * 60)
        // The labels that stay when only every so manieth is shown.
        const step = [12, 4, 2].find(every => h % every === 0) ?? 1
        return (
          <span
            key={h}
            className={cx(s.hour, place === 0 && s.first, place === 1 && s.last)}
            style={vars({ '--at': place, '--room': (step * 60) / Math.max(1, to - from), '--after': now ? place : 1 })}
          >
            {((h + 11) % 12) + 1}
          </span>
        )
      })}
    </span>
  )
}
