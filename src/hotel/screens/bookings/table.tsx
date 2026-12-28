'use client'
// One line for each booking, under the names of the columns. The name of the guest is the link, and it covers the whole line.
import { useMemo, useRef, useState, type SyntheticEvent } from 'react'
import { flushSync } from 'react-dom'
import type { Look } from '@/core/look'
import type { Booking } from '@/core/types'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { useApp, useLook, usePlace } from '../../app'
import { Go, isPlain } from '../../frame/go'
import { Rows } from '../../parts/rows'
import { useSteady } from '../../parts/steady'
import { COLUMNS, withColumn, withStatus, type Column, type Filter } from './filter'
import { wordsOf, type DayText, type Item } from './list'
import s from './bookings.module.css'

const HEADS: Record<Column, string> = { guest: 'Guest', room: 'Room', arrives: 'Arrives', leaves: 'Leaves', status: 'Status', source: 'Came from', total: 'Total', pay: 'To pay' }

export interface TableProps {
  look: Look
  items: readonly Item[]
  f: Filter
  /** The same list for as long as this stays the same. */
  name: string
  /** The same, whatever older ones have come to its end. */
  view: string
  onChange(f: Filter): void
}
export function Table({ look, items, f, name, view, onChange }: TableProps) {
  const { theatre } = useApp()
  const list = useSteady(items, name)
  const rows = useMemo(() => list.rows.map(x => x.row), [list.rows])
  const gone = useMemo(() => new Set(list.rows.flatMap(x => (x.gone ? [x.row.id] : []))), [list.rows])
  // The room of the line that somebody points at lights up in the hotel.
  const point = (e: SyntheticEvent) => theatre.point((e.target as Element).closest('li')?.querySelector<HTMLElement>('[data-room]')?.dataset.room ?? null)
  const quiet = () => theatre.point(null)
  const goTo = useRef<(key: string) => void>(null)
  /** Whoever wants to see the new one is taken to it, wherever its place in the list is. */
  const renew = () => {
    const known = new Set(rows.map(r => r.id))
    const first = items.find(x => x.kind === 'booking' && !known.has(x.id))
    flushSync(list.renew)
    if (first) goTo.current?.(first.id)
  }
  return (
    <>
      {list.more > 0 && (
        <div className={s.fresh}>
          <button type="button" onClick={renew}>
            {list.more === 1 ? '1 new booking' : `${list.more} new bookings`}
          </button>
        </div>
      )}
      <div role="table" aria-label="Bookings" aria-rowcount={rows.length + 1} aria-colcount={COLUMNS.length}>
        <div role="rowgroup" className={s.heads}>
          <div role="row" aria-rowindex={1} className={cx(s.line, s.names)}>
            {COLUMNS.map(c => {
              const now = f.sort.by === c
              return (
                <span key={c} role="columnheader" aria-sort={now ? (f.sort.down ? 'descending' : 'ascending') : undefined} className={s[c]}>
                  <button type="button" className={cx(now && s.by)} onClick={() => onChange(withColumn(f, c))}>
                    <span data-text={HEADS[c]}>{HEADS[c]}</span>
                    {now && <Icon name={f.sort.down ? 'down' : 'up'} />}
                  </button>
                </span>
              )
            })}
          </div>
        </div>
        <div {...list.bind} className={cx(rows[0]?.kind === 'head' && s.needs)} onPointerMove={list.bind.onPointerEnter} onPointerOver={point} onPointerOut={quiet} onFocusCapture={point} onBlurCapture={quiet}>
          <Rows key={view} goTo={goTo} label="Bookings" cells={1} rows={rows} keyOf={x => x.id} isHead={x => x.kind === 'head'} rowClass={x => cx(s.row, x.kind === 'booking' ? s.line : s.group, x.kind === 'head' && s.head, gone.has(x.id) && s.gone)}>
            {x =>
              x.kind === 'booking' ? (
                <Line look={look} b={x.b} />
              ) : (
                <span role="cell" aria-colspan={COLUMNS.length}>
                  {x.kind === 'head' ? (
                    <>
                      {x.text}
                      {x.n !== null && <span> {x.n}</span>}
                    </>
                  ) : (
                    <button type="button" data-row="" onClick={() => onChange(x.need === 'unplaced' ? withStatus(f, 'unplaced') : { ...f, pay: true })}>
                      Show all {x.n}
                    </button>
                  )}
                </span>
              )
            }
          </Rows>
        </div>
      </div>
    </>
  )
}

const Date = ({ day }: { day: DayText }) => (
  <>
    {day.week && <span className={s.week}>{day.week} </span>}
    {day.week ? day.date : <span className={s.today}>{day.date}</span>}
  </>
)

function Line({ look, b }: { look: Look; b: Booking }) {
  const { store, places } = useApp()
  const live = useLook()
  const { params } = usePlace()
  const [busy, setBusy] = useState(false)
  const w = wordsOf(look, b)
  const room = look.roomOf(b)
  const open = params.b === String(b.ref)
  /** Whoever was here long ago is fetched first, so that the panel opens with everything in it. */
  const old = !live.booking(b.id)
  const bring = () => old && void store.bring(b.id).catch(() => {})
  return (
    <>
      <span role="cell" className={cx(s.guest, w.off && s.off)}>
        <Go
          open={{ b: b.ref }}
          data-row=""
          data-room={room && !room.retired ? room.id : undefined}
          className={cx(s.name, (open || busy) && s.open)}
          title={w.name}
          aria-label={w.says}
          aria-current={open || undefined}
          onPointerDown={bring}
          onClick={e => {
            if (!old || !isPlain(e)) return
            e.preventDefault()
            setBusy(true)
            const show = () => {
              setBusy(false)
              places.open({ b: b.ref })
            }
            // Without a connection the panel says what is missing.
            void store.bring(b.id).then(show, show)
          }}
        >
          {w.name}
        </Go>
        <span className={s.more}>{w.people}</span>
      </span>
      <span role="cell" className={cx(s.room, w.off && s.off)}>
        {w.loose ? (
          <>
            <span className={s.wide}>None yet</span>
            <span className={s.slim}>No room yet</span>
          </>
        ) : (
          w.room
        )} <span className={s.more} title={w.type}>
          {w.type}
        </span>
      </span>
      <span role="cell" className={cx(s.arrives, w.off && s.off)}>
        <Date day={w.arrives} />
      </span>
      <span role="cell" className={cx(s.leaves, w.off && s.off)}>
        <Date day={w.leaves} /> <span className={s.more}>{w.nights}</span>
      </span>
      <span role="cell" className={cx(s.status, w.late && s.late)}>
        {w.status}
      </span>
      <span role="cell" className={s.source}>
        {w.source}
      </span>
      <span role="cell" className={cx(s.total, w.off && s.off)}>
        {w.total}
      </span>
      <span role="cell" className={s.pay}>
        {w.pay}
        {w.owes && <span className={s.slim}> to pay</span>}
      </span>
    </>
  )
}
