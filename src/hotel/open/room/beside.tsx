'use client'
// The rooms that are like this one, short, beside what is open: whoever looks at one room that is being prepared usually looks at the next one too.
import { useMemo } from 'react'
import { sayTime } from '@/core/days'
import type { Look } from '@/core/look'
import type { Actor, Room, RoomState } from '@/core/types'
import { natural } from '@/core/words'
import { cx } from '@/ui/cx'
import { useLook, useMe } from '../../app'
import { Go } from '../../frame/go'
import { useMedia } from '../../use-media'
import b from '../booking/booking.module.css'
import s from './room.module.css'

const TITLES: Record<RoomState, string> = { occupied: 'Rooms with guests', available: 'Rooms that are free now', service: 'Rooms being prepared', closed: 'Closed rooms' }
const MOST = { high: 8, low: 5 }

function wordsOf(l: Look, r: Room, state: RoomState, by: Actor): string {
  switch (state) {
    case 'occupied': {
      const g = l.guestIn(r.id)!
      return `until ${g.to <= l.today ? 'today' : l.day(g.to)}`
    }
    case 'closed': return `until ${l.day(l.closure(r.id)!.to)}`
    case 'service': {
      const at = l.readyAt(r)
      return at === null ? 'not yet' : sayTime(at)
    }
    case 'available': return !l.isReady(r) ? 'to check' : l.arriving().some(x => l.roomOf(x)?.id === r.id) ? 'for today' : by.role === 'cleaner' ? '' : 'free'
  }
}

export function RoomsBeside({ room }: { room: Room }) {
  const look = useLook()
  const me = useMe()
  const most = useMedia('(max-height: 850px)') ? MOST.low : MOST.high
  const state = look.stateOf(room)
  const rows = useMemo(() => {
    const all = look.rooms.filter(r => look.stateOf(r) === state).sort((x, y) => natural(x.number, y.number))
    const at = all.findIndex(r => r.id === room.id)
    const from = Math.max(0, Math.min(at - 2, all.length - most))
    return all.slice(from, from + most)
  }, [look, room.id, state, most])
  if (rows.length < 2) return null
  return (
    <nav aria-label={TITLES[state]} className={s.beside}>
      <p className={b.listTitle}>{TITLES[state]}</p>
      <ul>
        {rows.map(r => {
          const g = me.role === 'cleaner' ? null : look.guestIn(r.id)
          return (
            <li key={r.id} className={cx(b.guest, r.id === room.id && b.now)}>
              <Go open={{ room: r.number }} aria-current={r.id === room.id || undefined}>
                <b>{r.number}</b>
                <span className="one-line">{g ? look.name(g) : state === 'closed' ? look.closure(r.id)!.reason : look.type(r.typeId).name}</span>
                <span className={b.state}>{wordsOf(look, r, state, me)}</span>
              </Go>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
