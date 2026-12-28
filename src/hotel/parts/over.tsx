'use client'
// The room under the pointer in the 3D hotel: its number, and what is going on in it. The same words stand in the lists and in the open room, so nobody has to find them here.
import { useEffect, useEffectEvent, useRef } from 'react'
import type { Id } from '@/core/types'
import { useHall } from '../theatre/hall'
import s from './tag.module.css'

const GAP = 10

export function Over({ says }: { says(room: Id): string }) {
  const { theatre } = useHall()
  const el = useRef<HTMLDivElement>(null)
  const room = useRef<Id | null>(null)
  const place = useEffectEvent(() => {
    const tag = el.current
    if (!tag) return
    const at = room.current && theatre.where(room.current)
    const text = at ? says(room.current!) : ''
    tag.hidden = !text
    if (!at || !text) return
    if (tag.textContent !== text) tag.textContent = text
    const hall = theatre.corner()
    const x = Math.max(8, Math.min(hall.x + at.x - tag.offsetWidth / 2, innerWidth - tag.offsetWidth - 8))
    const above = hall.y + at.y - at.half - tag.offsetHeight - GAP
    tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(above < 4 ? hall.y + at.y + at.half + GAP : above)}px)`
  })
  useEffect(() => {
    const ends = [
      theatre.onOver(id => {
        room.current = id
        place()
      }),
      theatre.onMove(() => room.current && place()),
    ]
    return () => ends.forEach(end => end())
  }, [theatre])
  // Whoever checks in or pays while the pointer rests here changes the words as well.
  useEffect(() => place())
  return <div ref={el} hidden className={s.tag} aria-hidden="true" />
}
