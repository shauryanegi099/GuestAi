'use client'
// For whoever cleans, mostly on a phone in a corridor: one room, as large as possible, one large button, and what comes after it.
import { useMemo, useState } from 'react'
import { step, type Step } from '@/core/jobs'
import type { Clean, Id } from '@/core/types'
import { count, list } from '@/core/words'
import { sayTime } from '@/core/days'
import { Button } from '@/ui/button'
import { useApp, useDark, useLook, useMe, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { Act, useAct } from '../../parts/act'
import { Home } from '../../theatre/hall'
import type { Scene } from '../../theatre/theatre'
import { lostTo, mineOf, thenOf, timeOf, toCheck } from './view'
import s from './mine.module.css'

export function Mine() {
  const me = useMe()
  const look = useLook()
  const { places } = useApp()
  const { params } = usePlace()
  const go = useDark('page')
  const { mine, then } = useMemo(() => mineOf(look, me), [look, me])
  const away = look.h.get('staff', me.id)?.awayOn === look.today
  const checks = useMemo(() => (away ? [] : toCheck(look, me)), [look, me, away])
  const room = mine?.slot.room ?? null
  const id = room?.id ?? null

  // Somebody else has put another room first. Whoever did it on this phone knows it already.
  const [seen, setSeen] = useState<{ id: Id | null; own: boolean; says: string }>({ id, own: false, says: '' })
  if (seen.id !== id) {
    const waits = seen.id !== null && then.some(j => j.room.id === seen.id)
    setSeen({ id, own: false, says: waits && !seen.own && room ? `Changed: ${room.number} comes first.` : '' })
  }
  const [lost, setLost] = useState<Id | null>(null)
  const [error, setError] = useState('')
  const act = useAct(setError, () => setLost(id))
  const press = (steps: readonly Step[]) => {
    setError('')
    setLost(null)
    setSeen({ id, own: true, says: '' })
    // Without a connection it is kept on this phone and sent later. The line above the box says so.
    act.run(steps, { tells: true })
  }
  const mark = (to: Clean) => press([step('clean', { room: id!, to })])

  // Their own rooms on this floor, and the light falls from the one that comes now.
  const scene = useMemo((): Scene => (room ? { shot: { kind: 'floor', floor: room.floor }, lamp: room.id, only: [room.id, ...then.map(j => j.room.id)] } : { shot: { kind: 'building' } }), [room, then])
  const all = then.length + (mine ? 1 : 0)
  const word = lost ? lostTo(look, lost, me) : seen.says
  // The next one that can begin takes the place of one that cannot.
  const other = then.find(j => !j.inside && !j.now)
  const later = other ? [step('cleanFirst', { room: other.room.id })] : []
  const reported = (kind: 'inside' | 'empty') => !!room && look.notices(room.id).some(n => n.kind === kind)
  const guest = room && look.guestIn(room.id)
  return (
    <div className={s.page}>
      <div className={s.first}>
        <header className={s.top}>
          <h1 className={s.who}>{all ? `${me.name}, ${count(all, 'room')}` : me.name}</h1>
          <p className={s.word} role="status">
            {word}
          </p>
        </header>
        <Home scene={scene} className={s.hotel} aria-hidden="true" />
        {mine && room ? (
          <section key={room.id} className={s.now} aria-label={`Room ${room.number}`}>
            <Go open={{ room: room.number }} className={s.number}>
              {room.number}
            </Go>
            <p className={s.type}>
              {look.type(room.typeId).name}, floor {room.floor}
            </p>
            <p className={s.says}>
              {mine.says}
              {mine.more && <span> {mine.more}</span>}
            </p>
            {look.notices(room.id).filter(n => n.text).map(n => (
              <p key={n.id} className={s.note}>
                Reported: {n.text}
              </p>
            ))}
            <div className={s.small}>
              {!mine.slot.now && !reported('inside') && (
                <Act steps={() => (setSeen({ id, own: true, says: '' }), [step('notice', { room: room.id, kind: 'inside' }), ...later])} onRefused={setError}>
                  {guest ? 'Guest inside' : 'Somebody inside'}
                </Act>
              )}
              <Button onClick={() => places.open({ room: room.number, line: 'problems' })}>Something broken</Button>
              {mine.slot.service && !mine.slot.now && (
                <Act steps={() => (setSeen({ id, own: true, says: '' }), [step('dnd', { room: room.id, on: true })])} onRefused={setError}>
                  Do not disturb
                </Act>
              )}
            </div>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            {mine.go ? (
              <Button key={mine.go.to} kind={go} size="tall" className={s.go} onClick={() => mark(mine.go!.to)}>
                {mine.go.text}
              </Button>
            ) : reported('empty') ? (
              <p className={s.waits}>The front desk knows that {room.number} looks empty. You can start as soon as they have checked the guest out.</p>
            ) : (
              <Act kind={go} size="tall" className={s.go} steps={[step('notice', { room: room.id, kind: 'empty' })]} onRefused={setError}>
                {room.number} looks empty
              </Act>
            )}
          </section>
        ) : away ? (
          <section className={s.now}>
            <p className={s.done}>You are not here today.</p>
            <Act kind={go} size="tall" className={s.go} steps={[step('shift', { staff: me.id, here: true })]}>
              I am here after all
            </Act>
          </section>
        ) : (
          <section className={s.now}>
            <p className={s.done}>You are done.</p>
            <p className={s.says}>New rooms appear here.</p>
          </section>
        )}
      </div>
      {(then.length > 0 || checks.length > 0) && (
        <div className={s.lists}>
          {then.length > 0 && (
            <section aria-labelledby="then">
              <h2 id="then">Then {then.length > 4 ? `${then.slice(0, 3).map(j => j.room.number).join(', ')} and ${then.length - 3} more` : list(then.map(j => j.room.number))}</h2>
              <ul>
                {then.map(j => (
                  <li key={j.room.id}>
                    <Go open={{ room: j.room.number }} aria-current={params.room === j.room.number || undefined}>
                      <b>{j.room.number}</b>
                      <span>
                        {j.still || j.over ? timeOf(j) : `About ${sayTime(j.from)}`}
                        <span className="soft">{thenOf(look, j)}</span>
                      </span>
                    </Go>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {checks.length > 0 && (
            <section aria-labelledby="checks">
              <h2 id="checks">Clean, and nobody has looked at {checks.length === 1 ? 'it' : 'them'} yet</h2>
              <ul>
                {checks.map(r => (
                  <li key={r.id}>
                    <Go open={{ room: r.number }}>
                      <b>{r.number}</b>
                      <span>{look.h.get('staff', r.cleanedBy)?.name ?? ''}</span>
                    </Go>
                    <Button size="low" onClick={() => act.run([step('clean', { room: r.id, to: 'checked' })])}>
                      It is checked
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
