// A guest in the hand: their bar is lifted, held over other rooms, and put down in one of them or taken back. Only the room changes, never the days.
import { createStore } from 'zustand/vanilla'
import type { Look } from '@/core/look'
import type { Booking, Id, Room } from '@/core/types'
import { count } from '@/core/words'
import { still } from '@/ui/still'
import { AWAY } from '../../app'
import { fitting, moveTo, saidBy, type Wanted } from '../../parts/moving'
import type { HotelStore } from '../../store'
import type { Pull } from './end'
import { barsIn, stays, type Bar } from './grid'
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
  /** Rooms that take them. */
  fit: ReadonlySet<Id>
}
export interface HandNow {
  held: Held | null
  /** back: it was let go where it cannot stay. lands: it has a new room and is on its way there. */
  is: 'held' | 'back' | 'lands'
  /** The row it is held over, if that is another room. */
  over: number | null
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
export const REST: HandNow = { held: null, is: 'held', over: null, yes: false, says: '', no: null, pull: null, done: null }

/** So far a mouse moves before it is no click any more. */
const FAR = 4
/** So long a finger rests before it lifts. Until then it scrolls. */
const LONG = 400
/** A finger that trembles is still resting. */
const TREMBLE = 9
/** The days stay the same, and the bar shows it: it follows sideways only so far. */
const SIDE = 14
/** So near to the edge the page moves along. */
const EDGE = 44
const LANDS = 160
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
  private box = { x: 0, y: 0, width: 0, height: 0 }
  private start: Point = { x: 0, y: 0 }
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
    const seen = sight.frame
    const real = p.el.getBoundingClientRect()
    // Only what can be seen of it is lifted, or the hand would hold something far away.
    const x = Math.max(sight.xOf(from) + 2, seen.left - 6)
    this.box = { x, y: real.top, width: Math.max(60, Math.min(sight.xOf(to) - 1, seen.right) - x), height: real.height }
    this.start = { x: p.x, y: p.y }
    if (p.finger !== null) navigator.vibrate?.(8)
    const fit = fitting(look, b)
    const nights = to - from
    const many = nights === 1 ? 'that night' : nights === 2 ? 'both nights' : `all ${nights} nights`
    this.set({ ...REST, held: { bar: p.bar, row: p.row, b, from, to, look, fit }, says: fit.size ? `${count(fit.size, 'room')} ${fit.size === 1 ? 'is' : 'are'} free for ${many}.` : `No other room is free for ${many}.` })
    this.tick()
  }
  /** The bar that follows the hand is there, or gone. */
  shows(el: HTMLElement | null) {
    this.float = el
    if (!el) return
    const { width, height } = this.box
    el.style.width = `${width}px`
    el.style.height = `${height}px`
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
    const { float, box, start, at } = this
    if (!float) return
    const dx = SIDE * Math.tanh((at.x - start.x) / 60)
    float.style.transform = `translate(${box.x + dx}px, ${box.y + at.y - start.y}px)`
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
    if (moved) sight.nudge(0, pull(this.at.y - (seen.bottom - EDGE - this.under)) - pull(seen.top + EDGE - this.at.y))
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
    const room = inside && on?.kind === 'room' && !on.room.retired && on.room.id !== held.look.roomOf(held.b)?.id ? on.room : null
    if (!room) row = null
    if (row === over) return
    if (row === null || !room) return this.set({ over: null, yes: false, says: '' })
    const o = this.store.preview([moveTo(held.b, room.id)])
    this.set({ over: row, yes: o.ok, says: saidBy(held.look, held.b, room, o) })
  }

  // ---- it is put down
  private drop(e?: Event) {
    const { held, over } = this.now
    const { store, sight } = this
    if (!held) return this.letGo()
    this.follow()
    this.aim()
    this.letGo()
    if (e?.cancelable) e.preventDefault()
    const on = over === null ? undefined : sight.list[over]
    const room: Room | null = on?.kind === 'room' ? on.room : null
    if (!room || over === null) return this.back(null)
    const step = moveTo(held.b, room.id)
    // Somebody else may have changed something while it was in the hand.
    const o = store.preview([step])
    if (!o.ok || store.state.getState().status === 'away') return this.back({ step, error: o.ok ? AWAY : o.error, guest: { b: held.b.id, room: room.id } })
    const from = store.look.roomOf(held.b)?.id ?? null
    void store.do([step]).then(r => !r.ok && !r.late && this.refuse({ step, error: r.error, guest: { b: held.b.id, room: room.id } }))
    const seed = store.state.getState().last?.seed ?? ''
    this.set({ is: 'lands', over: null, says: '', done: { b: held.b.id, from, seed } })
    // In the next picture the rows may stand higher: whoever had no room yet has left their line.
    this.frame = requestAnimationFrame(() => {
      const { y, height } = sight.spot(sight.list.findIndex(r => r.key === room.id))
      if (this.float) this.float.style.height = `${sight.barHigh}px`
      // On its way it takes the colour that it has there.
      const css = getComputedStyle(document.documentElement)
      this.fly({ x: sight.xOf(held.from) + 2, y: y + (height - sight.barHigh) / 2 }, LANDS, css.getPropertyValue(held.b.status === 'in' ? '--stay-now' : '--stay-later'))
    })
  }
  /** The hotel said no after all, because somebody else was quicker by a moment. It is said as soon as the hand is empty. */
  refuse(no: Wanted) {
    if (this.now.held || this.now.pull) return void setTimeout(() => this.refuse(no), 300)
    this.set({ ...REST, no })
  }
  private back(no: HandNow['no']) {
    const { held } = this.now
    this.set({ is: 'back', over: null, says: '', no })
    // The page may have moved along in the meantime.
    const { y, height } = this.sight.spot(held!.row)
    this.fly({ x: this.box.x, y: y + (height - this.box.height) / 2 }, BACK)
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
    if (this.now.held) this.set({ held: null, is: 'held', over: null })
  }
}
