'use client'
import { useEffect, useRef } from 'react'
import { usePlace, useTalk } from '../app'
import { AnswerPane } from './answer'
import { Box } from './box'
import { Line } from './line'
import s from './dock.module.css'

/** What is always at the bottom right: the answer, the last change, and the box to find and to ask. On a phone it is the bottom of the screen. */
export function Dock() {
  const { params } = usePlace()
  const answer = useTalk(t => t.open !== null)
  const el = useRef<HTMLElement>(null)
  useEffect(() => {
    // Usually the line above the box is one line. When it is higher, the buttons of what is open move up with it.
    const line = el.current!.querySelector('[role=status][data-line]')!
    const sizes = new ResizeObserver(() => el.current?.parentElement?.style.setProperty('--line-more', `${Math.max(0, line.clientHeight - 28)}px`))
    sizes.observe(line)
    return () => sizes.disconnect()
  }, [])
  useEffect(() => {
    // The keyboard of a phone lies over the page without telling it. The box has to stay above it.
    const seen = window.visualViewport
    if (!seen) return
    const lift = () => {
      const hidden = window.innerHeight - seen.height - seen.offsetTop
      // On the frame, because the button of a conversation goes up too.
      el.current?.parentElement?.style.setProperty('--lift', `${seen.scale > 1.01 || hidden < 90 ? 0 : hidden}px`)
    }
    lift()
    seen.addEventListener('resize', lift)
    seen.addEventListener('scroll', lift)
    return () => {
      seen.removeEventListener('resize', lift)
      seen.removeEventListener('scroll', lift)
    }
  }, [])
  return (
    <aside ref={el} className={s.dock} aria-label="Guest AI" data-dock="" data-lit={'b' in params || 'room' in params || 'new' in params ? '' : undefined} data-answer={answer ? '' : undefined}>
      <AnswerPane />
      <Line />
      <Box />
    </aside>
  )
}
