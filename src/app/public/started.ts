'use client'
// Get started: the page flows up and away, the lit window leaves the hotel and becomes the golden ball, and white light opens from it over everything. Then the welcome is there already.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Route } from 'next'
import type { Id } from '@/core/types'
import { ball } from '@/guide/ball'
import { voice } from '@/guide/voice'
import { useHall } from '@/hotel/theatre/hall'
import { still } from '@/ui/still'

const WELCOME = '/welcome' as Route
/** Seconds that the ball needs from the window to the middle of the next page. */
const FLIGHT = 1.45

export function useGetStarted(room: Id | null, cloud: boolean) {
  const router = useRouter()
  const { theatre } = useHall()
  const place = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const take = useRef<(() => void) | null>(null)
  const [going, setGoing] = useState(false)
  useEffect(() => {
    voice.cloud = cloud
    // It is there before anybody presses.
    router.prefetch(WELCOME)
    const idle = setTimeout(() => void ball.load(), 1200)
    // Somebody who comes back with the Back button finds the page as it was before the press.
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      take.current?.()
      ball.bare()
      setGoing(false)
    }
    addEventListener('pageshow', back)
    return () => {
      clearTimeout(idle)
      removeEventListener('pageshow', back)
      take.current?.()
    }
  }, [router, cloud])

  const go = useCallback(async () => {
    if (going) return
    setGoing(true)
    voice.wake()
    if (still()) return router.push(WELCOME)
    const gsap = await ball.load()
    const at = room ? theatre.where(room) : null
    const c = theatre.corner()
    const seen = at && at.y > -c.y && at.y < innerHeight - c.y
    ball.appear(seen ? { x: c.x + at.x, y: c.y + at.y, d: at.half * 1.5 } : { x: innerWidth / 2, y: innerHeight * 0.45, d: 18 })
    ball.is('thinks')
    take.current = ball.put(place.current!, FLIGHT)
    const words = view.current!.querySelectorAll('[data-on="true"] [data-start]')
    const line = gsap.timeline()
    line
      .to(words, { y: -56, opacity: 0, duration: 0.5, ease: 'power2.in', stagger: 0.05 }, 0)
      // Whoever goes in goes toward the window that is lit.
      .to(view.current, { scale: 1.5, transformOrigin: seen ? `${c.x + at.x}px ${c.y + at.y}px` : '50% 40%', duration: FLIGHT, ease: 'power2.inOut' }, 0)
    await new Promise(done => setTimeout(done, 300))
    await ball.cover(FLIGHT - 0.3)
    ball.is('calm')
    router.push(WELCOME)
  }, [going, room, router, theatre])
  return { going, go, place, view }
}
