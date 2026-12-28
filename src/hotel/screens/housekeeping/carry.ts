// A room in the hand: pulled out of a list, held over another one, and let go there or not. While it is held, the lists show how the day would be then.
import { createStore } from 'zustand/vanilla'
import type { Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { Room } from '@/core/types'
import { still } from '@/ui/still'
import { AWAY } from '../../app'
import type { Wanted } from '../../parts/moving'
import type { HotelStore } from '../../store'
import type { Theatre } from '../../theatre/theatre'
import { meansOf, waysTo, type Place } from './view'

export interface HandNow {
  /** While somebody holds a room nothing else changes on the page. */
  held: { room: Room; look: Look } | null
  to: Place | null
  /** What brings it there. null: it goes back. */
  steps: readonly Step[] | null
  /** The hotel as it would be then. */
  plan: Look | null
  says: string
  no: Wanted | null
  /** It was let go and is on the way to its place. */
  lands: boolean
}
const REST: HandNow = { held: null, to: null, steps: null, plan: null, says: '', no: null, lands: false }

/** So far a mouse moves before it is no click any more. */
const FAR = 4
/** So long a finger rests before it lifts, and so much it may tremble. */
const LONG = 400
const TREMBLE = 9
/** So close to the edge of the list it begins to scroll. */
const NEAR = 56
const FLIES = 220

/** Lists beside a scale of hours, not one under the other as on a phone. */
export const inLanes = (board: Element) => getComputedStyle(board).getPropertyValue('--lanes').trim() === '1'

export class Hand {
  readonly state = createStore<HandNow>(() => REST)
  private board: HTMLElement | null = null
  private pressed: { x: number; y: number; dx: number; dy: number; room: Room; id: number; finger: boolean } | null = null
  private at = { x: 0, y: 0 }
  private wide = { w: 0, h: 0 }
  private float: HTMLElement | null = null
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
  private set(next: Partial<HandNow>) {
    this.state.setState(next)
  }
  /** Whoever goes on with something else has read it. */
  quiet() {
    if (this.now.no) this.set({ no: null })
  }
  attach(board: HTMLElement): () => void {
    this.board = board
    const down = (e: PointerEvent) => this.down(e)
    board.addEventListener('pointerdown', down)
    return () => {
      board.removeEventListener('pointerdown', down)
      this.board = null
      this.letGo()
      this.state.setState(REST)
    }
  }

  // ---- pressed, and nobody knows yet whether it is a click
  private down(e: PointerEvent) {
    if (this.pressed || this.now.held || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || !this.board || !inLanes(this.board)) return
    const bar = (e.target as Element).closest<HTMLElement>('[data-job]')
    const room = this.store.look.room(bar?.dataset.job)
    this.quiet()
    if (!bar || !room) return
    const box = bar.getBoundingClientRect()
    const finger = e.pointerType !== 'mouse'
    this.pressed = { x: e.clientX, y: e.clientY, dx: e.clientX - box.left, dy: e.clientY - box.top, room, id: e.pointerId, finger }
    this.at = { x: e.clientX, y: e.clientY }
    this.wide = { w: box.width, h: box.height }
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
      // From the moment it is lifted the page does not scroll any more under the finger, and letting go is not a tap.
      for (const kind of ['touchmove', 'touchend'] as const) window.addEventListener(kind, x => this.now.held && x.cancelable && x.preventDefault(), { ...on, passive: false })
      window.addEventListener('contextmenu', x => x.preventDefault(), on)
      this.wait = setTimeout(() => this.lift(), LONG)
    }
    this.off = () => stop.abort()
  }
  private move(e: PointerEvent) {
    const p = this.pressed
    if (!p || e.pointerId !== p.id) return
    this.at = { x: e.clientX, y: e.clientY }
    if (this.now.held) return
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
    if (!p) return
    if (store.state.getState().status === 'away') {
      this.letGo()
      return this.set({ no: { step: { job: 'cleaner', args: { room: p.room.id, staff: null } }, error: AWAY } })
    }
    if (p.finger) navigator.vibrate?.(8)
    this.state.setState({ ...REST, held: { room: p.room, look: store.look } })
    this.theatre.point(p.room.id)
    const follow = () => {
      this.follow()
      this.frame = requestAnimationFrame(follow)
    }
    follow()
  }
  /** What follows the hand is there, or gone. */
  shows = (el: HTMLElement | null) => {
    this.float = el
    if (!el) return
    el.style.width = `${this.wide.w}px`
    el.style.height = `${this.wide.h}px`
    el.toggleAttribute('data-large', this.wide.h > 56)
    if (!this.now.lands) this.follow()
  }
  follows = (el: HTMLElement | null) => {
    this.tag = el
  }
  private follow() {
    const { at, float, tag, pressed: p, board } = this
    const { held } = this.now
    if (!held || !p || !board) return
    if (float) float.style.transform = `translate(${at.x - p.dx}px, ${at.y - p.dy}px)`
    if (tag) {
      // Under the bar, and above a finger, which would lie on it.
      const [w, h] = [tag.offsetWidth, tag.offsetHeight]
      const x = Math.max(8, Math.min(at.x - p.dx, innerWidth - w - 8))
      const under = at.y - p.dy + this.wide.h + 8
      const y = p.finger || under + h > innerHeight - 8 ? at.y - p.dy - h - 8 : under
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    }
    this.scroll()
    const to = this.placeAt(held.room)
    const was = this.now.to
    if (to?.staff === was?.staff && to?.first === was?.first && !to === !was) return
    if (!to) return this.set({ to, steps: null, plan: null, says: '' })
    const ways = waysTo(held.room, to)
    if (!ways.length) return this.set({ to, steps: null, plan: null, says: held.look.cleanerOf(held.room) ? `Move it to the beginning, and it is next for ${held.look.cleanerOf(held.room)!.name}.` : '' })
    let error = ''
    for (const steps of ways) {
      const o = this.store.preview(steps)
      if (!o.ok) {
        error ||= o.error
        continue
      }
      const plan = Look.at(o.state, held.look.now)
      return this.set({ to, steps, plan, says: [meansOf(held.look, plan, held.room), ...o.done.map(d => d.unusual)].filter(Boolean).join(' ') })
    }
    this.set({ to, steps: null, plan: null, says: error })
  }
  /** The list under the pointer, and whether it is held before the first room there that can still wait. */
  private placeAt(room: Room): Place | null {
    const { x, y } = this.at
    const lane = document.elementsFromPoint(x, y).map(el => el.closest<HTMLElement>('[data-lane]')).find(el => el && this.board?.contains(el))
    if (!lane) return null
    const staff = lane.dataset.lane || null
    if (!staff) return { staff, first: false }
    const next = [...lane.querySelectorAll<HTMLElement>('[data-job]')].find(el => el.dataset.job !== room.id && el.dataset.now === undefined)
    if (!next) return { staff, first: room.cleanerId === staff }
    const box = next.getBoundingClientRect()
    const own = lane.querySelector<HTMLElement>(`[data-job="${CSS.escape(room.id)}"]`)
    // Once it is first, it stays first until the hand has gone past the one that made way for it.
    const edge = this.now.to?.first && own ? box.right - box.width / 3 : box.left + box.width / 2
    return { staff, first: x < edge }
  }
  private scroll() {
    let box = this.board?.parentElement ?? null
    while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement
    if (!box) return
    const { top, bottom } = box.getBoundingClientRect()
    const by = this.at.y < top + NEAR ? this.at.y - top - NEAR : this.at.y > bottom - NEAR ? this.at.y - bottom + NEAR : 0
    if (by) box.scrollTop += Math.max(-14, Math.min(14, by / 4))
  }

  // ---- let go
  private drop() {
    const { held } = this.now
    if (!held) return this.letGo()
    this.follow()
    const { steps, to, says } = this.now
    // Letting go over the same link is not a press.
    const stop = (e: Event) => (e.preventDefault(), e.stopPropagation())
    window.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0)
    this.letGo()
    const ways = to ? waysTo(held.room, to) : []
    // Somebody else may have changed the room while it was in the hand.
    if (steps) void this.store.do(steps).then(r => !r.ok && !r.late && this.set({ no: { step: steps[0]!, error: r.error } }))
    const no: Wanted | null = !steps && ways[0]?.[0] && says ? { step: ways[0][0], error: says } : null
    this.fly(no)
  }
  cancel() {
    this.letGo()
    if (this.now.held && !this.now.lands) this.fly(null)
  }
  /** From the hand to its place, wherever that is now. */
  private fly(no: Wanted | null) {
    const { held } = this.now
    const { float, board } = this
    const end = () => this.state.setState(s => (s.held === held ? { ...REST, no: s.no ?? no } : s))
    if (!held || !float || !board || still()) return end()
    this.set({ plan: null, to: null, steps: null, says: '', lands: true })
    requestAnimationFrame(() => {
      const bar = board.querySelector(`[data-job="${CSS.escape(held.room.id)}"]`)
      if (!bar || !float.isConnected) return end()
      const { left, top, width } = bar.getBoundingClientRect()
      const way = float.animate([{ transform: float.style.transform, width: float.style.width }, { transform: `translate(${left}px, ${top}px)`, width: `${width}px` }], { duration: FLIES, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' })
      way.onfinish = way.oncancel = end
    })
  }
}
