'use client'
// The changes, day by day. A line opens what it is about, and lights its rooms in the hotel beside it. New lines wait while somebody reads further down, so nothing ever moves under the eyes.
import { memo, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { Day } from '@/core/days'
import type { JobName } from '@/core/jobs'
import type { Look } from '@/core/look'
import { ruleOf } from '@/core/run'
import type { Entry, Id, Role } from '@/core/types'
import { count } from '@/core/words'
import { Bones, Lines } from '@/ui/bones'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Ball } from '@/ui/ball'
import { Icon } from '@/ui/icon'
import { giveCursor } from '@/ui/press'
import { AWAY, useApp, useHotel, useKept, useLook, useMe, usePlace } from '../../app'
import { Go } from '../../frame/go'
import { fully } from '../../frame/said'
import { useCursor } from '../../parts/cursor'
import { PHONE } from '../../use-media'
import type { Seen } from './older'
import { ALL, dayName, daysOf, eachOf, endOfIt, endText, floorOf, isAll, isUndone, mayUndo, NONE, opensOf, roomsOf, saysOf, sizeOf, timeOf, toParams, whoOf, whyOf, type Filter, type Row } from './view'
import s from './record.module.css'

/** So many changes stand there at first, with as many whole days as that takes. */
const FIRST = 14
/** So many lines are drawn at once, and so many more as soon as their end comes near. */
const LINES = 60
/** Whoever is further down than this reads something there. */
const DOWN = 60
/** So many sentences of one change are read at once. */
const FEW = 4

interface ListProps {
  f: Filter
  id: string
  seen: Seen
  onLit(rooms: readonly Id[] | null): void
}
export const List = memo(function List({ f, id, seen, onLit }: ListProps) {
  const { kept, places } = useApp()
  const look = useLook()
  const { role } = useMe()
  const away = useHotel(n => n.status === 'away')
  const { entries, end, state, more } = seen
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)

  // Somebody who comes back finds it where they left it. On a phone the whole window scrolls, and the frame does this.
  useLayoutEffect(() => {
    const key = `scroll record ${id}`
    const el = box.current!
    el.scrollTop = (kept.get(key) as number | undefined) ?? 0
    return () => void kept.set(key, el.scrollTop)
  }, [kept, id])

  /** The newest line that was there when somebody began to read further down. */
  const [held, setHeld] = useState<Id | null>(null)
  const scrolled = useEffectEvent(() => {
    const down = list.current!.getBoundingClientRect().top - Math.max(0, box.current!.getBoundingClientRect().top) < -DOWN
    setHeld(was => (down ? (was ?? entries[0]?.id ?? null) : null))
  })
  // Gone together with the list, because the page scrolls once more when something shorter takes its place.
  useLayoutEffect(() => {
    const on = () => scrolled()
    document.addEventListener('scroll', on, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', on, { capture: true })
  }, [])
  const fresh = held === null ? 0 : Math.max(0, entries.findIndex(e => e.id === held))
  const goUp = () => {
    setHeld(null)
    requestAnimationFrame(() => (matchMedia(PHONE).matches ? window : box.current!).scrollTo({ top: 0 }))
  }

  const parts = useMemo(() => daysOf(look, entries.slice(fresh), end), [look, entries, fresh, end])
  /** The oldest day that is shown. */
  const [floor, setFloor] = useKept<Day | null>(`record floor ${id}`, null)
  const first = useMemo(() => floorOf(parts, null, FIRST), [parts])
  if (floor === null && first !== null) setFloor(first)
  const [most, setMost] = useKept(`record lines ${id}`, LINES)
  const next = floor === null ? undefined : parts.find(p => p.day < floor)
  const open = floor === null ? parts : parts.filter(p => p.day >= floor)
  const lines = open.reduce((n, p) => n + p.rows.length, 0)
  // The next older day is not known yet, or this one is longer than what has arrived of it.
  const wants = !end && !next && lines <= most
  useEffect(() => {
    if (wants && state === 'here') more()
  }, [wants, state, more])

  const days = open.map((p, i) => ({ ...p, rows: p.rows.slice(0, Math.max(0, most - open.slice(0, i).reduce((n, q) => n + q.rows.length, 0))) })).filter(p => p.rows.length)

  // ---- the keyboard: the Tab key stops here once, and the arrows go from line to line
  const [at, setAt] = useState<Id | null>(null)
  const now = at ?? days[0]?.rows[0]?.id ?? null
  const things = () => [...list.current!.querySelectorAll<HTMLElement>('[data-line-of]')].flatMap(li => li.querySelector<HTMLElement>(':scope > div [data-row], :scope > div button') ?? [])
  const keys = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const all = things()
    const here = all.findIndex(x => x.closest('[data-line-of]')!.contains(document.activeElement))
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : here + (e.key === 'ArrowDown' ? 1 : -1)
    if (!all[to]) return
    e.preventDefault()
    giveCursor(all[to])
  }
  const lineOf = (e: FocusEvent) => (e.target as HTMLElement).closest<HTMLElement>('[data-line-of]')?.dataset.lineOf ?? null
  /** The cursor goes to the first line of this day as soon as it is there. */
  const wanted = useRef<Day | null>(null)
  useLayoutEffect(() => {
    const part = wanted.current !== null && list.current!.querySelector(`[data-day="${wanted.current}"]`)
    if (!part) return
    wanted.current = null
    giveCursor(part.querySelector<HTMLElement>('[data-row], button'))
  })

  const today = isAll(f) && days.length > 0 && days[0]!.day !== look.today
  return (
    <div ref={box} id="record-panel" role="tabpanel" aria-labelledby="record-done" className={s.box}>
      {fresh > 0 && (
        <Button size="low" className={s.fresh} onClick={goUp}>
          {count(fresh, 'new change')}
        </Button>
      )}
      <div ref={list} data-guide="work" className={s.list} onKeyDown={keys} onFocus={e => setAt(lineOf(e))} data-rows="">
        {today && (
          <section className={s.part}>
            <h2 className={s.head}>
              <span className="name">Today</span>
            </h2>
            <p className="soft">Nothing has been changed yet today. Ask for something, or press any button, and it appears here.</p>
          </section>
        )}
        {days.map(p => (
          <section key={p.day} className={s.part} data-day={p.day}>
            <h2 className={s.head}>
              <span className="name">{dayName(look, p.day)}</span>
              {p.whole && <span className={s.size}>{sizeOf(p)}</span>}
            </h2>
            <ul className={s.lines}>
              {p.rows.map(row => (
                <Line key={row.id} row={row} on={row.id === now} at={at} look={look} role={role} away={away} onLit={onLit} />
              ))}
            </ul>
          </section>
        ))}
        {lines > most && <Near key={most} onSeen={() => setMost(most + LINES)} />}
      </div>
      {next ? (
        <Button
          className={s.older}
          onClick={() => {
            wanted.current = next.day
            setFloor(next.day)
          }}
        >
          Show {dayName(look, next.day)}
        </Button>
      ) : end ? (
        <div className={s.over}>
          <p className={entries.length ? 'soft' : 'say'}>{endText(look, f, entries.length > 0)}</p>
          {!entries.length && !isAll(f) && <Button onClick={() => places.set(toParams(look, NONE))}>{ALL}</Button>}
        </div>
      ) : state === 'failed' ? (
        <div className={s.over}>
          <p>{away ? 'Older changes need a connection.' : 'The older changes did not load. They are complete on our side.'}</p>
          <Button size="low" onClick={more}>
            Try again
          </Button>
        </div>
      ) : (
        lines <= most && (
          <div className={cx(s.more, 'late')}>
            <p className="sr">Looking further back.</p>
            <Bones>
              <Lines many={entries.length ? 4 : 12} high={38} />
            </Bones>
          </div>
        )
      )}
    </div>
  )
})

/** Tells when the end of the list comes near. */
function Near({ onSeen }: { onSeen(): void }) {
  const el = useRef<HTMLDivElement>(null)
  const seen = useEffectEvent(onSeen)
  useEffect(() => {
    const near = new IntersectionObserver(([e]) => e!.isIntersecting && seen())
    near.observe(el.current!)
    return () => near.disconnect()
  }, [])
  return <div ref={el} className={s.near} />
}

/** Takes one change back. What the guest may already know about is asked once more, and what is in the way can be taken back right here. */
function useTakeBack() {
  const { store } = useApp()
  const { hotel } = useLook()
  const [asks, setAsks] = useState<Entry | null>(null)
  const [no, setNo] = useState<{ text: string; newer?: Entry } | null>(null)
  const undo = async (e: Entry, sure = false) => {
    setNo(null)
    if (!sure && e.jobs.some(j => ruleOf(hotel, j as JobName) !== 'do')) return setAsks(e)
    setAsks(null)
    const r = await store.undo(e.id, { tells: true, known: e })
    if (!r.ok) setNo({ text: r.error, newer: r.newer })
  }
  return { asks, no, undo, leave: () => (setAsks(null), setNo(null)) }
}

interface LineProps {
  row: Row
  /** The Tab key comes to this one. */
  on: boolean
  /** Where the cursor was last. */
  at: Id | null
  look: Look
  role: Role
  away: boolean
  onLit(rooms: readonly Id[] | null): void
}
const Line = memo(function Line({ row, on, at, look, role, away, onLit }: LineProps) {
  const el = useRef<HTMLLIElement>(null)
  const cursor = useCursor(el)
  const [all, setAll] = useState(false)
  const [each, setEach] = useState(false)
  const { asks, no, undo, leave } = useTakeBack()
  const [e] = row.entries as [Entry]
  const several = row.entries.length > 1
  const says = useMemo(() => saysOf(row), [row])
  const shown = all || says.length <= FEW ? says : says.slice(0, FEW - 1)
  const why = whyOf(e)
  const undone = isUndone(row)
  const rooms = useMemo(() => roomsOf(look, row.entries), [look, row])
  const tab = on ? 0 : -1
  const why0 = away ? AWAY : null
  return (
    <li
      ref={el}
      className={cx(s.line, undone && s.undone)}
      data-line-of={row.id}
      onPointerEnter={x => x.pointerType === 'mouse' && onLit(rooms)}
      onPointerLeave={() => onLit(null)}
      onFocus={x => {
        cursor.onFocus()
        // One of the lines inside speaks for itself.
        if (x.target.closest('[data-line-of]') === el.current && x.target.matches(':focus-visible')) onLit(rooms)
      }}
      onBlur={x => {
        cursor.onBlur(x)
        onLit(null)
      }}
    >
      <time className={s.time}>{timeOf(row)}</time>
      <div className={cx(s.what, why && s.asked)}>
        <Opens e={e} tab={tab} plain={several}>
          {shown.map((t, i) => (
            <span key={i} className={s.says}>
              {t}
            </span>
          ))}
        </Opens>
        {shown.length < says.length && (
          <Button kind="bare" size="low" tabIndex={tab} className={s.all} onClick={() => setAll(true)}>
            and {says.length - shown.length} more
          </Button>
        )}
        {why && (
          <p className={s.why}>
            <Ball small className={s.mark} />
            {why}
          </p>
        )}
        {asks && (
          <div className={s.ask} role="status">
            <p>Take back: {fully(asks.lines, asks.jobs)}.</p>
            <Button size="low" autoFocus why={why0} onClick={() => void undo(asks, true)}>
              Take it back
            </Button>
            <Button kind="bare" size="low" onClick={leave}>
              Leave it
            </Button>
          </div>
        )}
        {no && e.undo === 'yes' && (
          <div className={s.ask} role="status">
            <p>
              {no.text}
              {no.newer && ` ${fully(no.newer.lines, no.newer.jobs)}, by ${whoOf(no.newer)}.`}
            </p>
            {no.newer && (
              <Button size="low" why={why0} onClick={() => void undo(no.newer!)}>
                Undo that first
              </Button>
            )}
            <Button kind="bare" size="low" onClick={leave}>
              Leave it
            </Button>
          </div>
        )}
      </div>
      <p className={s.who}>
        {e.via === 'ai' && <Ball small className={s.mark} />}
        {whoOf(e)}
      </p>
      <div className={s.end}>
        {several ? (
          <Button kind="bare" size="low" tabIndex={tab} aria-expanded={each} onClick={() => setEach(!each)}>
            {count(row.entries.length, 'change')} <Icon name="down" />
          </Button>
        ) : mayUndo(e, role) && !asks && !no ? (
          <Button kind="bare" size="low" tabIndex={tab} why={why0} aria-label={`Undo: ${says[0]}`} onClick={() => void undo(e)}>
            Undo
          </Button>
        ) : (
          <span>{endOfIt(e)}</span>
        )}
      </div>
      {each && (
        <ul className={cx(s.lines, s.each)}>
          {eachOf(row).map(r => (
            <Line key={r.id} row={r} on={r.id === at} at={at} look={look} role={role} away={away} onLit={onLit} />
          ))}
        </ul>
      )}
    </li>
  )
})

/** The words of a line lead to what it is about: the guest, the conversation or the room. */
function Opens({ e, tab, plain, children }: { e: Entry; tab: number; plain: boolean; children: ReactNode }) {
  const { places, store } = useApp()
  const look = useLook()
  const { params } = usePlace()
  const [busy, setBusy] = useState(false)
  const [no, setNo] = useState('')
  const to = plain ? null : opensOf(look, e)
  const rest = { tabIndex: tab, 'data-row': '', className: cx(s.says, s.opens, busy && s.busy) }
  if (!to) return <div>{children}</div>
  if (to.booking) {
    const { ref } = look.booking(to.booking)!
    return (
      <Go open={{ b: ref }} aria-current={params['b'] === String(ref) || undefined} {...rest}>
        {children}
      </Go>
    )
  }
  if (to.thread)
    return (
      <Go to="messages" params={{ t: to.thread }} {...rest}>
        {children}
      </Go>
    )
  if (to.room)
    return (
      <Go open={{ room: to.room }} aria-current={params['room'] === to.room || undefined} {...rest}>
        {children}
      </Go>
    )
  // Something from long ago is fetched first, so that the panel opens with everything in it.
  const old = to.unknown!
  const show = () => {
    setBusy(false)
    const b = store.look.booking(old)
    if (b) places.open({ b: b.ref })
    else if (store.look.h.get('threads', old)) places.go('messages', { t: old })
    else setNo('This is not there any more.')
  }
  const failed = () => {
    setBusy(false)
    setNo('Opening this needs a connection. Try it again in a moment.')
  }
  return (
    <>
      <button
        type="button"
        {...rest}
        onClick={() => {
          setBusy(true)
          setNo('')
          void store.bring(old).then(show, failed)
        }}
      >
        {children}
      </button>
      {no && (
        <p role="status" className={s.why}>
          {no}
        </p>
      )}
    </>
  )
}
