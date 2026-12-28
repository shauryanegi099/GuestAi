'use client'
import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore } from 'react'

/** Whether the line around it is open. */
export const Opened = createContext(true)

const never = () => () => {}
/** autoFocus, spread the result on the field. In a line it takes the cursor each time the line opens. In a sheet the browser may not scroll to it: the sheet still lies below the screen at that moment, and the page behind it would move. */
export function useAuto(id: string, on = false) {
  // In what comes from the server the browser does it, long before React is there.
  const served = useSyncExternalStore(never, () => false, () => true)
  const open = useContext(Opened)
  const wanted = useRef(on && !served)
  useLayoutEffect(() => {
    const field = open && wanted.current ? document.getElementById(id) : null
    field?.focus({ preventScroll: !!field.closest('[data-sheet-scroll]') })
    wanted.current = on && !open
  }, [id, on, open])
  return { autoFocus: on && served }
}
