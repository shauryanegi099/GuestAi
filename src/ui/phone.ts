'use client'
import { useSyncExternalStore } from 'react'

const useMedia = (query: string) =>
  useSyncExternalStore(
    change => {
      const media = matchMedia(query)
      media.addEventListener('change', change)
      return () => media.removeEventListener('change', change)
    },
    () => matchMedia(query).matches,
    () => false,
  )
/** As narrow as a phone, by the same measure as in tokens.css. Only for what is another part there, the rest is a matter of the style sheets. */
export const usePhone = () => useMedia('(max-width: 720px)')
/** A finger is what they press with, on a phone or a tablet. A field that gets the cursor there brings up the keyboard. */
export const useFinger = () => useMedia('(pointer: coarse)')
