'use client'
// Which bookings are in the list: when, who still has to pay, how it stands with them, and where they came from.
import { useRef, useState } from 'react'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import { HORIZON } from '@/core/types'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Days } from '@/ui/days'
import { PopoverOf, type Action } from '@/ui/float'
import { usePhone } from '@/ui/phone'
import { One } from '../../parts/one'
import { COLUMNS, STATES, TIMES, withColumn, withStatus, withTime, type Column, type Dates, type Filter, type Status } from './filter'
import { datesOf } from './list'
import s from './bookings.module.css'

const ORDERS = { guest: 'By name', room: 'By room', arrives: 'By arrival', leaves: 'By leaving', status: 'By status', source: 'By source', total: 'By total', pay: 'By what is to pay' } satisfies Record<Column, string>

export interface ControlsProps {
  look: Look
  f: Filter
  sources: readonly string[]
  /** Nobody was here before this day. */
  began: Day
  onChange(f: Filter): void
}
export function Controls({ look, f, sources, began, onChange }: ControlsProps) {
  const dates = typeof f.time === 'object' ? f.time : null
  const own = useRef<HTMLSpanElement>(null)
  const [choosing, setChoosing] = useState(false)
  /** What opened the calendar was a line of a menu, and that is gone. The cursor goes back to the button of the menu. */
  const show = (open: boolean) => {
    setChoosing(open)
    if (!open) setTimeout(() => own.current?.querySelector('button')?.focus({ preventScroll: true }))
  }
  const times: Action[] = [
    ...(Object.keys(TIMES) as (keyof typeof TIMES)[]).map(t => ({ key: t, text: TIMES[t], now: f.time === t, onPick: () => onChange(withTime(f, t)) })),
    { key: 'dates', text: 'Choose dates', now: !!dates, onPick: () => setChoosing(true) },
  ]
  return (
    <div className={s.controls}>
      <span ref={own}>
        <One label="When" text={dates ? datesOf(dates, look.today) : TIMES[f.time as keyof typeof TIMES]} on={f.time !== 'next'} actions={times} />
      </span>
      <PopoverOf of={own} open={choosing} onOpen={show} label="Choose dates" place="bottom start">
        <Between
          look={look}
          was={dates}
          began={began}
          onChange={time => {
            show(false)
            onChange(withTime(f, time))
          }}
        />
      </PopoverOf>
      <Button aria-pressed={f.pay} className={cx(f.pay && s.on)} onClick={() => onChange({ ...f, pay: !f.pay })}>
        <span className={s.word} data-text="To pay">
          To pay
        </span>
      </Button>
      <One
        label="Status"
        text={f.status ? STATES[f.status] : 'Every status'}
        on={!!f.status}
        actions={[{ key: '', text: 'Every status', now: !f.status, onPick: () => onChange(withStatus(f, null)) }, ...(Object.keys(STATES) as Status[]).map(x => ({ key: x, text: STATES[x], now: f.status === x, onPick: () => onChange(withStatus(f, x)) }))]}
      />
      <One
        label="Came from"
        text={f.source ?? 'Every source'}
        on={!!f.source}
        actions={[{ key: ' ', text: 'Every source', now: !f.source, onPick: () => onChange({ ...f, source: null }) }, ...sources.map(x => ({ key: x, text: x, now: f.source === x, onPick: () => onChange({ ...f, source: x }) }))]}
      />
      <span className={s.order}>
        <One label="Order" text={ORDERS[f.sort.by]} actions={COLUMNS.map(c => ({ key: c, text: ORDERS[c], second: f.sort.by === c ? 'Once more turns the list over' : undefined, now: f.sort.by === c, onPick: () => onChange(withColumn(f, c)) }))} />
      </span>
    </div>
  )
}

/** The first and the last day. The list changes when both are there. */
function Between({ look, was, began, onChange }: { look: Look; was: Dates | null; began: Day; onChange(dates: Dates): void }) {
  const phone = usePhone()
  const [from, setFrom] = useState<Day | null>(null)
  return (
    <>
      <p className={cx('small soft', s.hint)}>{from === null ? 'Choose the first day.' : 'Choose the last day, or the same one again.'}</p>
      <Days mode="span" from={from} to={null} was={was} today={look.today} min={began} max={look.today + HORIZON} months={phone ? 1 : 2} label="Dates of the list" mute onChange={(a, b) => (a !== null && b !== null ? onChange({ from: a, to: b }) : setFrom(a))} />
    </>
  )
}
