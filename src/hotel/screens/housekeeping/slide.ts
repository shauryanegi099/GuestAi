'use client'
// When the order changes, every room slides from where it was to where it is now, so that the eye can follow it. One that is clean turns green and goes.
import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { still } from '@/ui/still'
import s from './lanes.module.css'

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
interface Spot {
  x: number
  y: number
  w: number
  h: number
}
/** Where it lies in the lists, whatever moves or scrolls right now. */
function spotOf(el: HTMLElement, board: HTMLElement): Spot {
  let [x, y] = [0, 0]
  for (let at: HTMLElement | null = el; at && at !== board; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft
    y += at.offsetTop
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

/** skip: this one is in the hand. */
export function useSlide(board: RefObject<HTMLElement | null>, look: Look, skip: Id | null) {
  const was = useRef<{ look: Look; spots: Map<Id, Spot> } | null>(null)
  const read = () => {
    const el = board.current
    const spots = new Map<Id, Spot>()
    if (el) for (const bar of el.querySelectorAll<HTMLElement>('[data-job]')) spots.set(bar.dataset.job!, spotOf(bar, el))
    return spots
  }
  const slide = useEffectEvent(() => {
    const el = board.current
    const before = was.current
    const spots = read()
    was.current = { look, spots }
    if (!el || !before || before.look === look) return
    const calm = still()
    for (const bar of el.querySelectorAll<HTMLElement>('[data-job]')) {
      const id = bar.dataset.job!
      const [a, b] = [before.spots.get(id), spots.get(id)!]
      if (id === skip) continue
      if (!a || calm) {
        if (!a || Math.abs(a.x - b.x) > 40 || a.y !== b.y) bar.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 })
        continue
      }
      const [dx, dy] = [a.x - b.x, a.y - b.y]
      // A minute has passed. That is no movement.
      if (dy || Math.abs(dx) > 5) bar.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 3 }, { transform: 'none', zIndex: 3 }], { duration: 420, easing: EASE })
    }
    for (const [id, a] of before.spots) {
      const room = look.room(id)
      if (spots.has(id) || !room || id === skip || (room.clean !== 'clean' && room.clean !== 'checked')) continue
      const ghost = document.createElement('div')
      ghost.className = s.gone!
      ghost.textContent = room.number
      ghost.setAttribute('aria-hidden', 'true')
      Object.assign(ghost.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` })
      el.append(ghost)
      const way = ghost.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: calm ? 500 : 900 })
      way.onfinish = way.oncancel = () => ghost.remove()
    }
  })
  useLayoutEffect(() => slide(), [look])
  // Another width of the window is no movement either.
  const again = useEffectEvent(() => {
    if (was.current) was.current = { look: was.current.look, spots: read() }
  })
  useLayoutEffect(() => {
    const sizes = new ResizeObserver(() => again())
    sizes.observe(board.current!)
    return () => sizes.disconnect()
  }, [board])
}
