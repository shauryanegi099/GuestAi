'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Route } from 'next'
import { hasOpened } from '@/hotel/theatre/hall'
import { still } from '@/ui/still'
import { send } from './send'

const INTO = '/demo/today' as Route
/** The hotel needs this long to reach the place that it has on Today. */
const GLIDE = 1150
const LONG = 8000

/** Opens the demo hotel without another page in between: the hotel is here already, so it only goes to its next place. */
export function useOpenDemo() {
  const router = useRouter()
  const [state, setState] = useState<'here' | 'opening' | 'long'>('here')
  const [error, setError] = useState('')
  /** The hotel opens on Today, and that begins outside, close to the ground. So the way leads there. */
  const [opens, setOpens] = useState(false)
  const busy = useRef(false)
  const slow = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(slow.current), [])
  // Somebody who comes back with the Back button finds the page as it was before the press.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      busy.current = false
      setState('here')
    }
    addEventListener('pageshow', back)
    return () => removeEventListener('pageshow', back)
  }, [])
  const open = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setError('')
    setOpens(!still() && !hasOpened())
    setState('opening')
    slow.current = setTimeout(() => setState('long'), LONG)
    const [r] = await Promise.all([send('/api/demo', {}), new Promise(done => setTimeout(done, still() ? 0 : GLIDE))])
    if (r.ok) return router.push(INTO)
    clearTimeout(slow.current)
    busy.current = false
    setState('here')
    setError(r.error)
  }, [router])
  return { state, error, open, opens }
}
