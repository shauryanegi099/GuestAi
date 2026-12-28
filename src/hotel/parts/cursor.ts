'use client'
import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react'

/**
 * Whoever works with the keyboard goes on where they were: when the button under the cursor goes away, the one that takes its place gets the cursor.
 * Put what it returns on the element that holds the buttons.
 * otherwise: where it goes when no button takes the place.
 */
export function useCursor(el: RefObject<HTMLElement | null>, otherwise?: () => HTMLElement | null) {
  const inside = useRef(false)
  useLayoutEffect(() => {
    if (!inside.current || (document.activeElement && document.activeElement !== document.body)) return
    const to = el.current?.querySelector<HTMLElement>('[data-first]') ?? el.current?.querySelector<HTMLElement>('[data-go]') ?? el.current?.querySelector<HTMLElement>('button:not([aria-disabled])')
    ;(to ?? otherwise?.())?.focus({ preventScroll: true })
  })
  return {
    onFocus: () => {
      inside.current = true
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      inside.current = e.currentTarget.contains(e.relatedTarget)
    },
  }
}
