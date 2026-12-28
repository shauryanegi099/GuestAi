'use client'
// What the list says, always at the same place beside the box: what is missing in it, what they owe together, or what Guest AI has prepared.
import { useState, type ReactNode } from 'react'
import type { Look } from '@/core/look'
import type { Cents } from '@/core/money'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { useFinger } from '@/ui/phone'
import { Acts, Say } from '@/ui/say'
import { useDark, useOpen } from '../../app'
import type { Card } from '../../cards'
import { Act } from '../../parts/act'
import { useMark } from '../../parts/mark'
import { useCardFor, useOffer } from '../../parts/use-cards'
import { Says } from '../../parts/work'
import type { Older } from './bookings'
import type { Column, Filter } from './filter'
import s from './bookings.module.css'

const BY: Record<Column, string> = { guest: 'name', room: 'room', arrives: 'arrival', leaves: 'the day they leave', status: 'status', source: 'where they came from', total: 'total', pay: 'what is to pay' }

export interface VoiceProps {
  look: Look
  f: Filter
  many: number
  /** What everybody in the list has to pay. */
  owed: Cents
  older: Older
  /** Older ones come by themselves. */
  follows: boolean
  away: boolean
  onMore(): void
}
export function Voice({ look, f, many, owed, older, follows, away, onMore }: VoiceProps) {
  const card = useCardFor('bookings')
  const finger = useFinger()
  const what = (): ReactNode => {
    if (!older.all && away) return <Say live>Bookings before {look.day(older.since)} need a connection.</Say>
    if (!older.all && older.state === 'failed')
      return (
        <>
          <Say live>The older bookings did not load. Nothing is lost.</Say>
          <Acts>
            <Button onClick={older.again}>Try again</Button>
          </Acts>
        </>
      )
    if (!older.all && !follows && typeof f.time === 'string')
      return (
        <>
          <Say live>{older.here ? `The list goes back to ${look.day(older.since)}.` : 'Older bookings are coming.'}</Say>
          <Acts>
            <Button why={older.here ? null : 'Older bookings are coming.'} onClick={onMore}>
              Add older ones
            </Button>
          </Acts>
        </>
      )
    if (f.pay && many > 1) return <Say live>Together they still have {look.money(owed)} to pay.</Say>
    if (card && f.time === 'next' && !f.source && !f.pay) return <Prepared key={card.id} card={card} />
    return null
  }
  const said = what()
  // On a phone the usual words would only take the place of a line.
  return <Says className={cx(!said && s.quiet)}>{said ?? (many > 0 && <p className="soft">{`Sorted by ${BY[f.sort.by]}. ${finger ? 'Touch' : 'Press'} one to see everything about it.`}</p>)}</Says>
}

/** What Guest AI has prepared for one of them, or for several. */
function Prepared({ card }: { card: Card }) {
  const open = useOpen()
  const go = useDark('page')
  const { says, stage, how } = useOffer(card)
  const [error, setError] = useState('')
  const [near, setNear] = useState(false)
  useMark(near ? stage : null)
  const mark = { onPointerEnter: () => setNear(true), onPointerLeave: () => setNear(false), onFocus: () => setNear(true), onBlur: () => setNear(false) }
  return (
    <>
      <Say live>
        {error || (
          <>
            {card.title}. <span className={cx('soft', s.offer)}>{card.offer ?? card.why}</span>
          </>
        )}
      </Say>
      <Acts>
        {card.steps ? (
          <Act {...mark} kind={go} steps={card.steps} how={how} title={says.join('\n')} onRefused={setError}>
            {card.button}
          </Act>
        ) : (
          <Button {...mark} kind={go} onClick={() => open.show(card.show)}>
            {card.button}
          </Button>
        )}
      </Acts>
    </>
  )
}
