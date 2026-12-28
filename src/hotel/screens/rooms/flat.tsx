'use client'
// The hotel on a computer that cannot show it in 3D: every floor as a row of glasses, the highest one on top. Everything the 3D hotel can do is here too.
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { cx } from '@/ui/cx'
import { Glass } from '@/ui/glass'
import { useMe } from '../../app'
import { brief } from '../../open/room/state'
import { rowsOf, type View } from './view'
import s from './rooms.module.css'

export function Flat({ look, view, night, only, onRoom }: { look: Look; view: View; night: Day | null; only: readonly Id[] | null; onRoom(room: Id): void }) {
  const me = useMe()
  const keep = only && new Set(only)
  const rows = rowsOf(look, { ...view, kind: 'list', state: null })
  const floors = [...new Set(rows.flatMap(r => (r.room ? [r.room.floor] : [])))].sort((a, b) => b - a)
  return (
    <div className={s.flat}>
      {floors.map(floor => (
        <section key={floor} aria-label={`Floor ${floor}`}>
          <h2 className="small soft">Floor {floor}</h2>
          <ul>
            {rows.map(
              ({ room }) =>
                room?.floor === floor && (
                  <li key={room.id}>
                    <button type="button" className={cx(keep && !keep.has(room.id) && s.pale)} aria-label={brief(look, room, me, night)} onClick={() => onRoom(room.id)}>
                      <Glass state={look.stateOn(room, night ?? look.today)} size="medium" />
                      {room.number}
                    </button>
                  </li>
                ),
            )}
          </ul>
        </section>
      ))}
    </div>
  )
}
