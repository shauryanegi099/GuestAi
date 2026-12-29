'use client'
// Today: who comes and who leaves, and the one thing that needs somebody now. The front desk works on this page all day.
import { useMemo, useState } from 'react'
import { longDay, sayTime } from '@/core/days'
import { count } from '@/core/words'
import { cx } from '@/ui/cx'
import { Glass } from '@/ui/glass'
import { Tabs, type Tab as OneTab } from '@/ui/tabs'
import { useKept, useLook, useMe, useOpen } from '../../app'
import { fillsTheCorner } from '../../building/drawing'
import { Go } from '../../frame/go'
import { Home } from '../../theatre/hall'
import type { Scene } from '../../theatre/theatre'
import { brief } from '../../open/room/state'
import { scaleEnd } from '../../parts/day'
import { Over } from '../../parts/over'
import { roomsOn, sizes, type Sort, type Tab } from './lists'
import { List, Nights } from './list'
import { Now } from './now'
import { Others } from './others'
import { useCards } from '../../parts/use-cards'
import s from './today.module.css'

const STATES = [
  { state: 'occupied', long: 'occupied', slim: 'occupied' },
  { state: 'available', long: 'available', slim: 'available' },
  { state: 'service', long: 'being prepared', slim: 'preparing' },
  { state: 'closed', long: 'closed', slim: 'closed' },
] as const

const some = (n: number, does: string) => `${n || 'No one'} ${does}`

export function Today() {
  const look = useLook()
  const me = useMe()
  const open = useOpen()
  const { lit, others, choose, later } = useCards()
  const [tab, setTab] = useKept<Tab>('today tab', 'arriving')
  const [sort, setSort] = useKept<Sort>('today sort', 'time')
  const [night, setNight] = useState<number | null>(null)
  const next = look.arriving()[0] ?? null
  // The light falls out of the room it is about: of the card, or of the next guest.
  const about = lit ? (lit.show.booking ? look.roomOf(look.booking(lit.show.booking)!)?.id : lit.show.rooms?.[0]) : next && look.roomOf(next)?.id
  const lamp = about ?? null
  // Whoever stands in the light does not stand in the list below it a second time.
  const inLight = (lit ? lit.show.booking : next?.id) ?? null
  const many = useMemo(() => sizes(look), [look])
  // Whoever points at another night sees that night, in the building and in the numbers beside it.
  const counts = look.counts(night ?? undefined)
  const sold = look.night(night ?? look.today)
  const to = scaleEnd(look)
  const scene: Scene = { shot: { kind: 'building' }, lamp: night === null ? lamp : null, ...(night !== null && { rooms: roomsOn(look, night) }) }

  const TABS: (OneTab<Tab> & { always?: boolean })[] = [
    { key: 'missed', text: 'Did not come' },
    { key: 'arriving', text: 'Arriving', always: true },
    { key: 'leaving', text: 'Leaving', always: true },
    { key: 'staying', text: 'Staying', always: true },
    { key: 'new', text: 'New', always: true },
    { key: 'unplaced', text: 'No room yet' },
    { key: 'cancelled', text: 'Cancelled' },
    { key: 'nights', text: 'Next nights', always: true },
  ]
  // A list that has just become empty stays until somebody looks at another one.
  const tabs = TABS.filter(t => t.always || many[t.key] > 0 || t.key === tab).map(({ key, text }) => ({ key, text, ...(key !== 'nights' && { count: many[key] }) }))
  const quiet = !many.arriving && !many.leaving
  const fresh = look.h.all('bookings').length === 0
  return (
    <div className={cx(s.today, fillsTheCorner(look.hotel.building) && s.fills)}>
      <Home data-guide="hotel" className={s.hotel} scene={scene} bind={{ hover: true, pick: true }} onRoom={open.room} waits />
      <Over says={id => brief(look, look.room(id)!, me, night)} />
      <section className={s.lead}>
        <h1 className="answer large">
          {fresh ? (
            <>
              Your hotel <br />
              is ready
            </>
          ) : quiet ? (
            <>
              Everyone is <br />
              where they should be
            </>
          ) : (
            <>
              {some(many.arriving, 'arriving')}, <br />
              {some(many.leaving, 'leaving').toLowerCase()}
            </>
          )}
        </h1>
        <p className={s.when}>
          {night === null ? `${longDay(look.today)}, ${sayTime(look.time)}` : `Night of ${longDay(night)}`}
          <br />
          <span>{fresh ? `${count(sold.free, 'room')} ${sold.free === 1 ? 'is' : 'are'} free tonight` : `${sold.sold} of ${sold.total} rooms sold${night === null ? ' tonight' : ''}`}</span>
        </p>
        <ul className={s.counts} aria-label={night === null ? 'Rooms now' : 'Rooms that night'}>
          {STATES.map(({ state, long, slim }) => (
            <li key={state}>
              <Go to="rooms" params={{ state }} className={s.count}>
                <Glass state={state} size="medium" />
                <span>
                  <b>{counts[state]}</b> <em className={s.long}>{long}</em>
                  <em className={s.slim}>{slim}</em>
                </span>
              </Go>
            </li>
          ))}
        </ul>
      </section>

      <Now card={lit} more={others.length} guest={next} room={lamp} to={to} onLater={later} />
      <Others cards={others} onChoose={choose} />
      <Tabs id="today" label="Guests" className={s.tabs} tabs={tabs} value={tab} onChange={setTab} />
      <section id="today-panel" role="tabpanel" aria-labelledby={`today-${tab}`} className={s.list}>
        {tab === 'nights' ? <Nights look={look} onPoint={setNight} /> : <List key={tab} tab={tab} to={to} sort={sort} onSort={setSort} lit={inLight} />}
      </section>
    </div>
  )
}
