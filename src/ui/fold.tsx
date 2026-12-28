'use client'
import { useInsertionEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import { cx } from './cx'
import { Kept } from './kept'
import { giveCursor } from './press'
import s from './fold.module.css'

const nobody = () => !document.activeElement || document.activeElement === document.body

/**
 * Space that opens in place and closes again, so that what stands below moves away softly. What is closed cannot be pressed, reached with the keyboard or read aloud, from the moment it begins to close: "Save" pressed twice saves once.
 * It can be closed with its children, which are still there the next time, or without them. quick: 200 ms for a line of words, otherwise 320.
 * If the cursor is in the space when that closes, it goes to back, which is an id, or else to what had it when the space opened. Where the children are gone, the page may give it to its next step before that.
 */
export function Fold({ open, quick, back, children, className, ...rest }: ComponentProps<'div'> & { open: boolean; quick?: boolean; back?: string }) {
  const own = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [was, setWas] = useState(open)
  /** While it moves it is cut off at its edge. When it stands still, the ring of the keyboard may reach over it, and what has left is gone. */
  const [still, setStill] = useState(true)
  if (was !== open) {
    setWas(open)
    setStill(false)
  }
  // Before a field in here takes the cursor.
  useInsertionEffect(() => {
    if (open) opener.current = nobody() ? null : (document.activeElement as HTMLElement)
  }, [open])
  useLayoutEffect(() => {
    if (!open && own.current!.contains(document.activeElement)) giveCursor(back ? document.getElementById(back) : opener.current)
  }, [open, back])
  useLayoutEffect(() => {
    if (still) return
    let on = true
    // Not the end of a transition: opened and closed within one frame it never has one.
    void Promise.allSettled(own.current!.getAnimations().map(a => a.finished)).then(() => on && setStill(true))
    return () => {
      on = false
    }
  }, [open, still])
  const onLost = () => {
    if (back) giveCursor(document.getElementById(back))
    else queueMicrotask(() => nobody() && giveCursor(opener.current))
  }
  return (
    <div {...rest} ref={own} inert={!open} className={cx(s.fold, quick && s.quick, open && s.open, open && still && s.still, className)}>
      <Kept leaving={!open && !still} onLost={onLost}>
        {children}
      </Kept>
    </div>
  )
}
