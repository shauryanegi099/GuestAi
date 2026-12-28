'use client'
// Rooms are chosen in the hotel: a press takes one, pulling takes all rooms on the way. Beginning at a chosen one lets them go again.
import { useRef, type PointerEvent } from 'react'
import type { Id } from '@/core/types'
import { useHall } from '../theatre/hall'

/** Between two reports of a quick hand lie more pixels than a small room is wide. */
const APART = 9
interface Hand {
  pointer: number
  first: Id
  frees: boolean
  rooms: Set<Id>
  pulled: boolean
  x: number
  y: number
}
export function usePaint(chosen: readonly Id[], onChange: (rooms: Id[]) => void) {
  const { theatre } = useHall()
  const hand = useRef<Hand | null>(null)
  const take = (h: Hand, room: Id) => void (h.frees ? h.rooms.delete(room) : h.rooms.add(room))
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || !e.isPrimary) return
      const room = theatre.at(e.clientX, e.clientY)
      if (!room) return
      hand.current = { pointer: e.pointerId, first: room, frees: chosen.includes(room), rooms: new Set(chosen), pulled: false, x: e.clientX, y: e.clientY }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const h = hand.current
      if (h?.pointer !== e.pointerId) return
      const [dx, dy] = [e.clientX - h.x, e.clientY - h.y]
      const n = Math.ceil(Math.hypot(dx, dy) / APART)
      const before = h.rooms.size
      for (let i = 1; i <= n; i++) {
        const room = theatre.at(h.x + (dx * i) / n, h.y + (dy * i) / n)
        if (!room || (!h.pulled && room === h.first)) continue
        if (!h.pulled) take(h, h.first)
        h.pulled = true
        take(h, room)
      }
      h.x = e.clientX
      h.y = e.clientY
      if (h.rooms.size !== before) onChange([...h.rooms])
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const h = hand.current
      if (h?.pointer !== e.pointerId) return
      hand.current = null
      if (h.pulled) return
      take(h, h.first)
      onChange([...h.rooms])
    },
    onPointerCancel() {
      hand.current = null
    },
  }
}
