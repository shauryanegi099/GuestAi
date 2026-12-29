'use client'
// The one thing that needs somebody now, as one calm line on a white card: what is the matter and what would be done, and the button for it. Everything else is one press away.
import { useLayoutEffect, useRef, useState } from 'react'
import { sayTime } from '@/core/days'
import type { Booking, Id } from '@/core/types'
import { Button, buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Menu } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { Lit } from '@/ui/lit'
import { useDark, useLook, useOpen } from '../../app'
import type { Card } from '../../cards'
import { Go } from '../../frame/go'
import { Act } from '../../parts/act'
import { useChanged } from '../../parts/changed'
import { canCheckIn, checkIn, sentence } from '../../parts/guest'
import { useUnder } from '../../parts/under'
import { useOffer } from '../../parts/use-cards'
import { useFall } from '../../theatre/hall'
import s from './today.module.css'

export function Now({ card, others, guest, room, onLater, onChoose }: { card: Card | null; others: readonly Card[]; guest: Booking | null; room: Id | null; onLater(card: Card): void; onChoose(id: string): void }) {
  const look = useLook()
  const el = useRef<HTMLElement>(null)
  const acts = useRef<HTMLDivElement>(null)
  const offer = useOffer(card)
  const under = useUnder(acts)
  useFall(el, room)
  const what = card?.id ?? guest?.id ?? 'nothing'
  const comes = useChanged(what)
  /** The one that is unfolded. */
  const [wide, setWide] = useState<string | null>(null)
  const [error, setError] = useState<{ of: string; text: string } | null>(null)
  const says = offer.says.map(x => x.split('\n')[0]!)
  const open = wide === what
  const act = !card && guest && canCheckIn(look, guest) ? checkIn(look, guest) : null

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
      className={s.now}
      aria-label="Needs you now"
      onFocus={() => {
        inside.current = true
      }}
      onBlur={e => {
        inside.current = e.currentTarget.contains(e.relatedTarget)
      }}
    >
      <div key={what} className={cx(s.what, comes && s.comes)} role="status">
        <h2>{card ? card.title : guest ? `Next: ${look.name(guest)}${guest.eta === null ? '' : `, ${sayTime(guest.eta)}`}` : 'Nothing needs you right now'}</h2>
        {/* The button says what it does. Here stands why, and every step in its exact words is under Details. */}
        {!open && <p>{card ? card.why || card.offer || says.join('. ') : guest ? `Nothing else needs you now. ${sentence(look, guest)}` : ''}</p>}
        {open && card && <Details card={card} says={offer.says} />}
        {error?.of === what && (
          <p className="strong" role="alert">
            {error.text}
          </p>
        )}
      </div>
      <div ref={acts} data-aim className={s.offer} data-under={under ? '' : undefined}>
        {card ? <Offer key={card.id} card={card} how={offer.how} onRefused={text => setError({ of: card.id, text })} /> : act && <Dark steps={act.steps} text={`${act.text} to ${look.roomOf(guest!)!.number}`} />}
        {card && (
          <>
            <Button kind="bare" aria-expanded={open} onClick={() => setWide(open ? null : what)}>
              Details
            </Button>
            <Button kind="bare" onClick={() => onLater(card)}>Not now</Button>
          </>
        )}
        {others.length > 0 && (
          <Menu
            label="Also waiting"
            place="bottom end"
            button={
              <Button kind="bare" className={s.also}>
                {others.length} more
                <Icon name="down" />
              </Button>
            }
            actions={others.map(c => ({ key: c.id, text: c.title, onPick: () => onChoose(c.id) }))}
          />
        )}
      </div>
    </Lit>
  )
}

/** Why, with the words of the guest if it is a message, and every step in the exact words of the hotel. */
function Details({ card, says }: { card: Card; says: readonly string[] }) {
  const open = useOpen()
  const { booking, thread } = card.show
  return (
    <div className={s.details}>
      <p className="soft">{card.why}</p>
      {says.length > 0 && (
        <ol aria-label="What would be done">
          {says.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      )}
      {(booking || thread) && <Button onClick={() => open.show(thread ? { thread } : card.show)}>{thread ? 'Open the message' : 'Open the booking'}</Button>}
    </div>
  )
}

function Dark({ steps, text }: { steps: NonNullable<Card['steps']>; text: string }) {
  return (
    <Act kind={useDark('page')} steps={steps}>
      {text}
    </Act>
  )
}
function Offer({ card, how, onRefused }: { card: Card; how: ReturnType<typeof useOffer>['how']; onRefused(text: string): void }) {
  const open = useOpen()
  const go = useDark('page')
  if (card.steps)
    return (
      <Act kind={go} steps={card.steps} how={how} onRefused={onRefused}>
        {card.button}
      </Act>
    )
  if (card.way)
    return (
      <Go {...card.way} className={buttonClass({ kind: go })} data-go="">
        {card.button}
      </Go>
    )
  return (
    <Button kind={go} onClick={() => open.show(card.show)}>
      {card.button}
    </Button>
  )
}
