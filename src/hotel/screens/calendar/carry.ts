// A guest in the hand: their bar is lifted, held over other rooms or other nights, and put down there or taken back.
import { createStore } from 'zustand/vanilla'
import type { Look } from '@/core/look'
import type { Booking, Id, Room } from '@/core/types'
import { count } from '@/core/words'
import { still } from '@/ui/still'
import { AWAY } from '../../app'
import { fitting, fittingThen, moveTo, saidBy, saidThen, shiftOf, shiftTo, type Wanted } from '../../parts/moving'
import type { HotelStore } from '../../store'
import type { Pull } from './end'
import { barsIn, pulledBy, stays, type Bar } from './grid'
import type { Sight } from './sight'

export interface Held {
  bar: Bar
  /** The row it comes from. */
  row: number
  b: Booking
  /** The part of the stay that moves: from tonight on. */
  from: number
  to: number
  /** While somebody holds a guest nothing changes on the page. */
  look: Look
  /** So many nights later, or earlier, they would come. */
  by: number
  /** The nights they would have then, as the bar shows them. */
  goes: { from: number; to: number }
  /** Rooms that take them for these nights. */
  fit: ReadonlySet<Id>
  /** Why their nights stay as they are. '': they can have others. */
  stuck: string
}
export interface HandNow {
  held: Held | null
  /** back: it was let go where it cannot stay. lands: it has a new room and is on its way there. */
  is: 'held' | 'back' | 'lands'
  /** The row it is held over, if they would get something else there: another room, or other nights in their own. */
  over: number | null
  /** They have no room yet, and are held over other nights in their own line. */
  loose: boolean
  yes: boolean
  /** What the room says, or why nothing can be moved. */
  says: string
  /** It did not work, and this was wanted. */
  no: Wanted | null
  /** Not a guest, but the end of a closed room is in the hand. */
  pull: Pull | null
  /** The guest who has another room since a moment ago, and the one from before. */
  done: { b: Id; from: Id | null; seed: string } | null
}
export const REST: HandNow = { held: null, is: 'held', over: null, loose: false, yes: false, says: '', no: null, pull: null, done: null }

/** So far a mouse moves before it is no click any more. */
const FAR = 4
/** So long a finger rests before it lifts. Until then it scrolls. */
const LONG = 400
/** A finger that trembles is still resting. */
const TREMBLE = 9
/** Between two nights the bar leans after the hand, but only so far. */
const SIDE = 14
/** So near to the edge the page moves along. */
const EDGE = 44
/** Held over nothing yet, on their own nights. */
const AIMED = 'null 0 false false'
const LANDS = 160
/** Whoever goes sideways means other nights only from here on, so the page does not move along before. */
const ASIDE = 28
/** So quickly the bar is at the next night, in milliseconds. */
const QUICK = 45
const BACK = 240
/** So much higher is the row under a guest. The same number stands in the style sheet. */
export const ROOM = 8

interface Point {
  x: number
  y: number
}
interface Pressed extends Point {
  bar: Bar
  row: number
  el: HTMLElement
  /** Which finger. null: a mouse. */
  finger: number | null
}
export class Hand {
  readonly state = createStore<HandNow>(() => REST)
  /** The bar that follows the hand. It lies above the page. */
  private float: HTMLElement | null = null
  private pressed: Pressed | null = null
  private at: Point = { x: 0, y: 0 }
  /** Where the bar was when it was lifted, and where the hand took it. */
  private box = { y: 0, height: 0 }
  private start: Point = { x: 0, y: 0 }
  /** The moment on the scale where the hand took it. It counts, because the page may move below the hand. */
  private began = 0
  /** Where the bar is on its way to the next night, and how far it leans, in pixels. */
  private slid = 0
  private leans = 0
  private drew = 0
  /** What was held over last. As long as it is the same, nothing has to be asked again. */
  private aimed = ''
  private wait: ReturnType<typeof setTimeout> | undefined
  private frame = 0
  private carried = false
  private off: (() => void) | null = null

  constructor(private readonly store: HotelStore, private readonly sight: Sight) {}
  /** The hotel as the page shows it, also with guests from long ago. */
  private look: Look | null = null
  sees(look: Look) {
    this.look = look
  }
  get now() {
    return this.state.getState()
  }
  private set(next: Partial<HandNow>) {
    this.state.setState(next)
  }
  /** Why something that was pressed is not possible. */
  tell(says: string) {
    if (!this.now.held) this.set({ ...REST, says })
  }
  /** Whoever goes on with something else has read it. all: also what was wanted and did not work. */
  quiet(all = false) {
    const { held, says, no, done } = this.now
    if (!held && (says || done || (all && no))) this.set({ ...REST, no: all ? null : no })
  }

  // ---- the hand comes
  attach(board: HTMLElement): () => void {
    const down = (e: PointerEvent) => {
      this.carried = false
      if (e.pointerType === 'touch' || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      this.press(e.target, { x: e.clientX, y: e.clientY }, null)
    }
    const touch = (e: TouchEvent) => {
      if (e.touches.length > 1) return this.cancel()
      const t = e.changedTouches[0]!
      this.press(e.target, { x: t.clientX, y: t.clientY }, t.identifier)
    }
    // Only a listener that may stop the scrolling can hold a guest and the page at the same time.
    const drag = (e: TouchEvent) => {
      const t = [...e.changedTouches].find(x => x.identifier === this.pressed?.finger)
      if (!this.now.held || this.now.is !== 'held') return t && this.move({ x: t.clientX, y: t.clientY })
      e.preventDefault()
      if (t) this.move({ x: t.clientX, y: t.clientY })
    }
    const menu = (e: Event) => {
      if (this.now.held || this.pressed?.finger != null) e.preventDefault()
      else this.pressed = null
    }
    // What follows a drag is no click.
    const click = (e: MouseEvent) => {
      if (!this.carried) return
      this.carried = false
      e.stopPropagation()
      e.preventDefault()
    }
    board.addEventListener('pointerdown', down)
    board.addEventListener('touchstart', touch, { passive: true })
    board.addEventListener('touchmove', drag, { passive: false })
    board.addEventListener('contextmenu', menu)
    board.addEventListener('click', click, true)
    return () => {
      board.removeEventListener('pointerdown', down)
      board.removeEventListener('touchstart', touch)
      board.removeEventListener('touchmove', drag)
      board.removeEventListener('contextmenu', menu)
      board.removeEventListener('click', click, true)
      this.end()
      this.state.setState(REST)
    }
  }
  private press(target: EventTarget | null, at: Point, finger: number | null) {
    if (this.now.held) return
    this.letGo()
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-bar]') : null
    const row = Number(el?.closest<HTMLElement>('[data-i]')?.dataset.i)
    const { from, to } = this.sight.now
    const bar = barsIn(this.look ?? this.store.look, this.sight.list[row], from, to).find(b => b.key === el?.dataset.bar)
    if (!el || !bar) return
    this.pressed = { bar, row, ...at, el, finger }
    this.at = at
    const opts = { capture: true }
    const move = (e: PointerEvent) => e.pointerType !== 'touch' && (e.buttons & 1 ? this.move({ x: e.clientX, y: e.clientY }) : this.cancel())
    const up = (e: Event) => {
      if (e instanceof PointerEvent && e.pointerType === 'touch') return
      if (!(e instanceof PointerEvent) && ![...(e as TouchEvent).changedTouches].some(t => t.identifier === finger)) return
      this.drop(e)
    }
    const cancel = () => this.cancel()
    const key = (e: KeyboardEvent) => {
      if (!this.now.held) return
      // Nothing else may happen while a guest is in the hand.
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') this.cancel()
    }
    if (finger === null) {
      window.addEventListener('pointermove', move, opts)
      window.addEventListener('pointerup', up, opts)
      window.addEventListener('pointercancel', cancel, opts)
    } else {
      // The finger stays with the element it began on, also when that is drawn no longer.
      el.addEventListener('touchend', up)
      el.addEventListener('touchcancel', cancel)
      this.wait = setTimeout(() => this.lift(), LONG)
    }
    window.addEventListener('keydown', key, opts)
    window.addEventListener('blur', cancel)
    this.off = () => {
      window.removeEventListener('pointermove', move, opts)
      window.removeEventListener('pointerup', up, opts)
      window.removeEventListener('pointercancel', cancel, opts)
      window.removeEventListener('keydown', key, opts)
      window.removeEventListener('blur', cancel)
      el.removeEventListener('touchend', up)
      el.removeEventListener('touchcancel', cancel)
    }
  }
  private letGo() {
    clearTimeout(this.wait)
    cancelAnimationFrame(this.frame)
    this.off?.()
    this.off = this.pressed = null
  }

  // ---- it is lifted
  private lift() {
    const { pressed: p, store, sight } = this
    if (!p || this.now.held) return
    const look = this.look ?? store.look
    const why = store.state.getState().status === 'away' ? AWAY : stays(look, p.bar)
    // Also when it stays where it is: whoever pulls at it and lets go over an empty night does not want to book that night.
    this.carried = true
    if (why || !p.bar.booking) {
      this.letGo()
      return this.set({ ...REST, says: why })
    }
    const b = p.bar.booking
    const [from, to] = [Math.max(p.bar.from, look.today + 0.5), p.bar.to]
    const real = p.el.getBoundingClientRect()
    this.box = { y: real.top, height: real.height }
    this.start = { x: p.x, y: p.y }
    this.began = sight.dayAt(p.x)
    this.slid = this.leans = this.drew = 0
    this.aimed = AIMED
    if (p.finger !== null) navigator.vibrate?.(8)
    const fit = fitting(look, b)
    const nights = to - from
    const many = nights === 1 ? 'that night' : nights === 2 ? 'both nights' : `all ${nights} nights`
    const stuck = b.status === 'in' ? `${look.person(b)} is here already, so the day they came stays. Press them to change when they leave.` : ''
    const rooms = fit.size ? `${count(fit.size, 'room')} ${fit.size === 1 ? 'is' : 'are'} free for ${many}.` : `No other room is free for ${many}.`
    this.set({ ...REST, held: { bar: p.bar, row: p.row, b, from, to, look, by: 0, goes: { from, to }, fit, stuck }, says: stuck ? rooms : `${rooms} Pull them sideways for other nights.` })
    this.tick()
  }
  /** The bar that follows the hand is there, or gone. */
  shows(el: HTMLElement | null) {
    this.float = el
    if (!el) return
    el.style.height = `${this.box.height}px`
    el.style.setProperty('--skew', `${-this.sight.lean}rad`)
    this.follow()
  }
  private move(to: Point) {
    const { pressed: p } = this
    if (!p) return
    this.at = to
    if (this.now.held) return
    const far = Math.hypot(to.x - p.x, to.y - p.y)
    if (p.finger === null) {
      if (far >= FAR) this.lift()
      // It scrolls, or wants to.
    } else if (far > TREMBLE) this.letGo()
  }
  private follow() {
    const { float, box, start, at, sight } = this
    const { held } = this.now
    if (!float || !held) return
    const { col } = sight.now
    // It goes from night to night, and leans a little after the hand in between.
    const goal = (held.goes.from - held.from) * col
    const lean = SIDE * Math.tanh(((sight.dayAt(at.x) - this.began) * col - goal) / 60)
    const now = performance.now()
    const part = still() || !this.drew ? 1 : 1 - Math.exp((this.drew - now) / QUICK)
    this.drew = now
    this.slid += (goal - this.slid) * part
    this.leans += (lean - this.leans) * part
    const { x, width } = this.seen(held.from, held.goes.to - held.goes.from, this.slid)
    float.style.width = `${width}px`
    float.style.transform = `translate(${x + this.leans}px, ${box.y + at.y - start.y}px)`
  }
  /** Only what can be seen of a bar is in the hand, or it would hold something far away. aside: in pixels. */
  private seen(from: number, nights: number, aside = 0): { x: number; width: number } {
    const { left, right } = this.sight.frame
    const at = this.sight.xOf(from) + aside
    const x = Math.max(at + 2, left - 6)
    return { x, width: Math.max(60, Math.min(at + nights * this.sight.now.col - 1, right) - x) }
  }
  /** Once for every picture: the bar follows, the page moves along at its edges, and the room below says yes or no. */
  private tick = () => {
    const { held, is } = this.now
    if (!held || is !== 'held') return
    this.follow()
    const { sight } = this
    const seen = sight.frame
    const pull = (d: number) => (d > 0 ? Math.ceil((Math.min(d, EDGE) / EDGE) * 11) : 0)
    // Not at once, or lifting a guest in the last row would push it away.
    const moved = Math.abs(this.at.y - this.start.y) > 12
    const aside = held.stuck ? 0 : this.at.x - this.start.x
    // Earlier nights only as far as somebody can still come.
    const across = aside > ASIDE ? pull(this.at.x - (seen.right - EDGE)) : aside < -ASIDE && sight.now.first > held.look.today ? -pull(seen.left + EDGE - this.at.x) : 0
    sight.nudge(Math.round(across / 2), moved ? pull(this.at.y - (seen.bottom - EDGE - this.under)) - pull(seen.top + EDGE - this.at.y) : 0)
    this.aim()
    this.frame = requestAnimationFrame(this.tick)
  }
  /** So much of the bottom of the rows lies under the words of the page. */
  under = 0
  covers(px: number) {
    this.under = px
  }

  private aim() {
    const { held, over } = this.now
    const { sight } = this
    if (!held) return
    const seen = sight.frame
    const y = this.at.y - sight.spot(0).y
    // The row it is over is higher than the others. So it neither trembles between two rows, nor is one of them out of reach.
    let row: number | null = sight.rowAt(y)
    if (over !== null) {
      const { y: top, height } = sight.spot(over)
      const own = top - sight.spot(0).y
      if (y >= own && y < own + height + ROOM) row = over
      else if (y >= own + height + ROOM) row = sight.rowAt(y - ROOM)
    }
    const on = sight.list[row]
    const inside = this.at.y > seen.top && this.at.y < seen.bottom && this.at.x < seen.right + 40 && y > 0
    const { look, b, stuck } = held
    const days = sight.dayAt(this.at.x) - this.began
    const by = shiftOf(look, b, pulledBy(days, sight.now.col, held.by), sight.end)
    // In their own room there is something to change only on other nights.
    const room = inside && on?.kind === 'room' && !on.room.retired && (by || on.room.id !== look.roomOf(b)?.id) ? on.room : null
    const loose = inside && by !== 0 && on?.kind === 'loose' && row === held.row
    if (!room) row = null
    const tugs = !!stuck && !room && pulledBy(days, sight.now.col, 0) !== 0
    const aimed = `${row} ${by} ${loose} ${tugs}`
    if (aimed === this.aimed) return
    this.aimed = aimed
    const next = by === held.by ? held : { ...held, by, goes: by ? { from: Math.max(b.from + by, look.today) + 0.5, to: b.to + by + 0.5 } : { from: held.from, to: held.to }, fit: by ? fittingThen(look, b, by) : fitting(look, b) }
    if (!room && !loose) return this.set({ held: next, over: null, loose, yes: false, says: tugs ? stuck : by ? `${count(next.fit.size, 'room')} ${next.fit.size === 1 ? 'is' : 'are'} free, ${look.span(b.from + by, b.to + by)}.` : '' })
    const o = this.store.preview([this.stepTo(next, room)])
    this.set({ held: next, over: row, loose, yes: o.ok, says: by || !room ? saidThen(look, b, by, room, o) : saidBy(look, b, room, o) })
  }
  private stepTo({ b, by }: Held, room: Room | null) {
    return by || !room ? shiftTo(b, by, room?.id ?? null) : moveTo(b, room.id)
  }

  // ---- it is put down
  private drop(e?: Event) {
    const { store, sight } = this
    if (!this.now.held) return this.letGo()
    this.aim()
    this.follow()
    this.letGo()
    // What it was held over at the very last moment counts.
    const { held, over, loose } = this.now
    if (!held) return
    if (e?.cancelable) e.preventDefault()
    const on = over === null ? undefined : sight.list[over]
    const room: Room | null = on?.kind === 'room' ? on.room : null
    if (!room && !loose) return this.back(null)
    const step = this.stepTo(held, room)
    const no = (error: string): Wanted => ({ step, error, ...(room && !held.by && { guest: { b: held.b.id, room: room.id } }) })
    // Somebody else may have changed something while it was in the hand.
    const o = store.preview([step])
    if (!o.ok || store.state.getState().status === 'away') return this.back(no(o.ok ? AWAY : o.error))
    const from = store.look.roomOf(held.b)?.id ?? null
    void store.do([step]).then(r => !r.ok && !r.late && this.refuse(no(r.error)))
    const seed = store.state.getState().last?.seed ?? ''
    this.set({ is: 'lands', over: null, loose: false, says: '', done: { b: held.b.id, from, seed } })
    // In the next picture the rows may stand higher: whoever had no room yet has left their line.
    this.frame = requestAnimationFrame(() => {
      const { y, height } = sight.spot(sight.list.findIndex(r => (room ? r.key === room.id : r.kind === 'loose' && r.bars.some(x => x.key === held.b.id))))
      if (this.float) this.float.style.height = `${sight.barHigh}px`
      // On its way it takes the colour that it has there.
      const css = getComputedStyle(document.documentElement)
      this.fly({ x: this.seen(held.goes.from, held.goes.to - held.goes.from).x, y: y + (height - sight.barHigh) / 2 }, LANDS, room ? css.getPropertyValue(held.b.status === 'in' ? '--stay-now' : '--stay-later') : undefined)
    })
  }
  /** The hotel said no after all, because somebody else was quicker by a moment. It is said as soon as the hand is empty. */
  refuse(no: Wanted) {
    if (this.now.held || this.now.pull) return void setTimeout(() => this.refuse(no), 300)
    this.set({ ...REST, no })
  }
  private back(no: HandNow['no']) {
    const { held } = this.now
    this.set({ is: 'back', over: null, loose: false, says: '', no })
    // The page may have moved along in the meantime.
    const { y, height } = this.sight.spot(held!.row)
    const { x, width } = this.seen(held!.from, held!.to - held!.from)
    if (this.float) this.float.style.width = `${width}px`
    this.fly({ x, y: y + (height - this.box.height) / 2 }, BACK)
  }
  cancel() {
    if (!this.now.held) return this.letGo()
    if (this.now.is !== 'held') return
    this.letGo()
    this.back(null)
  }
  private fly(to: Point, ms: number, colour?: string) {
    const { float } = this
    if (!float || still()) return this.end()
    const how = { duration: ms, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' } as const
    float.firstElementChild?.animate([{}, { boxShadow: '0 0 0 rgb(0 0 0 / 0)', ...(colour && { backgroundColor: colour }) }], how)
    const way = float.animate([{ transform: float.style.transform }, { transform: `translate(${to.x}px, ${to.y}px)` }], how)
    way.onfinish = way.oncancel = () => this.end()
  }
  private end() {
    this.letGo()
    if (this.now.held) this.set({ held: null, is: 'held', over: null, loose: false })
  }
}
