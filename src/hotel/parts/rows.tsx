'use client'
// A list of any length. Only the rows that can be seen are in the page, so 5,000 of them are as quick as five. The Tab key stops here once, and the arrows go from row to row.
import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentProps, type FocusEvent, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { cx } from '@/ui/cx'
import s from './rows.module.css'

/** So many rows are there above and below the window, and they come in groups of this size. */
const MORE = 8
/** The first picture is made before anybody knows how high the window is. */
const FIRST = 32

export interface RowsProps<T> extends Omit<ComponentProps<'ul'>, 'children' | 'onKeyDown'> {
  /** What a screen reader calls the list. */
  label: string
  rows: readonly T[]
  /** Its name for as long as it exists. */
  keyOf(row: T): string
  /** What stands in a row. The thing that is pressed carries data-row="", mostly <Go open={{ b: ref }} data-row="">. */
  children(row: T, at: number): ReactNode
  /** This one is only a heading between the others. The arrows pass over it. */
  isHead?(row: T): boolean
  /** The rows of a table: what stands in a row has role="cell". The page around it says role="table" and names the columns. So many lines of names stand above. */
  cells?: number
  /** Brings the row with this name into view, with the cursor on it. */
  goTo?: Ref<(key: string) => void>
  /** The class of a row. */
  rowClass?(row: T): string | undefined | false
}
/** Every row is as high as --row says. Another height: set --row on the list, also for a phone. */
export function Rows<T>({ label, rows, keyOf, children, isHead, cells, goTo, rowClass, className, style, onFocus, onBlur, ...rest }: RowsProps<T>) {
  const list = useRef<HTMLUListElement>(null)
  const [{ from, to }, setSeen] = useState({ from: 0, to: FIRST })
  /** The row that the Tab key comes to. */
  const [at, setAt] = useState<{ key: string; i: number } | null>(null)
  /** The cursor goes to this row as soon as it is there. */
  const wants = useRef(false)
  /** The cursor was in here a moment ago. */
  const had = useRef(false)

  const known = at ? rows.findIndex(r => keyOf(r) === at.key) : -1
  // Whoever was there has left the list. Then it is whoever has taken their place.
  const now = near(known >= 0 ? known : (at?.i ?? 0), 1)
  /** The nearest row that can be pressed, first in this direction. */
  function near(i: number, by: 1 | -1): number {
    i = Math.max(0, Math.min(rows.length - 1, i))
    const isRow = (n: number) => !!rows[n] && !isHead?.(rows[n])
    for (const step of [by, -by]) for (let n = i; n >= 0 && n < rows.length; n += step) if (isRow(n)) return n
    return i
  }

  useLayoutEffect(() => {
    const measure = () => {
      const el = list.current
      const high = el?.firstElementChild?.clientHeight
      if (!el || !high) return
      const { top } = el.getBoundingClientRect()
      const first = Math.floor(-top / high / MORE) - 1
      const last = Math.ceil((innerHeight - top) / high / MORE) + 1
      const next = { from: Math.max(0, first * MORE), to: Math.max(MORE, last * MORE) }
      setSeen(was => (was.from === next.from && was.to === next.to ? was : next))
    }
    measure()
    // Whatever scrolls, the page or a part of it.
    document.addEventListener('scroll', measure, { capture: true, passive: true })
    window.addEventListener('resize', measure)
    const sizes = new ResizeObserver(measure)
    sizes.observe(list.current!)
    return () => {
      document.removeEventListener('scroll', measure, { capture: true })
      window.removeEventListener('resize', measure)
      sizes.disconnect()
    }
  }, [rows.length])

  // After every picture: one row takes the Tab key, and the cursor is where it should be.
  useLayoutEffect(() => {
    const el = list.current!
    let here: HTMLElement | null = null
    for (const li of el.children) {
      const own = Number((li as HTMLElement).dataset.i) === now
      for (const x of li.querySelectorAll<HTMLElement>('a[href], button, input, [data-row]')) if ((x.tabIndex === 0) !== own) x.tabIndex = own ? 0 : -1
      if (own) here = li.querySelector<HTMLElement>('[data-row]')
    }
    // The row with the cursor has just left the list.
    const lost = had.current && (document.activeElement === document.body || !document.activeElement)
    if (!wants.current && !lost) return
    wants.current = false
    if (here) return here.focus({ preventScroll: true })
    had.current = false
    el.closest('main')?.focus({ preventScroll: true })
  })

  const go = (to: number, by: 1 | -1) => {
    const i = near(to, by)
    wants.current = true
    setAt({ key: keyOf(rows[i]!), i })
    const high = list.current!.firstElementChild!.clientHeight
    show(list.current!, i * high, high)
  }
  useImperativeHandle(goTo, () => (key: string) => {
    const i = rows.findIndex(r => keyOf(r) === key)
    if (i >= 0) go(i, 1)
  })
  const press = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    const li = (e.target as Element).closest('li')
    if (!li || (e.target as Element).closest('input, textarea, select, [role=menu], [role=dialog]')) return
    const i = Number(li.dataset.i)
    const page = Math.max(1, Math.floor((innerHeight * 0.6) / (li.clientHeight || 1)))
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -rows.length, End: rows.length }[e.key]
    if (step) {
      e.preventDefault()
      return go(i + step, step > 0 ? 1 : -1)
    }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    // Beside the row itself there may be a button for the next step.
    const all = [...li.querySelectorAll<HTMLElement>('a[href], button, input')].filter(x => x.offsetParent)
    const next = all[all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowRight' ? 1 : -1)]
    if (!next) return
    e.preventDefault()
    next.focus()
  }

  const shown: number[] = []
  if (now < from && rows.length) shown.push(now)
  for (let i = from; i < Math.min(rows.length, to); i++) shown.push(i)
  if (now >= to) shown.push(now)
  return (
    <ul
      {...rest}
      ref={list}
      data-rows=""
      role={cells === undefined ? undefined : 'rowgroup'}
      aria-label={label}
      className={cx(s.rows, className)}
      style={{ ...style, height: `calc(var(--row) * ${rows.length})` }}
      onKeyDown={press}
      onFocus={(e: FocusEvent<HTMLUListElement>) => {
        onFocus?.(e)
        had.current = true
        const i = Number((e.target as Element).closest('li')?.dataset.i ?? -1)
        const row = rows[i]
        if (row && keyOf(row) !== at?.key) setAt({ key: keyOf(row), i })
      }}
      onBlur={(e: FocusEvent<HTMLUListElement>) => {
        onBlur?.(e)
        if (e.currentTarget.contains(e.relatedTarget)) return
        // A row that has left the list loses the cursor too, but nobody has taken it away on purpose.
        const el = e.target
        queueMicrotask(() => el.isConnected && (had.current = false))
      }}
    >
      {shown.map(i => {
        const row = rows[i]!
        return (
          <li key={keyOf(row)} data-i={i} {...(cells === undefined ? { 'aria-setsize': rows.length, 'aria-posinset': i + 1 } : { role: 'row', 'aria-rowindex': cells + i + 1 })} className={cx(s.row, rowClass?.(row))} style={{ transform: `translateY(calc(var(--row) * ${i}))` }}>
            {children(row, i)}
          </li>
        )
      })}
    </ul>
  )
}

/** So much stays free above and below a row that was asked for: the heads of the columns, and the words beside the box. */
const [ABOVE, BELOW] = [74, 130]
/** Brings a part of the list into view, as little as needed. */
function show(list: HTMLElement, y: number, high: number) {
  let box: HTMLElement | null = list.parentElement
  while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement
  const top = list.getBoundingClientRect().top + y
  const inner = box && box !== document.body && box !== document.documentElement
  const [from, to] = inner ? [box!.getBoundingClientRect().top, box!.getBoundingClientRect().bottom] : [0, innerHeight]
  const by = top < from + ABOVE ? top - from - ABOVE : top + high > to - BELOW ? top + high - to + BELOW : 0
  if (by) (inner ? box! : window).scrollBy({ top: by, behavior: 'instant' })
}
