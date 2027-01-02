'use client'
// All rooms and all nights. A guest is a bar that can be opened, or carried to another room and to other nights; an empty night is where a booking begins.
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type Ref } from 'react'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { iso, type Day } from '@/core/days'
import type { Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { HORIZON, type Id } from '@/core/types'
import { count } from '@/core/words'
import { buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { useApp, useKept, useMe, usePlace } from '../../app'
import { Go, isPlain } from '../../frame/go'
import type { Hand } from './carry'
import { End } from './end'
import { barOn, barsIn, barsOf, DAYS, freeAround, ghostsOf, isShown, nightAt, proposed, rowsOf, saysOf, walk, wordOf, type At, type Bar, type Only, type Row, type View } from './grid'
import { useGlide } from './glide'
import { Heads, Type, useWidest } from './heads'
import { between, Line, placeOf } from './row'
import type { Sight } from './sight'
import { Tag, type TagHandle } from '../../parts/tag'
import { useAwake } from '../../use-media'
import { begunWith } from '../prices/view'
import s from './calendar.module.css'

const PASSED = 'That night has passed.'
/** The one cell that the Tab key finds. */
const CURSOR = '[role=grid] [tabindex="0"]'

export interface BoardHandle {
  /** This day comes to the left edge, and the cursor of the keyboard goes with it. */
  go(day: Day): void
}
interface BoardProps {
  look: Look
  sight: Sight
  hand: Hand
  view: View | null
  only: Only
  night: Day | null
  onNight(day: Day): void
  /** From this night on everybody is known. What was before that is still on its way. */
  since: Day
  /** The older ones are being asked for. */
  waits: boolean
  /** What Guest AI would do here. It is drawn as an outline before anybody has said yes. */
  offer: readonly Step[] | null
  ref?: Ref<BoardHandle>
}

/** Presses here are about the page, not about an empty night. */
const FRAME = '[data-bar], [data-room], [data-head], [data-corner], [data-kind]'
const NONE: readonly Id[] = []

/** An empty night, or several, that somebody is choosing. */
interface Wish {
  row: string
  /** Where it began, and where it is now. */
  a: Day
  b: Day
  /** So far it can go to both sides. */
  within: [Day, Day]
}

export function Board({ look: live, sight, hand, view, only, night, onNight, since, waits, offer, ref }: BoardProps) {
  const { kept, places, theatre, store } = useApp()
  const { params } = usePlace()
  const board = useRef<HTMLDivElement>(null)
  const tag = useRef<TagHandle>(null)
  const awake = useAwake()
  const { from, to, top, bottom, col, hangs, first } = useStore(sight.state, useShallow(x => ({ from: x.from, to: x.to, top: x.top, bottom: x.bottom, col: x.col, hangs: x.hangs, first: x.col ? 0 : x.first })))
  const { held, is, over, done, pull } = useStore(hand.state)
  const marked = useStore(theatre.state, t => t.marked)
  // While a guest is in the hand nothing else moves. What others did is there as soon as they are put down.
  const look = held && is !== 'lands' ? held.look : live
  const origin = awake ? sight.origin : first
  /** Types whose rooms are folded away. */
  const [folded, setFolded] = useKept('calendar folded', NONE)
  const { rows, above, total } = useMemo(() => rowsOf(look, view === 'month' ? 5 : 2, new Set(folded)), [look, view, folded])
  const [at, setAt] = useState<At>({ row: DAYS, day: live.today })
  const [wish, setWish] = useState<Wish | null>(null)
  // Names are chosen anew when the page has come to rest, not while it moves.
  const [edge, setEdge] = useState(sight.left)
  useEffect(() => sight.onRest(() => setEdge(sight.left)), [sight])

  useLayoutEffect(() => sight.rows(rows, above, total), [sight, rows, above, total])
  useLayoutEffect(() => {
    if (!awake) return
    const off = [sight.attach(board.current!), new End(store, sight, hand).attach(board.current!), hand.attach(board.current!)]
    return () => off.forEach(f => f())
  }, [awake, store, sight, hand])
  useLayoutEffect(() => sight.measure(), [sight, view])
  const fold = (id: Id) => {
    const shut = folded.includes(id)
    // Its line stays where it is seen, also when it hung below the days.
    const i = rows.findIndex(r => r.key === id)
    if (!shut && sight.isAbove(i)) sight.down(i, false)
    setFolded(shut ? folded.filter(x => x !== id) : [...folded, id])
  }
  /** Somebody who is looked for is not hidden. */
  const unfold = (b: Id) => {
    const it = look.booking(b)
    const id = it && (look.roomOf(it)?.typeId ?? it.typeId)
    if (id && folded.includes(id)) setFolded(folded.filter(x => x !== id))
  }

  // ---- where the keyboard is
  const line = useMemo(() => rows.findIndex(r => r.key === at.row), [rows, at.row])
  const cursor: At = line < 0 && at.row !== DAYS ? { row: DAYS, day: look.today } : at
  /** The cell under the cursor is drawn in any case, wherever the page was scrolled to. */
  const days = useMemo(() => {
    const all = Array.from({ length: to - from }, (_, i) => from + i)
    const { day } = cursor
    return cursor.row !== DAYS || day === null || (day >= from && day < to) ? all : day < from ? [day, ...all] : [...all, day]
  }, [from, to, cursor.row, cursor.day]) // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => {
    const all = new Set(Array.from({ length: Math.max(0, bottom - top) }, (_, i) => top + i))
    for (const i of [line, held?.row]) if (i !== undefined && i >= 0) all.add(i)
    return [...all].filter(i => i < rows.length).sort((a, b) => a - b)
  }, [top, bottom, line, held, rows.length])

  // ---- what steps back
  const focus = useMemo(() => {
    if (!marked) return null
    const guests = new Set(marked.bookings ?? [])
    const rooms = new Set(guests.size ? [] : (marked.only ?? []))
    return guests.size || rooms.size ? { guests, rooms } : null
  }, [marked])
  /** What is wanted right now comes first, then what Guest AI has prepared. */
  const steps = marked?.steps?.length ? marked.steps : marked ? null : offer
  const plan = useMemo(() => {
    if (!steps?.length) return null
    const { places: all, leaving } = proposed(store.preview(steps), h => Look.at(h, look.now))
    const line = new Map(rows.map((r, i) => [r.key, i]))
    return { leaving, all: all.flatMap(p => (line.has(p.room) ? [{ ...p, i: line.get(p.room)! }] : [])) }
  }, [steps, look, store, rows])
  const paleOf = (bars: readonly Bar[], room: Id | null) => {
    if (only === 'all' && !focus && !plan?.leaving.size) return ''
    const back = bars.filter(b => (only !== 'all' && (!b.booking || !isShown(look, b.booking, only))) || (focus && !(b.booking && focus.guests.has(b.booking.id)) && !(room && focus.rooms.has(room))) || plan?.leaving.has(b.booking?.id ?? b.key))
    return back.length ? ` ${back.map(b => b.key).join(' ')} ` : ''
  }

  // ---- what is open
  const openId = params.b ? (look.bookingNumbered(params.b)?.id ?? null) : null
  /** So much of the page lies under what is open. */
  const covered = () => {
    if (!('b' in params || 'room' in params || 'new' in params) || innerWidth <= 720) return 0
    return Math.min(600, Math.max(460, innerWidth * 0.4)) - (innerWidth - (board.current?.getBoundingClientRect().right ?? innerWidth))
  }
  /** Where a guest is to be found, and where they were last if they had several rooms. */
  const whereIs = (id: Id) => {
    const i = rows.findIndex(r => barsIn(look, r, sight.origin, sight.end).some(b => b.booking?.id === id))
    const bar = barsIn(look, rows[i], sight.origin, sight.end).filter(b => b.booking?.id === id).at(-1)
    return bar && { i, bar }
  }
  const reveal = useEffectEvent((id: Id, smooth: boolean) => {
    const at = whereIs(id)
    if (at) sight.show(at.i, at.bar.from, at.bar.to, { right: covered(), bottom: hand.under, smooth })
  })
  useEffect(() => {
    if (!openId || !awake) return
    // First what was opened is shown. The page moves in the next picture.
    const next = requestAnimationFrame(() => reveal(openId, true))
    return () => cancelAnimationFrame(next)
  }, [openId, awake])
  // Whatever opened it, once it is closed the keyboard goes on from this guest.
  const [opened, setOpened] = useState<Id | null>(null)
  if (opened !== openId) {
    setOpened(openId)
    if (openId) unfold(openId)
    const to = openId && whereIs(openId)
    const on = line < 0 || cursor.day === null ? null : barOn(barsIn(look, rows[line], cursor.day - 1, cursor.day + 2), cursor.day)
    if (to && on?.booking?.id !== openId) setAt({ row: rows[to.i]!.key, day: Math.min(to.bar.to - 1.5, Math.max(to.bar.from - 0.5, look.today)) })
  }
  const shows = useEffectEvent(unfold)
  // Whoever types a name wants to see that guest. It waits until the name is written.
  const asked = marked?.bookings?.[0] ?? null
  useEffect(() => {
    if (!asked) return
    shows(asked)
    const t = setTimeout(() => reveal(asked, true), 450)
    return () => clearTimeout(t)
  }, [asked])
  /** The same for what would be done: where somebody would go, or where a new booking would stand. */
  const wanted = marked?.steps?.length ? plan?.all.at(-1) : undefined
  const place = wanted && `${wanted.i} ${wanted.from} ${wanted.to}`
  useEffect(() => {
    if (!place) return
    const t = setTimeout(() => {
      const [i, from, to] = place.split(' ').map(Number) as [number, number, number]
      sight.show(i, from, to, { right: covered(), bottom: hand.under })
    }, 450)
    return () => clearTimeout(t)
  }, [place]) // eslint-disable-line react-hooks/exhaustive-deps
  /** The cursor was in here when something opened. */
  const inside = useRef(false)
  // It is closed again, and the cursor goes back to where it was, also when that was drawn anew.
  const closed = !('b' in params || 'room' in params || 'new' in params)
  useEffect(() => {
    if (closed && inside.current && document.activeElement === document.body) board.current?.querySelector<HTMLElement>(CURSOR)?.focus({ preventScroll: true })
    if (closed) inside.current = false
  }, [closed])

  useGlide(board, sight, { look, rows, above }, { off: !!held && is !== 'lands', skip: held && done ? done.b : null })

  // ---- pressing
  const own = (e: { metaKey: boolean; ctrlKey: boolean }) => e.metaKey || e.ctrlKey
  const openAll = (open: Record<string, string | number>, e?: { metaKey: boolean; ctrlKey: boolean; button?: number }) => {
    inside.current = true
    tag.current?.hide()
    hand.quiet()
    // As with every link: with Cmd, or with the wheel, it opens in a new tab.
    if (e && (own(e) || e.button === 1)) return void window.open(places.href('calendar', open), '_blank', 'noopener')
    places.open(open)
  }
  const openBar = (bar: Bar, row: Row, e?: { metaKey: boolean; ctrlKey: boolean; button?: number }) => {
    if (bar.booking) openAll({ b: bar.booking.ref }, e)
    else if (row.kind === 'room') openAll({ room: row.room.number }, e)
  }
  const book = (row: Row | undefined, a: Day, b: Day) => {
    if (row?.kind !== 'room') return
    if (a < look.today) return hand.tell(PASSED)
    openAll({ new: wordOf(a, b, row.room) })
  }
  const lineOf = (el: Element) => rows[Number(el.closest<HTMLElement>('[data-i]')?.dataset.i)]
  const press = (e: MouseEvent, t: Element) => {
    const bar = t.closest<HTMLElement>('[data-bar]')
    const row = lineOf(t)
    if (bar && row) {
      const it = barsIn(look, row, sight.origin, sight.end).find(b => b.key === bar.dataset.bar)
      return it && openBar(it, row, e)
    }
    const room = t.closest('[data-room]')
    if (room) {
      if (row?.kind !== 'room' || (!isPlain(e) && e.type === 'click')) return
      e.preventDefault()
      return openAll({ room: row.room.number }, e)
    }
    const head = t.closest<HTMLElement>('[data-head]')
    if (head) return onNight(Number(head.dataset.head))
    const kind = t.closest<HTMLElement>('[data-kind]')
    if (kind) {
      const price = t.closest<HTMLElement>('[data-price]')
      if (price) {
        const [id, day] = [kind.dataset.kind!, Number(price.dataset.price)]
        kept.set('prices type', id)
        kept.set('prices work', begunWith(look, id, day))
        return places.go('prices', { day: iso(day) })
      }
      return t.closest('[data-type]') ? fold(kind.dataset.kind!) : undefined
    }
    if (t.closest('[data-corner]')) return
    // A finger, or whoever reads the page aloud. The mouse has chosen its nights already.
    if (picked.current) return void (picked.current = false)
    const cell = t.closest<HTMLElement>('[data-night]')
    if (cell) return book(row, Number(cell.dataset.night), Number(cell.dataset.night) + 1)
    const free = nightUnder(e.clientX, e.clientY)
    if (free) book(rows[free.i], free.day, free.day + 1)
  }

  // ---- empty nights
  /** The mouse has pressed and let go over empty nights, and the click that follows is no second wish. */
  const picked = useRef(false)
  const hole = useRef<HTMLDivElement>(null)
  /** The empty night of a room under a point of the screen. */
  const nightUnder = (x: number, y: number) => {
    const seen = sight.frame
    if (!sight.list.length || x < seen.left || y < seen.top) return null
    const i = sight.rowAt(y - sight.spot(0).y)
    const row = rows[i]
    const { y: up, height } = sight.spot(i)
    if (row?.kind !== 'room' || row.room.retired || y < up || y > up + height) return null
    const day = nightAt(sight.dayAt(x), look.today)
    const bars = barsOf(look, row.room.id, day - 1, day + 2)
    return barOn(bars, day) || day >= look.today + HORIZON ? null : { i, row, day }
  }
  /** Drawn at once and by hand: it follows the pointer. */
  const showHole = (i: number | null, a = 0, b = 0, text = '') => {
    const el = hole.current
    if (!el) return
    el.hidden = i === null
    if (i === null) return
    const x = above[i]!
    for (const [name, v] of Object.entries({ '--rooms': x.rooms, '--heads': x.heads, '--loose': x.loose, '--from': a + 0.5, '--to': b + 0.5 })) el.style.setProperty(name, String(v))
    if (el.textContent !== text) el.textContent = text
  }
  const priceOf = (row: Row, a: Day, b: Day) => (row.kind !== 'room' ? '' : `${b - a > 1 ? `${count(b - a, 'night')}, ` : ''}${look.costs(row.room.typeId, a, b, null, true)}`)
  /** Everything about the bar under the pointer, or under the cursor of the keyboard. */
  const tell = (el: Element | null, now = false) => {
    const bar = el?.closest<HTMLElement>('[data-bar]')
    const row = bar && lineOf(bar)
    const it = row && barsIn(look, row, from, to).find(b => b.key === bar.dataset.bar)
    if (it) tag.current?.over(bar, saysOf(look, it, row.kind === 'room' ? row.room : null, true), row.kind === 'room' ? row.room.id : null, now)
    else tag.current?.hide()
  }
  /** Where the mouse was when something opened, or was put down. What comes to lie under it then was not asked for. */
  const rests = useRef<{ x: number; y: number } | null>(null)
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons || held) return
    const t = e.target as Element
    if (rests.current && Math.hypot(e.clientX - rests.current.x, e.clientY - rests.current.y) > 4) {
      rests.current = null
      tell(t)
    }
    const free = t.closest(FRAME) ? null : nightUnder(e.clientX, e.clientY)
    if (free && free.day >= look.today) showHole(free.i, free.day, free.day + 1, priceOf(free.row, free.day, free.day + 1))
    else showHole(null)
  }
  const onPointerDown = (e: PointerEvent) => {
    picked.current = false
    const still = (at: { clientX: number; clientY: number }) => void (rests.current = { x: at.clientX, y: at.clientY })
    still(e)
    window.addEventListener('pointerup', still, { once: true })
    tag.current?.hide()
    hand.quiet()
    if (e.pointerType !== 'mouse' || e.button !== 0 || own(e) || e.shiftKey || (e.target as Element).closest(FRAME)) return
    const free = nightUnder(e.clientX, e.clientY)
    if (!free) return
    picked.current = true
    if (free.day < look.today) return hand.tell(PASSED)
    const { row, i, day } = free
    const [least, most] = freeAround(barsOf(look, row.room.id, sight.origin, sight.end), day, look.today, look.today + HORIZON)
    let [a, b] = [day, day + 1]
    const draw = () => {
      showHole(i, a, b, priceOf(row, a, b))
      hole.current?.toggleAttribute('data-wish', b - a > 1)
    }
    const move = (m: globalThis.PointerEvent) => {
      const now = Math.min(most - 1, Math.max(least, nightAt(sight.dayAt(m.clientX), look.today)))
      ;[a, b] = now < day ? [now, day + 1] : [day, now + 1]
      draw()
    }
    const end = (how: 'yes' | 'no') => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', no)
      window.removeEventListener('keydown', key, true)
      hole.current?.removeAttribute('data-wish')
      showHole(null)
      if (how === 'yes') book(row, a, b)
    }
    const up = () => end('yes')
    const no = () => end('no')
    const key = (k: globalThis.KeyboardEvent) => {
      if (k.key !== 'Escape') return
      k.preventDefault()
      k.stopPropagation()
      end('no')
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', no)
    window.addEventListener('keydown', key, true)
    draw()
  }

  // ---- the keyboard
  const moved = useRef(false)
  useLayoutEffect(() => {
    if (!moved.current) return
    moved.current = false
    board.current?.querySelector<HTMLElement>(CURSOR)?.focus({ preventScroll: true })
    if (cursor.day !== null) {
      const bar = line < 0 ? null : barOn(barsIn(look, rows[line], cursor.day - 1, cursor.day + 2), cursor.day)
      sight.show(line < 0 ? null : line, bar?.from ?? cursor.day, bar?.to ?? cursor.day + 1, { right: covered(), bottom: hand.under, smooth: false })
    } else if (line >= 0) sight.show(line, sight.now.first, sight.now.first + 1, { bottom: hand.under, smooth: false })
  })
  const put = (next: At) => {
    moved.current = true
    setAt(next)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || own(e) || e.altKey) return
    const { first: a, nights } = sight.now
    const row = rows[line]
    if (e.key === 'Escape' && wish) {
      e.preventDefault()
      return setWish(null)
    }
    if (e.key === 't') {
      e.preventDefault()
      sight.go(look.today)
      return put({ row: DAYS, day: look.today })
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (e.repeat) return
      if (!row) return cursor.day !== null && onNight(cursor.day)
      if (cursor.day === null) return row.kind === 'room' ? openAll({ room: row.room.number }) : row.kind === 'type' && fold(row.type.id)
      const bar = barOn(barsIn(look, row, cursor.day - 1, cursor.day + 2), cursor.day)
      if (bar) return openBar(bar, row)
      const [from, to] = wish ? [Math.min(wish.a, wish.b), Math.max(wish.a, wish.b) + 1] : [cursor.day, cursor.day + 1]
      setWish(null)
      return book(row, from, to)
    }
    // Shift and an arrow: the stay grows by a night.
    if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && row?.kind === 'room' && !row.room.retired && cursor.day !== null && cursor.day >= look.today) {
      const { day } = cursor
      const bars = barsOf(look, row.room.id, sight.origin, sight.end)
      if (barOn(bars, day)) return
      e.preventDefault()
      const own = wish?.row === row.key ? wish : { row: row.key, a: day, b: day, within: freeAround(bars, day, look.today, look.today + HORIZON) }
      const b = Math.min(own.within[1] - 1, Math.max(own.within[0], own.b + (e.key === 'ArrowRight' ? 1 : -1)))
      setWish({ ...own, b })
      return put({ row: row.key, day: b })
    }
    const next = walk(look, rows, cursor, e.key, [a, a + nights - 1], [sight.origin, sight.end - 1])
    if (!next) return
    e.preventDefault()
    setWish(null)
    put(next)
  }
  /** However the cursor came into a cell, the arrows go on from there. */
  const onFocus = (e: { target: Element }) => {
    const head = e.target.closest<HTMLElement>('[data-head]')
    const row = lineOf(e.target)
    if (head) return setAt({ row: DAYS, day: Number(head.dataset.head) })
    if (!row) return
    if (e.target.closest('[data-room], [data-type]')) return setAt(was => (was.row === row.key && was.day === null ? was : { row: row.key, day: null }))
    const bar = e.target.closest<HTMLElement>('[data-bar]')
    if (!bar) return
    if (bar.matches(':focus-visible')) tell(bar, true)
    const it = barsIn(look, row, from, to).find(b => b.key === bar.dataset.bar)
    // On a long stay the night that can be seen counts.
    if (it) setAt(was => (was.row === row.key && was.day !== null && barOn([it], was.day) ? was : { row: row.key, day: Math.min(it.to - 1.5, Math.max(it.from - 0.5, sight.now.first)) }))
  }
  useImperativeHandle(ref, () => ({
    go(day) {
      sight.go(day)
      setAt({ row: DAYS, day })
    },
  }), [sight])

  const nightText = (row: Row, day: Day) => {
    if (row.kind !== 'room') return ''
    const when = wish && wish.b !== wish.a ? look.span(Math.min(wish.a, wish.b), Math.max(wish.a, wish.b) + 1) : day === look.today ? 'tonight' : look.day(day)
    return day < look.today ? `${row.room.number}, ${when}, that night has passed` : `${row.room.number}, ${when}, free, ${priceOf(row, wish ? Math.min(wish.a, wish.b) : day, (wish ? Math.max(wish.a, wish.b) : day) + 1)}`
  }
  const on = hangs === null ? undefined : rows[hangs]
  const type = useMemo(() => (on?.kind === 'type' ? { type: on.type, shut: on.shut } : null), [on])
  const widest = useWidest(look, days)
  const taking = held && is === 'held' ? held : null
  /** The room that somebody is flying to. Their new bar waits until they are there. undefined: they still have none. */
  const lands = held && is === 'lands' && done ? look.roomOf(look.booking(done.b)!)?.id : null
  const now = look.today + look.time / 1440
  /** The column at the left is as wide as the longest number of a room. */
  const longest = useMemo(() => Math.min(8, Math.max(3, ...rows.map(r => (r.kind === 'room' ? r.room.number.length : 0)))), [rows])
  return (
    <div
      ref={board}
      data-guide="sheet"
      className={cx(s.board, taking && s.holding, pull && s.pulling)}
      data-view={view ?? undefined}
      style={{ '--longest': longest } as CSSProperties}
      onClick={e => press(e, e.target as Element)}
      onAuxClick={e => e.button === 1 && (e.target as Element).closest('[data-bar], [data-room]') && press(e, e.target as Element)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerLeave={() => showHole(null)}
      onPointerOver={e => !rests.current && tell(e.pointerType === 'mouse' && !e.buttons ? (e.target as Element) : null)}
      onBlur={() => tag.current?.hide()}
      onScroll={() => {
        showHole(null)
        // The keyboard moves the page itself, and what it says about a guest goes along.
        const bar = board.current?.querySelector<HTMLElement>('[data-bar]:focus-visible')
        const [is, seen] = [bar?.getBoundingClientRect(), sight.frame]
        if (is && is.top >= seen.top && is.bottom <= seen.bottom && is.right > seen.left && is.left < seen.right) tell(bar!, true)
        else tag.current?.hide()
      }}
    >
      <div role="grid" aria-label="Rooms and nights" aria-rowcount={rows.length + 1} aria-colcount={sight.end - origin + 1} className={s.sheet} style={{ '--origin': origin, '--many': sight.end - origin, '--now': now, '--price': widest } as CSSProperties} onKeyDown={onKeyDown} onFocus={onFocus}>
        <Heads look={look} days={days} since={since} origin={origin} at={cursor.row === DAYS ? cursor.day : null} night={night} hangs={type} />
        <div data-rooms="" className={s.rooms} role="presentation" style={{ '--rooms': total.rooms, '--heads': total.heads, '--loose': total.loose, ...(taking && { '--hf': taking.goes.from, '--ht': taking.goes.to }), ...(over !== null && taking && { '--over': over }) } as CSSProperties}>
          {drawn.map(i => {
            const row = rows[i]!
            const a = above[i]!
            if (row.kind === 'type')
              return (
                <div key={row.key} role="row" aria-rowindex={i + 2} data-i={i} data-kind={row.type.id} style={placeOf(a, i)} className={s.band}>
                  <Type look={look} type={row.type} shut={row.shut} days={days} since={since} at={cursor.row === row.key} />
                </div>
              )
            if (row.kind !== 'room' && row.kind !== 'loose') return <Title key={row.key} row={row} i={i} style={placeOf(a, i)} />
            const mine = cursor.row === row.key
            const room = row.kind === 'room' ? row.room : null
            let bars = barsIn(look, row, from, to)
            if (mine && cursor.day !== null && (cursor.day < from || cursor.day >= to)) bars = [...barsIn(look, row, cursor.day, cursor.day + 1).filter(b => !bars.some(x => x.key === b.key)), ...bars]
            if (pull && room?.id === pull.room) bars = bars.map(b => (b.key === pull.bar ? { ...b, to: pull.to + 0.5 } : b))
            const day = mine ? cursor.day : undefined
            return (
              <Line
                key={row.key}
                look={look}
                row={row}
                i={i}
                above={a}
                bars={bars}
                state={room && !room.retired ? look.stateOf(room) : null}
                col={col}
                edge={edge}
                origin={origin}
                at={day}
                night={typeof day === 'number' ? nightText(row, day) : ''}
                cost={typeof day === 'number' && wish?.row !== row.key && day >= look.today && day < look.today + HORIZON ? priceOf(row, day, day + 1) : ''}
                open={openId !== null && bars.some(b => b.booking?.id === openId) ? openId : null}
                pale={paleOf(bars, room?.id ?? null)}
                fit={taking ? !!room && taking.fit.has(room.id) : null}
                over={taking !== null && over === i}
                gone={held && is !== 'lands' && held.row === i ? held.bar.key : null}
                pulls={pull && room?.id === pull.room ? (pull.ok ? 'yes' : 'no') : null}
                comes={(room ? lands === room.id : lands === undefined && bars.some(b => b.booking?.id === done?.b)) ? done!.b : null}
              />
            )
          })}
          {waits &&
            since > from &&
            drawn
              .filter(i => rows[i]!.kind === 'room')
              .flatMap(i =>
                // Whoever stayed into the nights that are known is known already.
                ghostsOf(i, from, Math.min(to, since))
                  .filter(([a, b]) => !barsIn(look, rows[i]!, from, to).some(x => x.from < b && x.to > a))
                  .map(([a, b]) => <div key={`${i} ${a}`} aria-hidden="true" className={cx(s.bar, s.ghost)} style={{ ...placeOf(above[i]!), ...between(a, b) }} />),
              )}
          {!held && plan?.all.map(p => (
            <div key={p.key} aria-hidden="true" className={cx(s.bar, s.plan)} style={{ ...placeOf(above[p.i]!), ...between(p.from, p.to) }}>
              <span className={s.who}>{p.text}</span>
            </div>
          ))}
          {wish && line >= 0 && <div aria-hidden="true" className={cx(s.bar, s.plan, s.wish)} style={{ ...placeOf(above[line]!), ...between(Math.min(wish.a, wish.b) + 0.5, Math.max(wish.a, wish.b) + 1.5) }}>{priceOf(rows[line]!, Math.min(wish.a, wish.b), Math.max(wish.a, wish.b) + 1)}</div>}
          <div ref={hole} hidden aria-hidden="true" className={cx(s.bar, s.hole)} />
        </div>
      </div>
      <Tag ref={tag} />
    </div>
  )
}

/** What stands there when a type has no rooms, and the title of the rooms from earlier. */
function Title({ row, i, style }: { row: Extract<Row, { kind: 'none' | 'earlier' }>; i: number; style: CSSProperties }) {
  const { role } = useMe()
  return (
    <div role="row" aria-rowindex={i + 2} data-i={i} style={style} className={cx(s.title, row.kind === 'none' && s.empty)}>
      <div role="rowheader" aria-colindex={1}>
        {row.kind === 'none' ? (
          <>
            No rooms of this type yet.
            {role === 'manager' && (
              <Go to="settings" params={{ part: 'rooms' }} className={buttonClass({ kind: 'bare', size: 'low' })}>
                Add rooms
              </Go>
            )}
          </>
        ) : (
          <>
            <b>Earlier rooms</b> <span>{count(row.rooms, 'room')} the hotel had before</span>
          </>
        )}
      </div>
    </div>
  )
}
