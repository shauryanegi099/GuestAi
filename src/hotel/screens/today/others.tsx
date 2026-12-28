'use client'
import { useMemo, useState } from 'react'
import { Button } from '@/ui/button'
import { useLook } from '../../app'
import type { Card } from '../../cards'
import { useMark } from '../../parts/mark'
import { stageFor, stageOf } from '../../scene'
import s from './today.module.css'

/** So many lines have room beside the list, also while the line above the box says something. */
const FEW = 3

/** What else needs somebody, one line each. A press brings it into the light. Nothing happens from here. */
export function Others({ cards, onChoose }: { cards: readonly Card[]; onChoose(id: string): void }) {
  const look = useLook()
  const [all, setAll] = useState(false)
  /** The pointer, or the cursor of the keyboard, is at this one. */
  const [near, setNear] = useState<Card | null>(null)
  useMark(useMemo(() => near && (near.steps ? stageOf(look, near.steps) : stageFor(look, near.show)), [look, near]))
  if (!cards.length) return <aside className={s.others} />
  return (
    <aside className={s.others} aria-label="Also waiting">
      <header className={s.also}>
        <h2 className="small soft">Also waiting</h2>
        {!all && cards.length > 2 && (
          <Button kind="bare" size="low" onClick={() => setAll(true)}>
            All {cards.length}
          </Button>
        )}
      </header>
      <ul className={all ? undefined : s.few} onPointerLeave={() => setNear(null)}>
        {(all ? cards : cards.slice(0, FEW)).map(c => (
          <li key={c.id}>
            <button
              type="button"
              className={s.other}
              onPointerEnter={e => e.pointerType === 'mouse' && setNear(c)}
              onFocus={() => setNear(c)}
              onBlur={() => setNear(null)}
              onClick={() => {
                setNear(null)
                onChoose(c.id)
                // This line is gone now. The next step stands in the light.
                requestAnimationFrame(() => document.querySelector<HTMLElement>('#now [data-go]')?.focus({ preventScroll: true }))
              }}
            >
              {c.title}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
