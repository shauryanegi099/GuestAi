'use client'
// The one button that changes something. The screen shows it at once, and if it cannot be done, the reason stands beside the button.
import { useRef, useState } from 'react'
import type { Step } from '@/core/jobs'
import { Button, type ButtonProps } from '@/ui/button'
import { Note } from '@/ui/note'
import { AWAY, useApp, useHotel } from '../app'
import type { How, Result } from '../store'

export interface ActProps extends Omit<ButtonProps, 'onClick' | 'submit'> {
  /** What it does. A function when it depends on the moment of the press. */
  steps: readonly Step[] | (() => readonly Step[])
  how?: How
  /** Asked at the press. false: something is still missing, and the form says so itself. */
  ready?(): boolean
  /** It is on the screen. The server says yes or no a moment later. */
  onDone?(): void
  /** It could not be done. Without it, the reason stands beside the button. */
  onRefused?(error: string, ask?: readonly string[]): void
  /** It stood on the screen already, and the server said no. The line above the box tells it. This is for what was typed. */
  onLate?(): void
}
export function Act({ steps, how, ready, onDone, onRefused, onLate, why, children, ...rest }: ActProps) {
  const act = useAct(onRefused, onLate)
  const own = useRef<HTMLButtonElement>(null)
  return (
    <>
      <Button {...rest} ref={own} why={act.away ?? why} onClick={() => (!ready || ready()) && act.run(typeof steps === 'function' ? steps() : steps, how, onDone)}>
        {children}
      </Button>
      {act.error && <Note of={own} text={act.error} onClose={act.clear} />}
    </>
  )
}

/** The same for a form, which has its own place for the reason. */
export function useAct(onRefused?: (error: string, ask?: readonly string[]) => void, onLate?: () => void) {
  const { store } = useApp()
  const away = useHotel(n => n.status === 'away') ? AWAY : null
  const [error, setError] = useState('')
  const refused = (r: Extract<Result, { ok: false }>) => {
    // What was on the screen already is told by the line above the box.
    if (r.late) return onLate?.()
    if (onRefused) onRefused(r.error, r.ask)
    else setError(r.error)
  }
  return {
    away,
    error,
    clear: () => setError(''),
    run(steps: readonly Step[], how?: How, onDone?: () => void) {
      setError('')
      // It is known at once whether the rules of the hotel allow it. Only then it is on the screen.
      const tried = store.preview(steps, how?.via)
      if (!tried.ok) return refused({ ok: false, error: tried.error })
      void store.do(steps, { via: 'hand', ...how }).then(r => !r.ok && refused(r))
      onDone?.()
    },
  }
}
