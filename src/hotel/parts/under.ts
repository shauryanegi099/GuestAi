'use client'
import { useEffect, useState, type RefObject } from 'react'
import { useTalk } from '../app'

/** So far above an answer everything begins to fade, see dock.module.css. */
const FADE = 34

/** Whether an answer of Guest AI lies over this. A button that is half covered looks broken, so it steps back until the answer is closed. */
export function useUnder(el: RefObject<HTMLElement | null>): boolean {
  const open = useTalk(t => t.open !== null)
  const [under, setUnder] = useState(false)
  useEffect(() => {
    const dock = document.querySelector('[data-dock]')
    if (!open || !dock) return
    let asked = 0
    const look = () => {
      const [a, b] = [dock.getBoundingClientRect(), el.current?.getBoundingClientRect()]
      setUnder(!!b && b.bottom > a.top - FADE && b.top < a.bottom && b.right > a.left && b.left < a.right)
    }
    const soon = () => {
      cancelAnimationFrame(asked)
      asked = requestAnimationFrame(look)
    }
    // An answer grows while Claude writes it.
    const sizes = new ResizeObserver(look)
    sizes.observe(dock)
    window.addEventListener('scroll', soon, { passive: true })
    window.addEventListener('resize', soon)
    return () => {
      sizes.disconnect()
      cancelAnimationFrame(asked)
      window.removeEventListener('scroll', soon)
      window.removeEventListener('resize', soon)
    }
  }, [open, el])
  return open && under
}
