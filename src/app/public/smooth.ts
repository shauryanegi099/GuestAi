'use client'
// The front page glides when somebody turns the wheel. A finger moves it as it always does, and who wants no motion gets none.
import { useEffect } from 'react'
import type Lenis from 'lenis'
import { still } from '@/ui/still'

let glide: Lenis | null = null
let frame = 0
function turn(time: number) {
  glide?.raf(time)
  frame = glide?.isScrolling ? requestAnimationFrame(turn) : 0
}
/** It only works while something moves. The first step has to know when the last one was, or it would jump. */
function wake() {
  if (frame || !glide) return
  glide.raf(performance.now())
  frame = requestAnimationFrame(turn)
}
const softly = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)

/** Brings the page to this height. */
export function bring(top: number, instant: boolean) {
  if (!glide || instant) return scrollTo({ top, behavior: instant || still() ? 'instant' : 'smooth' })
  wake()
  glide.scrollTo(top, { duration: 1.15, easing: softly })
}
/** holds: nothing may move it right now. */
export function useSmooth(holds: boolean) {
  useEffect(() => {
    if (still() || !matchMedia('(pointer: fine)').matches) return
    let gone = false
    void import('lenis').then(({ default: Glide }) => {
      if (gone) return
      glide = new Glide({ lerp: 0.115 })
      glide.on('virtual-scroll', wake)
    })
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      frame = 0
      glide?.destroy()
      glide = null
    }
  }, [])
  useEffect(() => {
    if (holds) glide?.stop()
    else glide?.start()
  }, [holds])
}
