'use client'
// The one thing that needs somebody now. It stands in the light that falls out of its room: at the left what is the matter, at the right what can be done about it.
import { useLayoutEffect, useRef, useState } from 'react'
import { sayTime, type Minutes } from '@/core/days'
import type { Booking, Id } from '@/core/types'
import { people } from '@/core/words'
import { Button, buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Lit } from '@/ui/lit'
import { Acts, Say } from '@/ui/say'
import { Hours, Tube } from '@/ui/tube'
import { useDark, useLook, useOpen } from '../../app'
import type { Card } from '../../cards'
import { Go } from '../../frame/go'
import { Act } from '../../parts/act'
import { roomDay } from '../../parts/day'
import { canCheckIn, checkIn, missing, readyText, sentence } from '../../parts/guest'
import { useChanged } from '../../parts/changed'
import { useMark } from '../../parts/mark'
import { useUnder } from '../../parts/under'
import { useOffer } from '../../parts/use-cards'
import { useFall } from '../../theatre/hall'
import s from './today.module.css'

export function Now({ card, more, guest, room, to, onLater }: { card: Card | null; more: number; guest: Booking | null; room: Id | null; to: Minutes; onLater(card: Card): void }) {
  const look = useLook()
  const el = useRef<HTMLElement>(null)
  const acts = useRef<HTMLDivElement>(null)
  const offer = useOffer(card)
  const under = useUnder(acts)
  useFall(el, room)
  const booking = card?.show.booking ? look.booking(card.show.booking) : null
  const arrives = booking && booking.status === 'booked' && booking.from === look.today && !card?.show.thread
  const who = card ? (arrives ? booking : null) : guest
  const what = card?.id ?? guest?.id ?? 'nothing'
  const comes = useChanged(what)

  // Whoever works with the keyboard goes on with the next card: the cursor stays on the dark button.
  const inside = useRef(false)
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) el.current?.querySelector<HTMLElement>('[data-go]')?.focus({ preventScroll: true })
  }, [what])
  return (
    <Lit
      ref={el}
      id="now"
      data-guide="first"
      className={cx(s.now, !who && s.matter)}
      aria-label="Needs you now"
      onFocus={() => {
        inside.current = true
      }}
      onBlur={e => {
        inside.current = e.currentTarget.contains(e.relatedTarget)
      }}
    >
      <div key={what} className={cx(s.what, comes && s.comes)}>
        {who ? <Guest b={who} to={to} /> : card ? <Matter card={card} says={offer.says} /> : <p className="name">Nothing needs you right now.</p>}
      </div>
      <div ref={acts} data-aim className={s.offer} data-under={under ? '' : undefined}>
        {card ? <Offer key={card.id} card={card} offer={offer} says={!!who} more={more} onLater={() => onLater(card)} /> : guest && <Ready b={guest} />}
      </div>
    </Lit>
  )
}

/** The guest it is about, with the day of their room. */
function Guest({ b, to }: { b: Booking; to: Minutes }) {
  const look = useLook()
  const room = look.roomOf(b)
  const day = room && roomDay(look, room.id, to)
  const why = sentence(look, b)
  const at = b.waitingSince !== null ? 'Here' : b.eta === null ? 'Today' : sayTime(b.eta)
  return (
    <Go open={{ b: b.ref }} className={s.guest} aria-label={`${look.name(b)}, ${at}${room ? `, room ${room.number}` : ''}. ${why}`}>
      <span className={s.at}>{at}</span>
      <span className={s.room}>{room?.number}</span>
      <span className={cx('name', s.name)}>{look.name(b)}</span>
      {day && <Tube big glow from={look.time} to={to} parts={day.parts} comes={day.comes} className={s.tube} />}
      <span className={s.ready}>{readyText(look, room)}</span>
      <span className={s.open}>{missing(look, b) || 'nothing'}</span>
      <span className={s.more}>
        {people(b.people)}, {look.nights(b)}
        <span className={s.source}>, {b.source}</span>
      </span>
      {day && <Hours now from={look.time} to={to} className={s.hours} />}
      <span className={cx(s.key, s.ready)}>ready</span>
      <span className={cx(s.key, s.open)}>missing</span>
      <span className={s.why}>{why}</span>
    </Go>
  )
}

/** Anything else: said in words, with the words of the guest if it is a message, and below it what Guest AI would do, in the exact words of the hotel. */
function Matter({ card, says }: { card: Card; says: readonly string[] }) {
  const open = useOpen()
  const { booking, thread } = card.show
  const text = (
    <>
      <h2 className="name">{card.title}</h2>
      <p className={s.quote}>{card.why}</p>
    </>
  )
  return (
    <>
      {booking || thread ? (
        <button type="button" className={s.words} onClick={() => open.show(thread ? { thread } : card.show)}>
          {text}
        </button>
      ) : (
        <div className={s.words}>{text}</div>
      )}
      {says.length > 0 && (
        <ol className={s.says} aria-label="What would be done">
          {says.slice(0, 4).map((line, i) => {
            const [first, ...more] = line.split('\n')
            return (
              <li key={i}>
                {first}
                {more.length > 0 && <span className="soft"> {more.join(' ')}</span>}
              </li>
            )
          })}
          {says.length > 4 && <li className="soft">and {says.length - 4} more</li>}
        </ol>
      )}
    </>
  )
}

/** The buttons for it, always at the same place. For a guest who stands beside it, also what they are for. */
function Offer({ card, offer, says, more, onLater }: { card: Card; offer: ReturnType<typeof useOffer>; says: boolean; more: number; onLater(): void }) {
  const open = useOpen()
  const go = useDark('page')
  const [error, setError] = useState('')
  const [held, setHeld] = useState(false)
  const { stage, how } = offer
  useMark(held ? stage : null)
  return (
    <>
      {says && <Say live>{card.offer ?? card.why}</Say>}
      {error && <p className={cx('strong', s.error)} role="alert">{error}</p>}
      <Acts under={says ? 'say' : undefined} className={cx(says && s.acts)}>
        {card.steps ? (
          <Act kind={go} steps={card.steps} how={how} onRefused={setError}>
            {card.button}
          </Act>
        ) : card.way ? (
          <Go {...card.way} className={buttonClass({ kind: go })} data-go="">
            {card.button}
          </Go>
        ) : (
          <Button kind={go} onClick={() => open.show(card.show)}>
            {card.button}
          </Button>
        )}
        {card.show.thread && card.steps ? (
          <Button onClick={() => open.show({ thread: card.show.thread })}>Open the message</Button>
        ) : (
          !card.way && !!stage?.only.length && (
            <Button aria-pressed={held} onClick={() => setHeld(!held)}>
              Show me
            </Button>
          )
        )}
        <Button onClick={onLater}>Not now</Button>
        {more > 0 && <span className={cx('small soft', s.then)}>{more} more</span>}
      </Acts>
    </>
  )
}

/** Nothing is wrong. The next guest is in the light, and can be checked in from here as soon as their room is ready. */
function Ready({ b }: { b: Booking }) {
  const look = useLook()
  const go = useDark('page')
  const act = canCheckIn(look, b) ? checkIn(look, b) : null
  return (
    <>
      <Say live>Nothing else needs you now.</Say>
      {act && (
        <Acts under="say" className={s.acts}>
          <Act kind={go} steps={act.steps}>
            {act.text} to {look.roomOf(b)!.number}
          </Act>
        </Acts>
      )}
    </>
  )
}
