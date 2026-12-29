'use client'
// The frame of every page where the work is the page: the headline, the buttons under it, the hotel at the top right, the work below, and what the page says beside the box.
import { useLayoutEffect, useRef, type ComponentProps, type ReactNode, type Ref } from 'react'
import type { Screen } from '@/ai/types'
import { cx } from '@/ui/cx'
import { useApp } from '../app'
import { Go } from '../frame/go'
import type { Params } from '../place'
import { Home } from '../theatre/hall'
import { useCursor } from './cursor'
import type { Scene } from '../theatre/theatre'
import s from './work.module.css'

/** The upper part of what the page says is only there for the work to fade out. The style sheet has the same number. */
const FADES = 34
/** The one Tab stop of a table or a long list. */
const WORK = '[role=grid] [tabindex="0"], [data-rows] [tabindex="0"], [data-rows] a[href]:not([tabindex="-1"])'

export interface WorkProps extends Omit<ComponentProps<'div'>, 'title' | 'children'> {
  title: ReactNode
  /** The buttons under the title: one line of Button, Menu, Tabs. */
  controls?: ReactNode
  /** The hotel of the moment the page is about. label: what a screen reader calls it. moment: which moment, if it is not now. Pressing it leads to Rooms. */
  strip?: { scene: Scene; label: string; moment?: string | null; to?: Screen; params?: Params }
  /** One thing at a time, the most urgent first. Use <Says>. */
  says?: ReactNode
  /** Stays at the top while the work scrolls, for example the names of the columns. */
  head?: ReactNode
  /** The page scrolls its parts itself. */
  own?: boolean
  /** Another list, for example of another filter, begins at its top. The same one is found where it was left. */
  memory?: string
  children: ReactNode
}
export function Work({ title, controls, strip, says, head, own, memory, className, children, ...rest }: WorkProps) {
  return (
    <div {...rest} className={cx(s.work, own && s.own, className)}>
      <header className={s.top}>
        <h1 className={cx('answer', s.title)}>{title}</h1>
        {controls && <div className={s.controls}>{controls}</div>}
        {strip && (
          <Go to={strip.to ?? 'rooms'} params={strip.params ?? {}} className={s.strip} aria-label={strip.label}>
            <Home scene={strip.scene} className={s.hotel} waits />
            {strip.moment && <span className={s.moment}>{strip.moment}</span>}
          </Go>
        )}
      </header>
      {says}
      {own ? children : <Scrolls head={head} memory={memory ?? ''}>{children}</Scrolls>}
    </div>
  )
}

function Scrolls({ head, memory, children }: { head: ReactNode; memory: string; children: ReactNode }) {
  const { kept, places } = useApp()
  const el = useRef<HTMLDivElement>(null)
  const key = `${places.get().page} scroll`
  // Somebody who comes back finds the page where they left it. On a phone the whole window scrolls, and the frame does this.
  useLayoutEffect(() => {
    const was = kept.get(key) as { memory: string; y: number } | undefined
    const box = el.current!
    box.scrollTop = was?.memory === memory ? was.y : 0
    // A long list draws the rows of this place before the first picture.
    box.dispatchEvent(new Event('scroll'))
    return () => void kept.set(key, { memory, y: box.scrollTop })
  }, [kept, key, memory])
  return (
    <div
      ref={el}
      data-guide="work"
      className={s.scrolls}
      onScroll={e => {
        if (e.target === el.current) el.current!.toggleAttribute('data-down', el.current!.scrollTop > 2)
      }}
    >
      {head && <div className={s.head}>{head}</div>}
      <div className={s.body}>{children}</div>
    </div>
  )
}

/** What the page says, always at the same place: at the bottom left, beside the box. On a phone it stands under the title. Mostly <Say> and <Acts>. still: it keeps its height while a sentence changes. */
export function Says({ still, onCover, className, ref, ...rest }: ComponentProps<'div'> & { still?: boolean; onCover?(height: number): void; ref?: Ref<HTMLDivElement> }) {
  const el = useRef<HTMLDivElement>(null)
  const tell = useRef(onCover)
  // When its last button goes away, the keyboard goes on in the list or the table of the page.
  const cursor = useCursor(el, () => el.current?.parentElement?.querySelector<HTMLElement>(WORK) ?? null)
  useLayoutEffect(() => {
    tell.current = onCover
  })
  useLayoutEffect(() => {
    const box = el.current!
    const page = box.parentElement
    const sizes = new ResizeObserver(() => {
      const over = getComputedStyle(box).position === 'absolute' ? Math.max(0, box.offsetHeight - FADES) : 0
      tell.current?.(over)
      page?.style.setProperty('--covered', `${over}px`)
    })
    sizes.observe(box)
    return () => {
      sizes.disconnect()
      page?.style.removeProperty('--covered')
    }
  }, [])
  return (
    <div
      {...cursor}
      {...rest}
      data-voice=""
      ref={now => {
        el.current = now
        if (typeof ref === 'function') ref(now)
        else if (ref) ref.current = now
      }}
      className={cx(s.says, still && s.fixed, className)}
    />
  )
}
