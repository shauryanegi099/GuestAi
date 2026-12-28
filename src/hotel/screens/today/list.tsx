'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Day, Minutes } from '@/core/days'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { count } from '@/core/words'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Tube } from '@/ui/tube'
import { useApp, useLook } from '../../app'
import { Go } from '../../frame/go'
import { Act } from '../../parts/act'
import { useSteady } from '../../parts/steady'
import { emptyText, listOf, nights, sorted, type Row, type Sort, type Tab } from './lists'
import s from './today.module.css'

/** More are one press away. */
const FEW = 12
const GONE: Partial<Record<Tab, string>> = { arriving: 'Checked in', leaving: 'Checked out', unplaced: 'Has a room now' }
const SORTS: { key: Sort; text: string }[] = [
  { key: 'time', text: 'By time' },
  { key: 'name', text: 'By name' },
  { key: 'room', text: 'By room' },
]

export function List({ tab, to, sort, onSort, lit }: { tab: Exclude<Tab, 'nights'>; to: Minutes; sort: Sort; onSort(by: Sort): void; lit: Id | null }) {
  const look = useLook()
  const { theatre } = useApp()
  const everybody = useMemo(() => sorted(listOf(look, tab, to), sort), [look, tab, to, sort])
  const rows = useMemo(() => (tab === 'arriving' ? everybody.filter(r => r.id !== lit) : everybody), [everybody, tab, lit])
  const list = useSteady(rows, `${tab} ${sort}`)
  const [all, setAll] = useState(false)
  if (!list.rows.length) return everybody.length ? null : <p className={s.empty}>{emptyText(look, tab)}</p>
  const shown = all ? list.rows : list.rows.slice(0, FEW)
  return (
    <>
      {rows.length > FEW && (
        <div className={s.sort} role="group" aria-label="Order">
          {SORTS.map(({ key, text }) => (
            <Button key={key} kind="bare" size="low" aria-pressed={sort === key} onClick={() => onSort(key)}>
              {text}
            </Button>
          ))}
        </div>
      )}
      <ul data-rows {...list.bind} onPointerOut={() => theatre.point(null)}>
        {shown.map(({ row, gone }) => (
          <One key={row.id} row={row} gone={gone ? (GONE[tab] ?? 'Done') : null} look={look} to={to} />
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

function One({ row: r, gone, look, to }: { row: Row; gone: string | null; look: Look; to: Minutes }) {
  const { theatre } = useApp()
  const point = () => theatre.point(r.roomId)
  return (
    <li className={cx(s.row, gone && s.gone, r.act?.always && s.always)} onPointerOver={point}>
      <Go open={{ b: r.ref }} data-row="" className={s.line} onFocus={point} onBlur={() => theatre.point(null)}>
        <span className={cx(s.at, r.now && s.urgent)}>{r.at}</span>
        <span className={s.room}>{r.room}</span>
        <span className={s.who}>
          <b>{r.name}</b> <span className={s.more}>{r.more}</span>
        </span>
        {r.tube ? <Tube from={look.time} to={to} parts={r.tube.parts} comes={r.tube.comes} className={s.tube} /> : <span className={s.text}>{r.words}</span>}
        {gone ? (
          <span className={s.wide}>{gone}</span>
        ) : r.ready ? (
          <>
            <span className={s.ready}>{r.ready}</span>
            <span className={s.open}>{r.open}</span>
          </>
        ) : (
          <span className={s.wide}>{r.open}</span>
        )}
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
    <ul data-rows onPointerLeave={() => point(null, 0)}>
      {list.map(n => (
        <li key={n.id} className={s.row}>
          <Go to="calendar" params={{ day: n.day }} data-row="" className={s.line} onPointerEnter={e => e.pointerType === 'mouse' && point(n.day)} onFocus={() => point(n.day)} onBlur={() => point(null, 0)}>
            <span className={s.night}>{n.at}</span>
            <span className={s.who}>
              <b>{count(n.free, 'room')} free</b>{' '}
              <span className={s.more}>
                {n.sold} sold{n.closed > 0 && `, ${n.closed} closed`}
              </span>
            </span>
            <Tube from={0} to={n.total} parts={[{ kind: 'occupied', from: 0, to: n.sold }, { kind: 'available', from: n.sold, to: n.sold + n.free }]} className={s.tube} />
            <span className={s.wide}>{n.arriving > 0 && `${n.arriving} arriving`}</span>
          </Go>
        </li>
      ))}
    </ul>
  )
}
