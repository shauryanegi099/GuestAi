'use client'
// The day of everybody who cleans: hours from left to right, one line for each of them, and every room where its turn is. On a phone the same rooms stand one under the other.
import { useCallback, useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from 'zustand'
import { sayTime } from '@/core/days'
import { JOBS, step } from '@/core/jobs'
import type { Look } from '@/core/look'
import type { Staff } from '@/core/types'
import { list } from '@/core/words'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Menu } from '@/ui/float'
import { Icon } from '@/ui/icon'
import { useMe, useOpen, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { Act, useAct } from '../../parts/act'
import { Tag, type TagHandle } from '../../parts/tag'
import tags from '../../parts/tag.module.css'
import { inLanes, type Hand } from './carry'
import { useSlide } from './slide'
import { awayToday, comesShort, hoursOf, lanesOf, loadOf, nextStep, placeOf, restSays, saysOf, scaleOf, shareOut, slotsOf, timeOf, whoOf, type Lane, type Scale, type Slot } from './view'
import s from './lanes.module.css'

const vars = (values: Record<`--${string}`, number>) => values as CSSProperties
const hour = (m: number) => sayTime(m).replace(':00', '')

export interface LanesProps {
  look: Look
  hand: Hand
  /** A step from a menu was not possible. */
  onRefused(error: string): void
}
export function Lanes({ look: live, hand, onRefused }: LanesProps) {
  const me = useMe()
  const now = useStore(hand.state)
  const act = useAct(onRefused)
  const board = useRef<HTMLDivElement>(null)
  const tag = useRef<TagHandle>(null)
  // While a room is in the hand, the lists show the day as it would be.
  const look = now.lands ? live : (now.plan ?? now.held?.look ?? live)
  const lanes = useMemo(() => lanesOf(look), [look])
  const base = now.lands ? live : (now.held?.look ?? live)
  const scale = useMemo((): Scale => {
    const a = scaleOf(base, lanesOf(base))
    return base === look ? a : { from: a.from, to: Math.max(a.to, scaleOf(look, lanes).to) }
  }, [base, look, lanes])
  const held = now.held?.room ?? null
  useSlide(board, look, held?.id ?? null)
  useEffect(() => hand.attach(board.current!), [hand])

  const says = (e: SyntheticEvent, at: boolean) => {
    const bar = (e.target as Element).closest<HTMLElement>('[data-job]')
    const lane = lanes.find(x => x.slots.some(j => j.room.id === bar?.dataset.job))
    if (!bar || !lane || hand.state.getState().held || !inLanes(board.current!)) return tag.current?.hide()
    // The press that opens the room is no reason to say it as well.
    if (at && !(e.target as Element).matches(':focus-visible')) return
    tag.current?.over(bar, saysOf(look, lane.slots.find(j => j.room.id === bar.dataset.job)!, lane.staff), bar.dataset.job!, at)
  }
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const bar = (e.target as Element).closest<HTMLElement>('[data-job]')
    if (!bar || e.altKey) return
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      const j = slotsOf(lanes).find(x => x.room.id === bar.dataset.job)
      if (!j) return
      e.preventDefault()
      e.stopPropagation()
      const next = nextStep(look, j)
      return next && act.run(next.steps)
    }
    if (e.metaKey || e.ctrlKey || !/^Arrow|^Home$|^End$/.test(e.key)) return
    const to = nearest(board.current!, bar, e.key)
    if (!to) return
    e.preventDefault()
    to.focus({ preventScroll: true })
    to.closest('[data-job]')?.scrollIntoView({ block: 'nearest' })
  }
  const first = slotsOf(lanes)[0]?.room.id
  const others = (staff: Staff) => list(look.cleaners.filter(x => x.id !== staff.id).map(x => x.name))
  const away = awayToday(look)
  const loose = lanes.at(-1)?.staff === null
  // Hours mean nothing while nobody has a room.
  const planned = lanes.some(x => x.staff && x.slots.some(j => !j.over))
  return (
    <div
      ref={board}
      className={cx(s.board, lanes.length + away.length <= 4 && s.tall, lanes.some(x => x.slots.some(j => j.over)) && s.rest, held && !now.lands && s.holding)}
      onKeyDown={keys}
      onPointerOver={e => e.pointerType === 'mouse' && says(e, false)}
      onPointerLeave={() => tag.current?.hide()}
      onPointerDown={() => tag.current?.hide()}
      onFocus={e => says(e, true)}
      onBlur={() => tag.current?.hide()}
    >
      <div className={cx(s.ruler, !planned && !held && s.blank)} aria-hidden="true">
        <span className={s.hours}>
          {hoursOf(scale).map(h => {
            const far = Math.abs(h - look.time) / (scale.to - scale.from)
            return (
              <span key={h} className={cx(s.hour, far < 0.055 && s.under, far < 0.1 && s.close)} style={vars({ '--at': placeOf(scale, h) })}>
                {hour(h)}
              </span>
            )
          })}
          {look.time >= scale.from && (
            <span className={s.time} style={vars({ '--at': placeOf(scale, look.time) })}>
              {sayTime(look.time)}
            </span>
          )}
        </span>
      </div>
      <div className={s.lanes} data-now={look.time >= scale.from && look.time <= scale.to ? '' : undefined} style={vars({ '--now': placeOf(scale, look.time) })}>
        {lanes.map(lane => (
          <section key={lane.staff?.id ?? ''} data-lane={lane.staff?.id ?? ''} aria-label={`${lane.staff?.name ?? 'Nobody yet'}, ${loadOf(lane)}`} className={cx(s.lane, !lane.staff && s.loose)}>
            <Who
              look={look}
              lane={lane}
              away={lane.staff && JOBS.shift.check(look, { staff: lane.staff.id, here: false }, me)}
              others={lane.staff ? others(lane.staff) : ''}
              onAway={() => act.run([step('shift', { staff: lane.staff!.id, here: false })])}
              share={lane.staff || !look.cleaningHours || lane.slots.every(j => j.inside) ? [] : shareOut(look, lanes)}
            />
            <Track look={look} lane={lane} scale={scale} held={held?.id ?? null} lands={now.lands} stop={first} />
          </section>
        ))}
        {/* While it is in the hand, a room can also be taken off every list. */}
        {!loose && held?.cleanerId && !now.lands && (
          <section data-lane="" className={cx(s.lane, s.loose, s.fresh)}>
            <div className={s.who}>
              <span className={s.name}>Nobody</span>
              <span className={s.load}>Take it off the lists</span>
            </div>
            <ul className={s.track} />
          </section>
        )}
        {away.map(x => (
          <section key={x.id} className={cx(s.lane, s.off)} aria-label={`${x.name}, not here today`}>
            <div className={s.who}>
              <span className={s.name}>{x.name}</span>
              <span className={s.load}>Not here today</span>
              <Act size="low" className={s.do} steps={[step('shift', { staff: x.id, here: true })]} onRefused={onRefused}>
                Here after all
              </Act>
            </div>
          </section>
        ))}
      </div>
      <Tag ref={tag} />
      <InHand hand={hand} />
    </div>
  )
}

/** The room that lies in this direction, by what can be seen. */
function nearest(board: HTMLElement, from: HTMLElement, key: string): HTMLElement | null {
  const all = [...board.querySelectorAll<HTMLElement>('[data-job]')].filter(x => x.offsetParent)
  const at = all.indexOf(from)
  const linkOf = (x: HTMLElement | undefined) => x?.querySelector<HTMLElement>('a') ?? null
  if (key === 'Home') return linkOf(all[0])
  if (key === 'End') return linkOf(all.at(-1))
  const wide = inLanes(board)
  if (!wide && (key === 'ArrowLeft' || key === 'ArrowRight')) return (key === 'ArrowRight' && from.querySelector<HTMLElement>('button')) || linkOf(from)
  const by = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1
  if (!wide) return linkOf(all[at + by])
  const own = from.closest('[data-lane]')
  if (key === 'ArrowLeft' || key === 'ArrowRight') return all[at + by]?.closest('[data-lane]') === own ? linkOf(all[at + by]) : null
  const lanes = [...board.querySelectorAll('[data-lane]')].filter(x => x.querySelector('[data-job]'))
  const next = lanes[lanes.indexOf(own!) + by]
  const x = from.getBoundingClientRect().left
  const near = [...(next?.querySelectorAll<HTMLElement>('[data-job]') ?? [])].filter(el => el.offsetParent).sort((a, b) => Math.abs(a.getBoundingClientRect().left - x) - Math.abs(b.getBoundingClientRect().left - x))[0]
  return linkOf(near)
}

interface WhoProps {
  look: Look
  lane: Lane
  /** Why they cannot be marked as away. '': they can. */
  away: string | null
  others: string
  onAway(): void
  share: ReturnType<typeof shareOut>
}
function Who({ look, lane, away, others, onAway, share }: WhoProps) {
  const { staff, slots } = lane
  const now = slots.find(j => j.now)
  return (
    <div className={s.who}>
      {staff ? (
        <Menu
          label={staff.name}
          button={
            <button type="button" className={cx(s.name, s.menu)}>
              {staff.name}
              <Icon name="down" />
            </button>
          }
          actions={[{ key: 'away', text: 'Not here today', second: !slots.length ? undefined : others ? `Their rooms go to ${others}` : 'Nobody else cleans today', why: away || null, onPick: onAway }]}
        />
      ) : (
        <span className={s.name}>Nobody yet</span>
      )}
      <span className={s.load}>{loadOf(lane)}</span>
      {now ? (
        <Act size="low" className={cx(s.do, s.own)} steps={nextStep(look, now)!.steps}>
          {now.room.number} is clean
        </Act>
      ) : (
        share.length > 0 && (
          <Act size="low" className={s.do} steps={share}>
            {share.length === 1 ? 'Give it out' : 'Share them out'}
          </Act>
        )
      )}
    </div>
  )
}

interface TrackProps {
  look: Look
  lane: Lane
  scale: Scale
  held: string | null
  lands: boolean
  /** The room that the Tab key comes to. */
  stop: string | undefined
}
function Track({ look, lane, scale, held, lands, stop }: TrackProps) {
  const open = useOpen()
  const { params } = usePlace()
  const { staff, slots } = lane
  const over = slots.filter(j => j.over)
  // It is next already, whatever its hour is.
  const next = staff ? look.order(staff.id).find(r => r.clean !== 'cleaning')?.id : undefined
  const place = (j: Slot): CSSProperties => {
    const [a, b] = [placeOf(scale, j.from), placeOf(scale, j.to)]
    const comes = j.next && j.late ? placeOf({ from: j.from, to: j.to }, look.time > j.from && j.next.waitingSince !== null ? look.time : (j.next.eta ?? look.hotel.checkInFrom)) : 0
    return vars({ '--from': a, '--to': b, '--done': j.now ? placeOf({ from: j.from, to: j.to }, look.time) : 0, '--comes': comes })
  }
  return (
    <ul className={s.track}>
      {slots.map(j => {
        const todo = j.room.id === next ? null : nextStep(look, j)
        return (
          <li
            key={j.room.id}
            data-job={j.room.id}
            data-now={j.now ? '' : undefined}
            className={cx(s.slot, j.now && s.current, j.late && s.late, j.service && s.service, j.over && s.over, j.inside && s.leaves, j.room.id === held && (lands ? s.hidden : s.ghost))}
            style={staff && !j.over ? place(j) : undefined}
          >
            <Go open={{ room: j.room.number }} draggable={false} tabIndex={j.room.id === stop ? 0 : -1} className={cx(s.bar, params.room === j.room.number && s.open, j.room.number.length > 4 && s.long)}>
              <b className={s.number}>{j.room.number}</b>
              {j.next && <span className={s.at}>{comesShort(look, j.next)}</span>}
              <span className={s.guest}>{j.next ? look.name(j.next) : j.service ? 'Fresh up' : j.inside ? (j.still ? 'Still there' : `Leaves ${hour(look.leavesBy(j.inside))}`) : ''}</span>
              <span className={s.when}>{timeOf(j, !!staff)}</span>
              <span className={s.words}>{whoOf(look, j)}</span>
              <span className="sr">{look.type(j.room.typeId).name}</span>
              <span className={cx('sr', s.rest)}>{restSays(look, j, staff)}</span>
            </Go>
            {j.late && staff && !j.over && <span className={s.light} aria-hidden="true" />}
            {todo && (
              <Act size="low" className={s.do} steps={todo.steps}>
                {todo.text}
              </Act>
            )}
          </li>
        )
      })}
      {over.length > 0 && (
        <li className={s.more}>
          <Menu
            place="bottom end"
            label="Not today any more"
            button={
              <Button size="low" aria-label={`${over.length} more, not today any more`}>
                +{over.length}
              </Button>
            }
            actions={over.map(j => ({ key: j.room.id, text: j.room.number, second: whoOf(look, j), onPick: () => open.room(j.room.id) }))}
          />
        </li>
      )}
    </ul>
  )
}

/** The room in the hand, and what it would mean to let go. They lie above everything, at a place of the screen and not of the page. */
function InHand({ hand }: { hand: Hand }) {
  const { held, says, lands, steps } = useStore(hand.state)
  const shows = useCallback((el: HTMLElement | null) => hand.shows(el), [hand])
  const follows = useCallback((el: HTMLElement | null) => hand.follows(el), [hand])
  if (!held) return null
  const next = held.look.arriving().find(b => held.look.roomOf(b)?.id === held.room.id)
  return createPortal(
    <>
      <div ref={shows} className={cx(s.float, lands && s.lands)} aria-hidden="true">
        <b className={s.number}>{held.room.number}</b>
        {next && <span className={s.guest}>{held.look.name(next)}</span>}
      </div>
      {says && !lands && (
        <div ref={follows} className={cx(tags.tag, s.says, !steps && s.no)} role="status">
          {says}
        </div>
      )}
    </>,
    document.body,
  )
}
