'use client'
// The nights on the screen as the headline of a page, and the buttons that move them. The calendar and the prices have the same ones.
import type { ReactNode } from 'react'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import { Button } from '@/ui/button'
import { Days, type DaysProps } from '@/ui/days'
import { Menu, Popover } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { usePhone } from '@/ui/phone'
import { useAwake, useMedia } from '../../use-media'
import { isView, NIGHTS, titleOf, type View } from './grid'
import type { Sight } from './sight'
import s from './calendar.module.css'

const WEEK = 7
export const VIEWS: Record<View, string> = { week: '1 week', two: '2 weeks', month: '1 month' }

/** How many nights somebody wants to see is remembered on this computer. */
export function viewsAt(at: string) {
  const told = new Set<() => void>()
  return {
    subscribe: (f: () => void) => {
      told.add(f)
      return () => void told.delete(f)
    },
    get(): View | null {
      try {
        const v = localStorage.getItem(at)
        return isView(v) ? v : null
      } catch {
        return null
      }
    },
    set(v: View) {
      try {
        localStorage.setItem(at, v)
      } catch {
        // Then it counts for this visit only: it stands in the address too.
      }
      for (const f of told) f()
    },
  }
}

/** A day of the calendar that opens beside something. */
export function GoTo({ button, look, from, min, max, info, onGo }: { button: ReactNode; look: Look; from: Day; min: Day; max: Day; info?: DaysProps['info']; onGo(day: Day): void }) {
  const phone = usePhone()
  return (
    <Popover label="Go to a date" place="bottom start" button={button as never}>
      {close => (
        <Days
          mode="day"
          from={from}
          to={null}
          today={look.today}
          min={min}
          max={max}
          months={phone ? 1 : 2}
          label="Go to a date"
          mute
          info={info}
          onChange={day => {
            if (day === null) return
            onGo(day)
            close()
          }}
        />
      )}
    </Popover>
  )
}

interface Part {
  look: Look
  sight: Sight
  view: View | null
  /** So many nights the style sheet shows in a narrow window, when nobody has chosen. */
  narrow?: View
  onGo(day: Day): void
}
/** "24 December to 6 January". Pressing it leads to any date. */
export function DateTitle({ look, sight, view, narrow = 'two', info, onGo }: Part & { info?: DaysProps['info'] }) {
  const brief = useMedia('(max-width: 900px)')
  const { first, nights, measured } = useStore(sight.state, useShallow(x => ({ first: x.first, nights: x.nights, measured: x.col > 0 })))
  const { today } = look
  return (
    <GoTo
      look={look}
      from={first}
      min={sight.origin}
      max={sight.end - 1}
      info={info}
      onGo={onGo}
      button={
        <button type="button" className={s.dates} title="Go to a date">
          {measured ? (
            titleOf(first, first + nights - 1, today, brief)
          ) : (
            // Nobody on the server knows how wide the window is, so it says all of them and the style sheet chooses.
            <>
              <span className={s.wide}>{titleOf(first, first + NIGHTS[view ?? 'two'] - 1, today)}</span>
              <span className={s.mid}>{titleOf(first, first + NIGHTS[view ?? narrow] - 1, today, true)}</span>
              <span className={s.slim}>{titleOf(first, first + NIGHTS[view ?? 'week'] - 1, today, true)}</span>
            </>
          )}
          <Icon name="down" />
        </button>
      }
    />
  )
}

/** Back, Today, on, and how many nights stand side by side. begins: why it goes no further back. */
export function DateButtons({ look, sight, view, narrow = 'two', begins, onGo, onView }: Part & { begins?: string; onView(view: View): void }) {
  const phone = usePhone()
  const brief = useMedia('(max-width: 900px)')
  const awake = useAwake()
  const start = useStore(sight.state, x => x.first <= sight.origin)
  const shown = view ?? (phone ? 'week' : brief ? narrow : 'two')
  return (
    <>
      <Button round aria-label="7 nights back" why={begins && start ? begins : null} onClick={() => sight.page(-WEEK)}>
        <Icon name="back" />
      </Button>
      <Button keys="T" onClick={() => onGo(look.today)}>
        Today
      </Button>
      <Button round aria-label="7 nights on" onClick={() => sight.page(WEEK)}>
        <Icon name="next" />
      </Button>
      <Menu
        label="How many nights"
        button={
          <Button className={s.menu}>
            {awake ? (
              VIEWS[shown]
            ) : (
              <>
                <span className={s.wide}>{VIEWS[view ?? 'two']}</span>
                <span className={s.mid}>{VIEWS[view ?? narrow]}</span>
                <span className={s.slim}>{VIEWS[view ?? 'week']}</span>
              </>
            )}
            <Icon name="down" />
          </Button>
        }
        actions={(Object.keys(VIEWS) as View[]).map(v => ({ key: v, text: VIEWS[v], now: v === shown, onPick: () => onView(v) }))}
      />
    </>
  )
}
