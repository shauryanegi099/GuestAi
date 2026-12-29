'use client'
// The nights at the top of the calendar, and the types of rooms: for every night how many are left, and what one costs.
import { memo, useMemo, type CSSProperties } from 'react'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { RoomType } from '@/core/types'
import { count } from '@/core/words'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { headOf, leftText, rateOf } from './grid'
import s from './calendar.module.css'

const on = (day: Day) => ({ '--from': day }) as CSSProperties

export interface TypeProps {
  look: Look
  type: RoomType
  /** Its rooms are folded away. */
  shut: boolean
  days: readonly Day[]
  /** From this night on everybody is known. */
  since: Day
  /** The cursor of the keyboard is here. */
  at?: boolean
}
/** The days. They stay while the rooms move below them, and the type whose rooms are in view stays with them. */
export const Heads = memo(function Heads({ look, days, since, origin, at, night, hangs }: { look: Look; days: readonly Day[]; since: Day; origin: Day; /** Where the cursor is, if it is here. */ at: Day | null; /** The night that the hotel above shows. */ night: Day | null; /** The type whose rooms are in view, once its own line is not. */ hangs: { type: RoomType; shut: boolean } | null }) {
  return (
    <div role="row" aria-rowindex={1} className={s.heads}>
      <div role="columnheader" aria-colindex={1} data-corner="" className={s.corner}>
        <span className="sr">Room</span>
        <span className={s.taken} aria-hidden="true">
          Taken
        </span>
      </div>
      {days.map(d => {
        const h = headOf(look, d, d >= since)
        const plain = h.week === 'Tonight' ? headOf(look, d + 7).week : h.week
        return (
          <div key={d} role="columnheader" aria-colindex={d - origin + 2} data-head={d} aria-label={h.says} tabIndex={d === at ? 0 : -1} style={on(d)} className={cx(s.head, d === look.today && s.today, d === night && s.chosen, d < look.today && s.before)}>
            <span className={s.weekday}>
              <span className={s.week}>{h.week}</span>
              <span className={s.short}>{plain}</span>
              <span className={cx(s.letter, h.month && s.first)}>{h.month || plain[0]}</span>
            </span>
            <span className={s.date}>
              {h.date}
              {h.month && <span className={s.month}>{h.month}</span>}
            </span>
            {/* A column of a whole month has no space for the sign. */}
            <span className={s.full}>
              {h.full.slice(0, -1)}
              <i>{h.full.slice(-1)}</i>
            </span>
          </div>
        )
      })}
      {hangs && (
        <div className={cx(s.band, s.hangs)} data-kind={hangs.type.id} aria-hidden="true">
          <Type look={look} days={days} since={since} {...hangs} />
        </div>
      )}
    </div>
  )
})

/** So many letters the longest price has. The style sheet decides with it whether there is space for prices, and then in every night the same. */
export const useWidest = (look: Look, days: readonly Day[]) =>
  useMemo(() => Math.max(3, ...look.types.flatMap(t => days.filter(d => d >= look.today).map(d => rateOf(look, t.id, d).price.length))), [look, days])

/** One type: its name, which folds its rooms away, and its nights. Whoever listens to the page hears the free rooms with every night, and the price with every empty one. */
export const Type = memo(function Type({ look, type, shut, days, since, at = false }: TypeProps) {
  const rooms = look.rooms.filter(r => r.typeId === type.id).length
  return (
    <>
      <div role="rowheader" aria-colindex={1} className={s.kind}>
        <button type="button" data-type={type.id} tabIndex={at ? 0 : -1} aria-expanded={rooms ? !shut : undefined} title={type.name}>
          {rooms > 0 && <Icon name="down" className={cx(shut && s.shut)} />}
          <span>
            <b>{type.name}</b>
            <span>{count(rooms, 'room')}</span>
          </span>
        </button>
      </div>
      {rooms > 0 &&
        days.map(d => {
          if (d < since) return null
          const { price, left } = rateOf(look, type.id, d)
          const over = d < look.today
          return (
            <span key={d} style={on(d)} aria-hidden="true" className={cx(s.cell, over && s.was)}>
              <span className={cx(s.left, left > 0 ? !over && left <= 2 && s.few : s.none)} title={leftText(left)}>
                {left > 0 ? left : left < 0 ? <>&minus;{-left}</> : 'full'}
              </span>
              {price && (
                <button type="button" tabIndex={-1} data-price={d} className={s.price} title="Change this price">
                  {price}
                </button>
              )}
            </span>
          )
        })}
    </>
  )
})
