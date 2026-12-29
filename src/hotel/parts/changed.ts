import { useState } from 'react'

/** Whether this has become something else since the page came. What was there from the beginning stands there at once, and only what comes later comes softly. */
export function useChanged(what: unknown): boolean {
  const [was, setWas] = useState({ what, changed: false })
  if (was.what === what) return was.changed
  setWas({ what, changed: true })
  return true
}
