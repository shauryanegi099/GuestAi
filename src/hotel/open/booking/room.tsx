'use client'
// Which room is theirs, and which others fit. Whoever chooses one sees it first: the view goes there.
import { useMemo, useState } from 'react'
import { step } from '@/core/jobs'
import type { Booking, Id, Room } from '@/core/types'
import { count, upperFirst } from '@/core/words'
import { Button } from '@/ui/button'
import { Choice, Switch } from '@/ui/choice'
import { useApp, useDark, useLook, useMe } from '../../app'
import { Act, useAct } from '../../parts/act'
import { isFree, readyText, wayTo } from '../../parts/guest'
import { InFoot } from '../foot'
import { after } from './next'
import s from './booking.module.css'

/** Nobody compares more than this. The best ones come first. */
const MOST = 8

export function RoomLine({ b, look: at, onLook }: { b: Booking; look: Id | null; onLook(room: Id | null): void }) {
  const look = useLook()
  const me = useMe()
  const { places } = useApp()
  const go = useDark('open')
  const [price, setPrice] = useState<'keep' | 'new'>('keep')
  const own = look.roomOf(b)
  const open = b.status === 'booked' || b.status === 'in'
  const rooms = useMemo(() => (open ? look.roomsFor(b).slice(0, MOST) : []), [look, b, open])
  const room = rooms.find(r => r.id === at) ?? null
  const steps = (r: Room, how: 'keep' | 'new') => [step('moveGuest', { booking: b.id, room: r.id, ...(how === 'new' && { price: 'new' as const }) })]
  const dearer = useMemo(() => {
    const o = room && room.typeId !== b.typeId ? after(look, [step('moveGuest', { booking: b.id, room: room.id, price: 'new' })], me) : null
    return o?.ok ? o.look.bill(o.look.booking(b.id)!).charged - look.bill(b).charged : 0
  }, [look, b, room, me])
  const back = () => {
    onLook(null)
    setPrice('keep')
  }
  const says = (r: Room) => {
    const free = isFree(look, r)
    const ready = readyText(look, r)
    return `${upperFirst(wayTo(r))}${b.from <= look.today ? `, ${free ? 'ready now' : ready === 'not yet' ? 'not ready yet' : `ready ${ready}`}` : ''}${look.trouble(r.id) ? `. ${look.troubleText(r.id)}` : ''}`
  }
  return (
    <>
      {open &&
        (rooms.length ? (
          <Choice
            label={own ? 'Other rooms that fit' : 'Rooms that fit'}
            className={s.rooms}
            value={room?.id ?? null}
            onChange={id => {
              setPrice('keep')
              onLook(id)
            }}
            options={rooms.map(r => ({ key: r.id, text: `${r.number}, ${look.type(r.typeId).name}`, second: says(r) }))}
          />
        ) : (
          <p>{own ? 'No other room' : 'No room'} fits and is free for {b.status === 'in' ? 'the rest of their stay' : 'the whole stay'}.</p>
        ))}
      {room && dearer !== 0 && (
        <Choice
          label="The price"
          kind="pills"
          value={price}
          onChange={k => setPrice(k)}
          options={[
            { key: 'keep', text: 'Stays as they booked' },
            { key: 'new', text: `${look.type(room.typeId).name}, ${dearer > 0 ? 'adds' : 'takes off'} ${look.money(Math.abs(dearer))}` },
          ]}
        />
      )}
      {room && (
        <InFoot>
          <Act kind={go} steps={steps(room, price)} onDone={back}>
            {b.status === 'in' ? 'Move them to' : 'Give them'} {room.number}
          </Act>
          <Button onClick={back}>Leave it</Button>
        </InFoot>
      )}
      {own && (
        <div className={s.after}>
          {b.status === 'in' && b.waitingSince === null && <Quiet room={own} />}
          <Button kind="bare" size="low" className={s.edge} onClick={() => places.open({ room: own.number })}>
            Open room {own.number}
          </Button>
        </div>
      )}
    </>
  )
}

/** The sign on the door. */
export function Quiet({ room }: { room: Room }) {
  const look = useLook()
  const act = useAct()
  const nights = room.dnd && room.dndSince !== null ? look.today - room.dndSince : 0
  return (
    <>
      <Switch text="Do not disturb" second={nights > 0 ? `On for ${count(nights, 'day')}` : 'Nobody goes in to clean while this is on'} on={room.dnd} onChange={on => act.run([step('dnd', { room: room.id, on })])} why={act.away} />
      {act.error && <p className="strong">{act.error}</p>}
    </>
  )
}
