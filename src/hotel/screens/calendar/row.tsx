'use client'
// One line of the calendar: the room, and a bar for everybody who has it.
import { memo, type CSSProperties } from 'react'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { Id, RoomState } from '@/core/types'
import { cx } from '@/ui/cx'
import { Glass } from '@/ui/glass'
import { Icon } from '@/ui/icon'
import { barOn, sameBars, saysOf, type Above, type Bar, type Row } from './grid'
import { nameIn } from './names'
import { leanOf } from './sight'
import s from './calendar.module.css'

const STATE: Record<RoomState, string> = { occupied: 'occupied', available: 'available', service: 'being prepared', closed: 'closed' }

/** The sign for how many people, and the one for a note, need this much space each. */
const SIGN = 26

/** Where a line stands. The style sheet knows how high the lines are. */
export const placeOf = (a: Above, i?: number) => ({ '--rooms': a.rooms, '--heads': a.heads, '--loose': a.loose, ...(i !== undefined && { '--i': i }) }) as CSSProperties
export const between = (from: number, to: number) => ({ '--from': from, '--to': to }) as CSSProperties

export interface LineProps {
  look: Look
  row: Extract<Row, { kind: 'room' | 'loose' }>
  i: number
  above: Above
  bars: readonly Bar[]
  /** null: the hotel has this room no longer. */
  state: RoomState | null
  /** The width of a night, in pixels. */
  col: number
  /** Where names may begin, in days. Of a bar that came earlier, only the rest can be seen. */
  edge: number
  origin: Day
  /** Where the cursor of the keyboard is. null: at the number of the room. undefined: in another line. */
  at: Day | null | undefined
  /** What is said about the empty night under it, and what stands in it. */
  night: string
  cost: string
  /** The booking that is open. */
  open: Id | null
  /** The bars that step back, by their keys, with a space on both sides of each. */
  pale: string
  /** A guest is in the hand, and this room takes them, or not. null: nobody is. */
  fit: boolean | null
  over: boolean
  /** The bar that was lifted from here. */
  gone: string | null
  /** The guest who is just coming, and is still on the way. */
  comes: Id | null
  /** The end of its closure is in the hand, and may stand where it is now, or not. */
  pulls: 'yes' | 'no' | null
}
const sameRow = (a: LineProps['row'], b: LineProps['row']) => a === b || (a.kind === 'room' && b.kind === 'room' ? a.room === b.room : a.kind === 'loose' && b.kind === 'loose' && a.key === b.key && a.first === b.first)
/** Nothing in it looks different. That the rest of the hotel has changed is no reason to draw it again. */
const same = (a: LineProps, b: LineProps) =>
  a.i === b.i && a.state === b.state && a.col === b.col && a.edge === b.edge && a.origin === b.origin && a.at === b.at && a.night === b.night && a.cost === b.cost && a.open === b.open && a.pale === b.pale && a.fit === b.fit && a.over === b.over && a.gone === b.gone && a.comes === b.comes && a.pulls === b.pulls &&
  a.above.rooms === b.above.rooms && a.above.heads === b.above.heads && a.above.loose === b.above.loose && sameRow(a.row, b.row) && sameBars(a.bars, b.bars)

export const Line = memo(function Line({ look, row, i, above, bars, state, col, edge, origin, at, night, cost, open, pale, fit, over, gone, comes, pulls }: LineProps) {
  const room = row.kind === 'room' ? row.room : null
  const closure = room && look.closure(room.id)?.id
  const on = typeof at === 'number' ? barOn(bars, at) : null
  return (
    <div role="row" aria-rowindex={i + 2} data-i={i} style={placeOf(above, i)} className={cx(s.row, !room && s.loose, fit !== null && (fit ? s.fit : s.no), over && s.over)}>
      <span className={s.ray} aria-hidden="true" />
      <div role="rowheader" aria-colindex={1} className={s.name}>
        {room ? (
          <a href={`?room=${encodeURIComponent(room.number)}`} data-room={room.id} tabIndex={at === null ? 0 : -1} draggable={false} aria-label={`Room ${room.number}, ${state ? STATE[state] : 'no longer in the hotel'}`}>
            <Glass state={state} size="dot" calm />
            <span className="one-line">{room.number}</span>
          </a>
        ) : (
          row.kind === 'loose' && row.first && <span className={cx(!bars.length && 'soft')}>No room yet</span>
        )}
      </div>
      {fit && <span className={s.takes} aria-hidden="true" />}
      {bars.map((b, n) => {
        const ends = b.over ? Math.max(b.to, look.today + look.time / 1440) : b.to
        const begun = b.from < edge && ends > edge
        const lean = col && leanOf(col)
        const wide = col && (ends - (begun ? edge : b.from)) * col - 3 - lean * 0.56
        // Whoever has no room yet is called by the whole name, also beyond the end of the bar, as far as the next one.
        const next = b.kind === 'loose' && col ? bars[n + 1] : undefined
        const space = next && (next.from - b.from) * col - 6 - lean * 0.56
        const name = b.kind !== 'loose' ? nameIn(b.text, wide) : space ? nameIn(b.text, space) : { text: b.text, cut: false, rest: wide ? (nameIn(b.text, wide)?.rest ?? 0) : 0 }
        const guests = b.booking && name && name.rest >= SIGN
        const noted = b.noted && name && name.rest >= (guests ? 2 * SIGN : SIGN - 6)
        return (
          <div
            key={b.key}
            role="gridcell"
            data-bar={b.key}
            aria-colindex={Math.max(0, b.from - 0.5 - origin) + 2}
            aria-colspan={Math.max(1, b.to - b.from)}
            aria-label={saysOf(look, b, room)}
            tabIndex={on === b ? 0 : -1}
            style={{ ...between(b.from, b.to), ...((begun || (space && name?.cut)) && ({ '--wide': `${(space || wide) + lean * 0.56}px` } as CSSProperties)) }}
            className={cx(s.bar, s[b.kind], b.over && s.late, open !== null && b.booking?.id === open && s.open, pale.includes(` ${b.key} `) && s.pale, gone === b.key && s.gone, comes !== null && b.booking?.id === comes && s.comes, closure === b.key && pulls && s[pulls === 'yes' ? 'pulled' : 'stuck'])}
          >
            {name && (
              <span className={cx(s.who, name.cut && s.cut)}>
                {/* The number stands in the style sheet, because whoever listens hears it with the name of the bar. */}
                {guests && (
                  <span className={s.guests} data-n={b.booking!.people}>
                    <Icon name="guest" />
                  </span>
                )}
                {name.text}
                {noted && <Icon name="note" />}
              </span>
            )}
            {room && closure === b.key && <i data-end={room.id} className={s.end} aria-hidden="true" />}
          </div>
        )
      })}
      {typeof at === 'number' && !on && <div role="gridcell" data-night={at} aria-colindex={at - origin + 2} aria-label={night} tabIndex={0} style={between(at + 0.5, at + 1.5)} className={s.night}>{cost}</div>}
    </div>
  )
}, same)
