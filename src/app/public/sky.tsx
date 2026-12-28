'use client'
// The 3D hotel on the pages outside the hotel: what it is made of, the picture that stands there until it lives, and what is written at its rooms.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useStore } from 'zustand'
import type { Id } from '@/core/types'
import { cx } from '@/ui/cx'
import { useFall, useHall } from '@/hotel/theatre/hall'
import { Light } from '@/hotel/theatre/light'
import { Theatre, type Model } from '@/hotel/theatre/theatre'
import s from './sky.module.css'

/** One hotel and its light, for as long as the page is open. */
export function useSky(model: Model) {
  const [sky] = useState(() => {
    const theatre = new Theatre()
    theatre.set(model)
    return { theatre, light: new Light(theatre) }
  })
  return sky
}

export const useReady = () => useStore(useHall().theatre.state, x => x.ready)
/** This computer cannot show the living hotel. */
export const useOff = () => useStore(useHall().theatre.state, x => x.off)

/** Light falls from this room onto that element for as long as this is on the page. It stands behind the element in the page, because only then the element is there already. */
export function Fall({ on, room }: { on: RefObject<HTMLElement | null>; room: Id | null }) {
  useFall(on, room)
  return null
}

/** The picture that stands in the place of the hotel until the living one is there, and for good where it cannot live. wide and tall: the same scene for the two shapes that its place can have. */
export function Still({ wide, tall, first, hidden, className }: { wide: string; tall: string; first?: boolean; hidden: boolean; className?: string }) {
  return (
    <picture className={cx(s.still, hidden && s.gone, className)}>
      <source media="(max-width: 999px), (max-height: 619px)" srcSet={tall} />
      <img src={wide} alt="" loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : 'auto'} decoding="async" />
    </picture>
  )
}

/** Words at a room. They go wherever the room goes. below: in the light that falls out of it. */
export function Tag({ room, below = false, children }: { room: Id; below?: boolean; children: string }) {
  const { theatre } = useHall()
  const ready = useReady()
  const el = useRef<HTMLSpanElement>(null)
  const place = useRef(() => {})
  useLayoutEffect(() => {
    place.current = () => {
      const [tag, at] = [el.current, theatre.where(room)]
      if (!tag) return
      tag.dataset.on = String(!!at)
      if (at) tag.style.transform = `translate(${at.x}px, ${at.y + at.half * (below ? 1.7 : -1.5)}px) translate(-50%, ${below ? 0 : -100}%)`
    }
    place.current()
  }, [theatre, room, below, ready])
  useEffect(() => theatre.onMove(() => place.current()), [theatre])
  return (
    <span ref={el} className={s.tag} aria-hidden="true">
      {children}
    </span>
  )
}
