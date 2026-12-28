'use client'
// When they come and when they go. What a change would do stands in the button before anybody presses it, and when it does not work, what does.
import { useMemo, useState } from 'react'
import { firstName } from '@/ai/button'
import { sayTime, type Day } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { HORIZON, type Booking } from '@/core/types'
import { Button } from '@/ui/button'
import { Check } from '@/ui/choice'
import { DaysField, type DayInfo, type Span } from '@/ui/days'
import { Acts } from '@/ui/say'
import { useDark, useLook, useMe } from '../../app'
import { Act } from '../../parts/act'
import { SavesTime } from '../../parts/saves'
import { Ways } from '../../parts/ways'
import { readDay, readTime } from '../../parts/when'
import type { On } from '../do'
import { InFoot } from '../foot'
import { canWrite, newDates } from './letters'
import { span } from './lines'
import { adds, after } from './next'
import s from './booking.module.css'

/** What stands under each day: what the night costs. A line below it means that somebody else has their room then. */
export function nightOf(l: Look, b: Booking, day: Day): DayInfo | undefined {
  if (day < l.today) return undefined
  const own = day >= b.from && day < b.to
  if (own) return { text: l.money(b.prices[day - b.from] ?? l.price(b.typeId, day), true) }
  const type = l.type(b.typeId)
  if (l.left(b.typeId, day) < 1) return { full: true, says: `no ${type.name} room is free` }
  const room = l.roomOf(b)
  const other = room && l.conflict(room.id, day, day + 1, b.id)
  const text = l.money(l.price(b.typeId, day), true)
  if (!other) return { text }
  const who = l.booking(other.bookingId)
  return { text, taken: true, says: `${text}, ${who ? `${l.person(who)} has ${room.number}` : `${room.number} is closed`}` }
}

/** opened: how often a button somewhere else led here. */
export function Dates({ b, opened, on, onTell }: { b: Booking; opened: number; on: On; onTell?: (text: string) => void }) {
  const look = useLook()
  if (b.status !== 'booked' && b.status !== 'in') return <Over b={b} />
  return (
    <>
      <Change key={`${b.from} ${b.to} ${opened}`} b={b} opened={opened > 0} onTell={onTell} />
      <div className={s.pair}>
        {b.status === 'booked' ? (
          <SavesTime label="Arrives about" hint="For example 3 pm" now={b.eta} read={t => readTime(t, { late: true })} steps={eta => [step('editBooking', { booking: b.id, eta })]} />
        ) : (
          <SavesTime label="May stay on the last day until" placeholder={sayTime(look.hotel.checkOutBy)} now={b.leaveBy} read={readTime} steps={leaveBy => [step('editBooking', { booking: b.id, leaveBy })]} />
        )}
      </div>
      <Rare b={b} on={on} />
    </>
  )
}

function Change({ b, opened, onTell }: { b: Booking; opened: boolean; onTell?: (text: string) => void }) {
  const look = useLook()
  const me = useMe()
  const go = useDark('open')
  const here = b.status === 'in'
  const [picked, setPicked] = useState<Span | null>(null)
  const [keep, setKeep] = useState(false)
  const { from, to } = picked ?? b
  const early = here && to !== null && to < b.to
  const wanted = useMemo(
    () =>
      from === null || to === null || (from === b.from && to === b.to)
        ? null
        : step('changeDates', { booking: b.id, ...(here ? {} : { from }), to, ...(early && keep && { unused: 'keep' as const }) }),
    [b, here, from, to, early, keep],
  )
  const o = useMemo(() => (wanted ? after(look, [wanted], me) : null), [look, wanted, me])
  const back = () => setPicked(null)
  const more = o?.ok ? o.look.bill(o.look.booking(b.id)!).charged - look.bill(b).charged : 0
  const price = more > 0 ? `adds ${look.money(more)}` : more < 0 ? `takes off ${look.money(-more)}` : 'same price'
  return (
    <>
      <DaysField
        labels={['Arrives', 'Leaves']}
        from={from}
        to={to}
        onChange={(a, z) => setPicked({ from: a, to: z })}
        read={(text, which) => readDay(text, look.today, which === 'to' ? from : null)}
        today={look.today}
        // Somebody who should have left already may still leave today.
        min={here && b.to < look.today ? look.today - 1 : look.today}
        max={look.today + HORIZON}
        fixed={here}
        info={day => nightOf(look, b, day)}
        was={{ from: b.from, to: b.to }}
        hint={null}
        opened={opened}
      />
      {early && o?.ok && <Check text="Keep the nights they do not use on the bill" on={keep} onChange={setKeep} />}
      {wanted && o?.ok && from !== null && to !== null && (
        <InFoot>
          <Act kind={go} steps={[wanted]} onDone={back}>
            {here ? `${to > b.to ? 'Stay until' : 'Leave on'} ${look.day(to)}, ${price}` : `Change to ${span(look, from, to)}, ${price}`}
          </Act>
          <Button onClick={back}>Leave it</Button>
        </InFoot>
      )}
      {wanted && o && !o.ok && <Ways error={o.error} wanted={wanted} onDone={back} onClose={back} />}
      {!wanted && <Tell b={b} onTell={onTell} />}
    </>
  )
}

/** After a change somebody usually writes to the guest. The words are ready, and nothing is sent by itself. */
function Tell({ b, onTell }: { b: Booking; onTell?: (text: string) => void }) {
  const look = useLook()
  if (!onTell || b.status !== 'booked' || b.from <= look.today || !canWrite(look, b)) return null
  return (
    <Button kind="bare" size="low" className={s.edge} onClick={() => onTell(newDates(look, b))}>
      Write these dates to {firstName(look.name(b))}
    </Button>
  )
}

/** What is needed once in a hundred bookings, so it stands at the very end. */
function Rare({ b, on }: { b: Booking; on: On }) {
  const look = useLook()
  const me = useMe()
  const items = useMemo((): { text: string; steps?: Step[]; act?: () => void }[] => {
    if (b.status === 'in') return [{ text: 'They are not here after all', steps: [step('notHere', { booking: b.id })] }]
    const today = b.from > look.today ? [step('changeDates', { booking: b.id, from: look.today, to: b.to })] : null
    const more = today && adds(look, b, today, me)
    const paid = look.bill(b).paid > 0
    return [
      ...(today && more !== null ? [{ text: `Start the booking today${more > 0 ? `, adds ${look.money(more)}` : ''}`, steps: today }] : []),
      // Whoever is only a little late may still come.
      ...(b.from < look.today || (b.from === look.today && look.time > Math.max(b.eta ?? 0, 18 * 60)) ? [paid ? { text: 'They did not come', act: () => on.ask('noshow') } : { text: 'They did not come', steps: [step('noShow', { booking: b.id })] }] : []),
      { text: 'Cancel booking', act: () => on.ask('cancel') },
    ]
  }, [look, b, me, on])
  return (
    <Acts>
      {items.map(({ text, steps, act }) =>
        steps ? (
          <Act key={text} steps={steps}>
            {text}
          </Act>
        ) : (
          <Button key={text} onClick={act}>
            {text}
          </Button>
        ),
      )}
    </Acts>
  )
}

/** It is over. If that was a mistake, it comes back. */
function Over({ b }: { b: Booking }) {
  const look = useLook()
  const me = useMe()
  const [ways, setWays] = useState(false)
  const wanted = useMemo(() => step('bringBack', { booking: b.id }), [b.id])
  const o = useMemo(() => after(look, [wanted], me), [look, wanted, me])
  const nights = look.nights(b)
  return (
    <>
      <p>
        {span(look, b.from, b.to)}, {nights}.
      </p>
      {/* Where it is possible, the button for it stands below. */}
      {!o.ok && (
        <>
          <p className="soft">{o.error}</p>
          <Acts>
            <Button onClick={() => setWays(true)}>What is still possible?</Button>
          </Acts>
          {ways && <Ways error={o.error} wanted={wanted} onDone={() => setWays(false)} onClose={() => setWays(false)} />}
        </>
      )}
    </>
  )
}
