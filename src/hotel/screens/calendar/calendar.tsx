'use client'
// Who is in which room on which night. A guest is carried to another room, an empty night becomes a booking, and the hotel above shows the night that is pressed.
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { fromIso, iso, type Day } from '@/core/days'
import { HORIZON } from '@/core/types'
import { count } from '@/core/words'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Menu } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { useApp, useKept, useLook, usePlace } from '../../app'
import { BACK, usePast } from '../../parts/past'
import { useCardFor } from '../../parts/use-cards'
import { Work } from '../../parts/work'
import type { Scene } from '../../theatre/theatre'
import { useMedia } from '../../use-media'
import { roomsOn } from '../today/lists'
import { Board, type BoardHandle } from './board'
import { Hand } from './carry'
import { DateButtons, DateTitle, viewsAt } from './dates'
import { Held } from './held'
import { beginning, isView, NIGHTS, nobodyIn, onlyOf, type Only, type View } from './grid'
import { Sight } from './sight'
import { Voice } from './voice'
import s from './calendar.module.css'

/** So many nights before somebody gets there, older bookings are fetched. */
const SOON = 14
const views = viewsAt('guest-ai calendar')

/** What the page wants to find again. day: null is always today. */
interface Was {
  day: Day | null
  depth: number
}
/** "2027-01-08", or the number of the day from a link of another page. */
const dayIn = (text: string | undefined): Day | null => (!text ? null : /^\d{4,6}$/.test(text) ? Number(text) : fromIso(text))

export function Calendar() {
  const { kept, places, store } = useApp()
  const live = useLook()
  const { params } = usePlace()
  const brief = useMedia('(max-width: 900px)')
  const saved = useSyncExternalStore(views.subscribe, views.get, () => null)
  const view = isView(params.show) ? params.show : saved
  const [{ sight, hand }] = useState(() => {
    const was = kept.get('calendar') as Was | undefined
    const [origin, end] = [beginning(live), live.today + HORIZON]
    const wanted = dayIn(params.day)
    const first = Math.min(end - NIGHTS.two, Math.max(origin, wanted ?? was?.day ?? live.today))
    const sight = new Sight(origin, end, first, NIGHTS[view ?? 'two'], was?.depth)
    return { sight, hand: new Hand(store, sight) }
  })
  const { first, nights, from, to, measured } = useStore(sight.state, useShallow(x => ({ first: x.first, nights: x.nights, from: x.from, to: x.to, measured: x.col > 0 })))
  const past = usePast(Math.max(sight.origin, from - SOON), to)
  const { look } = past
  const since = past.state === 'here' ? sight.origin : live.today - BACK
  useLayoutEffect(() => hand.sees(look), [hand, look])
  const { held, over } = useStore(hand.state, useShallow(h => ({ held: h.held, over: h.over })))
  const [only, setOnly] = useKept<Only>('calendar only', 'all')
  const [night, setNight] = useState<Day | null>(null)
  const board = useRef<BoardHandle>(null)
  const card = useCardFor('calendar')
  const { today } = look

  // ---- where it stands, also in the address
  const wrote = useRef(params.day)
  useEffect(
    () =>
      sight.onRest(() => {
        const day = sight.now.first === store.look.today ? null : iso(sight.now.first)
        wrote.current = day ?? undefined
        places.set({ day })
      }),
    [sight, places, store],
  )
  const goTo = useEffectEvent((day: Day) => sight.go(day))
  useEffect(() => {
    if (params.day === wrote.current) return
    wrote.current = params.day
    goTo(dayIn(params.day) ?? store.look.today)
  }, [params.day, store])
  // A night has passed, and whoever looked at today wants to go on seeing today.
  const was = useRef(today)
  useEffect(() => {
    if (sight.now.first === was.current && was.current !== today) goTo(today)
    was.current = today
  }, [today, sight])
  useEffect(
    () => () => {
      const { first } = sight.now
      kept.set('calendar', { day: first === store.look.today ? null : first, depth: sight.depth } satisfies Was)
    },
    [kept, sight, store],
  )
  useEffect(() => {
    const back = (e: Event) => {
      e.preventDefault()
      setNight(null)
      board.current?.go(store.look.today)
    }
    window.addEventListener('guest-ai:today', back)
    return () => window.removeEventListener('guest-ai:today', back)
  }, [store])

  const choose = (v: View) => {
    views.set(v)
    places.set({ show: v })
  }
  const all = useMemo(() => onlyOf(look), [look])
  const nobody = useMemo(() => (past.state === 'here' ? nobodyIn(look, only, first, first + nights) : null), [look, only, first, nights, past.state])
  const target = held && over !== null ? sight.list[over] : undefined
  const scene = useMemo((): Scene => {
    const room = target?.kind === 'room' ? target.room.id : null
    const own = held && look.roomOf(held.b)?.id
    return { shot: { kind: 'building' }, ...(night !== null && night >= since && { rooms: roomsOn(look, night) }), ...(room && { lamp: room, move: own ? { from: own, to: room } : null }) }
  }, [look, night, since, held, target])
  const press = (day: Day) => {
    // Whoever looks at another night has read why something did not work.
    hand.quiet(true)
    setNight(day === night ? null : day)
  }
  return (
    <Work
      own
      className={s.cal}
      title={
        <DateTitle
          look={look}
          sight={sight}
          view={view}
          onGo={day => board.current?.go(day)}
          info={day => {
            const { free } = look.night(day)
            return day < today ? undefined : { text: free > 0 ? String(free) : 'full', quiet: free <= 0, says: free > 0 ? `${count(free, 'room')} free` : 'no room is free' }
          }}
        />
      }
      controls={
        <>
          <DateButtons look={look} sight={sight} view={view} onGo={day => board.current?.go(day)} onView={choose} />
          <Menu
            label="Who stands out"
            button={
              <Button className={cx(s.menu, only !== 'all' && s.on)}>
                {brief && only === 'all' ? 'All' : (all.find(o => o.key === only)?.label ?? 'Every booking')}
                <Icon name="down" />
              </Button>
            }
            actions={all.map(o => ({ key: o.key, text: o.label, now: o.key === only, onPick: () => setOnly(o.key) }))}
          />
        </>
      }
      strip={{
        scene,
        params: night === null ? {} : { day: iso(night) },
        label: `The hotel ${night === null ? 'now' : `on the night of ${look.day(night)}`}`,
        moment: night === null ? null : night === today ? 'Tonight' : `Night of ${look.day(night)}`,
      }}
    >
      <Board ref={board} look={look} sight={sight} hand={hand} view={view} only={only} night={night} onNight={press} since={since} offer={card?.steps ?? null} />
      <span className={s.edge} aria-hidden="true" />
      <Voice look={look} hand={hand} night={night !== null && night >= since ? night : null} onNight={setNight} nobody={nobody} onEverybody={() => setOnly('all')} past={past} began={measured && first === sight.origin && first < today ? first : null} card={card} />
      <Held hand={hand} />
    </Work>
  )
}
