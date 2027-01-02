'use client'
// The whole hotel in 3D, and every room in it can be run from here: the building, one floor, all rooms side by side or as a list, right now or in any night of the next month.
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from 'zustand'
import type { Day } from '@/core/days'
import type { Id, Room, RoomState } from '@/core/types'
import type { StageEvents } from '@/stage/types'
import { Button, buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Glass } from '@/ui/glass'
import { useAfter, useGlides } from '@/ui/glides'
import { usePhone } from '@/ui/phone'
import { Empty, Say } from '@/ui/say'
import { Tabs } from '@/ui/tabs'
import { useApp, useDark, useHotel, useLook, useMe, useNights, usePlace, useTalk } from '../../app'
import { fillsTheCorner } from '../../building/drawing'
import { Go } from '../../frame/go'
import { justNow } from '../../open/booking/next'
import { brief } from '../../open/room/state'
import { Over } from '../../parts/over'
import { Prepared } from '../../parts/prepared'
import { Refused } from '../../parts/refused'
import { useCardFor } from '../../parts/use-cards'
import { isOpen, type Params } from '../../place'
import { roomsOn } from '../today/lists'
import { Home } from '../../theatre/hall'
import type { Scene } from '../../theatre/theatre'
import { Carry } from './carry'
import { Flat } from './flat'
import { List } from './list'
import { Names } from './names'
import { Nights } from './nights'
import { countsIn, floorSays, floorsOf, KINDS, nightParam, noneSays, onlyIn, readView, shotOf, STATES, titleOf, underOf, type Kind, type View } from './view'
import s from './rooms.module.css'

/** A sentence that has been read goes away again. */
const READ = 2600
/** What there is to do by hand after a guest has moved stays longer. */
const MOVED = 12_000
/** Keys that already mean something where the cursor is. */
const OWN = 'input, textarea, select, [contenteditable=true], [role=slider], [role=tablist], [role=menu], [role=dialog], [role=listbox], [role=grid], [data-keys]'

/** The building turns under the hand. In a floor and among all rooms the same pull takes a guest along. */
const TURNS = { hover: true, pick: true, turn: true, zoom: true }
const STANDS = { hover: true, pick: true }

/** A sentence for a moment. */
function useBriefly(): [string, (says: string) => void] {
  const [says, setSays] = useState('')
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(wait.current), [])
  return [
    says,
    useCallback((says: string) => {
      clearTimeout(wait.current)
      setSays(says)
      if (says) wait.current = setTimeout(() => setSays(''), READ)
    }, []),
  ]
}

export function Rooms() {
  const look = useLook()
  return look.rooms.length ? <Hotel /> : <NoRooms />
}

function NoRooms() {
  const me = useMe()
  const go = useDark('page')
  return (
    <div className={s.empty}>
      <h1 className="answer">Rooms</h1>
      <Empty
        action={
          me.role === 'manager' && (
            <Go to="settings" params={{ part: 'rooms' }} className={buttonClass({ kind: go })}>
              Add rooms
            </Go>
          )
        }
      >
        Your building has no rooms yet.{me.role !== 'manager' && ' Ask a manager to add the rooms.'}
      </Empty>
    </div>
  )
}

function Hotel() {
  const { places, theatre, store, talk } = useApp()
  const { params } = usePlace()
  const look = useLook()
  const me = useMe()
  const phone = usePhone()
  const off = useStore(theatre.state, t => t.off)
  const asked = useTalk(t => t.open !== null)
  const card = useCardFor('rooms')
  const place = useRef<HTMLDivElement>(null)
  const [none, setNone] = useBriefly()

  // While the hand slides over the nights, the address of the page waits until it rests.
  const [slides, setSlides] = useState<{ night: Day | null } | null>(null)
  const from = useMemo(() => readView(params, look), [params, look])
  const view: View = useMemo(() => (slides ? { ...from, night: slides.night } : from), [from, slides])
  const { kind, floor, state, night } = view
  useNights(from.night, from.night === null ? null : from.night + 1)
  const slide = useCallback((night: Day | null) => setSlides({ night }), [])
  const rest = useEffectEvent(() => {
    if (!slides) return
    places.set({ night: nightParam(look, slides.night) })
    setSlides(null)
  })
  const [rests, setRests] = useState(0)
  useEffect(() => {
    // Keys come one after the other, and a browser does not like its address to change a hundred times.
    const wait = setTimeout(rest, 250)
    return () => clearTimeout(wait)
  }, [rests])
  const now = useCallback(() => {
    setSlides(null)
    places.set({ night: null })
  }, [places])

  const counts = useMemo(() => countsIn(look, view), [look, view])
  const floors = useMemo(() => floorsOf(look), [look])
  const only = useMemo(() => onlyIn(look, view), [look, view])
  const states = useMemo(() => (night === null ? undefined : roomsOn(look, night)), [look, night])

  // ---- a guest in the hand
  const [carry] = useState(() => new Carry(store, theatre))
  const { held, over, yes, says, no, done } = useStore(carry.state)
  const moves = me.role !== 'cleaner' && kind !== 'list' && (kind === 'all' || floor !== null) && (night === null || night >= look.today) && !off
  useEffect(() => {
    carry.shows(moves ? night : undefined, kind === 'building' ? floor : null)
  }, [carry, moves, night, kind, floor])
  useEffect(() => carry.attach(place.current!), [carry])
  const last = useHotel(n => n.last)
  const moved = done && last?.seed === done.seed ? justNow(look, look.booking(done.b)!, last, look.room(done.from)?.number ?? null) : null
  const spoken = !!held || !!no || !!moved || !!says
  const quiet = useEffectEvent(() => carry.quiet())
  useEffect(() => {
    if (held || no || !(done || says)) return
    const wait = setTimeout(quiet, done ? MOVED : READ * 2)
    return () => clearTimeout(wait)
  }, [held, no, done, says])

  // ---- further in, and back out
  const toFloor = (n: number | null) => {
    if (n === null) return places.out({ floor: null })
    if (kind === 'building' && floor === null) return places.into({ floor: n, view: null })
    places.set({ floor: n, view: kind === 'list' ? 'list' : null })
  }
  const toKind = (k: Kind) => {
    if (k === kind && !(k === 'building' && floor !== null)) return
    places.set({ view: k === 'building' ? null : k, floor: null })
  }
  const toState = (st: RoomState) => {
    if (st === state) return places.set({ state: null })
    if (!counts[st]) return setNone(noneSays(look, view, st))
    setNone('')
    places.set({ state: st })
  }
  /** Tonight a room opens. In another night whoever has it is what somebody wants to see. */
  const ways = (room: Room): Params => {
    const b = night === null || me.role === 'cleaner' ? null : look.hadOn(room.id, night)
    return b ? { b: b.ref } : { room: room.number }
  }
  const press = (id: Id) => {
    const room = look.room(id)
    if (room) places.open(ways(room))
  }
  const pick = (what: StageEvents['pick']) => {
    if (kind === 'building' && floor === null) return what.floor === null ? undefined : toFloor(what.floor)
    if (what.room) return press(what.room)
    if (kind === 'building') toFloor(null)
  }

  // ---- keys: one step back, the nights, the floors
  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isOpen(places.get()) || asked) return
    // Whoever has a guest in the hand puts them back first.
    if (held) return
    const el = e.target instanceof Element ? e.target : null
    if (e.key === 'Escape') {
      if (el?.closest(OWN) && !el.closest('[role=slider], [role=tablist]')) return
      if (document.querySelector('[role=menu], [role=dialog], [role=listbox]')) return
      if (no || says) return carry.quiet(true)
      if (kind === 'building' && floor !== null) return toFloor(null)
      if (state) return places.set({ state: null })
      if (night !== null) now()
      return
    }
    if (el?.closest(OWN)) return
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (by) {
      e.preventDefault()
      const to = (night ?? look.today) + by
      const known = readView({ night: nightParam(look, to) ?? undefined }, look).night
      if (known === null && to !== look.today) return
      slide(known)
      setRests(n => n + 1)
      return
    }
    const up = kind === 'building' && floor !== null && !phone && { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!up) return
    e.preventDefault()
    const next = floors[floors.indexOf(floor) + up]
    if (next !== undefined) toFloor(next)
  })
  const today = useEffectEvent((e: Event) => {
    if (night === null) return
    e.preventDefault()
    now()
  })
  useEffect(() => {
    // Before the frame: what is open closes first, and then it is not our turn.
    const down = (e: KeyboardEvent) => key(e)
    const t = (e: Event) => today(e)
    window.addEventListener('keydown', down, true)
    window.addEventListener('guest-ai:today', t)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('guest-ai:today', t)
    }
  }, [])

  // "Close it": Guest AI knows which floor and which night they look at.
  useEffect(() => talk.see({ screen: 'rooms' }), [talk])

  const scene: Scene = {
    shot: shotOf(view),
    ...(states && { rooms: states }),
    only: held ? [held.from, ...held.fit] : only,
    move: held && over && yes ? { from: held.from, to: over } : null,
  }
  const closed = kind === 'building' && floor === null && !off
  const title = titleOf(look, view)
  const lead = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useGlides(lead, title)
  useAfter(panel, kind === 'list', 420)
  return (
    <div className={cx(s.rooms, fillsTheCorner(look.hotel.building) && s.fills)} data-kind={kind} data-floor={floor ?? undefined} data-spoken={spoken ? '' : undefined}>
      <div ref={place} className={cx(s.place, held && s.holds)}>
        <Home className={s.hotel} scene={scene} bind={closed ? TURNS : STANDS} onPick={kind === 'list' ? w => w.room && press(w.room) : pick} waits={kind === 'building'} />
      </div>
      {off && kind !== 'list' && <Flat look={look} view={view} night={night} only={only} onRoom={press} />}
      {!off && <Names shown={closed && !state} />}
      {!held && <Over says={id => (closed ? floorSays(look, look.room(id)!.floor, night) : brief(look, look.room(id)!, me, night))} />}
      {held && <Hand carry={carry} text={over ? says : ''} yes={yes || !over} name={look.name(held.b)} />}

      <section ref={lead} data-rise="" className={s.lead}>
        <h1 className="answer large">{title}</h1>
        <p className={s.under}>
          <span role="status">{none || underOf(look, off && kind === 'building' ? { ...view, kind: 'all' } : view, moves)}</span>
          {night !== null && (
            <Button kind="bare" size="low" onClick={now}>
              Right now
            </Button>
          )}
        </p>
        <ul className={s.counts} aria-label={`${floor === null ? 'Rooms' : `Rooms on floor ${floor}`}${night === null ? ' now' : ' that night'}`}>
          {STATES.map(({ state: st, long, slim }) => (
            <li key={st}>
              <button type="button" className={cx(s.count, state && state !== st && s.pale)} aria-pressed={state === st} onClick={() => toState(st)}>
                <Glass state={st} size="medium" />
                <span>
                  <b>{counts[st]}</b> <em className={s.long}>{long}</em>
                  <em className={s.slim}>{slim}</em>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {card && !spoken && night === null && kind !== 'list' && (
          <div className={s.card}>
            <Prepared key={card.id} card={card} className={s.cardSays} />
          </div>
        )}
      </section>

      <div className={s.views}>
        <Tabs id="rooms" label="How the rooms are shown" tabs={KINDS} value={kind} onChange={toKind} />
      </div>
      {floors.length > 1 && (
        <div className={s.floors} role="group" aria-label="Floors" style={{ '--rows': Math.min(10, floors.length) } as React.CSSProperties}>
          {floors.map(n => (
            <button key={n} type="button" aria-pressed={n === floor} aria-label={floorSays(look, n, night)} onClick={() => (n === floor ? toFloor(null) : toFloor(n))}>
              {n}
            </button>
          ))}
        </div>
      )}

      <div ref={panel} id="rooms-panel" data-leaves={kind === 'list' ? '' : undefined} role="tabpanel" aria-labelledby={`rooms-${kind}`} className={cx(s.panel, kind !== 'list' && s.sight)}>
        {kind === 'list' ? <List look={look} view={view} onRoom={ways} /> : <p className="sr">{panelSays(title, counts)} The same rooms stand in the list.</p>}
      </div>

      <div data-rise="" className={s.foot}>
        <Nights look={look} night={night} onSlide={slide} onRest={() => setRests(n => n + 1)} hidden={spoken} />
        {spoken && (
          <div className={s.voice} data-voice="">
            {held ? (
              <Say live>{over ? says : says || 'Hold them over the room they should have.'}</Say>
            ) : no ? (
              <Refused key={JSON.stringify(no.step)} look={look} no={no} onEnd={() => carry.quiet(true)} />
            ) : (
              <Say live>{moved?.says ?? says}</Say>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
const panelSays = (title: string, n: Record<RoomState, number>) => `${title}: ${STATES.filter(x => n[x.state]).map(x => `${n[x.state]} ${x.long}`).join(', ')}.`

/** Whoever is in the hand, and what the room below says. */
function Hand({ carry, name, text, yes }: { carry: Carry; name: string; text: string; yes: boolean }) {
  const follows = useCallback((el: HTMLElement | null) => carry.follows(el), [carry])
  return createPortal(
    <div ref={follows} className={cx(s.hand, !yes && s.not)} aria-hidden="true">
      <b>{name}</b>
      {text && <span>{text}</span>}
    </div>,
    document.body,
  )
}
