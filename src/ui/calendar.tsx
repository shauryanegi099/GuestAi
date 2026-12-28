'use client'
import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type SyntheticEvent } from 'react'
import { dayOf, fullDay, monthName, partsOf, shortDay, weekday, weekdayName, type Day } from '@/core/days'
import { Button } from './button'
import { cx } from './cx'
import { Icon } from './icon'
import { Note } from './note'
import { useFresh } from './press'
import { press, sayDays, whyNot, type DayInfo, type End, type Mode, type Span } from './span'
import { still } from './still'
import s from './calendar.module.css'

// Months are counted, so that the one after December is simply one more.
const monthOf = (day: Day) => partsOf(day).year * 12 + partsOf(day).month - 1
const firstOf = (month: number): Day => dayOf(Math.floor(month / 12), (month % 12) + 1, 1)!
const nameOf = (month: number) => `${monthName(firstOf(month))} ${Math.floor(month / 12)}`
/** The same date some months later. 31 January and one month is the last day of February. */
const later = (day: Day, months: number): Day => Math.min(firstOf(monthOf(day) + months) + partsOf(day).date - 1, firstOf(monthOf(day) + months + 1) - 1)

const isPrice = (text = '') => /\d/.test(text)
/** The sign before an amount: "₹12,800" */
const SIGN = /^\D{1,4}(?=[\d.,\s]+$)/

export interface DaysProps extends Span {
  onChange(from: Day | null, to: Day | null): void
  /** stay: arrive and leave. span: first and last day, both count. day: one day, given as both. */
  mode?: Mode
  today: Day
  /** The first and the last day that can be chosen. For a stay, max is the last day somebody can leave. */
  min?: Day
  max?: Day
  /** What is known about a day. Only asked for days that can be seen and are not too early or too late. */
  info?(day: Day): DayInfo | undefined
  /** Two stand side by side, or one below the other where there is no room. */
  months?: 1 | 2
  /** The week begins on Monday, otherwise on Sunday. */
  monday?: boolean
  /** How it was before the change, as an outline. */
  was?: { from: Day; to: Day } | null
  /** What is wrong when the last day is not after the first one. Usually "Leaving must be after arriving." */
  order?: string
  /** The first day stands, because they are here already. Every press chooses the last one. */
  fixed?: boolean
  /** Which end the next press chooses, if something around it knows better. */
  end?: End | null
  onEnd?(end: End): void
  /** What is chosen here, only heard: "Days of the stay" */
  label?: string
  /** Something around it already says what was chosen. */
  mute?: boolean
  id?: string
}

export function Days({ from, to, onChange, mode = 'stay', today, min, max, info, months = 2, monday, was, order, fixed = false, end, onEnd, label = 'Choose the days', mute, id }: DaysProps) {
  const root = useRef<HTMLDivElement>(null)
  const pressed = useRef<HTMLElement | null>(null)
  const names = useId()
  const lowest = min === undefined ? -Infinity : Math.min(monthOf(min), from === null ? Infinity : monthOf(from))
  const highest = max === undefined ? Infinity : Math.max(lowest, monthOf(max) - months + 1)
  const within = (month: number) => Math.min(highest, Math.max(lowest, month))

  const [view, setView] = useState(() => within(monthOf((fixed ? to : from) ?? from ?? to ?? Math.max(today, min ?? today))))
  const sees = (day: Day) => monthOf(day) >= view && monthOf(day) < view + months
  // Between the first and the second press: what it was before, and what was handed out after the first one. Any change from outside ends it.
  const [begun, setBegun] = useState<{ before: Span; sent: Span } | null>(null)
  const half = begun && begun.sent.from === from && begun.sent.to === to ? begun : null
  const next: End = mode === 'day' ? 'from' : fixed ? 'to' : (end ?? (half ? 'to' : 'from'))
  const tooSoon = useFresh(next)
  // Where the arrow keys are, and the day under the pointer or under the keys.
  const [cursor, setCursor] = useState<Day | null>(null)
  const [over, setOver] = useState<Day | null>(null)
  const [told, setTold] = useState<string | null>(null)
  /** Choosing a month instead of a day: the year that is shown, and in which of the months it was asked for. */
  const [picking, setPicking] = useState<{ year: number; place: number } | null>(null)

  // What somebody typed elsewhere comes into view.
  const [known, setKnown] = useState<Span>({ from, to })
  if (known.from !== from || known.to !== to) {
    setKnown({ from, to })
    const moved = known.from !== from ? from : to
    if (moved !== null && !half) {
      if (!sees(moved)) setView(within(monthOf(moved)))
      setCursor(moved)
      setPicking(null)
    }
  }

  const facts = useMemo(() => {
    const all = new Map<Day, DayInfo>()
    if (info)
      for (let day = firstOf(view); day < firstOf(view + months); day++) {
        const i = (min === undefined || day >= min) && (max === undefined || day <= max) ? info(day) : undefined
        if (i) all.set(day, i)
      }
    return all
  }, [info, view, months, min, max])
  const rules = { mode, today, min, max, order, info: (day: Day) => facts.get(day) }
  const longest = Math.max(0, ...[...facts.values()].map(f => (isPrice(f.text) ? f.text!.length : 0)))
  const long = longest > 5

  // The keys go no further than this.
  const [least, most] = [min === undefined ? -Infinity : Math.min(min, from ?? min), max === undefined ? Infinity : Math.max(max, to ?? max)]
  const reach = (day: Day): Day => Math.min(most, Math.max(least, day))
  /** The one day that Tab reaches. */
  const stop = [cursor, next === 'to' ? to : from, from, to, today, min].find(d => d !== null && d !== undefined && sees(d) && d === reach(d)) ?? reach(firstOf(view))
  // Before the last press the span ends under the pointer.
  const follows = next === 'to' && from !== null && over !== null && over >= from && !whyNot(over, 'to', from, rules)
  const shown: Span = follows ? { from, to: over } : { from, to }

  // The keys have moved to another day, which may only just have appeared.
  const go = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (go.current) root.current?.querySelector<HTMLElement>(go.current)?.focus()
    go.current = null
  })
  // Another month comes from the side it lies on.
  const last = useRef(view)
  const sheet = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (view !== last.current && !still())
      sheet.current?.animate([{ opacity: 0, transform: `translateX(${view > last.current ? 16 : -16}px)` }, {}], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
    last.current = view
  }, [view])

  const turn = (by: number) => {
    setTold(null)
    setView(within(view + by))
    setOver(null)
  }
  const dayAt = (e: SyntheticEvent) => {
    const at = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-day]') : null
    return at ? { at, day: Number(at.dataset.day) } : null
  }
  const choose = (day: Day, at: HTMLElement) => {
    const r = press(day, next, { from, to }, rules, fixed)
    pressed.current = at
    setTold(r.why ?? null)
    setCursor(day)
    if (r.why !== undefined) return
    const sent = { from: r.from, to: r.to }
    setBegun(r.next === 'to' && !fixed ? { before: half?.before ?? { from, to }, sent } : null)
    setOver(null)
    onEnd?.(r.next)
    onChange(sent.from, sent.to)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (!picking && !half) return
      e.preventDefault()
      e.stopPropagation()
      if (picking) {
        go.current = `[data-place="${picking.place}"]`
        return setPicking(null)
      }
      setBegun(null)
      setOver(null)
      setTold(null)
      onEnd?.('from')
      return onChange(half!.before.from, half!.before.to)
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Enter' && e.repeat) return e.preventDefault()
    const on = dayAt(e)
    if (!on) return
    const column = (weekday(on.day) - (monday ? 1 : 0) + 7) % 7
    const month = e.shiftKey ? 12 : 1
    const moves: Record<string, () => Day> = {
      ArrowLeft: () => on.day - 1,
      ArrowRight: () => on.day + 1,
      ArrowUp: () => on.day - 7,
      ArrowDown: () => on.day + 7,
      Home: () => on.day - column,
      End: () => on.day + 6 - column,
      PageUp: () => later(on.day, -month),
      PageDown: () => later(on.day, month),
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    const day = reach(move())
    setTold(null)
    setCursor(day)
    setOver(day)
    if (!sees(day)) setView(within(monthOf(day) < view ? monthOf(day) : monthOf(day) - months + 1))
    go.current = `[data-day="${day}"]`
  }

  /** A week of this month in which no day can be reached. */
  const idle = (week: Day, first: Day, last: Day) => Math.max(week, first, least) > Math.min(week + 6, last, most)
  const early = view <= lowest ? `The earliest day is ${shortDay(min!, today)}.` : null
  const late = view >= highest ? `The latest day is ${shortDay(max!, today)}.` : null
  const year = picking?.year
  return (
    <div ref={root} id={id} className={cx(s.days, !!info && s.tall, months === 2 && (long ? s.far : s.two))} role="group" aria-label={label} onKeyDown={onKeyDown}>
      <div className={s.turn}>
        {year === undefined ? (
          <>
            <Button kind="bare" round aria-label="Earlier" why={early} onClick={() => turn(-1)}>
              <Icon name="back" />
            </Button>
            <Button kind="bare" round aria-label="Later" why={late} onClick={() => turn(1)}>
              <Icon name="next" />
            </Button>
          </>
        ) : (
          <>
            <Button kind="bare" round aria-label={`${year - 1}`} why={(year - 1) * 12 + 11 < lowest ? early ?? `The earliest day is ${shortDay(min!, today)}.` : null} onClick={() => setPicking({ ...picking!, year: year - 1 })}>
              <Icon name="back" />
            </Button>
            <Button kind="bare" round aria-label={`${year + 1}`} why={(year + 1) * 12 > highest + months - 1 ? `The latest day is ${shortDay(max!, today)}.` : null} onClick={() => setPicking({ ...picking!, year: year + 1 })}>
              <Icon name="next" />
            </Button>
          </>
        )}
      </div>
      {picking && (
        <Months
          year={picking.year}
          here={view + picking.place}
          lowest={lowest}
          highest={highest + months - 1}
          onPick={month => {
            go.current = `[data-place="${picking.place}"]`
            if (month !== null) turn(month - picking.place - view)
            setPicking(null)
          }}
        />
      )}
      <div
        ref={sheet}
        className={cx(s.months, !!picking && s.away)}
        onClick={e => {
          const on = dayAt(e)
          // The second half of a double click would undo the first. Only a span can begin and end on the same day.
          const twice = on?.at === pressed.current && tooSoon() && !(mode === 'span' && next === 'to')
          if (on && !twice) choose(on.day, on.at)
        }}
        onPointerOver={e => e.pointerType !== 'touch' && setOver(dayAt(e)?.day ?? null)}
        onPointerLeave={() => setOver(null)}
        onBlur={e => !e.currentTarget.contains(e.relatedTarget) && setOver(null)}
      >
        {Array.from({ length: months }, (_, place) => {
          const month = view + place
          const first = firstOf(month)
          const before = (weekday(first) - (monday ? 1 : 0) + 7) % 7
          const length = firstOf(month + 1) - first
          return (
            <div key={place} className={s.month}>
              <button type="button" id={`${names}${place}`} className={s.name} data-place={place} aria-expanded={!!picking} onClick={() => setPicking({ year: Math.floor(month / 12), place })}>
                {nameOf(month)}
                <Icon name="down" />
              </button>
              <table role="grid" aria-labelledby={`${names}${place}`}>
                <thead>
                  <tr>
                    {Array.from({ length: 7 }, (_, i) => first - before + i).map(day => (
                      <th key={weekday(day)} scope="col" abbr={weekdayName(day)}>
                        {weekdayName(day).slice(0, 2)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {/* Always six weeks, so that nothing below moves when the month changes. */}
                  {Array.from({ length: 6 }, (_, week) => (
                    <tr key={week} className={cx(idle(first - before + week * 7, first, first + length - 1) && s.idle)}>
                      {Array.from({ length: 7 }, (_, i) => {
                        const n = week * 7 + i - before
                        const day = first + n
                        if (n < 0 || n >= length) return <td key={i} />
                        const fact = facts.get(day)
                        const ends = day === shown.from || day === shown.to
                        const inside = shown.from !== null && shown.to !== null && day >= shown.from && day <= shown.to && shown.from < shown.to
                        const old = was && !(was.from === from && was.to === to) && day >= was.from && day <= was.to
                        const dead = whyNot(day, next === 'to' && from !== null && (day >= from || fixed) ? 'to' : 'from', from, rules) !== null
                        const outside = (min !== undefined && day < min) || (max !== undefined && day > max)
                        const theirs = facts.get(day - 1)?.taken
                        // The name of whoever has the room stands once and runs along their nights. A price stands under each of them.
                        const same = (d: Day) => !!fact?.taken && facts.get(d)?.taken === fact.taken && facts.get(d)?.text === fact.text && !isPrice(fact.text)
                        const goesOn = i > 0 && n > 0 && same(day - 1)
                        let run = 1
                        while (i + run < 7 && n + run < length && same(day + run)) run++
                        return (
                          <td
                            key={i}
                            role="gridcell"
                            aria-selected={inside || ends}
                            className={cx(
                              inside && s.inside,
                              inside && day === shown.from && s.first,
                              inside && day === shown.to && s.last,
                              // At the edge of a week or a month it runs on.
                              inside && day !== shown.from && (i === 0 || n === 0) && s.before,
                              inside && day !== shown.to && (i === 6 || n === length - 1) && s.after,
                              old && s.was,
                              old && day === was.from && s.wasFirst,
                              old && day === was.to && s.wasLast,
                            )}
                          >
                            <button
                              type="button"
                              data-day={day}
                              tabIndex={day === stop ? 0 : -1}
                              aria-disabled={dead || undefined}
                              aria-current={day === today ? 'date' : undefined}
                              aria-label={fullDay(day) + (fact?.says || fact?.text ? `, ${fact.says || fact.text}` : fact?.full ? ', no room free' : '')}
                              className={cx(
                                s.day,
                                day === today && s.today,
                                (day === from || (day === to && !follows)) && s.chosen,
                                follows && day === over && s.over,
                                fact?.full && s.full,
                                fact?.quiet && s.quiet,
                                fact?.taken && s.taken,
                                fact?.taken && theirs && theirs !== fact.taken && s.another,
                                outside && s.outside,
                              )}
                            >
                              <span className={s.number}>{n + 1}</span>
                              {info && !goesOn && (
                                <span className={cx(s.text, run > 1 ? s.run : isPrice(fact?.text) && s.whole)} style={run > 1 ? ({ '--run': run } as CSSProperties) : undefined}>
                                  {/* With five digits a phone has no room for the sign, and the dearest nights would have no price. */}
                                  {longest > 6 ? fact?.text?.replace(SIGN, '') : fact?.text}
                                </span>
                              )}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        })}
      </div>
      <p className="sr" role="status">
        {cx(!mute && from !== null && `${sayDays({ from, to }, mode, today)}.`, half && 'Now choose the last day.')}
      </p>
      {told && <Note of={pressed} text={told} onClose={() => setTold(null)} />}
    </div>
  )
}

/** The twelve months of a year, in the place of the days. */
function Months({ year, here, lowest, highest, onPick }: { year: number; here: number; lowest: number; highest: number; onPick(month: number | null): void }) {
  const all = Array.from({ length: 12 }, (_, i) => year * 12 + i)
  const can = (month: number) => month >= lowest && month <= highest
  const stop = can(here) && all.includes(here) ? here : (all.find(can) ?? all[0])
  return (
    <div
      className={s.pick}
      onKeyDown={e => {
        const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key]
        if (!by) return
        e.preventDefault()
        const buttons = [...e.currentTarget.querySelectorAll('button')]
        buttons[buttons.indexOf(e.target as HTMLButtonElement) + by]?.focus()
      }}
    >
      <button type="button" className={s.name} aria-expanded="true" onClick={() => onPick(null)}>
        {year}
        <Icon name="up" />
      </button>
      <div className={s.twelve}>
        {all.map(month => (
          <button key={month} type="button" autoFocus={month === stop} tabIndex={month === stop ? 0 : -1} disabled={!can(month)} aria-current={month === here ? 'true' : undefined} onClick={() => onPick(month)}>
            {monthName(firstOf(month))}
          </button>
        ))}
      </div>
    </div>
  )
}
