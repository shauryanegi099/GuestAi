'use client'
import { useEffect, useEffectEvent, useState } from 'react'
import { useApp, useTalk } from '../app'
import { say } from '../speech'
import { aloud } from './said'

/** What was asked aloud is answered aloud, where somebody has switched that on. Call the result right after asking. */
export function useAloud(): () => void {
  const { talk } = useApp()
  const [id, setId] = useState<number | null>(null)
  const x = useTalk(t => t.list.find(y => y.id === id) ?? null)
  const over = x && x.state !== 'thinking' && x.state !== 'line' ? `${x.id} ${x.state}` : ''
  const read = useEffectEvent(() => {
    if (x) say(aloud(x))
  })
  useEffect(() => {
    if (over) read()
  }, [over])
  return () => setId(talk.state.getState().open)
}
