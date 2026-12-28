'use client'
// Every room in one line: what it is, who has it, and what it costs. The line under the pointer lifts the same room in the small hotel beside it.
import { useMemo } from 'react'
import type { Look } from '@/core/look'
import type { Room } from '@/core/types'
import { Glass } from '@/ui/glass'
import { useApp, useMe } from '../../app'
import { Go } from '../../frame/go'
import { Rows } from '../../parts/rows'
import type { Params } from '../../place'
import { rowSays, rowsOf, type Row, type View } from './view'
import s from './rooms.module.css'

export function List({ look, view, onRoom }: { look: Look; view: View; onRoom(room: Room): Params }) {
  const { theatre } = useApp()
  const me = useMe()
  const rows = useMemo(() => rowsOf(look, view), [look, view])
  const day = view.night ?? look.today
  const line = ({ room, head }: Row) => {
    if (!room) return <h2 className="small soft">{head}</h2>
    const state = look.stateOn(room, day)
    const { says, more } = rowSays(look, room, view.night, me)
    const price = me.role !== 'cleaner' && state === 'available' && day >= look.today
    return (
      <Go
        open={onRoom(room)}
        data-row=""
        className={s.line}
        onPointerEnter={e => e.pointerType === 'mouse' && theatre.point(room.id)}
        onPointerLeave={() => theatre.point(null)}
        onFocus={() => theatre.point(room.id)}
        onBlur={() => theatre.point(null)}
      >
        <Glass state={state} size="small" />
        <b>{room.number}</b>
        <span className={s.what}>
          <span>{says}</span> {more && <span className="soft">{more}</span>}
        </span>
        <span className="soft one-line">{look.type(room.typeId).name}</span>
        <span className={s.price}>{price && look.money(look.price(room.typeId, day), true)}</span>
      </Go>
    )
  }
  return (
    <Rows label="Rooms" rows={rows} keyOf={r => r.key} isHead={r => !r.room} rowClass={r => (r.room ? s.row : s.floorName)} className={s.rows}>
      {line}
    </Rows>
  )
}
