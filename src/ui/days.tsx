'use client'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { fullDay, sayTime, shortDay, type Day, type Minutes } from '@/core/days'
import { useAuto } from './auto'
import { Days, type DaysProps } from './calendar'
import { cx } from './cx'
import { Around, Box, Field, inputClass, ring, whole, type FieldProps } from './field'
import { Fold } from './fold'
import { Icon } from './icon'
import { Ask, useMeant, type Answer } from './meant'
import { takeCursor, useFresh } from './press'
import { sayDays, whyNot, type End, type Span } from './span'
import { show } from './still'
import s from './days.module.css'

export { Days, type DaysProps } from './calendar'
export { sayDays, type DayInfo, type End, type Mode, type Span } from './span'
export type { Answer } from './meant'

export interface DaysFieldProps extends Omit<DaysProps, 'end' | 'onEnd' | 'mute' | 'id'> {
  /** What the two ends are called: "Arrives" and "Leaves", "Closed from" and "Open again on". One is enough for one day. */
  labels: readonly [first: string, last?: string]
  /** What a typed text means. */
  read(text: string, which: End): Answer<Day>
  /** Another sentence below the fields than "Fri 8 to Sun 10 Jan, 2 nights". null: the usual one. */
  says?(span: Span): string | null
  /** Stands there until something is chosen. */
  hint?: ReactNode
  error?: string | null
  /** The calendar is open from the beginning. */
  opened?: boolean
  autoFocus?: boolean
  className?: string
}

/** Two days, typed or pressed. What was understood stands in words below, and the calendar opens in its place under that. */
export function DaysField({ labels, read, says, hint = 'For example 8 jan, friday or +3', error, opened = false, autoFocus, className, ...days }: DaysFieldProps) {
  const { from, to, onChange, mode = 'stay', today, min, max, fixed = false } = days
  const id = useId()
  // A typed day without a room is handed on: the page knows the closest thing that works.
  const rules = { mode, today, min, max, order: days.order }
  const [open, setOpen] = useState(opened)
  const tooSoon = useFresh(String(open))
  /** Which end the next press in the calendar chooses. */
  const [end, setEnd] = useState<End | null>(null)
  // The first touch opens the calendar, the second one brings the keys of the phone.
  const [touch, setTouch] = useState<'calendar' | 'keys' | null>(null)
  /** The last day and the number of nights before they began to type a new first day. It moves the last one along, so their number stays. While it cannot be read, the last one is where it was. */
  const was = useRef<{ to: Day; nights: number } | null>(null)

  const readEnd = (which: End) => (text: string) => {
    const r = read(text, which)
    if (!('ok' in r) || !r.ok) return r
    const why = whyNot(r.value, which, from, rules)
    return why ? { ok: false as const, error: why } : r
  }
  const say = (day: Day) => shortDay(day, today)
  const first = useMeant({
    value: from,
    say,
    read: readEnd('from'),
    onChange(day) {
      if (!first.typing) was.current = from !== null && to !== null ? { to, nights: to - from } : null
      const old = was.current
      const moved = old === null ? to : day === null ? old.to : Math.min(day + old.nights, max ?? Infinity)
      onChange(day, mode === 'day' ? day : moved)
    },
  })
  const last = useMeant({
    value: to,
    say,
    read: readEnd('to'),
    onChange(day) {
      was.current = null
      onChange(from, day)
    },
  })

  const ends = mode === 'day' ? (['from'] as const) : (['from', 'to'] as const)
  const start = fixed ? 'to' : 'from'
  const auto = useAuto(`${id}${start}`, autoFocus)
  const next: End = fixed ? 'to' : from === null ? 'from' : (end ?? 'from')
  const asked = first.ask ? ({ values: first.ask, of: first, which: 'from' } as const) : last.ask ? ({ values: last.ask, of: last, which: 'to' } as const) : null
  // A new first day after the old last one. While they type it is no mistake yet.
  const crossed = to !== null && mode !== 'day' ? whyNot(to, 'to', from, { ...rules, min: undefined, max: undefined }) : null
  const wrong = first.error ?? last.error ?? (first.typing ? null : crossed) ?? (error ? (first.wrong ?? last.wrong ?? error) : null)
  const one = (which: 0 | 1, day: Day) => `${labels[which] ?? ''} ${say(day)}`
  const usual = () => (mode === 'day' ? fullDay(from!) : from === null ? one(1, to!) : to === null || crossed ? one(0, from) : sayDays({ from, to }, mode, today))
  const words = from === null && to === null ? null : ((crossed ? null : says?.({ from, to })) ?? usual())

  const input = (which: End) => document.getElementById(`${id}${which}`)
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return
    e.preventDefault()
    e.stopPropagation()
    setOpen(false)
    if (!(e.target instanceof HTMLInputElement)) input(next)?.focus()
  }
  return (
    <div
      className={cx(s.field, className)}
      onKeyDown={onKeyDown}
      // Open, and all of it on the screen.
      onTransitionEnd={e => {
        if (open && e.propertyName === 'grid-template-rows' && e.target === e.currentTarget.lastElementChild) show(e.currentTarget)
      }}
    >
      <div className={cx(s.ends, ends.length === 2 && s.two)}>
        {ends.map(which => {
          const meant = which === 'from' ? first : last
          const label = (which === 'from' ? labels[0] : labels[1]) ?? ''
          if (which === 'from' && fixed)
            return (
              <div key={which}>
                <p className={s.name}>{label}</p>
                <p className={s.stands}>{from === null ? '' : say(from)}</p>
              </div>
            )
          return (
            <Around key={which} id={`${id}${which}`} label={<span className={cx(open && next === which && ends.length === 2 && s.next)}>{label}</span>}>
              <Box
                end={
                  which === ends.at(-1) && (
                    <button
                      type="button"
                      id={`${id}toggle`}
                      className={s.toggle}
                      aria-label={open ? 'Close the calendar' : 'Open the calendar'}
                      aria-expanded={open}
                      aria-controls={`${id}calendar`}
                      // Whoever is typing goes on typing.
                      onMouseDown={e => e.preventDefault()}
                      onClick={e => {
                        takeCursor(e.currentTarget)
                        if (!tooSoon()) setOpen(!open)
                      }}
                    >
                      <Icon name={open ? 'up' : 'down'} />
                    </button>
                  )
                }
              >
                <input
                  id={`${id}${which}`}
                  className={inputClass}
                  autoComplete="off"
                  {...(which === start && auto)}
                  spellCheck={false}
                  inputMode={touch === 'calendar' ? 'none' : undefined}
                  value={meant.text}
                  onChange={e => meant.set(e.target.value)}
                  onMouseDown={whole.onMouseDown}
                  onFocus={e => {
                    whole.onFocus(e)
                    setEnd(which)
                  }}
                  onBlur={() => (whole.onBlur(), meant.leave())}
                  onPointerDown={e => setTouch(e.pointerType !== 'touch' ? null : open && document.activeElement === e.currentTarget ? 'keys' : 'calendar')}
                  onClick={e => {
                    setOpen(true)
                    // An iPhone only looks at this when the cursor enters.
                    if (touch !== 'keys') return
                    e.currentTarget.blur()
                    e.currentTarget.focus()
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') understood(e.currentTarget, meant)
                    if (e.key !== 'ArrowDown') return
                    e.preventDefault()
                    setOpen(true)
                    // The calendar is only there in the next moment.
                    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[id="${id}calendar"] [data-day][tabindex="0"]`)?.focus())
                  }}
                  aria-invalid={(which === 'from' ? first.error : last.error) ? true : undefined}
                  aria-describedby={`${id}says`}
                />
                {ring}
              </Box>
            </Around>
          )
        })}
      </div>
      <div id={`${id}says`} className={cx(s.says, !asked && !!wrong && s.wrong, !asked && !wrong && !words && s.hint)} aria-live="polite">
        {asked ? (
          <Ask
            values={asked.values}
            say={say}
            onTake={day => {
              asked.of.take(day)
              input(asked.which)?.focus()
            }}
          />
        ) : (
          (wrong ?? words ?? hint)
        )}
      </div>
      <Fold open={open} back={`${id}toggle`} id={`${id}calendar`}>
        {open && (
          <div className={s.calendar}>
            <Days {...days} end={next} onEnd={e => setEnd(e === 'to' ? 'to' : null)} mute />
          </div>
        )}
      </Fold>
    </div>
  )
}

/** Enter: what was understood is written out and chosen as a whole, so what they type next takes its place. What was not understood stays, to be put right. */
function understood(field: HTMLInputElement, meant: { leave(): void; wrong: string | null; ask: unknown }) {
  flushSync(meant.leave)
  if (meant.wrong === null && !meant.ask) field.select()
}
/** The text as it was when the hand last rested. What stands below a field would come and go with every letter otherwise, and everything under it would jump. */
function useRested(text: string) {
  const [rested, setRested] = useState(text)
  useEffect(() => {
    const timer = setTimeout(setRested, 350, text)
    return () => clearTimeout(timer)
  }, [text])
  return rested
}

export interface TimeFieldProps extends Omit<FieldProps, 'value' | 'onChange' | 'type'> {
  value: Minutes | null
  onChange(value: Minutes | null): void
  /** What a typed text means: "3 pm", "15:00", "half past three". */
  read(text: string): Answer<Minutes>
}
export function TimeField({ value, onChange, read, error, hint, ...rest }: TimeFieldProps) {
  const id = useId()
  const time = useMeant({ value, say: sayTime, read, onChange })
  const rested = useRested(time.text)
  const seen = time.typing && rested.trim() ? read(rested) : null
  const asks = seen && 'ask' in seen ? seen.ask : null
  return (
    <Field
      autoComplete="off"
      spellCheck={false}
      anew
      id={id}
      {...rest}
      value={time.text}
      onChange={time.set}
      onBlur={e => (time.leave(), rest.onBlur?.(e))}
      onKeyDown={e => (e.key === 'Enter' && understood(e.currentTarget, time), rest.onKeyDown?.(e))}
      error={time.ask ? null : (time.error ?? (error ? (time.wrong ?? error) : null))}
      says={
        asks ? (
          <Ask
            values={asks}
            say={sayTime}
            onTake={t => {
              time.take(t)
              document.getElementById(rest.id ?? id)?.focus()
            }}
          />
        ) : (
          (seen && 'ok' in seen && seen.ok && sayTime(seen.value)) || rest.says
        )
      }
      hint={hint}
    />
  )
}
