'use client'
// Messages: every guest who has written. Whoever has waited longest is open, their answer is written, and one press brings the next one.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Id } from '@/core/types'
import { Button } from '@/ui/button'
import { useFinger, usePhone } from '@/ui/phone'
import { giveCursor } from '@/ui/press'
import { Empty } from '@/ui/say'
import { useApp, useDark, useLook, usePlace } from '../../app'
import { useAnswer } from '../../parts/answer'
import { Work } from '../../parts/work'
import { PHONE } from '../../use-media'
import { List } from './list'
import { bookingOf, nextOf, peopleOf, sceneOf } from './people'
import { Talk } from './talk'
import s from './messages.module.css'

const AT = 'messages at'
/** Whoever was left in the middle of an answer. */
type Left = { id: Id } | undefined

export function Messages() {
  const { places, kept, store, talk } = useApp()
  const look = useLook()
  const go = useDark('page')
  const { params } = usePlace()
  const phone = usePhone()
  const finger = useFinger()
  const { waiting, done } = useMemo(() => peopleOf(look), [look])
  const beside = 'b' in params || 'room' in params || 'new' in params
  /** The list waits with these until nobody points at it. */
  const [fresh, setFresh] = useState<{ n: number; show(): void }>({ n: 0, show: () => {} })

  // ---- who is open. It stands in the address. Without it, it is whoever has waited longest.
  const left = (kept.get(AT) as Left)?.id
  const begun = left && waiting.find(p => p.id === left && kept.get(`write ${left}`))
  const thread = params.t ? (look.h.get('threads', params.t) ?? null) : (begun || waiting[0] || done[0])?.thread ?? null
  const id = thread?.id ?? null
  useEffect(() => {
    if (params.t || !id || matchMedia(PHONE).matches) return
    // Next begins to look after the addresses a moment later than this. One that it has not seen would load the whole page again on the way back.
    const soon = setTimeout(() => places.set({ t: id }))
    return () => clearTimeout(soon)
  }, [params.t, id, places])
  useEffect(() => {
    if (id) kept.set(AT, { id } satisfies Left)
  }, [kept, id])

  const booking = thread && bookingOf(look, thread)
  const answer = useAnswer(id)
  const steps = answer?.steps
  const view = useMemo(() => sceneOf(look, thread, booking, steps ?? []), [look, thread, booking, steps])
  // "Move her", "book it for them": Guest AI knows whose message is open.
  const [bookingId, roomId] = [booking?.id, booking ? look.roomOf(booking)?.id : undefined]
  useEffect(() => {
    if (id && !beside) talk.see({ thread: id, booking: bookingId, room: roomId })
  }, [talk, id, bookingId, roomId, beside])

  // ---- where the cursor goes when somebody else is open
  const wants = useRef<'field' | 'name' | null>('field')
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const what = wants.current
    wants.current = null
    if (!what || !id || document.activeElement?.closest('#box, [data-keep], [role=dialog]') || body.current?.closest('[data-open]')) return
    const small = matchMedia(PHONE).matches
    if (small && !new URLSearchParams(location.search).has('t')) return
    // A field with the cursor in it brings up the keyboard of a phone, before anybody has read a word.
    const field = small || matchMedia('(pointer: coarse)').matches ? null : body.current?.querySelector<HTMLTextAreaElement>('[data-talk] textarea')
    if (!field) return body.current?.querySelector<HTMLElement>('[data-talk] h2')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
    field.scrollTop = 0
  }, [id, params.t])

  // A booking lay over the whole page of a phone, and what was pressed to open it is gone. They go on at the name.
  const covered = useRef(beside)
  useEffect(() => {
    const closed = covered.current && !beside
    covered.current = beside
    if (closed && (document.activeElement ?? document.body) === document.body) giveCursor(body.current?.querySelector<HTMLElement>('[data-talk] h2') ?? null)
  }, [beside])

  /** Escape leads from the answer back to the list, when nothing else is open that it would close first. */
  const back = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || beside || talk.state.getState().open !== null || !(e.target as Element).closest('[data-talk]')) return
    const row = body.current?.querySelector<HTMLElement>('[data-rows] [aria-current]')
    if (!row?.offsetParent) return
    e.preventDefault()
    row.focus()
  }
  const show = (next: Id) => places.set({ t: next, b: null, room: null, new: null, line: null })
  const choose = (next: Id, how: 'press' | 'pass') => {
    if (how === 'pass') return phone ? undefined : show(next)
    wants.current = 'field'
    if (phone) return places.into({ t: next })
    if (next !== id || beside) places.go('messages', { t: next })
    // It is open already, so only the cursor moves.
    if (next === id && !finger) body.current?.querySelector<HTMLElement>('[data-talk] textarea')?.focus({ preventScroll: true })
  }
  /** The one in the light is answered. */
  const onward = (from: Id) => {
    const next = nextOf(waiting, from)
    const still = next && store.look.h.get('threads', next.id)?.open
    if (still) {
      wants.current = 'field'
      show(next.id)
    } else if (phone) places.out({ t: null })
  }

  /** On a phone the list stands alone, and nobody in it is open. */
  const listed = phone && !params.t
  const n = waiting.length
  const none = !n && !done.length
  const title = none ? (
    'No messages yet'
  ) : !n ? (
    'Every guest has an answer'
  ) : (
    <>
      <span className={s.long}>{n === 1 ? '1 guest is' : `${n} guests are`} waiting for an answer</span>
      <span className={s.slim}>{n} waiting</span>
    </>
  )
  return (
    <Work
      own
      className={s.page}
      data-one={params.t ? '' : undefined}
      data-lit={thread?.open && !beside ? '' : undefined}
      title={title}
      controls={
        none ? undefined : (
          <>
            <p className={s.sub}>WhatsApp, email and booking sites in one place.</p>
            {fresh.n > 0 && (
              <Button size="low" onClick={fresh.show}>
                {fresh.n} new
              </Button>
            )}
          </>
        )
      }
      strip={{ scene: view.scene, label: view.label, moment: view.moment, params: { room: view.room } }}
    >
      <div ref={body} className={s.body} onKeyDown={back}>
        {none ? (
          <div className={s.nobody}>
            <Empty>When a guest writes, it appears here.</Empty>
          </div>
        ) : (
          <>
            <List look={look} waiting={waiting} done={done} now={listed ? null : id} lit={!!thread?.open && !beside} onChoose={choose} onFresh={setFresh} />
            {listed ? null : thread ? (
              <Talk
                thread={thread}
                booking={booking}
                kind={go}
                beside={beside}
                scene={phone && params.t && !beside ? view.scene : null}
                others={waiting.length - Number(thread.open)}
                next={nextOf(waiting, thread.id)}
                onNext={next => {
                  wants.current = 'field'
                  show(next)
                }}
                onSent={() => onward(thread.id)}
              />
            ) : (
              <Missing key={params.t} id={params.t!} onLeave={() => {
                wants.current = 'field'
                if (phone) places.out({ t: null })
                else places.set({ t: null })
              }} />
            )}
          </>
        )}
      </div>
    </Work>
  )
}

/** An old address, or a conversation from long ago. */
function Missing({ id, onLeave }: { id: Id; onLeave(): void }) {
  const { store } = useApp()
  const [none, setNone] = useState(false)
  useEffect(() => {
    let on = true
    const no = () => on && setNone(true)
    void store.bring(id).then(found => !found && no(), no)
    return () => {
      on = false
    }
  }, [store, id])
  return (
    <div className={s.missing} data-talk="">
      <h2 className="name" tabIndex={-1}>
        {none ? 'This conversation is not here' : 'Looking for this conversation'}
      </h2>
      {none && (
        <Empty action={<Button onClick={onLeave}>Show who is waiting</Button>}>The address may be old, or it belongs to another hotel.</Empty>
      )}
    </div>
  )
}
