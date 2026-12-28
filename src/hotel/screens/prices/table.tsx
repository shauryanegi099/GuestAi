'use client'
// Nights across, room types down. Every night is a glass that fills as rooms are sold, and the price stands in it, so the reason for a price is always there.
import { memo, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { Day } from '@/core/days'
import { rateId, type Look } from '@/core/look'
import type { Cents } from '@/core/money'
import type { Id, RoomType } from '@/core/types'
import { count } from '@/core/words'
import { cx } from '@/ui/cx'
import { useAwake } from '../../use-media'
import { headOf, type View } from '../calendar/grid'
import type { Sight } from '../calendar/sight'
import cal from '../calendar/calendar.module.css'
import { between, cellOf, cellSays, isMeant, isOne, leftText, type Choice, type Idea, type Result } from './view'
import s from './prices.module.css'

/** type: null is the night itself, above all types. */
export interface Point {
  type: Id | null
  day: Day
}
export interface TableHandle {
  go(day: Day): void
  /** The keyboard goes on from here. */
  focus(): void
}
export interface TableProps {
  look: Look
  sight: Sight
  view: View | null
  choice: Choice | null
  /** What would change if somebody said yes now. */
  result: Result | null
  /** What Guest AI would set, before anybody has said yes. */
  proposed: ReadonlyMap<string, Cents> | null
  /** press: a new choice. drag: the same one grows. done: the hand has let go, or a key was pressed, and the field can have the cursor. */
  onChoose(choice: Choice, how: 'press' | 'drag', done: boolean): void
  onDrop(): void
  onSave(): void
  onIdea(idea: Idea): void
  /** What the pointer or the keyboard is on. */
  onPoint(point: Point | null): void
  ref?: Ref<TableHandle>
}

const same = (a: Point, b: Point) => a.type === b.type && a.day === b.day
const WEEK = 7
/** So near to the edge, the page moves along while somebody draws over the nights. */
const EDGE = 36

export function Table({ look, sight, view, choice, result, proposed, onChoose, onDrop, onSave, onIdea, onPoint, ref }: TableProps) {
  const board = useRef<HTMLDivElement>(null)
  const awake = useAwake()
  const { from, to, first } = useStore(sight.state, useShallow(x => ({ from: x.from, to: x.to, first: x.col ? 0 : x.first })))
  const origin = awake ? sight.origin : first
  const { types, today } = look
  useLayoutEffect(() => {
    if (!awake) return
    // The types are few, so the page scrolls them by itself. Only the nights are counted.
    sight.rows([], [], { rooms: 0, heads: 0, loose: 0 })
    return sight.attach(board.current!)
  }, [awake, sight])
  const longest = useMemo(() => Math.max(3, ...types.flatMap(t => [look.money(t.price, true).length, ...Array.from({ length: to - from }, (_, i) => look.money(look.price(t.id, from + i), true).length)])), [look, types, from, to])
  useLayoutEffect(() => sight.measure(), [sight, view, longest])

  // ---- where the keyboard is
  const [at, setAt] = useState<Point>({ type: types[0]?.id ?? null, day: today })
  const cursor: Point = { type: at.type && look.h.get('types', at.type) ? at.type : at.type === null ? null : (types[0]?.id ?? null), day: Math.max(at.day, today) }
  /** Where a longer choice began. */
  const anchor = useRef<Point>(cursor)
  const wants = useRef(false)
  const days = useMemo(() => {
    const all = Array.from({ length: to - from }, (_, i) => from + i)
    // The one with the cursor is drawn in any case, wherever the page was scrolled to.
    return cursor.day >= from && cursor.day < to ? all : cursor.day < from ? [cursor.day, ...all] : [...all, cursor.day]
  }, [from, to, cursor.day])
  const focus = () => board.current?.querySelector<HTMLElement>('[data-at]')?.focus({ preventScroll: true })
  useLayoutEffect(() => {
    if (!wants.current) return
    wants.current = false
    focus()
  })
  const reveal = (p: Point) => {
    const row = p.type && board.current?.querySelector<HTMLElement>(`[data-type="${CSS.escape(p.type)}"]`)
    if (!row) return sight.show(null, p.day, p.day + 1)
    const top = (row.offsetParent as HTMLElement).offsetTop + row.offsetTop
    sight.show([top, top + row.offsetHeight], p.day, p.day + 1, { bottom: parseFloat(getComputedStyle(row).scrollMarginBottom) || 0 })
  }
  const move = (p: Point) => {
    wants.current = true
    setAt(p)
    reveal(p)
  }
  useImperativeHandle(ref, () => ({
    go(day) {
      setAt({ ...cursor, day: Math.max(day, today) })
      sight.go(day)
    },
    focus,
  }))
  // What is chosen by hand is where the keyboard goes on, and it can be seen.
  const one = choice && isOne(choice) ? `${choice.types[0]} ${choice.from}` : null
  const [followed, setFollowed] = useState(one)
  if (followed !== one) {
    setFollowed(one)
    if (one) setAt({ type: choice!.types[0]!, day: Math.max(choice!.from, today) })
  }
  const follow = useEffectEvent(() => choice && reveal({ type: choice.types[0]!, day: Math.max(choice.from, today) }))
  useEffect(() => {
    if (one) follow()
  }, [one])
  // What Guest AI would do further on comes into view, once it has said so.
  const next = proposed ? Math.min(...[...proposed.keys()].map(k => Number(k.slice(k.lastIndexOf(':') + 1)))) : null
  useEffect(() => {
    if (next === null || !Number.isFinite(next)) return
    const t = setTimeout(() => sight.show(null, next, next + 1), 450)
    return () => clearTimeout(t)
  }, [next, sight])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey) return
    if (e.key === 'Escape' && choice) {
      e.preventDefault()
      e.stopPropagation()
      return onDrop()
    }
    const yes = e.key === 'Enter' && (e.metaKey || e.ctrlKey)
    if (yes || e.metaKey || e.ctrlKey) {
      if (!yes) return
      e.preventDefault()
      return onSave()
    }
    const line = cursor.type === null ? -1 : types.findIndex(t => t.id === cursor.type)
    const day = { ArrowLeft: cursor.day - 1, ArrowRight: cursor.day + 1, PageUp: cursor.day - WEEK, PageDown: cursor.day + WEEK, Home: today, End: sight.now.first + sight.now.nights - 1 }[e.key]
    const row = { ArrowUp: line - 1, ArrowDown: line + 1 }[e.key]
    if (day !== undefined || row !== undefined) {
      e.preventDefault()
      const p: Point = { day: Math.min(sight.end - 1, Math.max(today, day ?? cursor.day)), type: row === undefined ? cursor.type : row < 0 ? null : (types[Math.min(types.length - 1, row)]?.id ?? null) }
      if (!e.shiftKey) anchor.current = p
      else onChoose(between(look, anchor.current, p, choice?.week), choice ? 'drag' : 'press', false)
      return move(p)
    }
    const typed = /^[\d.,+$€£¥]$/.test(e.key)
    if (e.key !== 'Enter' && e.key !== ' ' && !typed) return
    if (!typed) e.preventDefault()
    // A number that is typed here goes into the field, which has the cursor before the letter arrives.
    const inside = choice && cursor.type && choice.types.includes(cursor.type) && isMeant(choice, cursor.day)
    onChoose(inside ? choice : between(look, cursor, cursor), inside ? 'drag' : 'press', true)
  }

  // ---- drawing over the nights
  const hand = useRef<{ a: Point; b: Point; x: number; y: number; frame: number } | null>(null)
  /** The night of one type under a point of the page. inside: also when the pointer has left the table. */
  const under = (x: number, y: number, row: boolean): Point => {
    const day = Math.min(sight.end - 1, Math.max(today, Math.floor(sight.dayAt(x))))
    if (!row) return { type: null, day }
    const rows = [...board.current!.querySelectorAll<HTMLElement>('[data-type]')]
    const on = rows.find(r => y < r.getBoundingClientRect().bottom) ?? rows.at(-1)
    return { type: on?.dataset.type ?? null, day }
  }
  const grow = () => {
    const h = hand.current!
    const b = under(h.x, h.y, h.a.type !== null)
    if (same(b, h.b)) return
    h.b = b
    onChoose(between(look, h.a, b, choice?.week), 'drag', false)
    onPoint(b)
  }
  const along = () => {
    const h = hand.current
    if (!h) return
    const { left, right } = sight.frame
    const by = h.x > right - EDGE ? 14 : h.x < left + EDGE / 2 ? -14 : 0
    if (by) {
      sight.nudge(by, 0)
      grow()
    }
    h.frame = requestAnimationFrame(along)
  }
  const pointOf = (t: Element): Point | null => {
    const head = t.closest<HTMLElement>('[data-head]')
    if (head) return { type: null, day: Number(head.dataset.head) }
    const cell = t.closest<HTMLElement>('[data-cell]')
    return cell && { type: cell.closest<HTMLElement>('[data-type]')!.dataset.type!, day: Number(cell.dataset.cell) }
  }
  const press = (p: Point, more: boolean) => {
    if (!more) anchor.current = p
    // The keyboard goes on from here, also when many nights were chosen.
    setAt(p)
    onChoose(between(look, more ? anchor.current : p, p, more ? choice?.week : 'all'), more && choice ? 'drag' : 'press', false)
  }
  const onPointerDown = (e: PointerEvent) => {
    const t = e.target as Element
    const p = pointOf(t)
    if (e.pointerType !== 'mouse' || e.button !== 0 || !p || p.day < today || t.closest('[data-idea]')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    press(p, e.shiftKey)
    hand.current = { a: anchor.current, b: p, x: e.clientX, y: e.clientY, frame: requestAnimationFrame(along) }
  }
  const letGo = () => {
    if (!hand.current) return
    cancelAnimationFrame(hand.current.frame)
    const { a, b } = hand.current
    hand.current = null
    onChoose(between(look, a, b, choice?.week), 'drag', true)
  }
  useEffect(() => () => cancelAnimationFrame(hand.current?.frame ?? 0), [])
  const onClick = (e: React.MouseEvent) => {
    const t = e.target as Element
    const idea = t.closest<HTMLElement>('[data-idea]')
    const p = pointOf(t)
    const type = p?.type && look.h.get('types', p.type)
    if (idea && p && type) {
      const { idea: it } = cellOf(look, type, p.day)
      return it && onIdea({ type: type.id, day: p.day, cents: it.price, why: it.why })
    }
    const name = t.closest<HTMLElement>('[data-name]')
    if (name) return onChoose({ types: [name.dataset.name!], from: Math.max(today, sight.now.first), to: sight.now.first + sight.now.nights - 1, week: 'all' }, 'press', true)
    // The mouse has chosen already. This is a finger, or whoever reads the page aloud.
    if (!p || p.day < today || (e.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse') return
    press(p, e.shiftKey)
    onChoose(between(look, p, p), 'drag', true)
  }

  return (
    <div
      ref={board}
      className={s.board}
      data-view={view ?? undefined}
      style={{ '--len': longest, '--types': types.length } as CSSProperties}
      onPointerDown={onPointerDown}
      onMouseDown={e => pointOf(e.target as Element) && e.preventDefault()}
      onPointerMove={e => {
        if (!hand.current) return
        Object.assign(hand.current, { x: e.clientX, y: e.clientY })
        grow()
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onPointerOver={e => e.pointerType === 'mouse' && !hand.current && onPoint(pointOf(e.target as Element))}
      onPointerLeave={() => onPoint(null)}
      onClick={onClick}
    >
      <div
        role="grid"
        aria-label="Prices"
        aria-multiselectable="true"
        aria-rowcount={types.length + 1}
        aria-colcount={sight.end - origin + 1}
        className={s.sheet}
        style={{ '--origin': origin, '--many': sight.end - origin } as CSSProperties}
        onKeyDown={onKeyDown}
        onFocus={e => {
          const p = pointOf(e.target as Element)
          if (!p) return
          if (!same(p, cursor)) setAt(p)
          if ((e.target as Element).matches(':focus-visible')) onPoint(p)
        }}
        onBlur={() => onPoint(null)}
      >
        <div role="row" aria-rowindex={1} className={s.heads}>
          <div role="columnheader" aria-colindex={1} data-corner="" className={cal.corner}>
            <span className="sr">Room type</span>
          </div>
          {days.map(d => {
            const h = headOf(look, d)
            const here = cursor.type === null && cursor.day === d
            const week = h.week === 'Tonight' ? headOf(look, d + WEEK).week : h.week
            return (
              <div key={d} role="columnheader" aria-colindex={d - origin + 2} aria-label={h.says} data-head={d} data-at={here ? '' : undefined} tabIndex={here ? 0 : -1} style={{ '--from': d } as CSSProperties} className={cx(cal.head, d === today && cal.today, d < today && cal.before, choice && isMeant(choice, d) && cal.chosen)}>
                <span className={cal.week}>{h.week}</span>
                <span className={cal.short}>{week}</span>
                <span className={cx(cal.letter, h.month && cal.first)}>{h.month || week[0]}</span>
                <span className={cal.date}>{h.date}</span>
                {h.month && <span className={cal.month}>{h.month}</span>}
              </div>
            )
          })}
        </div>
        <div data-rooms="" role="presentation" className={s.types}>
          {types.map((t, i) => (
            <TypeRow
              key={t.id}
              look={look}
              type={t}
              i={i}
              days={days}
              origin={origin}
              longest={longest}
              at={cursor.type === t.id ? cursor.day : null}
              choice={choice?.types.includes(t.id) ? choice : null}
              next={result?.count ? result.next : null}
              stays={result?.stays.size ? result.stays : null}
              proposed={result?.count ? null : proposed}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

interface RowProps {
  look: Look
  type: RoomType
  i: number
  days: readonly Day[]
  origin: Day
  /** Letters of the longest price in the table. */
  longest: number
  at: Day | null
  choice: Choice | null
  next: ReadonlyMap<string, Cents> | null
  stays: ReadonlyMap<string, number> | null
  proposed: ReadonlyMap<string, Cents> | null
}
const TypeRow = memo(function TypeRow({ look, type, i, days, origin, longest, at, choice, next, stays, proposed }: RowProps) {
  const { today } = look
  const rooms = look.rooms.filter(r => r.typeId === type.id).length
  return (
    <div role="row" aria-rowindex={i + 2} data-type={type.id} className={s.row}>
      <div role="rowheader" aria-colindex={1} className={s.name}>
        <button type="button" tabIndex={-1} data-name={type.id} title={`Choose these nights of ${type.name}`}>
          <b>{type.name}</b>
          <span>{count(rooms, 'room')}</span>
          <span>usually {look.money(type.price, true)}</span>
        </button>
      </div>
      {days.map(d => {
        const c = cellOf(look, type, d)
        const id = rateId(type.id, d)
        const chosen = !!choice && isMeant(choice, d)
        const [to, stay, plan] = [next?.get(id), stays?.get(id), proposed?.get(id)]
        const other = to ?? (plan !== undefined && plan !== c.price ? plan : undefined)
        const over = d < today
        const price = look.money(other ?? c.price, true)
        return (
          <div
            key={d}
            role="gridcell"
            aria-colindex={d - origin + 2}
            aria-selected={chosen}
            aria-label={cellSays(look, type, d, { price: other, stay })}
            data-cell={d}
            data-at={at === d ? '' : undefined}
            tabIndex={at === d ? 0 : -1}
            style={{ '--from': d, '--sold': c.sold, '--closed': c.closed, ...(price.length > longest && { '--len': price.length }) } as CSSProperties}
            className={cx(s.cell, chosen && s.chosen, (to !== undefined || stay !== undefined) && s.changes, plan !== undefined && s.planned, over && s.over, c.own && s.own)}
          >
            <span className={s.glass}>
              <span className={s.level} />
            </span>
            {over ? (
              <span className={s.price}>&nbsp;</span>
            ) : (
              <span key={other ?? c.price} className={s.price}>
                {price}
              </span>
            )}
            {' '}
            {((stay ?? c.stay) > 1 || stay !== undefined) && (
              <span className={cx(s.stay, stay !== undefined && s.new)}>
                {stay ?? c.stay}+<i> nights</i>
              </span>
            )}
            {' '}
            {other !== undefined ? (
              <span className={s.was}>
                <i>was </i>
                {look.money(c.price, true)}
              </span>
            ) : (
              <span className={cx(s.left, c.left <= 2 && !over && s.few)}>
                {c.left > 0 ? (
                  <>
                    {c.left}
                    <i> {over ? 'free' : 'left'}</i>
                  </>
                ) : (
                  leftText(c.left)
                )}
              </span>
            )}
            {' '}
            {other === undefined && c.idea && (
              <button type="button" tabIndex={-1} data-idea="" aria-hidden="true" className={s.idea} title={`${look.money(c.idea.price, true)}: ${c.idea.why}`}>
                {look.money(c.idea.price, true)}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
})
