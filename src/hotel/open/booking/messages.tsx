'use client'
// The conversation with this guest, and the next answer.
import { useState } from 'react'
import type { Booking } from '@/core/types'
import { Button, type ButtonProps } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Acts } from '@/ui/say'
import { useLook } from '../../app'
import { Write } from '../../parts/write'
import type { On } from '../do'
import { messagesOf, threadsOf } from './lines'
import { moment } from './notes'
import s from './booking.module.css'

/** So many of the last ones stand there without asking for more. */
const LAST = 4

/** kind: whether sending is the dark button. */
export function Messages({ b, kind, on }: { b: Booking; kind: ButtonProps['kind']; on: On }) {
  const look = useLook()
  const [all, setAll] = useState(false)
  const [thread] = threadsOf(look, b)
  const list = thread ? messagesOf(look, thread) : []
  const g = look.guest(b)
  if (g.forgotten) return <p className="soft">The messages were removed with the personal details.</p>
  return (
    <>
      {list.length > LAST && !all && (
        <Button kind="bare" size="low" className={s.edge} onClick={() => setAll(true)}>
          Show {list.length - LAST} earlier
        </Button>
      )}
      {list.length > 0 && (
        <ul className={s.said}>
          {(all ? list : list.slice(-LAST)).map(m => (
            <li key={m.id} className={cx(m.from === 'hotel' && s.ours)}>
              <p className={s.whole}>{m.text}</p>
              <p className="small soft">
                {m.by}, {moment(look, m.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {thread || g.email || g.phone ? (
        <div className={s.write}>
          <Write key={thread?.id ?? b.id} thread={thread ?? null} booking={b.id} kind={kind} label={list.length ? 'Your answer' : `A message to ${look.person(b)}`} />
        </div>
      ) : (
        <>
          <p>There is no email address or phone number for {look.person(b)} yet.</p>
          <Acts>
            <Button onClick={() => on.line('guest')}>Add one</Button>
          </Acts>
        </>
      )}
    </>
  )
}
