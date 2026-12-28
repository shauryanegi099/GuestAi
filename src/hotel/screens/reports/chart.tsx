'use client'
// How full the hotel was, one glass for every night. Whoever points at one reads its numbers above it, and the hotel at the top shows that night. A press opens the calendar there.
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { iso } from '@/core/days'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { useFinger } from '@/ui/phone'
import { useApp } from '../../app'
import { Go, isPlain } from '../../frame/go'
import { barLabel, barSays, fullest, isNight, paramsOf, type Bar } from './view'
import s from './reports.module.css'

const vars = (v: Record<`--${string}`, number>) => v as CSSProperties
const WEEK = 7

interface Props {
  bars: readonly Bar[]
  code: string
  /** The one somebody points at, or has touched. null: nobody does. */
  onPoint(i: number | null): void
  point: number | null
  /** Before the first one, and after the last one. */
  onStep(by: 1 | -1): void
  /** Other nights are on their way. */
  waits: string | null
  empty?: boolean
}
export function Chart({ bars, code, point, onPoint, onStep, waits, empty }: Props) {
  const { places } = useApp()
  const finger = useFinger()
  const row = useRef<HTMLDivElement>(null)
  const at = Math.min(point ?? fullest(bars), bars.length - 1)
  const [tab, setTab] = useState(at)
  /** The last press came from a finger. The first touch only shows the numbers. */
  const touched = useRef(false)
  /** The keyboard has gone over the edge, and goes on in the nights beside these. */
  const goesOn = useRef<'first' | 'last' | null>(null)
  const key0 = bars[0]?.from
  useLayoutEffect(() => {
    const end = goesOn.current
    goesOn.current = null
    if (end) (row.current?.children[end === 'first' ? 0 : row.current.children.length - 1] as HTMLElement | undefined)?.focus()
  }, [key0])

  const under = (e: PointerEvent) => {
    const r = row.current!.getBoundingClientRect()
    onPoint(Math.max(0, Math.min(bars.length - 1, Math.floor(((e.clientX - r.left) / r.width) * bars.length))))
  }
  const onKey = (e: KeyboardEvent, i: number) => {
    const big = bars.length > 14 ? WEEK : bars.length
    const to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageUp: i - big, PageDown: i + big, Home: 0, End: bars.length - 1 }[e.key]
    if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    touched.current = false
    if (to < 0 || to >= bars.length) {
      goesOn.current = to < 0 ? 'last' : 'first'
      return onStep(to < 0 ? -1 : 1)
    }
    ;(row.current!.children[to] as HTMLElement).focus()
  }
  const open = (b: Bar) => (isNight(b) ? { to: 'calendar' as const, params: { day: iso(b.from) } } : { to: 'reports' as const, params: paramsOf(b) })
  /** There is room for every date. Otherwise the one that is chosen needs the room beside it. */
  const few = bars.length < 15
  const now = bars[at]
  const said = now && barSays(now, code)
  const tip = now && said && (
    <>
      <b>{said.full}</b> <span>{[now.name, said.rest].filter(Boolean).join(', ')}</span>
    </>
  )
  const x = vars({ '--x': bars.length > 1 ? at / (bars.length - 1) : 0.5 })
  return (
    <div className={cx(s.chart, waits && s.waits)} style={vars({ '--many': bars.length })} data-finger={finger || undefined}>
      <div className={s.above}>
        {waits ? (
          <p className="soft late">{waits}</p>
        ) : empty || !now ? null : finger ? (
          <Go {...open(now)} className={s.tip} style={x}>
            {tip}
            <Icon name="next" />
          </Go>
        ) : (
          <p className={s.tip} style={x} aria-hidden="true">
            {tip}
          </p>
        )}
      </div>
      <div
        ref={row}
        role="group"
        aria-label="How full the hotel is, night by night"
        className={s.bars}
        onPointerDown={e => {
          touched.current = e.pointerType !== 'mouse'
          if (!touched.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          under(e)
        }}
        onPointerMove={e => {
          if (e.pointerType === 'mouse' || e.buttons) under(e)
        }}
        onPointerLeave={e => e.pointerType === 'mouse' && onPoint(null)}
      >
        {bars.map((b, i) => {
          const [sold, shut] = b.rooms ? [Math.min(1, b.sold / b.rooms), b.closed / b.rooms] : [0, 0]
          return (
            <Go
              key={i}
              {...open(b)}
              data-bar=""
              tabIndex={i === Math.min(tab, bars.length - 1) ? 0 : -1}
              aria-label={barLabel(b, code)}
              className={cx(s.bar, i === at && !empty && s.chosen, b.when === 'ahead' && s.ahead, b.when === 'now' && isNight(b) && s.tonight, b.weekend && s.weekend, !b.rooms && !empty && s.none)}
              onKeyDown={e => onKey(e, i)}
              onFocus={e => {
                setTab(i)
                if (e.currentTarget.matches(':focus-visible')) onPoint(i)
              }}
              // A finger that leaves for the words above still means this night.
              onBlur={() => !touched.current && onPoint(null)}
              onClick={e => {
                if (touched.current && e.detail) return e.preventDefault()
                if (isNight(b) || !isPlain(e)) return
                // Back leads from this month to the year again.
                e.preventDefault()
                places.into({ ...paramsOf(b), show: null })
              }}
            >
              <i style={vars({ '--sold': sold, '--shut': shut, '--i': i })}>
                <u />
                <s />
              </i>
              <span data-marked={(b.marked && (few || Math.abs(i - at) !== 1)) || undefined}>
                {b.label}
                {b.month && ' '}
                {b.month && <em>{b.month}</em>}
              </span>
            </Go>
          )
        })}
      </div>
    </div>
  )
}
