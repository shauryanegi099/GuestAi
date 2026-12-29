// What the window shows of the calendar. All nights and all rooms lie on one long sheet, and only what can be seen, and a little around it, is drawn.
import { createStore } from 'zustand/vanilla'
import type { Day } from '@/core/days'
import { still } from '@/ui/still'
import type { Above, Row } from './grid'

export interface Seen {
  /** The first night on the screen, and how many there are. */
  first: Day
  nights: number
  /** What is drawn: these nights, and these rows. */
  from: Day
  to: Day
  top: number
  bottom: number
  /** One night is so wide, in pixels. 0: nobody has measured it yet, as on the server. */
  col: number
  /** The type in view hangs below the days, because its own line is out of sight. */
  hangs: number | null
}
/** In pixels, as the style sheet wants it on this window. */
interface Sizes {
  col: number
  /** The column with the room numbers, with the edge of the page at its left. */
  lead: number
  /** So high are the days at the top, which stay. */
  days: number
  /** From the top of the sheet to the first row. */
  rooms: number
  row: number
  head: number
  loose: number
  /** A bar in a row. */
  bar: number
  /** So many nights are meant to stand side by side. */
  nights: number
  /** A name may begin so much further left than the first night. */
  before: number
}
const NOTHING: Sizes = { col: 0, lead: 0, days: 0, rooms: 0, row: 0, head: 0, loose: 0, bar: 0, nights: 0, before: 0 }

/** So far to the side the ends of a bar lean, in pixels. The style sheet has the same numbers. */
export const leanOf = (col: number) => Math.min(23, Math.max(5, col * 0.25))

/** Nights are drawn by the week and rows by six, so that not every step of the wheel draws something. */
const WEEK = 7
const FEW = 6
/** So many more on every side, so that a quick hand finds nothing empty. */
const AROUND = 5
/** What the server draws. Nobody there knows how high the window is. */
export const FIRST_ROWS = 60
/** When nothing has moved for this long, it has arrived. */
const REST = 160

const same = (a: Seen, b: Seen) => (Object.keys(a) as (keyof Seen)[]).every(k => a[k] === b[k])

export class Sight {
  readonly state
  private el: HTMLElement | null = null
  private z = NOTHING
  /** Where every row begins, and where the last one ends. */
  private tops: number[] = [0]
  private titles: { row: number; prices: boolean }[] = []
  /** So far the next type has pushed up the one that hangs there. */
  private pushed = 0
  /** Every line there is, from the top to the bottom. */
  list: readonly Row[] = []
  private above: readonly Above[] = []
  /** The night at the left edge, with its fraction, counted from the first one of the sheet. */
  private at: number
  /** On the way there. Whoever presses Next three times goes three weeks on. */
  private goal: Day | null = null
  /** So far it is scrolled down. It is still known when the page has gone. */
  private deep: number
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly rested = new Set<() => void>()

  /** origin and end: the first night of the sheet, and the day after the last one. */
  constructor(readonly origin: Day, readonly end: Day, first: Day, nights: number, down = 0) {
    this.at = first - origin
    this.deep = down
    this.state = createStore<Seen>(() => ({ first, nights, from: first, to: first + nights + 1, top: 0, bottom: FIRST_ROWS, col: 0, hangs: null }))
  }
  get now(): Seen {
    return this.state.getState()
  }

  /** The window is there. Call the result when it goes. */
  attach(el: HTMLElement): () => void {
    this.el = el
    const { deep } = this
    this.measure()
    el.scrollTop = deep
    this.look()
    const sizes = new ResizeObserver(() => this.measure())
    sizes.observe(el)
    const own = () => (this.goal = null)
    el.addEventListener('scroll', this.scrolled, { passive: true })
    el.addEventListener('wheel', own, { passive: true })
    el.addEventListener('pointerdown', own)
    return () => {
      sizes.disconnect()
      el.removeEventListener('scroll', this.scrolled)
      el.removeEventListener('wheel', own)
      el.removeEventListener('pointerdown', own)
      clearTimeout(this.timer)
      this.el = null
    }
  }
  /** Asks the style sheet again. The first night stays where it is, however wide a night has become. */
  measure() {
    const { el } = this
    const [corner, rooms] = [el?.querySelector<HTMLElement>('[data-corner]'), el?.querySelector<HTMLElement>('[data-rooms]')]
    if (!el || !corner || !rooms || !el.clientWidth) return
    const css = getComputedStyle(rooms)
    const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0
    const col = el.querySelector('[data-head]')?.getBoundingClientRect().width ?? 0
    this.z = { col, lead: corner.offsetWidth, days: corner.offsetHeight, rooms: rooms.offsetTop, row: px('--rh'), head: px('--gh'), loose: px('--lh'), bar: px('--bh'), nights: px('--n'), before: px('--before') }
    this.place()
    const left = Math.round(this.at * col)
    if (Math.abs(el.scrollLeft - left) >= 1) el.scrollLeft = left
    this.look()
  }
  /** The rows have changed. */
  rows(rows: readonly Row[], above: readonly Above[], total: Above) {
    this.list = rows
    this.above = [...above, total]
    this.titles = rows.flatMap((r, i) => (r.kind === 'type' || r.kind === 'earlier' ? [{ row: i, prices: r.kind === 'type' }] : []))
    this.place()
    this.look()
  }
  private place() {
    this.tops = this.above.map(a => this.topOf(a))
  }
  /** How far below the first row something stands. */
  topOf({ rooms, heads, loose }: Above): number {
    return rooms * this.z.row + heads * this.z.head + loose * this.z.loose
  }
  heightOf(row: number): number {
    return (this.tops[row + 1] ?? 0) - (this.tops[row] ?? 0)
  }
  get barHigh() {
    return this.z.bar
  }
  /** The ends of a bar lean so far, as an angle. */
  get lean() {
    return Math.atan2(leanOf(this.z.col), this.z.bar || 1)
  }
  /** Where the names of guests begin who were there before the first night, in days. */
  get left(): number {
    const { col, before } = this.z
    return this.now.first - (col ? before / col : 0)
  }

  private scrolled = () => {
    this.look()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.goal = null
      for (const f of this.rested) f()
    }, REST)
  }
  /** It has come to rest somewhere. */
  onRest(f: () => void) {
    this.rested.add(f)
    return () => void this.rested.delete(f)
  }
  get depth() {
    return this.deep
  }

  private look() {
    const { el, z, tops } = this
    if (!el || !z.col) return
    this.at = el.scrollLeft / z.col
    this.deep = el.scrollTop
    // Words that scroll under the days fade out there.
    el.toggleAttribute('data-down', el.scrollTop > 2)
    const first = this.origin + Math.round(this.at)
    // In a very narrow window there is no space for all of them.
    const nights = Math.max(1, Math.min(z.nights || 14, Math.floor((el.clientWidth - z.lead) / z.col + 0.05)))
    const y = el.scrollTop - z.rooms
    const last = Math.max(0, tops.length - 2)
    const next: Seen = {
      first,
      nights,
      from: Math.max(this.origin, Math.floor((first - AROUND) / WEEK) * WEEK),
      to: Math.min(this.end, Math.ceil((first + nights + AROUND) / WEEK) * WEEK),
      top: Math.max(0, Math.floor((this.rowAt(y) - AROUND) / FEW) * FEW),
      bottom: Math.min(last + 1, Math.ceil((this.rowAt(y + el.clientHeight) + 1 + AROUND) / FEW) * FEW),
      col: z.col,
      hangs: this.hangs(y + z.days),
    }
    if (!same(this.now, next)) this.state.setState(next)
  }
  /** y: where the days end, counted from the first row. */
  private hangs(y: number): number | null {
    const i = this.titles.findLastIndex(t => (this.tops[t.row] ?? 0) < y)
    const [on, next] = [this.titles[i], this.titles[i + 1]]
    const push = Math.max(0, Math.min(this.z.head, y + this.z.head - (next ? this.tops[next.row]! : Infinity)))
    if (push !== this.pushed) this.el?.style.setProperty('--push', `${(this.pushed = push)}px`)
    return on?.prices && y < (this.tops[this.tops.length - 1] ?? 0) ? on.row : null
  }
  /** The row at this height, counted from the first one. */
  rowAt(y: number): number {
    let [a, b] = [0, Math.max(0, this.tops.length - 2)]
    while (a < b) {
      const m = Math.ceil((a + b) / 2)
      if (this.tops[m]! <= y) a = m
      else b = m - 1
    }
    return a
  }

  // ---- on the screen
  /** A row, in pixels of the screen. */
  spot(row: number): { y: number; height: number } {
    const { z, tops } = this
    const box = this.el!.getBoundingClientRect()
    const [top, end] = [tops[row] ?? 0, tops[row + 1] ?? 0]
    return { y: box.top + z.rooms + top - this.el!.scrollTop, height: end - top }
  }
  /** Where a moment is, in pixels of the screen. */
  xOf(day: number): number {
    const { el, z } = this
    return el!.getBoundingClientRect().left + z.lead + (day - this.origin) * z.col - el!.scrollLeft
  }
  /** The moment under a point of the screen. */
  dayAt(x: number): number {
    const { el, z } = this
    return this.origin + (x - el!.getBoundingClientRect().left - z.lead + el!.scrollLeft) / z.col
  }
  /** What can be seen of rows and nights, without the days, the room numbers and what lies over the rest. */
  get frame(): { left: number; top: number; right: number; bottom: number } {
    const box = this.el!.getBoundingClientRect()
    return { left: box.left + this.z.lead, top: box.top + this.z.days, right: box.right, bottom: box.bottom }
  }

  // ---- going somewhere
  /** This night comes to the left edge. */
  go(day: Day, smooth = true) {
    const to = Math.min(Math.max(day, this.origin), this.end - this.now.nights)
    this.goal = to
    this.scroll({ left: (to - this.origin) * this.z.col }, smooth)
  }
  /** So many nights later, or earlier. */
  page(by: number) {
    this.go((this.goal ?? this.now.first) + by)
  }
  private scroll({ left, top }: { left?: number; top?: number }, smooth = true) {
    const { el } = this
    if (!el) return
    const far = left === undefined ? 0 : left - el.scrollLeft
    // Weeks and months are not watched flying by. It comes from the right side, over one last window.
    if (smooth && Math.abs(far) > el.clientWidth * 1.6) {
      el.scrollLeft = left! - Math.sign(far) * el.clientWidth
      this.look()
    }
    el.scrollTo({ left, top, behavior: smooth && !still() ? 'smooth' : 'instant' })
    if (!smooth) this.look()
  }
  /** Brings this part of a row into view, as little as needed. right and bottom: so much of these sides lies under something else. row: its number, or where it begins and ends. */
  show(row: number | readonly [number, number] | null, from: number, to: number, { right = 0, bottom = 0, smooth = true } = {}) {
    const { el, z } = this
    if (!el || !z.col) return
    const [x0, x1] = [(from - this.origin) * z.col, (to - this.origin) * z.col]
    const wide = el.clientWidth - z.lead - right
    const seen = Math.min(x1, el.scrollLeft + wide) - Math.max(x0, el.scrollLeft)
    let left: number | undefined
    // A long stay need not be seen as a whole.
    if (seen < Math.min(x1 - x0, 1.5 * z.col, wide)) left = x0 < el.scrollLeft ? x0 - z.col / 2 : Math.min(x0 - z.col / 2, x1 - wide + z.col / 2)
    let top: number | undefined
    if (row !== null) {
      const [y0, y1] = typeof row === 'number' ? [(this.tops[row] ?? 0) + z.rooms, (this.tops[row + 1] ?? 0) + z.rooms] : row
      // The title that hangs below the days covers one line more, and one line around it is seen as well.
      const [under, more] = typeof row === 'number' ? [z.days + z.head, z.row] : [z.days, 8]
      if (y0 < el.scrollTop + under) top = y0 - under - more
      else if (y1 > el.scrollTop + el.clientHeight - bottom) top = y1 - el.clientHeight + bottom + more
    }
    if (left !== undefined || top !== undefined) this.scroll({ left, top: top === undefined ? undefined : Math.max(0, top) }, smooth)
  }
  /** The first row comes below the days. */
  down(row: number, smooth = true) {
    this.scroll({ top: (this.tops[row] ?? 0) + this.z.rooms - this.z.days }, smooth)
  }
  /** This row has gone up under the days. */
  isAbove(row: number) {
    return (this.tops[row] ?? 0) + this.z.rooms - this.z.days < this.deep
  }
  /** While a guest is held at the edge of the window. */
  nudge(x: number, y: number) {
    const { el } = this
    if (!el || (!x && !y)) return
    el.scrollBy({ left: x, top: y, behavior: 'instant' })
    this.look()
  }
}
