'use client'
// The list somebody came from, short, beside what is open. So they go from one guest to the next without going back.
import { useMemo } from 'react'
import type { Look } from '@/core/look'
import type { Booking } from '@/core/types'
import { cx } from '@/ui/cx'
import { useLook } from '../../app'
import { Go } from '../../frame/go'
import { useKeptNow } from '../../parts/kept'
import { scaleEnd } from '../../parts/day'
import { guestsIn, rowOf, type Tab } from '../../screens/today/lists'
import { useMedia } from '../../use-media'
import s from './booking.module.css'

type List = Exclude<Tab, 'nights'>
const TITLES: Record<List, string> = { arriving: 'Arriving today', missed: 'Expected before today', leaving: 'Leaving today', staying: 'Staying', new: 'New bookings', unplaced: 'No room yet', cancelled: 'Cancelled today' }
/** As many as there is room for under the picture of the room. */
const MOST = { high: 8, low: 5 }
/** These lists have days at their beginning, the others hours. */
const DAYS: readonly List[] = ['staying', 'new', 'missed', 'unplaced', 'cancelled']

/** The list they belong to by what they are. */
function natural(l: Look, b: Booking): List {
  if (b.status === 'in') return b.to <= l.today ? 'leaving' : 'staying'
  if (b.status === 'cancelled') return 'cancelled'
  return b.from < l.today ? 'missed' : b.from === l.today ? 'arriving' : l.roomOf(b) ? 'new' : 'unplaced'
}

export function Beside({ b }: { b: Booking }) {
  const look = useLook()
  const kept = useKeptNow<Tab>('today tab')
  const most = useMedia('(max-height: 850px)') ? MOST.low : MOST.high
  const list = useMemo(() => {
    const to = scaleEnd(look)
    for (const tab of [kept, natural(look, b)]) {
      if (!tab || tab === 'nights') continue
      const all = guestsIn(look, tab)
      const at = all.findIndex(x => x.id === b.id)
      if (at < 0) continue
      const from = Math.max(0, Math.min(at - 2, all.length - most))
      return { title: TITLES[tab], rows: all.slice(from, from + most).map(x => rowOf(look, tab, x, to)), days: DAYS.includes(tab) }
    }
    return null
  }, [look, b, kept, most])
  if (!list || list.rows.length < 2) return null
  return (
    <nav aria-label={list.title} className={s.short}>
      <p className={s.listTitle}>{list.title}</p>
      <ul className={cx(list.days && s.days)}>
        {list.rows.map(r => (
          <li key={r.id} className={cx(s.guest, r.id === b.id && s.now)}>
            <Go open={{ b: r.ref }} aria-current={r.id === b.id || undefined}>
              <span className={s.when}>{r.at}</span>
              <b>{r.room}</b>
              <span className="one-line">{r.name}</span>
              <span className={s.state}>{r.ready ? (r.ready === 'ready' || r.ready === 'not yet' ? r.ready : `ready ${r.ready}`) : r.open || r.words}</span>
            </Go>
          </li>
        ))}
      </ul>
    </nav>
  )
}
