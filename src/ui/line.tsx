'use client'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { Opened } from './auto'
import { cx } from './cx'
import { Fold } from './fold'
import s from './line.module.css'
import { takeCursor, useFresh } from './press'
import { show } from './still'

function scrollerOf(element: Element) {
  for (let e = element.parentElement; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) return e
  return document.scrollingElement!
}
/** While a line above closes, the pressed one stays under the finger. Then all of it is brought into view. */
function hold(head: HTMLElement) {
  const [scroller, place] = [scrollerOf(head), head.getBoundingClientRect().top]
  let from = 0
  const step = (now: number) => {
    from ||= now
    // Somebody else has taken the line away since.
    if (!head.isConnected) return
    scroller.scrollTop += head.getBoundingClientRect().top - place
    if (now - from < 360) requestAnimationFrame(step)
    else show(head.parentElement)
  }
  requestAnimationFrame(step)
}

/** Lines that already say the one thing somebody would have opened them for. */
export function Lines({ className, ...rest }: ComponentProps<'div'>) {
  return <div {...rest} role="list" className={cx(s.lines, className)} />
}

export interface LineProps {
  /** Of its head, for whoever wants to lead somebody to it. */
  id?: string
  /** One word, in a narrow column. */
  title: string
  /** What it says while it is closed, in one line. */
  text: ReactNode
  open: boolean
  /** Whoever holds the lines keeps only one of them open. */
  onOpen: (open: boolean) => void
  /** Nothing there yet, such as "No notes": it stands back. */
  quiet?: boolean
  children: ReactNode
}
export function Line({ id: named, title, text, open, onOpen, quiet, children }: LineProps) {
  const own = useId()
  const id = named ?? own
  // Built when it is opened for the first time, and kept after that: what somebody typed is still there when they open it again.
  const [known, setKnown] = useState(open)
  if (open && !known) setKnown(true)
  const tooSoon = useFresh(String(open))
  return (
    <div
      role="listitem"
      className={cx(s.line, open && s.open)}
      onKeyDown={e => {
        if (e.key !== 'Escape' || !open || e.defaultPrevented) return
        e.preventDefault()
        e.stopPropagation()
        onOpen(false)
      }}
    >
      <button
        type="button"
        id={id}
        className={s.head}
        aria-expanded={open}
        aria-controls={`${id}-more`}
        onClick={e => {
          takeCursor(e.currentTarget)
          if (tooSoon()) return
          if (!open) hold(e.currentTarget)
          onOpen(!open)
        }}
      >
        <span className={s.title}>{title}</span> <span className={cx(s.text, quiet && s.quiet)}>{text}</span>
      </button>
      {/* It closes with Escape, or because somebody pressed "Save" in it. Its head is where they see what became of it. */}
      <Fold open={open} back={id} id={`${id}-more`} role="group" aria-labelledby={id}>
        {known && (
          <div className={s.more}>
            <Opened value={open}>{children}</Opened>
          </div>
        )}
      </Fold>
    </div>
  )
}
