'use client'
// One half of Settings is words, the other half is the hotel they are about. On a phone the hotel stands above them, and only where somebody works with it.
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cx } from '@/ui/cx'
import { Line } from '@/ui/line'
import { Say } from '@/ui/say'
import { giveCursor } from '@/ui/press'
import { show } from '@/ui/still'
import { useApp, useLook, useMe, usePlace } from '../../app'
import { Says } from '../../parts/work'
import { Home, type HomeProps } from '../../theatre/hall'
import { askWhom, INNER, isInner, type Shown } from './view'
import s from './settings.module.css'

export interface HalfProps {
  part: Shown
  /** What the hotel shows beside these words, and what a hand can do with it. */
  hotel: HomeProps
  /** One thing at a time, at the bottom left. */
  says?: ReactNode
  /** Lies over the hotel. */
  over?: ReactNode
  children: ReactNode
}
export function Half({ part, hotel, says, over, children }: HalfProps) {
  const { kept } = useApp()
  const own = useRef<HTMLDivElement>(null)
  // Somebody who comes back finds it where they left it.
  useLayoutEffect(() => {
    const key = `scroll settings ${part}`
    const box = own.current!
    box.scrollTop = (kept.get(key) as number | undefined) ?? 0
    return () => void kept.set(key, box.scrollTop)
  }, [kept, part])
  return (
    <>
      <Home {...hotel} className={cx(s.hotel, hotel.className)} />
      {over}
      {says}
      <div ref={own} id="settings-panel" role="tabpanel" aria-labelledby={isInner(part) ? undefined : `settings-${part}`} aria-label={isInner(part) ? INNER[part].title : undefined} className={s.words}>
        {children}
      </div>
    </>
  )
}

/** What Settings says. Nothing here is urgent, so it is quiet unless something waits for an answer. */
export function Voice({ children, acts, idle }: { children: ReactNode; acts?: ReactNode; /** Only a hint: on a phone the space belongs to the lines. */ idle?: boolean }) {
  return (
    <Says className={cx(idle && s.idle)}>
      <Say live>{children}</Say>
      {acts}
    </Says>
  )
}
/** For whoever may only look at it. */
export function OnlyManagers() {
  const look = useLook()
  return (
    <Says>
      <Say>{askWhom(look)}</Say>
    </Says>
  )
}

/** Which line is open. It stands in the address, so that a link can lead right to it. */
export function useAt(): [string | null, (at: string | null) => void] {
  const { places } = useApp()
  const { params } = usePlace()
  return [params['at'] ?? null, at => places.set({ at })]
}
const ID = 'settings-line-'
/** Gives the cursor to it, if whatever had it is gone. */
export function goOnAt(id: string) {
  requestAnimationFrame(() => (document.activeElement ?? document.body) === document.body && giveCursor(document.getElementById(id)))
}
/** Opens a line from elsewhere, such as a button in the voice, and goes on in it. */
export function useOpenAt(): (at: string) => void {
  const [, setAt] = useAt()
  return at => {
    setAt(at)
    requestAnimationFrame(() => {
      const head = document.getElementById(ID + at)
      const line = head?.parentElement
      if (!line) return
      // A line with a single field has given it the cursor already.
      if (!line.contains(document.activeElement)) giveCursor(head)
      // It opens softly, and only then is it known how much room it takes.
      setTimeout(() => show(line), 340)
    })
  }
}
export interface RowProps {
  at: string
  title: string
  text: string
  quiet?: boolean
  /** Everybody may open it, not only a manager. */
  all?: boolean
  children: ReactNode
}
/** Opens for whoever may change it, and only says how it is for everybody else. */
export function Row({ at, title, text, quiet, all, children }: RowProps) {
  const me = useMe()
  const [open, setOpen] = useAt()
  if (me.role !== 'manager' && !all)
    return (
      <div role="listitem" className={s.shut}>
        <span className="soft">{title}</span> <span className={cx(s.told, quiet && 'soft')}>{text}</span>
      </div>
    )
  return (
    <Line id={ID + at} title={title} text={text} quiet={quiet} open={open === at} onOpen={on => setOpen(on ? at : null)}>
      <div className={s.fields}>{children}</div>
    </Line>
  )
}
