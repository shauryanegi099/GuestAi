'use client'
import { useEffect } from 'react'
import { useApp } from '../app'
import type { Marked } from '../theatre/theatre'

/** These guests and rooms stand out, in the 3D hotel and in the calendar, as long as there is something here. */
export function useMark(what: Marked | null | undefined) {
  const { theatre } = useApp()
  useEffect(() => (what ? theatre.mark(what) : undefined), [theatre, what])
}
