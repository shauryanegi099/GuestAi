'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/button'
import { Mark } from '@/ui/icon'
import { send } from '../public/send'
import s from './open.module.css'

/** Makes a hotel for this visitor alone, and goes in. to: the page to begin with. */
export function OpenDemo({ to }: { to: string }) {
  const [error, setError] = useState('')
  const asked = useRef(false)
  const open = useCallback(async () => {
    const r = await send('/api/demo', {})
    if (r.ok) location.replace(to)
    else setError(r.error)
  }, [to])
  useEffect(() => {
    // Not twice, even if React draws the page twice while developing.
    if (asked.current) return
    asked.current = true
    void open()
  }, [open])
  return (
    <main className={s.page}>
      <Mark />
      {error ? (
        <>
          <h1 className="answer">The demo did not open</h1>
          <p className="say" role="alert">
            {error}
          </p>
          <Button
            kind="go"
            size="tall"
            onClick={() => {
              setError('')
              void open()
            }}
          >
            Try again
          </Button>
        </>
      ) : (
        <h1 className="say" role="status">
          Opening the demo hotel
        </h1>
      )}
    </main>
  )
}
