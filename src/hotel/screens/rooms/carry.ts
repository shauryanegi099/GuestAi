// A guest in the hand, in the 3D hotel: pulled out of their room, held over other rooms, and let go in one of them or not. The rooms are found by the 3D hotel itself.
import { createStore } from 'zustand/vanilla'
import type { Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { Booking, Id } from '@/core/types'
import { count } from '@/core/words'
import { AWAY } from '../../app'
import { fitting, moveTo, noNight, saidBy, type Wanted } from '../../parts/moving'
import type { HotelStore } from '../../store'
import type { Theatre } from '../../theatre/theatre'
import { guestIn } from './view'

export interface Carried {
  b: Booking
  from: Id
  /** While somebody holds a guest nothing changes on the page. */
  look: Look
  /** Rooms that take them. */
  fit: ReadonlySet<Id>
  finger: boolean
}
export interface CarryNow {
  held: Carried | null
  /** The room it is held over, if that is another one. */
  over: Id | null
  yes: boolean
  /** What the room says, or why nothing can be moved. */
  says: string
  no: Wanted | null
  /** The guest who has another room since a moment ago, and the one from before. */
  done: { b: Id; from: Id; seed: string } | null
}
const REST: CarryNow = { held: null, over: null, yes: false, says: '', no: null, done: null }

/** So far a mouse moves before it is no click any more. The 3D hotel uses the same number. */
const FAR = 4
/** So long a finger rests before it lifts, and so much it may tremble. */
const LONG = 400
const TREMBLE = 9

export class Carry {
  readonly state = createStore<CarryNow>(() => REST)
  /** null: right now. undefined: nobody may be moved here. */
  private night: Day | null | undefined = undefined
  private floor: number | null = null
  private pressed: { x: number; y: number; room: Id; id: number; finger: boolean } | null = null
  private at = { x: 0, y: 0 }
  private tag: HTMLElement | null = null
  private wait: ReturnType<typeof setTimeout> | undefined
  private frame = 0
  private off: (() => void) | null = null

  constructor(
    private readonly store: HotelStore,
    private readonly theatre: Theatre,
  ) {}

  private get now() {
    return this.state.getState()
  }
  /** The night that is shown, and the floor if it is only one. undefined: guests stay where they are. */
  shows(night: Day | null | undefined, floor: number | null) {
    this.night = night
    this.floor = floor
  }
  /** Whoever goes on with something else has read it. all: also what was wanted and did not work. */
  quiet(all = false) {
    const { held, says, no, done } = this.now
    if (!held && (says || done || (all && no))) this.state.setState({ ...REST, no: all ? null : no })
  }
  attach(place: HTMLElement): () => void {
    const down = (e: PointerEvent) => this.down(e)
    place.addEventListener('pointerdown', down)
    return () => {
      place.removeEventListener('pointerdown', down)
      this.letGo()
      if (this.now.held) this.state.setState({ held: null, over: null, says: '' })
    }
  }

  // ---- pressed, and nobody knows yet whether it is a click
  private down(e: PointerEvent) {
    if (this.pressed || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || this.night === undefined) return
    this.quiet(true)
    const room = this.theatre.at(e.clientX, e.clientY)
    if (!room || !guestIn(this.store.look, room, this.night)) return
    const finger = e.pointerType !== 'mouse'
    this.pressed = { x: e.clientX, y: e.clientY, room, id: e.pointerId, finger }
    this.at = { x: e.clientX, y: e.clientY }
    const stop = new AbortController()
    const on = { signal: stop.signal }
    window.addEventListener('pointermove', x => this.move(x), on)
    window.addEventListener('pointerup', x => x.pointerId === this.pressed?.id && this.drop(), on)
    window.addEventListener('pointercancel', x => x.pointerId === this.pressed?.id && this.cancel(), on)
    window.addEventListener('blur', () => this.cancel(), on)
    window.addEventListener(
      'keydown',
      x => {
        if (x.key !== 'Escape' || !this.now.held) return
        // The page itself does not go back as well.
        x.preventDefault()
        x.stopImmediatePropagation()
        this.cancel()
      },
      { ...on, capture: true },
    )
    if (finger) {
      // From the moment it is lifted the page does not scroll any more under the finger.
      window.addEventListener('touchmove', x => this.now.held && x.cancelable && x.preventDefault(), { ...on, passive: false })
      window.addEventListener('contextmenu', x => x.preventDefault(), on)
      this.wait = setTimeout(() => this.lift(), LONG)
    }
    this.off = () => stop.abort()
  }
  private move(e: PointerEvent) {
    const p = this.pressed
    if (!p || e.pointerId !== p.id) return
    this.at = { x: e.clientX, y: e.clientY }
    if (this.now.held) {
      cancelAnimationFrame(this.frame)
      this.frame = requestAnimationFrame(() => this.follow())
      return
    }
    const far = Math.hypot(this.at.x - p.x, this.at.y - p.y)
    if (!p.finger && far > FAR) this.lift()
    else if (p.finger && far > TREMBLE) this.letGo()
  }
  private letGo() {
    clearTimeout(this.wait)
    cancelAnimationFrame(this.frame)
    this.off?.()
    this.off = this.pressed = null
    this.theatre.point(null)
  }

  // ---- in the hand
  private lift() {
    const { pressed: p, store } = this
    const { look } = store
    const b = p && this.night !== undefined ? guestIn(look, p.room, this.night) : null
    if (!p || !b) return this.letGo()
    const why = store.state.getState().status === 'away' ? AWAY : noNight(look, b)
    if (why) {
      this.letGo()
      return this.state.setState({ ...REST, says: why })
    }
    if (p.finger) navigator.vibrate?.(8)
    const fit = fitting(look, b)
    const nights = b.to - Math.max(b.from, look.today)
    const many = nights === 1 ? 'that night' : nights === 2 ? 'both nights' : `all ${nights} nights`
    // The others are on floors that are not seen now.
    const here = this.floor === null ? fit.size : [...fit].filter(id => look.room(id)?.floor === this.floor).length
    const where = here === fit.size ? '' : here ? `, ${here} of them on this floor` : ', but none on this floor'
    const says = fit.size ? `${count(fit.size, 'room')} ${fit.size === 1 ? 'is' : 'are'} free for ${many}${where}.` : `No other room is free for ${many}.`
    this.state.setState({ ...REST, held: { b, from: p.room, look, fit, finger: p.finger }, says })
    this.follow()
  }
  /** The words that follow the hand are there, or gone. */
  follows(el: HTMLElement | null) {
    this.tag = el
    if (el) this.follow()
  }
  private follow() {
    const { held, over } = this.now
    const { tag, at } = this
    if (!held) return
    if (tag) {
      // Beside the pointer, and above a finger, which would lie on it.
      const [w, h] = [tag.offsetWidth, tag.offsetHeight]
      const x = held.finger ? at.x - w / 2 : at.x + 18 + w > innerWidth - 8 ? at.x - 18 - w : at.x + 18
      const y = held.finger ? at.y - h - 34 : at.y + 14
      tag.style.transform = `translate(${Math.round(Math.max(8, Math.min(x, innerWidth - w - 8)))}px, ${Math.round(Math.max(8, Math.min(y, innerHeight - h - 8)))}px)`
    }
    const found = this.theatre.at(at.x, at.y)
    const room = found === held.from ? null : found
    if (held.finger) this.theatre.point(room)
    if (room === over) return
    if (!room) return this.state.setState({ over: null, yes: false, says: '' })
    const o = this.store.preview([moveTo(held.b, room)])
    this.state.setState({ over: room, yes: o.ok, says: saidBy(held.look, held.b, held.look.room(room)!, o) })
  }

  // ---- let go
  private drop() {
    const { held } = this.now
    if (!held) return this.letGo()
    this.follow()
    const { over } = this.now
    const { store } = this
    this.letGo()
    if (!over) return this.state.setState(REST)
    const step = moveTo(held.b, over)
    // Somebody else may have changed something while the guest was in the hand.
    const o = store.preview([step])
    const away = store.state.getState().status === 'away'
    if (!o.ok || away) return this.state.setState({ ...REST, no: { step, error: o.ok ? AWAY : o.error, guest: { b: held.b.id, room: over } } })
    void store.do([step]).then(r => !r.ok && !r.late && this.refuse({ step, error: r.error, guest: { b: held.b.id, room: over } }))
    this.state.setState({ ...REST, done: { b: held.b.id, from: held.from, seed: store.state.getState().last?.seed ?? '' } })
  }
  /** The hotel said no after all, because somebody else was quicker by a moment. It is said as soon as the hand is empty. */
  private refuse(no: Wanted) {
    if (this.now.held) return void setTimeout(() => this.refuse(no), 300)
    this.state.setState({ ...REST, no })
  }
  cancel() {
    this.letGo()
    if (this.now.held) this.state.setState(REST)
  }
}
