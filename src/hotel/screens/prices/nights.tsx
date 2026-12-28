'use client'
// The prices on a phone: one room type at a time, and one line for every night.
import { useMemo } from 'react'
import { monthName, partsOf, type Day } from '@/core/days'
import { rateId, type Look } from '@/core/look'
import type { Cents } from '@/core/money'
import { HORIZON, type RoomType } from '@/core/types'
import { cx } from '@/ui/cx'
import { Rows } from '../../parts/rows'
import { cellOf, leftText, nightSays, nightText } from './view'
import s from './prices.module.css'

type Line = { key: string; month: string } | { key: string; day: Day }

export function Nights({ look, type, proposed, goTo, onPick }: { look: Look; type: RoomType; proposed: ReadonlyMap<string, Cents> | null; goTo: React.Ref<(key: string) => void>; onPick(day: Day): void }) {
  const { today } = look
  const rows = useMemo(
    () =>
      Array.from({ length: HORIZON + 1 }, (_, i) => today + i).flatMap((day): Line[] => {
        const { date, year } = partsOf(day)
        return [...(date === 1 && day > today ? [{ key: `m${day}`, month: `${monthName(day)} ${year}` }] : []), { key: `${day}`, day }]
      }),
    [today],
  )
  return (
    <Rows label={`Prices of ${type.name}`} rows={rows} keyOf={r => r.key} isHead={r => 'month' in r} goTo={goTo} className={s.nights}>
      {r => {
        if ('month' in r) return <h2 className={s.month}>{r.month}</h2>
        const { day } = r
        const c = cellOf(look, type, day)
        const plan = proposed?.get(rateId(type.id, day))
        return (
          <button type="button" data-row="" className={cx(s.night, plan !== undefined && s.planned, c.own && s.own)} aria-label={nightSays(look, type, day, plan)} onClick={() => onPick(day)}>
            <span className={s.when}>
              <b>{nightText(day, today)}</b>{' '}
              <span>
                {leftText(c.left)}
                {c.stay > 1 && `, ${c.stay}+ nights`}
              </span>
            </span>
            {' '}
            <span className={s.tube} style={{ '--sold': c.sold, '--closed': c.closed } as React.CSSProperties} />
            <span className={s.cost}>
              <span className={s.price}>{look.money(c.price, true)}</span>{' '}
              {plan !== undefined && plan !== c.price ? <u>{look.money(plan, true)}</u> : c.idea && <u>{look.money(c.idea.price, true)}</u>}
            </span>
          </button>
        )
      }}
    </Rows>
  )
}
