'use client'
// The line directly above the box: what was just done and Undo, or what everybody should know now. It never covers anything and never leaves by itself.
import { Fragment, useEffect, useEffectEvent, useRef, useState } from 'react'
import { ruleOf } from '@/core/run'
import type { JobName } from '@/core/jobs'
import { Button } from '@/ui/button'
import { useApp, useHotel, usePlace, useTalk } from '../app'
import { useCursor } from '../parts/cursor'
import { keyName } from './keys'
import { fully, shortly } from './said'
import s from './line.module.css'

/** Saving takes a moment. Nobody has to hear about it before this. */
const SLOW = 1000
/** So long, in milliseconds, a guest who was put on other nights is only a slip of the hand. */
const SLIP = 3 * 60_000

function useLate(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setLate(true), ms)
    return () => {
      clearTimeout(t)
      setLate(false)
    }
  }, [on, ms])
  return on && late
}

export function Line() {
  const { store, talk } = useApp()
  const last = useHotel(n => n.last)
  const away = useHotel(n => n.status === 'away')
  const stuck = useHotel(n => n.stuck)
  const hotel = useHotel(n => n.look.hotel)
  // In the chat every answer is on the screen already.
  const chat = usePlace().page === 'chat'
  const waits = useTalk(t => chat ? undefined : t.list.find(x => x.id !== t.open && (x.state === 'plan' || (!x.seen && (x.state === 'answer' || x.state === 'failed' || x.state === 'done')))))
  const thinks = useTalk(t => chat ? undefined : t.list.find(x => x.id !== t.open && (x.state === 'thinking' || x.state === 'line')))
  const el = useRef<HTMLDivElement>(null)
  const cursor = useCursor(el)
  const saving = useLate(last?.state === 'saving', SLOW)
  const [ask, setAsk] = useState<string | null>(null)
  const [error, setError] = useState<{ seed: string; text: string } | null>(null)

  const takeBack = async (sure: boolean) => {
    if (!last || last.next !== 'undo' || last.state === 'refused') return
    // The guest may already have the money or the confirmation. But whoever has just dropped a guest on the wrong nights takes that back with one press.
    const slip = store.look.now - last.at < SLIP && last.jobs.every(j => j === 'changeDates' || j === 'moveGuest')
    if (!sure && !slip && last.jobs.some(j => ruleOf(hotel, j as JobName) !== 'do')) return setAsk(last.seed)
    setAsk(null)
    const r = await store.undo(last.seed)
    if (!r.ok && !r.late) setError({ seed: last.seed, text: r.error })
  }
  const undo = useEffectEvent(() => void takeBack(false))
  useEffect(() => {
    const on = () => undo()
    window.addEventListener('guest-ai:undo', on)
    return () => window.removeEventListener('guest-ai:undo', on)
  }, [])

  const line = () => {
    // Whoever cleans goes on without a connection, so they have to know that nothing is lost.
    const kept = last?.state === 'saving' && last.jobs.every(j => j === 'clean') ? `Kept, and sent when it is back: ${shortly(last.lines, last.jobs)}` : ''
    if (away) return <p>{kept ? `No connection. ${kept}` : last?.state === 'saving' ? `No connection. Not saved yet: ${shortly(last.lines, last.jobs)}` : 'No connection. You can look at everything. Changes are possible again when the connection is back.'}</p>
    if (stuck) return <p>The connection is slow. {kept ? `Kept, and sent as soon as possible: ${shortly(last!.lines, last!.jobs)}` : 'This is not saved yet.'}</p>
    if (last?.state === 'refused')
      return (
        // Every one that waits has buttons of its own, so that a double click never decides about the next one, which nobody has read yet.
        <Fragment key={last.seed}>
          {last.old && last.ask ? (
            <p>
              <b>{last.error.replace(/\.$/, ':')}</b> {fully(last.ask)}
            </p>
          ) : last.ask ? (
            <p>
              <b>{last.error}</b> {last.undoes ? fully(last.ask) : `Now it would be: ${fully(last.ask)}`}
            </p>
          ) : (
            <p>
              <b>This was not saved: {shortly(last.lines, last.jobs)}.</b> {last.error}
            </p>
          )}
          <Button size="low" onClick={() => void store.tryAgain().then(r => !r.ok && !r.late && setError({ seed: last.seed, text: r.error }))}>
            {last.old && last.ask ? 'Do it now' : last.ask ? 'Do it' : 'Try again'}
          </Button>
          <Button size="low" onClick={() => store.leaveIt()}>
            Leave it
          </Button>
        </Fragment>
      )
    if (waits)
      return (
        <button type="button" className={s.back} onClick={() => talk.show(waits.id)}>
          <span className="strong">{waits.state === 'plan' ? 'Waiting for your yes:' : waits.state === 'done' ? 'Done:' : waits.state === 'failed' ? 'That did not work:' : 'Answer ready:'}</span> {waits.state === 'plan' && waits.plan?.says.length ? shortly(waits.plan.says.map(l => l.split('\n')[0]!), waits.plan.steps.map(x => x.job)) : waits.asked}
        </button>
      )
    if (thinks)
      return (
        <button type="button" className={s.back} onClick={() => talk.show(thinks.id)}>
          Looking at: {thinks.asked}
        </button>
      )
    if (!last) return null
    if (error?.seed === last.seed) return <p className="strong">{error.text}</p>
    if (ask === last.seed)
      return (
        <>
          <p>Take back: {fully(last.lines, last.jobs)}</p>
          {/* A button of its own, or it would be the Undo of before, and the cursor would not go there. */}
          <Button key="sure" size="low" autoFocus onClick={() => void takeBack(true)}>
            Take it back
          </Button>
          <Button size="low" onClick={() => setAsk(null)}>
            Leave it
          </Button>
        </>
      )
    return (
      <>
        <p title={last.lines.join('\n')}>
          {saving && <span className="soft">Saving. </span>}
          {shortly(last.lines, last.jobs)}
        </p>
        {last.next === 'undo' && (
          <Button size="low" keys={keyName('Z')} onClick={() => void takeBack(false)}>
            Undo
          </Button>
        )}
        {last.next === 'again' && (
          <Button size="low" keys={keyName('Shift+Z')} onClick={() => void store.again().then(r => !r.ok && !r.late && setError({ seed: last.seed, text: r.error }))}>
            Do it again
          </Button>
        )}
      </>
    )
  }
  return (
    <div ref={el} className={s.line} role="status" data-line="" {...cursor}>
      {line()}
    </div>
  )
}
