'use client'
// Which nights the report is about: some that have a name, or any two that somebody presses.
import { useRef, useState } from 'react'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import { HORIZON } from '@/core/types'
import { Button } from '@/ui/button'
import { Days } from '@/ui/days'
import { Menu, PopoverOf } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { usePhone } from '@/ui/phone'
import { beginsAt, datesOf, MOST, nameOf, periodOf, PRESETS, shifted, stepText, whyNot, type Chosen, type Period, type Preset } from './view'
import s from './reports.module.css'

interface Props {
  look: Look
  chosen: Chosen
  onPreset(p: Preset): void
  onPeriod(p: Period): void
}
export function PeriodButtons({ look, chosen, onPreset, onPeriod }: Props) {
  const [open, setOpen] = useState(false)
  const at = useRef<HTMLSpanElement>(null)
  const { today } = look
  const arrow = (by: 1 | -1) => (
    <Button round aria-label={stepText(chosen, by)} title={stepText(chosen, by)} why={whyNot(look, chosen, by)} onClick={() => onPeriod(shifted(chosen, by))}>
      <Icon name={by < 0 ? 'back' : 'next'} />
    </Button>
  )
  return (
    <span className={s.period} ref={at}>
      {arrow(-1)}
      <Menu
        label="Which nights"
        button={
          <Button className={s.menu}>
            {nameOf(chosen, today)}
            <Icon name="down" />
          </Button>
        }
        actions={[
          ...(Object.keys(PRESETS) as Preset[]).map(p => ({ key: p, text: PRESETS[p], second: datesOf(periodOf(p, today), today), now: p === chosen.preset, onPick: () => onPreset(p) })),
          { key: 'own', text: 'Other nights', now: !chosen.preset, onPick: () => setOpen(true) },
        ]}
      />
      {arrow(1)}
      <PopoverOf of={at} open={open} onOpen={setOpen} label="Other nights" place="bottom start">
        {close => (
          <Own
            look={look}
            onPeriod={p => {
              close()
              onPeriod(p)
            }}
          />
        )}
      </PopoverOf>
    </span>
  )
}

/** Any two days. words: what is asked for first and then. */
export function Own({ look, onPeriod, words = ['Press the first night.', 'Now the last night.'], max = look.today + HORIZON }: Pick<Props, 'look' | 'onPeriod'> & { words?: readonly [string, string]; max?: Day }) {
  const phone = usePhone()
  const { today } = look
  const [from, setFrom] = useState<Day | null>(null)
  const [last, setLast] = useState<Day | null>(null)
  const [why, setWhy] = useState('')
  return (
    <div className={s.own}>
      <p>{why || words[from === null ? 0 : 1]}</p>
      <p className="sr" role="status">
        {why}
      </p>
      <Days
        mode="span"
        from={from}
        to={last}
        today={today}
        min={beginsAt(look)}
        max={max}
        months={phone ? 1 : 2}
        label={words[0].replace(/^Press the first (\w+)\.$/, 'The $1s')}
        mute
        onChange={(a, b) => {
          setWhy('')
          setFrom(a)
          setLast(b)
          if (a === null || b === null) return
          if (b - a < MOST) return onPeriod({ from: a, to: b + 1 })
          setLast(null)
          setWhy(`That is more than ${MOST} nights. Press an earlier last night.`)
        }}
      />
    </div>
  )
}
