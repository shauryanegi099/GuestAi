'use client'
// What is open: a booking, a room, or the form for a new one. The view travels to its room, and the light of the room falls on the words.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import type { Id } from '@/core/types'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { cx } from '@/ui/cx'
import { useApp } from '../app'
import { Home, useFall } from '../theatre/hall'
import type { Scene } from '../theatre/theatre'
import { PHONE, useMedia } from '../use-media'
import s from './panel.module.css'

/** Pulled down this far, a panel closes. */
const FAR = 120

/** A finger that pulls the panel down at its top closes it. */
function usePull(phone: boolean, close: () => void) {
  const from = useRef<{ y: number; at: number } | null>(null)
  const el = useRef<HTMLDivElement>(null)
  const show = (y: number) => el.current?.style.setProperty('--pull', y ? `${y}px` : '')
  return {
    el,
    bind: {
      onTouchStart: (e: React.TouchEvent) => {
        if (phone && e.touches.length === 1 && el.current!.scrollTop <= 0) from.current = { y: e.touches[0]!.clientY, at: e.timeStamp }
      },
      onTouchMove: (e: React.TouchEvent) => {
        if (!from.current) return
        const y = e.touches[0]!.clientY - from.current.y
        if (el.current!.scrollTop > 0 || y < 0) return void ((from.current = null), show(0))
        show(y)
      },
      onTouchEnd: (e: React.TouchEvent) => {
        if (!from.current) return
        const y = e.changedTouches[0]!.clientY - from.current.y
        const fast = y / Math.max(1, e.timeStamp - from.current.at) > 0.6 && y > 40
        from.current = null
        show(0)
        if (y > FAR || fast) close()
      },
    },
  }
}

export interface PanelProps {
  /** The room it is about. null: none yet, so there is no light, only the surface. */
  room: Id | null
  /** What the hotel shows instead of the inside of that room. */
  scene?: Scene
  title: ReactNode
  /** One line under the title. */
  sub?: ReactNode
  /** Opens again with every new one, so that the cursor goes to its next step. */
  id: string
  children: ReactNode
  /** The next step. It never scrolls away. */
  foot?: ReactNode
  /** Beside it, where there is space: what else was in the list. */
  beside?: ReactNode
}
/** Whether the name has left at the top, so that it has to stand there small. */
function useScrolled(phone: boolean, outer: RefObject<HTMLElement | null>, inner: RefObject<HTMLElement | null>): boolean {
  const [scrolled, set] = useState(false)
  useEffect(() => {
    // On a phone everything scrolls together, on a computer only the words do.
    const root = phone ? outer.current! : inner.current!
    const seen = new IntersectionObserver(([e]) => set(!e!.isIntersecting), { root, rootMargin: '-40px 0px 0px' })
    seen.observe(inner.current!.querySelector('h1')!)
    return () => seen.disconnect()
  }, [phone, outer, inner])
  return scrolled
}

/** A button that has done its work is often gone a moment later. Whoever works with the keys goes on with the next step then, and never from the top of the page. */
function useHeld(lit: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = lit.current!
    let at: Element | null = null
    let left = Infinity
    const come = (e: FocusEvent) => {
      at = e.target as Element
      left = Infinity
    }
    const go = (e: FocusEvent) => {
      if (e.relatedTarget) at = null
      else left = performance.now()
    }
    const gone = new MutationObserver(() => {
      if (!at || at.isConnected) return
      at = null
      // Somebody who had pressed an empty place before that wanted to leave it.
      const wanted = left === Infinity || performance.now() - left < 60
      if (!wanted || (document.activeElement && document.activeElement !== document.body)) return
      const to = el.querySelector<HTMLElement>('[data-foot] [data-first]:not(input)') ?? el.querySelector<HTMLElement>('[data-go]') ?? el.querySelector<HTMLElement>('h1')
      to?.focus({ preventScroll: true })
    })
    el.addEventListener('focusin', come)
    el.addEventListener('focusout', go)
    gone.observe(el, { childList: true, subtree: true })
    return () => {
      el.removeEventListener('focusin', come)
      el.removeEventListener('focusout', go)
      gone.disconnect()
    }
  }, [lit])
}

/** A long name gets smaller letters, so that its longest word stays in one piece. */
function sizeOf(title: ReactNode): CSSProperties | undefined {
  if (typeof title !== 'string') return undefined
  const longest = Math.max(...title.split(/(?<=[\s-])/).map(word => word.trimEnd().length))
  return { '--word': longest, '--much': title.length > 34 ? 0.7 : title.length > 22 ? 0.84 : 1 } as CSSProperties
}

export function Panel({ room, scene, title, sub, id, children, foot, beside }: PanelProps) {
  const { places } = useApp()
  const lit = useRef<HTMLElement>(null)
  const words = useRef<HTMLDivElement>(null)
  const phone = useMedia(PHONE)
  const hasFoot = !!foot
  const { el, bind } = usePull(phone, () => places.close())
  const scrolled = useScrolled(phone, el, words)
  useFall(lit, room)
  useHeld(lit)
  useEffect(() => {
    // On a phone the buttons lie over what scrolls. What is brought into view has to stand above them.
    const buttons = hasFoot && lit.current!.querySelector('[data-foot]')
    if (!buttons) return
    const sizes = new ResizeObserver(() => el.current?.style.setProperty('--foot-high', `${buttons.clientHeight}px`))
    sizes.observe(buttons)
    return () => sizes.disconnect()
  }, [el, hasFoot])
  useEffect(() => {
    el.current?.scrollTo(0, 0)
    words.current?.scrollTo(0, 0)
    // Next to its dark button, never to Close.
    const to = lit.current?.querySelector<HTMLElement>('[data-go]') ?? lit.current?.querySelector<HTMLElement>('h1')
    if (!document.activeElement?.closest('#box, [data-keep]')) to?.focus({ preventScroll: true })
  }, [id, el])
  return (
    <div ref={el} data-open-sheet="" className={cx(s.open, scrolled && s.scrolled)} {...bind}>
      <Home className={s.near} scene={scene ?? (room ? { shot: { kind: 'room', id: room }, lamp: room } : { shot: { kind: 'building' } })} />
      {beside && <div data-words="" className={s.beside}>{beside}</div>}
      <section ref={lit} className={s.panel} aria-labelledby="open-title">
        <span className={s.pool} data-pool="" aria-hidden="true" />
        <div data-words="" className={s.bar} aria-hidden="true">
          <b className="one-line">{title}</b>
        </div>
        <Button kind="bare" round className={s.close} data-words="" aria-label="Close" keys="Escape" onClick={() => places.close()}>
          <Icon name="close" />
        </Button>
        <div ref={words} data-words="" className={s.scroll}>
          <header className={s.head}>
            <h1 id="open-title" tabIndex={-1} className={cx('answer', s.title)} style={sizeOf(title)}>
              {title}
            </h1>
            {sub && <p className="soft">{sub}</p>}
          </header>
          {children}
        </div>
        {foot && (
          <div data-foot="" data-words="" className={s.foot}>
            {foot}
          </div>
        )}
      </section>
    </div>
  )
}
