import { useLayoutEffect, useRef, type RefObject } from 'react'
import { still } from './still'

const SETTLE = 'cubic-bezier(.2, .8, .2, 1)'
/** The words at the top of something change, and what stands below them gets another place: it glides there, and the new words appear. key: what the first part says. */
export function useGlides(box: RefObject<HTMLElement | null>, key: string) {
  const was = useRef<{ key: string; wide: number; tops: Map<Element, number> } | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const parts = [...el.children] as HTMLElement[]
    const now = { key, wide: innerWidth, tops: new Map(parts.map(x => [x as Element, x.offsetTop])) }
    const old = was.current
    was.current = now
    if (!old || old.key === key || old.wide !== now.wide || still()) return
    parts.forEach((x, i) => {
      if (!i) return void x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' })
      const from = (old.tops.get(x) ?? x.offsetTop) - x.offsetTop
      if (from) x.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: 520, easing: SETTLE })
    })
  })
}

/** It appears after the hotel has left its place. Whatever is there from the beginning simply stands there. */
export function useAfter(what: RefObject<HTMLElement | null>, on: boolean, wait: number) {
  const was = useRef(on)
  useLayoutEffect(() => {
    if (was.current === on) return
    was.current = on
    if (!on || still()) return
    const a = what.current?.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: wait, easing: SETTLE, fill: 'backwards' })
    return () => a?.cancel()
  }, [what, on, wait])
}
