'use client'
import { useSyncExternalStore } from 'react'

/** Whether the window fits this query now. first: what the server draws, which cannot know. */
export function useMedia(query: string, first = false): boolean {
  return useSyncExternalStore(
    tell => {
      const m = matchMedia(query)
      m.addEventListener('change', tell)
      return () => m.removeEventListener('change', tell)
    },
    () => matchMedia(query).matches,
    () => first,
  )
}
export const PHONE = '(max-width: 720px)'

const never = () => () => {}
/** false on the server and in the first picture of the browser, which have to be the same. What lies at the end of the document can only be drawn after that. */
export const useAwake = () => useSyncExternalStore(never, () => true, () => false)
