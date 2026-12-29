'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Day, Minutes } from '@/core/days'
import type { Look } from '@/core/look'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { useApp, useLook } from '../../app'
import { Go } from '../../frame/go'
import { Act } from '../../parts/act'
import { useSteady } from '../../parts/steady'
import { emptyText, listOf, nights, sorted, type Row, type Sort, type Tab } from './lists'
import s from './today.module.css'

/** More are one press away. */
const FEW = 12
const GONE: Partial<Record<Tab, string>> = { arriving: 'Checked in', leaving: 'Checked out', unplaced: 'Has a room now' }
/** What the columns of a list are about: the time, and what is open. */
const HEADS: Record<Exclude<Tab, 'nights'>, [string, string]> = {
  arriving: ['Arrives', 'Still missing'], missed: ['Expected', 'To pay'], leaving: ['Leaves by', 'To pay'], staying: ['Until', 'To pay'], new: ['From', 'Price'], unplaced: ['From', ''], cancelled: ['From', 'To pay'],
}

export function List({ tab, to, sort, onSort }: { tab: Exclude<Tab, 'nights'>; to: Minutes; sort: Sort; onSort(by: Sort): void }) {
  const look = useLook()
  const { theatre } = useApp()
  const rows = useMemo(() => sorted(listOf(look, tab, to), sort), [look, tab, to, sort])
  const list = useSteady(rows, `${tab} ${sort}`)
  const [all, setAll] = useState(false)
  if (!list.rows.length) return <p className={s.empty}>{emptyText(look, tab)}</p>
  const shown = all ? list.rows : list.rows.slice(0, FEW)
  const [time, open] = HEADS[tab]
  const by = (key: Sort, text: string) => (
    <button type="button" aria-pressed={sort === key} title={`Order by ${text.toLowerCase()}`} onClick={() => onSort(key)}>
      {text}
      {sort === key && <Icon name="down" />}
    </button>
  )
  return (
    <>
      <div className={cx(s.line, s.heads)} role="group" aria-label="Order">
        {by('name', 'Guest')}
        {by('time', time)}
        {by('room', 'Room')}
        <span>{open}</span>
      </div>
      <ul data-rows {...list.bind} onPointerOut={() => theatre.point(null)}>
        {shown.map(({ row, gone }) => (
          <One key={row.id} row={row} gone={gone ? (GONE[tab] ?? 'Done') : null} />
        ))}
      </ul>
      {list.more > 0 && (
        <Button kind="bare" size="low" className={s.all} onClick={list.renew}>
          {list.more} new
        </Button>
      )}
      {!all && list.rows.length > FEW && (
        <Button kind="bare" size="low" className={s.all} onClick={() => setAll(true)}>
          Show all {list.rows.length}
        </Button>
      )}
    </>
  )
}

const READY: Record<string, string> = { ready: 'Ready', 'not yet': 'Not ready yet' }
function One({ row: r, gone }: { row: Row; gone: string | null }) {
  const { theatre } = useApp()
  const point = () => theatre.point(r.roomId)
  return (
    <li className={cx(s.row, gone && s.gone, r.act?.always && s.always)} onPointerOver={point}>
      <Go open={{ b: r.ref }} data-row="" className={s.line} onFocus={point} onBlur={() => theatre.point(null)}>
        <span className={s.cell}>
          <b>{r.name}</b>
          <span>{r.more}</span>
        </span>
        <span className={cx(r.now && s.urgent)}>{r.at}</span>
        <span className={s.cell}>
          {r.room && <span className={s.room}>{r.room}</span>}
          <span>{r.ready ? (READY[r.ready] ?? `Ready at ${r.ready}`) : r.words}</span>
        </span>
        <span className={s.open}>{gone ?? r.open}</span>
      </Go>
      {r.act && !gone && (
        <Act size="low" className={s.act} steps={r.act.steps}>
          {r.act.text}
        </Act>
      )}
    </li>
  )
}

/** So long the pointer has to rest on a night before the hotel shows it. */
const REST = 300

/** The next two weeks, one line for each night. Pointing at one shows the hotel of that night. */
export function Nights({ look, onPoint }: { look: Look; onPoint(day: Day | null): void }) {
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  const list = useMemo(() => nights(look), [look])
  const point = (day: Day | null, ms = REST) => {
    clearTimeout(wait.current)
    wait.current = setTimeout(() => onPoint(day), ms)
  }
  useEffect(
    () => () => {
      clearTimeout(wait.current)
      onPoint(null)
    },
    [onPoint],
  )
  return (
    <>
      <div className={cx(s.line, s.heads)} aria-hidden="true">
        <span>Night</span>
        <span>Free</span>
        <span>Sold</span>
        <span>Arriving</span>
      </div>
      <ul data-rows onPointerLeave={() => point(null, 0)}>
        {list.map(n => (
          <li key={n.id} className={s.row}>
            <Go to="calendar" params={{ day: n.day }} data-row="" className={s.line} onPointerEnter={e => e.pointerType === 'mouse' && point(n.day)} onFocus={() => point(n.day)} onBlur={() => point(null, 0)}>
              <b>{n.at}</b>
              <span>
                {n.free}
                <span className="sr"> free</span>
              </span>
              <span>
                {n.sold} of {n.total}
                {n.closed > 0 && <span className="soft">, {n.closed} closed</span>}
              </span>
              <span>{n.arriving || ''}</span>
            </Go>
          </li>
        ))}
      </ul>
    </>
  )
}
