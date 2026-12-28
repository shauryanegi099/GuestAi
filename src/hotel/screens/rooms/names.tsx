'use client'
// The parts of the building that have no rooms carry their names: Reception and restaurant, Pool, Event center. The names move with the building.
import { useEffect, useMemo, useRef } from 'react'
import { useHotel } from '../../app'
import { cx } from '@/ui/cx'
import { useHall } from '../../theatre/hall'
import s from './rooms.module.css'

export function Names({ shown }: { shown: boolean }) {
  const { theatre } = useHall()
  const building = useHotel(n => n.look.hotel.building)
  const parts = useMemo(() => building.wings.flatMap(w => (w.kind === 'shared' && w.label ? [{ id: w.id, label: w.label }] : [])), [building])
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The hotel may still move once after this has left the page.
    const box = el.current!
    if (!shown) return
    const place = () => {
      const hall = theatre.corner()
      const own = box.getBoundingClientRect()
      for (const tag of box.children as HTMLCollectionOf<HTMLElement>) {
        const at = theatre.label(tag.dataset.wing!)
        tag.style.opacity = at ? '1' : '0'
        // The wall runs aslant above it, and no letter may touch it.
        if (at) tag.style.transform = `translate(${(hall.x + at.x - own.x).toFixed(1)}px, ${(hall.y + at.y - own.y + 8 + (at.slope * tag.offsetWidth) / 2).toFixed(1)}px) translateX(-50%)`
      }
    }
    place()
    const ends = [theatre.onMove(place), theatre.state.subscribe(place)]
    addEventListener('resize', place)
    return () => {
      ends.forEach(end => end())
      removeEventListener('resize', place)
    }
  }, [theatre, parts, shown])
  return (
    <div ref={el} className={cx(s.names, !shown && s.none)} aria-hidden="true">
      {parts.map(p => (
        <span key={p.id} data-wing={p.id}>
          {p.label}
        </span>
      ))}
    </div>
  )
}
