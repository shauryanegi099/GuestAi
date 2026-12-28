'use client'
// Somebody arrives: what has to be true before they can have their room. The first thing that is missing is large, and what helps stands at the end of its line.
import { useMemo } from 'react'
import { step, type Step } from '@/core/jobs'
import { isOpen, type Check, type Look } from '@/core/look'
import type { Booking, Room } from '@/core/types'
import { Button } from '@/ui/button'
import { Step as One, Steps } from '@/ui/steps'
import { Hours, Tube } from '@/ui/tube'
import { useApp, useLook, useMe } from '../../app'
import { Act } from '../../parts/act'
import { roomDay, scaleEnd } from '../../parts/day'
import { canCheckIn, readyText } from '../../parts/guest'
import { Do, type On } from '../do'
import { after, fixRoom, type Foot } from './next'
import s from './booking.module.css'

/** More letters than this do not fit at the end of a line. */
const SHORT = 22

/** plan: what the dark button would do. peek: somebody points at it, so it is shown. */
export function Arrive({ b, foot, plan, peek, on }: { b: Booking; foot: Foot; plan: readonly Step[] | null; peek: boolean; on: On }) {
  const { places } = useApp()
  const look = useLook()
  const me = useMe()
  const list = look.checklist(b)
  // For a guest who should have come on another day, what matters most stands above this list.
  const here = b.from === look.today ? list.findIndex(c => !c.ok && !c.soft) : -1
  const fix = useMemo(() => fixRoom(look, b, me), [look, b, me])
  const long = !!fix && fix.text.length > SHORT
  const moves = [foot.go, ...foot.quiet].some(p => p && (('line' in p && p.line === 'room') || ('steps' in p && p.steps.some(x => x.job === 'moveGuest'))))
  const action = (c: Check) => {
    if (c.ok) return null
    switch (c.key) {
      case 'room':
        return moves ? null : <Button size="low" onClick={() => on.line('dates')}>Other days</Button>
      case 'clean':
        return fix && !long && <Do size="low" press={fix} on={on} />
      case 'id':
        // Once everything else is ready, the dark button says it in the same press.
        return canCheckIn(look, b) ? null : <Act size="low" steps={[step('seeId', { booking: b.id, seen: true })]}>I have seen it</Act>
      case 'pay':
        return <Button size="low" onClick={() => on.ask('pay')}>Take {look.money(look.bill(b).due)}</Button>
      case 'owes': {
        const before = look.h.by('bookings', 'guest', b.guestId).find(x => !isOpen(x) && look.bill(x).due > 0)
        return before ? <Button size="low" onClick={() => places.open({ b: before.ref })}>Open it</Button> : null
      }
      default:
        return null
    }
  }
  return (
    <Steps className={s.steps}>
      {list.map((c, i) => (
        <One
          key={c.key}
          state={c.ok ? 'done' : i === here ? 'here' : 'open'}
          action={action(c)}
          more={
            c.key === 'clean' &&
            !c.ok && (
              <div className={s.why}>
                <Tubes b={b} plan={plan} peek={peek} />
                {long && <Do press={fix} on={on} />}
              </div>
            )
          }
        >
          {c.text}
        </One>
      ))}
    </Steps>
  )
}

/** Their room first, then the rooms whose day would change with the plan. */
function roomsOf(l: Look, own: Room, next: Look | null): Room[] {
  const at = (x: Look, r: Room) => x.readyAt(x.room(r.id) ?? r)
  return [own, ...(next ? l.rooms.filter(r => r.id !== own.id && at(l, r) !== at(next, r)) : []).slice(0, 2)]
}
function Tubes({ b, plan, peek }: { b: Booking; plan: readonly Step[] | null; peek: boolean }) {
  const look = useLook()
  const me = useMe()
  const next = useMemo(() => {
    const o = plan && after(look, plan, me)
    return o?.ok ? o.look : null
  }, [look, plan, me])
  const own = look.roomOf(b)
  const rooms = useMemo(() => (own ? roomsOf(look, own, next) : []), [look, own, next])
  // Nobody knows when it is ready, so there is nothing to draw.
  if (!own || (look.readyAt(own) === null && !next)) return null
  const to = scaleEnd(look)
  const shown = peek && next ? next : look
  return (
    <div className={s.tubes}>
      {rooms.map(r => {
        const day = roomDay(shown, r.id, to)
        const comes = look.arriving().find(x => look.roomOf(x)?.id === r.id)
        const at = readyText(shown, shown.room(r.id) ?? r)
        return (
          <div key={r.id} className={s.row}>
            <span className={s.whose}>
              <b>{r.number}</b> {comes && look.name(comes)}
            </span>
            <Tube big from={look.time} to={to} parts={day.parts} comes={day.comes} />
            <span className={s.at}>{at}</span>
          </div>
        )
      })}
      <Hours now from={look.time} to={to} className={s.hours} />
    </div>
  )
}
