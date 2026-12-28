'use client'
// The nights at the top of the calendar, and below them what every type costs and how much of it is left.
import { memo, useMemo, type CSSProperties } from 'react'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { RoomType } from '@/core/types'
import { count } from '@/core/words'
import { cx } from '@/ui/cx'
import { headOf, leftText, rateOf } from './grid'
import s from './calendar.module.css'

const on = (day: Day) => ({ '--from': day }) as CSSProperties

/** The days. They stay while the rooms move below them. */
export const Heads = memo(function Heads({ look, days, since, origin, at, night, hangs }: { look: Look; days: readonly Day[]; /** From this night on everybody is known. */ since: Day; origin: Day; /** Where the cursor is, if it is here. */ at: Day | null; /** The night that the hotel above shows. */ night: Day | null; /** The type whose rooms are in view, once its prices are not. */ hangs: RoomType | null }) {
  const wide = useWide(look, days, since)
  return (
    <div role="row" aria-rowindex={1} className={s.heads}>
      <div role="columnheader" aria-colindex={1} data-corner="" className={s.corner}>
        <span className="sr">Room</span>
      </div>
      {days.map(d => {
        const h = headOf(look, d, d >= since)
        return (
          <div key={d} role="columnheader" aria-colindex={d - origin + 2} data-head={d} aria-label={h.says} tabIndex={d === at ? 0 : -1} style={on(d)} className={cx(s.head, d === look.today && s.today, d === night && s.chosen, d < look.today && s.before)}>
            <span className={s.week}>{h.week}</span>
            <span className={s.short}>{h.week === 'Tonight' ? headOf(look, d + 7).week : h.week}</span>
            <span className={cx(s.letter, h.month && s.first)}>{h.month || (h.week === 'Tonight' ? headOf(look, d + 7).week : h.week)[0]}</span>
            <span className={s.date}>{h.date}</span>
            {h.month && <span className={s.month}>{h.month}</span>}
          </div>
        )
      })}
      {hangs && (
        <div className={s.hangs} style={wide} aria-hidden="true">
          <Prices look={look} type={hangs} days={days} since={since} strong />
        </div>
      )}
    </div>
  )
})

/** So many letters the longest price has, and so many figures the largest number of rooms. The style sheet decides with them what there is space for, and then in every night the same. */
const useWide = (look: Look, days: readonly Day[], since: Day) =>
  useMemo(() => {
    const all = look.types.flatMap(t => days.filter(d => d >= since).map(d => rateOf(look, t.id, d))).filter(r => r.left > 0)
    return { '--price': Math.max(3, ...all.map(r => r.price.length)), '--left': Math.max(2, ...all.map(r => String(r.left).length)) } as CSSProperties
  }, [look, days, since])

/** What every type costs, above the rooms. Pressing one goes to its rooms. */
export const Rates = memo(function Rates({ look, days, since }: { look: Look; days: readonly Day[]; since: Day }) {
  const wide = useWide(look, days, since)
  // A type that no room has yet is not "full". It has its place below, where the rooms can be added.
  const types = look.types.filter(t => look.rooms.some(r => r.typeId === t.id))
  // A hotel with one type of room needs one line.
  const only = types.length === 1 ? types[0]! : null
  return (
    // Whoever listens to the page hears how many rooms are free with every night, and the price with every empty one.
    <div className={s.rates} style={wide} aria-hidden="true">
      <div className={cx(s.rate, s.whole)}>
        <span className={s.label}>
          <span>
            <b className={s.wordy}>All rooms</b>
            <b className={s.terse}>Free</b>
          </span>
        </span>
        {days.map(
          d =>
            d >= since && (
              <span key={d} style={on(d)} className={cx(s.cell, d < look.today && s.was)}>
                {only && look.left(only.id, d) > 0 && d >= look.today && <span className={s.price}>{rateOf(look, only.id, d).price}</span>}
                <Left left={look.night(d).free} word="free" />
              </span>
            ),
        )}
      </div>
      {types.length > 1 && types.map(t => <Prices key={t.id} look={look} type={t} days={days} since={since} />)}
    </div>
  )
})

/** "5 left", "full", or "1 too many". In a narrow column only the number. The style sheet knows which of the two there is space for. */
function Left({ left, word }: { left: number; word: string }) {
  if (left < 0)
    return (
      <span>
        <b className={s.long}>{leftText(left)}</b>
        <b className={s.brief}>&minus;{-left}</b>
      </span>
    )
  if (!left)
    return (
      <span>
        <b className={s.full}>{leftText(left)}</b>
        <b className={s.zero}>0</b>
      </span>
    )
  return (
    <span>
      {left}
      <i> {word}</i>
    </span>
  )
}

function Prices({ look, type, days, since, strong = false }: { look: Look; type: RoomType; days: readonly Day[]; since: Day; strong?: boolean }) {
  const rooms = look.rooms.filter(r => r.typeId === type.id).length
  return (
    <div className={cx(s.rate, strong && s.strong)}>
      <button type="button" tabIndex={-1} data-type={type.id} className={s.label} title={`${type.name}, ${count(rooms, 'room')}`}>
        <span>{type.name}</span>
      </button>
      {days.map(d => {
        if (d < since || !rooms) return null
        const { price, left } = rateOf(look, type.id, d)
        const over = d < look.today
        return (
          <span key={d} style={on(d)} className={cx(s.cell, over ? s.was : left !== 0 && left <= 2 && s.few)}>
            {left > 0 && price && <span className={s.price}>{price}</span>}
            <Left left={left} word={over ? 'free' : 'left'} />
          </span>
        )
      })}
    </div>
  )
}
