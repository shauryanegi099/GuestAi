'use client'
import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from 'react'
import { still } from '@/ui/still'

/** Here the page holds still while its scenes change. Everywhere else they stand below each other. The same line is in public.module.css. */
const HOLDS = '(min-width: 1000px) and (min-height: 620px) and (scripting: enabled)'
/** While the page is scrolled, the next scene counts as soon as its beginning has come up this far. */
const RISEN = 0.62

function sceneNow(track: HTMLElement, many: number) {
  if (matchMedia(HOLDS).matches) return Math.round(-track.getBoundingClientRect().top / innerHeight)
  const tops = [...track.querySelectorAll('[data-scene]')].map(el => el.getBoundingClientRect().top)
  const end = scrollY > 0 && Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2
  return end ? many - 1 : tops.findLastIndex(top => top < innerHeight * RISEN)
}

/** Which scene somebody looks at. */
export function useScenes(track: RefObject<HTMLElement | null>, many: number) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    let frame = 0
    const look = () => {
      frame = 0
      if (track.current) setNow(Math.min(many - 1, Math.max(0, sceneNow(track.current, many))))
    }
    const ask = () => (frame ||= requestAnimationFrame(look))
    ask()
    addEventListener('scroll', ask, { passive: true })
    addEventListener('resize', ask)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('scroll', ask)
      removeEventListener('resize', ask)
    }
  }, [track, many])
  const go = useCallback(
    (i: number, instant = false) => {
      const el = track.current
      if (!el) return
      const at = matchMedia(HOLDS).matches ? el.getBoundingClientRect().top + i * innerHeight : (el.querySelectorAll('[data-scene]')[i]?.getBoundingClientRect().top ?? 0)
      scrollTo({ top: scrollY + at, behavior: instant || still() ? 'instant' : 'smooth' })
    },
    [track],
  )
  return { now, go }
}

const watch = (tell: () => void) => {
  const m = matchMedia(HOLDS)
  m.addEventListener('change', tell)
  return () => m.removeEventListener('change', tell)
}
export const useHolds = () => useSyncExternalStore(watch, () => matchMedia(HOLDS).matches, () => false)
