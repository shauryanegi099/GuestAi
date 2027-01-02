'use client'
// Where the guests live: every state is a window of the same size, and it is lit the more guests come from there. Like the hotel in the evening.
import { useState, type CSSProperties } from 'react'
import { homeName, STATES } from '@/core/places'
import { count } from '@/core/words'
import s from './homes.module.css'

const ALL = Object.entries(STATES)

export function Homes({ map }: { map: Record<string, number> }) {
  const [at, setAt] = useState<string | null>(null)
  const most = Math.max(1, ...Object.entries(map).flatMap(([home, n]) => (home.startsWith('US-') ? [n] : [])))
  const abroad = Object.entries(map).filter(([home]) => !home.startsWith('US-') && home !== 'US').sort((a, b) => b[1] - a[1])
  const [best] = Object.entries(map).sort((a, b) => b[1] - a[1])
  const shown = at ?? best?.[0]
  // The first one is far ahead as a rule. With the root the others can still be told apart.
  const light = (n: number) => (n ? 0.22 + 0.78 * Math.sqrt(n / most) : 0)
  return (
    <figure className={s.homes}>
      <div className={s.map} role="img" aria-label={`A map of the US. ${best ? `Most guests come from ${homeName(best[0])}.` : ''}`} onPointerLeave={() => setAt(null)}>
        {ALL.map(([code, [, x, y]]) => {
          const n = map[`US-${code}`] ?? 0
          return (
            <span key={code} className={s.state} data-lit={n > 0 || undefined} data-at={shown === `US-${code}` || undefined} style={{ '--x': x + 1, '--y': y + 1, '--light': light(n), '--late': `${(x + y) * 26}ms` } as CSSProperties} onPointerEnter={() => setAt(`US-${code}`)}>
              {code}
            </span>
          )
        })}
      </div>
      <figcaption className={s.words}>
        {shown && (
          <span>
            <b>{homeName(shown)}</b> {map[shown] ? count(map[shown], 'booking') : 'nobody'}
          </span>
        )}
        {abroad.length > 0 && <span className="soft">Other countries: {abroad.slice(0, 3).map(([home, n]) => `${homeName(home)} ${n}`).join(', ')}</span>}
      </figcaption>
    </figure>
  )
}
