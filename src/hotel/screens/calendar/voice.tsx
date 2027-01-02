'use client'
// What the calendar says, always at the same place: below the rooms and beside the box. Only one thing at a time, the most urgent first.
import type { ReactNode } from 'react'
import { useStore } from 'zustand'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { useFinger } from '@/ui/phone'
import { Acts, Say } from '@/ui/say'
import { useHotel } from '../../app'
import type { Card } from '../../cards'
import { justNow } from '../../open/booking/next'
import { BACK, type Past } from '../../parts/past'
import { Prepared } from '../../parts/prepared'
import { Refused } from '../../parts/refused'
import { Says } from '../../parts/work'
import type { Hand } from './carry'
import { nightSays } from './grid'
import s from './calendar.module.css'

export interface VoiceProps {
  look: Look
  hand: Hand
  /** The night that somebody has pressed. */
  night: Day | null
  onNight(night: Day | null): void
  /** Whoever is looked for is not in these nights. */
  nobody: string | null
  onEverybody(): void
  /** Nights from long ago, and whether they are here yet. */
  past: Past
  /** The first night of the hotel, when it stands at the left edge. */
  began: Day | null
  card: Card | null
}
export function Voice({ look, hand, night, onNight, nobody, onEverybody, past, began, card }: VoiceProps) {
  const finger = useFinger()
  const last = useHotel(n => n.last)
  const away = useHotel(n => n.status === 'away')
  const { held, is, says, no, pull, done } = useStore(hand.state)
  const moved = done && !held && last?.seed === done.seed ? justNow(look, look.booking(done.b)!, last, look.room(done.from)?.number ?? null) : null
  const empty = !look.h.all('bookings').length
  const what = (): ReactNode => {
    if (held && is === 'held') return <Say live>{says || 'Hold them over the room they should have.'}</Say>
    if (pull) return <Say live>{pull.says}</Say>
    if (no) return <Refused key={JSON.stringify(no.step)} look={look} no={no} onEnd={() => hand.quiet(true)} />
    if (moved) return <Say live>{moved.says}</Say>
    if (says) return <Say live>{says}</Say>
    if (night !== null)
      return (
        <>
          <Say live>{nightSays(look, night)}</Say>
          <Acts>
            <Button onClick={() => onNight(null)}>Back to now</Button>
          </Acts>
        </>
      )
    if (past.state === 'failed')
      return away ? (
        <Say live>Bookings from before {look.day(look.today - BACK)} need a connection.</Say>
      ) : (
        <>
          <Say live>The older bookings did not load. Nothing is lost.</Say>
          <Acts>
            <Button onClick={past.again}>Try again</Button>
          </Acts>
        </>
      )
    if (past.state === 'coming') return <p className="soft late">Older bookings are coming.</p>
    if (nobody)
      return (
        <>
          <Say live>{nobody}</Say>
          <Acts>
            <Button onClick={onEverybody}>Show everybody</Button>
          </Acts>
        </>
      )
    if (began !== null) return <Say live>{look.hotel.demo ? 'The demo hotel' : 'Your hotel'} began here on {look.day(began)}. There is nothing before that.</Say>
    if (card) return <Prepared key={card.id} card={card} className={s.says} more={s.more} />
    if (empty) return <Say>{finger ? 'Touch' : 'Press'} an empty night to book it.</Say>
    return <p className={cx('soft', s.hint)}>{finger ? 'Hold a guest to move them to another room or to other nights. Touch an empty night to book it.' : 'Drag a guest to another room or to other nights. Press an empty night to book it.'}</p>
  }
  return (
    // The rooms end above these words, so nothing of them is covered.
    <Says still={!!held || !!pull}>
      {what()}
    </Says>
  )
}
