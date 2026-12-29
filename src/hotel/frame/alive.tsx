'use client'
// The golden ball in the box: Guest AI itself. It breathes while it waits, swirls while it thinks, listens with the ear, and glows once when something was done.
import { useEffect, useRef, useState } from 'react'
import type { Mood, Orb } from '@/guide/orb'
import { Ball } from '@/ui/ball'
import { cx } from '@/ui/cx'
import { still } from '@/ui/still'
import { useApp } from '../app'
import s from './alive.module.css'

/** Its size, and that of the canvas around it: guide/orb.ts leaves room for the light that falls through it. */
const SIZE = 30

export function Alive({ mood, className }: { mood: Mood; className?: string }) {
  const { store } = useApp()
  const canvas = useRef<HTMLCanvasElement>(null)
  const glow = useRef<HTMLSpanElement>(null)
  const orb = useRef<Orb | null>(null)
  const first = useRef(mood)
  // Until it is there, and where nothing can be drawn, the painted ball stands in its place.
  const [here, setHere] = useState(false)
  useEffect(() => {
    let gone = false
    void import('@/guide/orb').then(
      ({ Orb, BALL }) => {
        if (gone || !canvas.current) return
        try {
          const one = new Orb(canvas.current, still(), plain => setHere(!plain), true)
          one.size(SIZE / BALL)
          one.is(first.current)
          orb.current = one
          setHere(true)
        } catch {
          // The painted one stays.
        }
      },
      () => {},
    )
    return () => {
      gone = true
      orb.current?.end()
      orb.current = null
    }
  }, [])
  useEffect(() => {
    first.current = mood
    orb.current?.is(mood)
  }, [mood])
  // What somebody did here is done: one warm glow.
  useEffect(
    () =>
      store.state.subscribe((now, was) => {
        if (now.look === was.look || now.waiting <= was.waiting) return
        glow.current?.animate(
          still()
            ? [{ opacity: 0 }, { opacity: 0.7 }, { opacity: 0 }]
            : [
                { opacity: 0, transform: 'scale(0.7)' },
                { opacity: 0.9, transform: 'scale(1.15)', offset: 0.24 },
                { opacity: 0, transform: 'scale(1.9)' },
              ],
          { duration: 1500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        )
      }),
    [store],
  )
  return (
    <span className={cx(s.alive, here && s.here, className)} aria-hidden="true" data-ball="" data-mood={mood}>
      <span ref={glow} className={s.glow} />
      <Ball className={s.painted} />
      <canvas ref={canvas} className={s.canvas} />
    </span>
  )
}
