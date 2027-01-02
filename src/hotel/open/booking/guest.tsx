'use client'
// Who they are and how to reach them. Every field saves itself.
import { useMemo, useState } from 'react'
import { step } from '@/core/jobs'
import { homeName, readHome } from '@/core/places'
import { readCount, readEmail, readName, readPhone } from '@/core/read'
import { SOURCES, STATUS, type Booking } from '@/core/types'
import { Button } from '@/ui/button'
import { Switch } from '@/ui/choice'
import { Menu } from '@/ui/float'
import { Fold } from '@/ui/fold'
import { Icon } from '@/ui/icon'
import { Acts } from '@/ui/say'
import { useApp, useLook, useMe } from '../../app'
import { Go } from '../../frame/go'
import { Act, useAct } from '../../parts/act'
import { Saves } from '../../parts/saves'
import { span } from './lines'
import { after } from './next'
import s from './booking.module.css'

export function Guest({ b }: { b: Booking }) {
  const look = useLook()
  const act = useAct()
  const g = look.guest(b)
  const open = b.status === 'booked' || b.status === 'in'
  const room = look.roomOf(b)
  const most = look.type(room?.typeId ?? b.typeId).sleeps
  const others = useMemo(() => look.h.by('bookings', 'guest', g.id).filter(x => x.id !== b.id).sort((x, y) => y.from - x.from), [look, g.id, b.id])
  if (g.forgotten) return <p className="soft">The personal details of this guest were removed. The nights and the bill stay.</p>
  return (
    <>
      <div className={s.fields}>
        <Saves label="Name" className={s.wide} autoComplete="off" now={g.name} read={t => readName(t)} steps={name => [step('editGuest', { guest: g.id, name })]} />
        <Saves label="Email" type="email" autoComplete="off" now={g.email} read={t => readEmail(t)} steps={email => [step('editGuest', { guest: g.id, email })]} />
        <Saves label="Phone" type="tel" autoComplete="off" now={g.phone} read={readPhone} steps={phone => [step('editGuest', { guest: g.id, phone })]} />
        <Saves label="Home" className={s.wide} autoComplete="off" placeholder="State or country" now={homeName(g.home || '')} read={readHome} steps={home => [step('editGuest', { guest: g.id, home })]} />
        {open && (
          <>
            <Saves
              label="People"
              inputMode="numeric"
              autoComplete="off"
              hint={`${room ? room.number : look.type(b.typeId).name} sleeps ${most}`}
              now={String(b.people)}
              read={t => {
                const n = readCount(t, 1, most, 'The number of people')
                return n.ok ? { ok: true, value: String(n.value) } : n
              }}
              steps={n => [step('editBooking', { booking: b.id, people: Number(n) })]}
            />
            <div>
              <p className={s.label}>Booked through</p>
              <Menu
                label="Booked through"
                button={
                  <Button className={s.pick}>
                    {b.source || 'Not known'}
                    <Icon name="down" />
                  </Button>
                }
                actions={SOURCES.map(source => ({ key: source, text: source, now: source === b.source, onPick: () => source !== b.source && act.run([step('editBooking', { booking: b.id, source })]) }))}
              />
            </div>
          </>
        )}
      </div>
      {open && <Switch text="ID seen" second={b.idSeen ? undefined : 'Somebody has looked at their ID'} on={b.idSeen} onChange={seen => act.run([step('seeId', { booking: b.id, seen })])} why={act.away} />}
      {act.error && <p className="strong">{act.error}</p>}
      {others.length > 0 && (
        <div className={s.after}>
          <p className={s.label}>Other bookings of {g.name}</p>
          <ul>
            {others.slice(0, 6).map(x => (
              <li key={x.id}>
                <Go open={{ b: x.ref }} className={s.other}>
                  <span>{span(look, x.from, x.to)}</span> <span className="soft">{STATUS[x.status]}</span>
                </Go>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Remove b={b} />
    </>
  )
}

/** The law gives every guest the right to it, and nothing brings it back. So it says exactly what goes and what stays. */
function Remove({ b }: { b: Booking }) {
  const { kept } = useApp()
  const look = useLook()
  const me = useMe()
  const [sure, setSure] = useState(false)
  const g = look.guest(b)
  const steps = useMemo(() => [step('forget', { guest: g.id })], [g.id])
  const o = useMemo(() => after(look, steps, me), [look, steps, me])
  /** What was begun about them goes too. */
  const done = () => {
    const theirs = new Set([...look.h.by('bookings', 'guest', g.id), ...look.h.by('threads', 'guest', g.id)].map(x => x.id))
    for (const key of [...kept.keys()]) if (theirs.has(key.slice(key.indexOf(' ') + 1))) kept.delete(key)
    setSure(false)
  }
  if (me.role !== 'manager') return null
  return (
    <div className={s.after}>
      <Button kind="bare" size="low" className={s.edge} aria-expanded={sure} why={o.ok ? null : o.error} onClick={() => setSure(!sure)}>
        Remove their personal details
      </Button>
      <Fold open={sure && o.ok}>
        <p className={s.sure}>The name, the contact details, the notes and all messages of {g.name} are removed. The nights and the bill stay. Nobody can bring the details back.</p>
        <Acts>
          <Act steps={steps} onDone={done}>
            Remove for good
          </Act>
          <Button onClick={() => setSure(false)}>Keep them</Button>
        </Acts>
      </Fold>
    </div>
  )
}
