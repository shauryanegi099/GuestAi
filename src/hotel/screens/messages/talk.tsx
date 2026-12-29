'use client'
// One conversation, and the answer below it. While the guest waits, the light of their room falls on it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { firstName } from '@/ai/button'
import { step } from '@/core/jobs'
import type { Booking, Id, Message, Thread } from '@/core/types'
import { upperFirst } from '@/core/words'
import { Button, type ButtonProps } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { Lit } from '@/ui/lit'
import { useApp, useLook } from '../../app'
import { messagesOf } from '../../open/booking/lines'
import { moment } from '../../open/booking/notes'
import { useChanged } from '../../parts/changed'
import { Act } from '../../parts/act'
import { Write } from '../../parts/write'
import { Home, useFall } from '../../theatre/hall'
import type { Scene } from '../../theatre/theatre'
import { aboutOf, placeOf, unanswered, type Person } from './people'
import s from './messages.module.css'

/** So many of the answered ones stand there without asking for more. */
const LAST = 4
/** A short message is read in one look, so it is written large. */
const SHORT = 360

export interface TalkProps {
  thread: Thread
  booking: Booking | null
  kind: ButtonProps['kind']
  /** Something is open beside it, and the light is there. */
  beside: boolean
  /** On a phone the room stands above the words. */
  scene: Scene | null
  /** So many others wait. */
  others: number
  next: Person | null
  onNext(id: Id): void
  onSent(): void
}
export function Talk({ thread, booking, kind, beside, scene, others, next, onNext, onSent }: TalkProps) {
  const { places } = useApp()
  const look = useLook()
  const el = useRef<HTMLElement>(null)
  const said = useRef<HTMLDivElement>(null)
  const [all, setAll] = useState<Id | null>(null)
  const comes = useChanged(thread.id)
  const lit = thread.open && !beside
  const room = booking && (booking.status === 'in' || booking.status === 'booked') ? look.roomOf(booking) : null
  useFall(el, lit ? (room?.id ?? null) : null)

  /** The button that was pressed is gone. */
  const toAnswer = () => el.current?.querySelector<HTMLElement>(matchMedia('(pointer: coarse)').matches ? 'h2' : 'textarea')?.focus({ preventScroll: true })

  const list = messagesOf(look, thread)
  const news = thread.open ? unanswered(list) : []
  const old = list.slice(0, list.length - news.length)
  const more = all === thread.id ? 0 : Math.max(0, old.length - LAST)
  const name = look.writer(thread)
  const latest = list.at(-1)?.id
  // The newest words stand directly above the answer, also when the answer comes a moment later and takes some of the room.
  useLayoutEffect(() => {
    // In a low window it is not the messages that scroll, but everything together with the answer.
    const boxes = [said.current!, said.current!.closest<HTMLElement>('[data-inner]')!].map(box => ({ box, at: 0 }))
    const end = (box: HTMLElement) => box.scrollHeight - box.clientHeight
    const down = () => {
      for (const b of boxes) {
        // Whoever has scrolled up to read something is left alone.
        if (b.box.scrollTop < Math.floor(Math.min(b.at, end(b.box)))) continue
        b.box.scrollTop = b.at = end(b.box)
      }
    }
    down()
    const sizes = new ResizeObserver(down)
    sizes.observe(said.current!)
    sizes.observe(boxes[1]!.box.lastElementChild!)
    return () => sizes.disconnect()
  }, [thread.id, latest])
  // On a phone the button is always there, so the answer that it sends has to be there too. The room gives way.
  const small = !!scene
  useEffect(() => {
    if (!small) return
    const write = el.current!.querySelector('[data-write]')
    const acts = write?.lastElementChild
    if (!write || !acts) return
    const top = (e: Element | null | undefined) => (e?.getBoundingClientRect().top ?? 0) + window.scrollY
    let at = -1
    const show = () => {
      // Whoever has scrolled or writes is left alone.
      const field = write.querySelector('textarea')!
      if (field === document.activeElement || (at >= 0 && Math.abs(window.scrollY - at) > 2)) return
      // The words below the field may wait. The name above only gives way to the answer itself.
      const needs = top(field) + field.offsetHeight + 16 - acts.getBoundingClientRect().top
      const most = document.documentElement.scrollHeight - window.innerHeight
      window.scrollTo(0, Math.max(0, needs, Math.min(most, top(document.getElementById('talk-name')) - 14)))
      at = window.scrollY
    }
    // The answer may come a moment later, and the line of the last change needs more or less room.
    const sizes = new ResizeObserver(show)
    sizes.observe(write)
    sizes.observe(acts)
    return () => sizes.disconnect()
  }, [thread.id, small])

  const one = (m: Message, fresh: boolean) => {
    const at = moment(look, m.at)
    const large = m.from === 'guest' && (fresh || m === list.at(-1)) && m.text.length < SHORT
    return (
      <li key={m.id} id={m.id === latest ? 'last-words' : undefined} className={cx(m.from === 'hotel' && s.ours)}>
        <p className={cx(s.text, large && 'say')}>{m.text}</p>
        <p className="small soft">{m.from === 'hotel' ? `${m.by}, ${at}` : upperFirst(at)}</p>
      </li>
    )
  }
  return (
    <Lit ref={el} on={lit} data-guide="talk" className={s.talk} aria-labelledby="talk-name" data-talk={lit ? 'lit' : ''}>
      {scene && <Home className={s.near} scene={scene} />}
      <Button kind="bare" className={s.back} onClick={() => places.out({ t: null })}>
        <Icon name="back" />
        {others > 0 ? `${others} more waiting` : 'All messages'}
      </Button>
      <div className={s.inner} data-inner="">
        <div key={thread.id} className={cx(s.words, comes && s.comes)}>
          <header className={s.who}>
            <div className={s.name}>
              <h2 id="talk-name" className="name" tabIndex={-1}>
                {name}
              </h2>
              {booking && (
                <Button size="low" onClick={() => places.open({ b: booking.ref })} aria-label={`${placeOf(look, booking)}, open the booking`}>
                  {placeOf(look, booking)}
                </Button>
              )}
            </div>
            <p className="soft">
              {thread.via && `${thread.via}. `}
              {aboutOf(look, thread, booking)}
            </p>
          </header>
          <div ref={said} className={s.said}>
            {more > 0 && (
              <Button kind="bare" size="low" className={s.earlier} onClick={() => setAll(thread.id)}>
                Show {more} earlier
              </Button>
            )}
            <ul aria-label="Messages">
              {old.slice(more).map(m => one(m, false))}
              {news.map(m => one(m, true))}
            </ul>
          </div>
        </div>
        <div className={s.foot}>
          {thread.forgotten ? (
            <p className="soft">The messages were removed with the personal details.</p>
          ) : (
            <Write
              key={thread.id}
              thread={thread}
              booking={null}
              kind={kind}
              most={7}
              label={thread.open ? 'Your answer' : `Write to ${name}`}
              about="last-words"
              onSent={onSent}
              next={
                next && (
                  <Button kind={kind} onClick={() => onNext(next.id)}>
                    Next: {look.writer(next.thread)}
                  </Button>
                )
              }
              more={
                !thread.open ? (
                  <Act steps={[step('thread', { thread: thread.id, open: true })]} onDone={() => requestAnimationFrame(toAnswer)}>
                    Mark as waiting
                  </Act>
                ) : (
                  !booking && thread.enquiry && <Button onClick={() => places.open({ new: `t${thread.id}` })}>Book it for {firstName(thread.name)}</Button>
                )
              }
            />
          )}
        </div>
      </div>
    </Lit>
  )
}
