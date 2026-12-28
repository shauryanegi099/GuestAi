'use client'
// Every room in one line: how clean it is, who has it tonight, who cleans it. Several can be chosen and marked together.
import { useMemo, type KeyboardEvent, type SyntheticEvent } from 'react'
import { step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { CLEAN, type Id } from '@/core/types'
import { Check } from '@/ui/choice'
import { cx } from '@/ui/cx'
import { Menu } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { useApp, useMe, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { Act, useAct } from '../../parts/act'
import { Rows } from '../../parts/rows'
import { lanesOf, loadOf, STATES, toCheck, tonightOf, whyNot, whyNotGive, type Line, type Tab } from './view'
import s from './table.module.css'

export interface TableProps {
  look: Look
  tab: Tab
  lines: readonly Line[]
  chosen: ReadonlySet<Id>
  onChoose(chosen: ReadonlySet<Id>): void
  /** On a phone the boxes are only there while somebody chooses. */
  choosing: boolean
  onRefused(error: string): void
}
export function Table({ look, tab, lines, chosen, onChoose, choosing, onRefused }: TableProps) {
  const { theatre } = useApp()
  const me = useMe()
  const all = lines.length > 0 && lines.every(x => chosen.has(x.room.id))
  const loads = useMemo(() => new Map(lanesOf(look).flatMap(x => (x.staff ? [[x.staff.id, loadOf(x)] as const] : []))), [look])
  const toggle = (id: Id) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    onChoose(next)
  }
  const idOf = (e: SyntheticEvent) => (e.target as Element).closest('li')?.querySelector<HTMLElement>('[data-room]')?.dataset.room ?? null
  const point = (e: SyntheticEvent) => theatre.point(idOf(e))
  const quiet = () => theatre.point(null)
  const keys = (e: KeyboardEvent) => {
    const id = idOf(e)
    if (e.key !== ' ' || !id || !(e.target as Element).matches('[data-row]')) return
    e.preventDefault()
    toggle(id)
  }
  const second = tab === 'clean' && look.hotel.secondLook
  const checks = useMemo(() => new Set(second ? toCheck(look, me).map(r => r.id) : []), [look, me, second])
  return (
    <div role="table" aria-label="Rooms" aria-rowcount={lines.length + 1} className={cx(s.table, choosing && s.choosing, second && s.second)}>
      <div role="rowgroup" className={s.heads}>
        <div role="row" aria-rowindex={1} className={cx(s.line, s.names)}>
          <span role="columnheader" className={s.check}>
            <Check quiet text="Choose all" on={all} onChange={on => onChoose(new Set(on ? lines.map(x => x.room.id) : []))} />
          </span>
          <span role="columnheader">Room</span>
          <span role="columnheader" className={s.state}>
            How clean
          </span>
          <span role="columnheader" className={s.tonight}>
            Tonight
          </span>
          <span role="columnheader" className={s.cleaner}>
            Cleaner
          </span>
          <span role="columnheader" className={s.last}>
            <span className="sr">{second ? 'Second look' : 'Do not disturb'}</span>
          </span>
        </div>
      </div>
      <div onPointerOver={point} onPointerOut={quiet} onFocusCapture={point} onBlurCapture={quiet} onKeyDown={keys}>
        <Rows key={tab} label="Rooms" cells={1} rows={lines} keyOf={x => x.room.id} rowClass={x => cx(s.row, s.line, chosen.has(x.room.id) && s.chosen)}>
          {x => <Cells look={look} line={x} second={second} check={checks.has(x.room.id)} loads={loads} chosen={chosen.has(x.room.id)} onToggle={() => toggle(x.room.id)} onRefused={onRefused} />}
        </Rows>
      </div>
    </div>
  )
}

interface CellsProps {
  look: Look
  line: Line
  second: boolean
  /** It needs the eyes of a second person. */
  check: boolean
  loads: ReadonlyMap<Id, string>
  chosen: boolean
  onToggle(): void
  onRefused(error: string): void
}
function Cells({ look, line: { room, next }, second, check, loads, chosen, onToggle, onRefused }: CellsProps) {
  const me = useMe()
  const act = useAct(onRefused)
  const { params } = usePlace()
  const n = room.number
  const closed = look.stateOf(room) === 'closed'
  const who = look.cleanerOf(room)
  const tonight = tonightOf(look, room, next)
  const works = room.clean === 'dirty' || room.clean === 'cleaning' || !!who
  return (
    <>
      <span role="cell" className={s.check}>
        <Check quiet text={`Choose ${n}`} on={chosen} onChange={onToggle} />
      </span>
      <span role="cell" className={s.room}>
        <Go open={{ room: n }} data-row="" data-room={room.id} className={cx(s.name, params.room === n && s.open)} aria-label={`${n}, ${look.type(room.typeId).name}, ${CLEAN[room.clean]}. ${tonight}`} aria-current={params.room === n || undefined}>
          {n}
        </Go>
        <span className={s.type}>{look.type(room.typeId).name}</span>
      </span>
      <span role="cell" className={s.state}>
        <Menu
          label={`How clean ${n} is`}
          button={
            <button type="button" className={s.pick} aria-label={`${CLEAN[room.clean]}, change how clean ${n} is`}>
              <i className={s[room.clean]} />
              {CLEAN[room.clean]}
              <Icon name="down" />
            </button>
          }
          actions={STATES.map(to => ({ key: to, text: CLEAN[to], now: to === room.clean, why: to === room.clean ? null : whyNot(look, room, to, me) || null, onPick: () => to !== room.clean && act.run([step('clean', { room: room.id, to })]) }))}
        />
      </span>
      <span role="cell" className={cx(s.tonight, tonight === 'Empty' && s.empty)} title={tonight}>
        {tonight}
      </span>
      <span role="cell" className={s.cleaner}>
        {works && !closed && look.cleaners.length > 0 && (
          <Menu
            label={`Who cleans ${n}`}
            button={
              <button type="button" className={cx(s.pick, !who && s.empty)} aria-label={`${who?.name ?? 'Nobody'}, change who cleans ${n}`}>
                {who?.name ?? 'Nobody'}
                <Icon name="down" />
              </button>
            }
            actions={[...look.cleaners.map(x => ({ id: x.id as Id | null, name: x.name })), { id: null, name: 'Nobody' }].map(x => ({
              key: x.id ?? '', text: x.name, second: x.id ? loads.get(x.id) : undefined, now: x.id === room.cleanerId,
              why: x.id === room.cleanerId ? null : whyNotGive(look, room, x.id, me) || null,
              onPick: () => x.id !== room.cleanerId && act.run([step('cleaner', { room: room.id, staff: x.id })]),
            }))}
          />
        )}
      </span>
      <span role="cell" className={s.last}>
        {second ? (
          check && (
            <Act size="low" steps={[step('clean', { room: room.id, to: 'checked' })]} onRefused={onRefused}>
              It is checked
            </Act>
          )
        ) : (
          look.guestIn(room.id) && (
            <button type="button" aria-pressed={room.dnd} aria-label={`Do not disturb, ${n}`} className={cx(s.quiet, room.dnd && s.on)} onClick={() => act.run([step('dnd', { room: room.id, on: !room.dnd })])}>
              Do not disturb
            </button>
          )
        )}
      </span>
    </>
  )
}
