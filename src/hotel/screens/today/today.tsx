'use client'
// Today: the dashboard of the front desk. The day and how full the hotel is at the left, who comes and goes at the right, what Guest AI suggests, and the next two weeks.
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { partsOf, longDay, monthName, weekdayName, type Day } from '@/core/days'
import { HORIZON } from '@/core/types'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { useLook, useNights } from '../../app'
import { useCards } from '../../parts/use-cards'
import { Work } from '../../parts/work'
import { useNumbers } from '../reports/numbers'
import { Activity } from './activity'
import { Forecast } from './forecast'
import { Now } from './now'
import s from './today.module.css'

/** So many days back the browser knows everything. */
const BACK = 30
/** The ring is drawn with a length of 100. */
const RADIUS = 100 / (2 * Math.PI)

export function Today() {
  const look = useLook()
  const { lit, others, choose, later } = useCards()
  const [chosen, setChosen] = useState<Day | null>(null)
  const day = chosen ?? look.today
  const go = (to: Day) => setChosen(to === look.today ? null : to)
  // The key for today: from another day back to this one first.
  const back = useEffectEvent((e: Event) => {
    if (chosen === null) return
    e.preventDefault()
    setChosen(null)
  })
  useEffect(() => {
    const on = (e: Event) => back(e)
    window.addEventListener('guest-ai:today', on)
    return () => window.removeEventListener('guest-ai:today', on)
  }, [])
  useNights(chosen, chosen === null ? null : chosen + 1)
  return (
    <Work
      className={s.today}
      title="Dashboard"
      controls={
        <>
          <Button round aria-label="The day before" why={day <= look.today - BACK ? 'Older days are in Reports.' : null} onClick={() => go(day - 1)}>
            <Icon name="back" />
          </Button>
          <Button onClick={() => setChosen(null)}>
            <Icon name="day" />
            {chosen === null ? 'Today' : 'Back to today'}
          </Button>
          <Button round aria-label="The day after" why={day >= look.today + HORIZON - 1 ? 'Nobody can book further ahead than this.' : null} onClick={() => go(day + 1)}>
            <Icon name="next" />
          </Button>
        </>
      }
    >
      <div className={s.board}>
        <aside className={s.side}>
          <p data-rise="" className={cx(s.card, s.date)} aria-label={longDay(day, look.today)} role="status">
            <span>{weekdayName(day)}</span>
            <b>{partsOf(day).date}</b>
            <span>{monthName(day)}</span>
          </p>
          <Occupancy day={day} />
        </aside>
        <div className={s.main}>
          <Activity day={day} />
          <Now card={lit} others={others} guest={look.arriving()[0] ?? null} onLater={later} onChoose={choose} />
        </div>
        <Forecast />
      </div>
    </Work>
  )
}

/** How full the hotel is that night. */
function Occupancy({ day }: { day: Day }) {
  const { report } = useNumbers(useMemo(() => ({ from: day, to: day + 1 }), [day]))
  const n = report?.days[0]
  const open = n ? n.rooms - n.closed : 0
  const full = n && open > 0 ? Math.min(1, n.sold / open) : 0
  const rows: [number, string][] = n ? [[n.rooms, 'Rooms'], [n.sold, 'Booked'], [Math.max(0, open - n.sold), 'Free'], [n.closed, 'Out of service']] : []
  return (
    <section data-rise="" className={cx(s.card, s.occupancy)} aria-label="Occupancy">
      <div className={s.ring}>
        <svg viewBox="0 0 38 38" aria-hidden="true">
          <circle cx="19" cy="19" r={RADIUS} />
          <circle cx="19" cy="19" r={RADIUS} strokeDasharray={`${full * 100} 100`} />
        </svg>
        <p>
          <b>{(full * 100).toFixed(2)}%</b>
          <span>Occupancy</span>
        </p>
      </div>
      <ul>
        {rows.map(([many, text]) => (
          <li key={text}>
            <b>{many}</b> {text}
          </li>
        ))}
      </ul>
    </section>
  )
}
