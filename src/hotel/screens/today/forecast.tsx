'use client'
// The next two weeks in five numbers, and one bar for every night. A press on a night opens the calendar there.
import { useMemo, useState, type CSSProperties } from 'react'
import { iso, shortDate, type Day } from '@/core/days'
import { HORIZON } from '@/core/types'
import { totals } from '@/core/report'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { useLook } from '../../app'
import { Go } from '../../frame/go'
import { useNumbers } from '../reports/numbers'
import { barLabel, barsOf } from '../reports/view'
import s from './today.module.css'

const NIGHTS = 14
const share = (x: number | null) => (x === null ? '0%' : `${(x * 100).toFixed(2)}%`)

export function Forecast() {
  const look = useLook()
  const [chosen, setFrom] = useState<Day | null>(null)
  const from = chosen ?? look.today
  const { report } = useNumbers(useMemo(() => ({ from, to: from + NIGHTS }), [from]))
  const { currency } = look.hotel
  const step = (by: 1 | -1) => setFrom(from + by * NIGHTS === look.today ? null : from + by * NIGHTS)
  const t = report && totals(report.days)
  const figures: [string, string, string][] = t
    ? [
        [share(t.full), 'Occupancy', 'Rooms sold, of all that can be sold'],
        [String(t.sold), 'Room nights', 'One room for one night counts as one'],
        [look.money(t.perSold ?? 0), 'ADR', 'Average price of a room that is sold'],
        [look.money(t.perRoom ?? 0), 'RevPAR', 'Average for every room, sold or not'],
        [look.money(t.room), 'Revenue', 'What the rooms cost on all bills, paid or not'],
      ]
    : []
  return (
    <section data-rise="" className={cx(s.card, s.forecast)} aria-labelledby="forecast">
      <header>
        <h2 id="forecast">Forecast</h2>
        <div className={s.steps}>
          <Button round aria-label="Two weeks earlier" why={from <= look.today ? 'The forecast begins today. Older nights are in Reports.' : null} onClick={() => step(-1)}>
            <Icon name="back" />
          </Button>
          <Button onClick={() => setFrom(null)} title="Back to the next two weeks">
            <Icon name="day" />
            {shortDate(from, look.today)} to {shortDate(from + NIGHTS - 1, look.today)}
          </Button>
          <Button round aria-label="Two weeks later" why={from + 2 * NIGHTS > look.today + HORIZON ? 'Nobody can book further ahead than this.' : null} onClick={() => step(1)}>
            <Icon name="next" />
          </Button>
        </div>
      </header>
      <dl className={s.figures}>
        {figures.map(([value, text, how]) => (
          <div key={text} title={how}>
            <dt>{text}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <ul className={s.bars} aria-label="How full every night is">
        {report &&
          barsOf(report.days, look.today).map(b => (
            <li key={b.from}>
              <Go to="calendar" params={{ day: iso(b.from) }} title={barLabel(b, currency)}>
                <span>
                  {Math.round((b.full ?? 0) * 100)}%<span className="sr"> full</span>
                </span>
                <i style={{ '--full': b.full ?? 0 } as CSSProperties} />
                <span>{shortDate(b.from, look.today)}</span>
              </Go>
            </li>
          ))}
      </ul>
    </section>
  )
}
