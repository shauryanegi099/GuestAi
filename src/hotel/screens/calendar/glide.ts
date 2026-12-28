'use client'
// When something has changed, every bar glides from where it was to where it is now, so that the eye can follow a guest. The same when a colleague did it, or when it was taken back.
import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { still } from '@/ui/still'
import { barsIn, type Above, type Bar, type Row } from './grid'
import type { Sight } from './sight'
import s from './calendar.module.css'

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const GLIDE = 420
const COME = 320
const GO = 240
const FADE = 160

export interface Plan {
  look: Look
  rows: readonly Row[]
  above: readonly Above[]
}
interface Spot {
  bar: Bar
  row: string
  y: number
}
/** Every bar that can be seen, and how high its row stands. */
function spotsOf({ look, rows, above }: Plan, sight: Sight) {
  const { from, to } = sight.now
  const spots = new Map<Id, Spot>()
  const lines = new Map<string, number>()
  rows.forEach((row, i) => {
    const y = sight.topOf(above[i]!)
    lines.set(row.key, y)
    for (const bar of barsIn(look, row, from, to)) spots.set(bar.key, { bar, row: row.key, y })
  })
  return { spots, lines }
}

/** skip: whoever was just put down by hand flies there by another way. off: a guest is in the hand, so nothing moves. */
export function useGlide(board: RefObject<HTMLElement | null>, sight: Sight, now: Plan, { off, skip }: { off: boolean; skip: Id | null }) {
  const before = useRef(now)
  const glide = useEffectEvent(() => {
    const was = before.current
    before.current = now
    const el = board.current
    const { col } = sight.now
    if (!el || !col || off || was.look === now.look || was.look.h.all('stays') === now.look.h.all('stays')) return
    const [old, next] = [spotsOf(was, sight), spotsOf(now, sight)]
    const calm = still()
    const ofGuest = (spots: Map<Id, Spot>, b: Id) => [...spots.values()].filter(x => x.bar.booking?.id === b)
    const wide = (b: Bar) => (b.to - b.from) * col - 3

    // Rows first: when a line above them has gone, they all move up.
    if (!calm)
      for (const line of el.querySelectorAll<HTMLElement>('[data-i]')) {
        const key = now.rows[Number(line.dataset.i)]?.key
        const [a, b] = key ? [old.lines.get(key), next.lines.get(key)] : []
        if (a !== undefined && b !== undefined && a !== b && Math.abs(a - b) < innerHeight) line.animate([{ transform: `translateY(${a - b}px)` }, { transform: 'none' }], { duration: GLIDE, easing: EASE })
      }

    for (const line of el.querySelectorAll<HTMLElement>('[data-bar]')) {
      const to = next.spots.get(line.dataset.bar!)
      const b = to?.bar.booking?.id
      if (!to || (b && b === skip)) continue
      const same = old.spots.get(to.bar.key)
      // Somebody who moves while they stay has a new line in the new room, and the old one ends today.
      const from = same ?? (b ? ofGuest(old.spots, b).at(-1) : undefined)
      if (from && from.row === to.row && from.bar.from === to.bar.from && from.bar.to === to.bar.to) continue
      if (calm) {
        line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE })
        continue
      }
      if (!from) {
        line.animate([{ clipPath: 'inset(0 100% 0 0 round 5px)' }, { clipPath: 'inset(0 0 0 0 round 5px)' }], { duration: COME, easing: EASE })
        continue
      }
      // The nights that were cut off have gone with the guest to the other room.
      if (from.row === to.row && b && [...next.spots.values()].some(x => x.bar.booking?.id === b && !old.spots.has(x.bar.key))) continue
      const inside = from.bar.from <= to.bar.from && from.bar.to >= to.bar.to && from.row !== to.row
      const dx = inside ? 0 : (from.bar.from - to.bar.from) * col
      const dy = from.y - (old.lines.get(to.row) ?? to.y)
      line.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, ...(!inside && { width: `${wide(from.bar)}px` }), zIndex: 4 },
          { transform: 'none', ...(!inside && { width: `${wide(to.bar)}px` }), zIndex: 4 },
        ],
        { duration: GLIDE, easing: EASE },
      )
      // Above the rows it crosses.
      line.closest<HTMLElement>('[data-i]')?.animate([{ zIndex: 4 }, { zIndex: 4 }], { duration: GLIDE })
    }

    // Whoever is not here any more fades out where they were.
    const rooms = el.querySelector('[data-rooms]')
    for (const [key, { bar, row }] of old.spots) {
      const y = next.lines.get(row)
      if (next.spots.has(key) || y === undefined || !rooms || (bar.booking && ofGuest(next.spots, bar.booking.id).length)) continue
      const ghost = document.createElement('div')
      ghost.className = `${s.bar} ${s[bar.kind]}`
      ghost.textContent = bar.text
      ghost.setAttribute('aria-hidden', 'true')
      for (const [name, v] of [['--from', bar.from], ['--to', bar.to]] as const) ghost.style.setProperty(name, String(v))
      const line = now.rows.findIndex(r => r.key === row)
      ghost.style.setProperty('top', `${y + (sight.heightOf(line) - sight.barHigh) / 2}px`)
      ghost.style.setProperty('margin', '0')
      rooms.append(ghost)
      const way = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: calm ? FADE : GO })
      way.onfinish = way.oncancel = () => ghost.remove()
    }
  })
  useLayoutEffect(() => glide(), [now.look, off])
}
