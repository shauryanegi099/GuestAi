// The end of a closed room can be pulled with the mouse: then the room opens again earlier or later. Whoever has no mouse changes the day in the room itself.
import { step, type Step } from '@/core/jobs'
import type { Day } from '@/core/days'
import type { Id } from '@/core/types'
import { AWAY } from '../../app'
import type { HotelStore } from '../../store'
import { REST, type Hand } from './carry'
import type { Sight } from './sight'

/** The end of this bar is in the hand, and the room would open on this day. */
export interface Pull {
  bar: string
  room: Id
  to: Day
  ok: boolean
  says: string
}
/** So far a mouse moves before it is no click any more. */
const FAR = 4
/** So near to the edge the page moves along. */
const EDGE = 60

export class End {
  private pulled = false
  private off: (() => void) | null = null
  constructor(private readonly store: HotelStore, private readonly sight: Sight, private readonly hand: Hand) {}

  /** It hears everything before the hand that lifts guests, and before the empty nights. */
  attach(board: HTMLElement): () => void {
    const down = (e: PointerEvent) => {
      this.pulled = false
      const grip = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-end]') : null
      if (!grip || e.pointerType !== 'mouse' || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || this.hand.now.held) return
      e.stopPropagation()
      this.take(grip.dataset.end!, e.clientX)
    }
    // What follows it is no click.
    const click = (e: MouseEvent) => {
      if (!this.pulled) return
      this.pulled = false
      e.stopPropagation()
      e.preventDefault()
    }
    board.addEventListener('pointerdown', down, true)
    board.addEventListener('click', click, true)
    return () => {
      board.removeEventListener('pointerdown', down, true)
      board.removeEventListener('click', click, true)
      this.end()
    }
  }

  private take(room: Id, x: number) {
    const { store, sight, hand } = this
    const s = store.look.closure(room)
    if (!s) return
    this.off?.()
    /** So far from the end of the bar it was taken. */
    const beside = x - sight.xOf(s.to + 0.5)
    let [at, frame] = [x, 0]
    const show = () => {
      const { closure, look } = { closure: store.look.closure(room), look: store.look }
      // Somebody else has opened it in the meantime.
      if (closure?.id !== s.id) return this.end()
      if (store.state.getState().status === 'away') return hand.state.setState({ ...REST, pull: { bar: s.id, room, to: closure.to, ok: false, says: AWAY } })
      const to = Math.min(sight.end - 1, Math.max(Math.max(s.from, look.today) + 1, Math.round(sight.dayAt(at - beside) - 0.5)))
      if (hand.now.pull?.to === to) return
      const o = to === closure.to ? null : store.preview([wish(room, to)])
      hand.state.setState({ ...REST, pull: { bar: s.id, room, to, ok: !o || o.ok, says: !o ? `${look.room(room)!.number} opens on ${look.day(to)}.` : o.ok ? `${o.done[0]!.now}.` : o.error } })
    }
    const tick = () => {
      const { left, right } = sight.frame
      sight.nudge(at > right - EDGE ? 9 : at < left + EDGE ? -9 : 0, 0)
      show()
      frame = requestAnimationFrame(tick)
    }
    const move = (e: PointerEvent) => {
      if (!(e.buttons & 1)) return this.end()
      at = e.clientX
      if (this.pulled || Math.abs(at - x) < FAR) return
      this.pulled = true
      tick()
    }
    const up = () => {
      const { pull } = hand.now
      this.off?.()
      const closure = store.look.closure(room)
      if (!pull || closure?.id !== s.id || pull.to === closure.to) return this.end()
      const step = wish(room, pull.to)
      const o = store.preview([step])
      if (store.state.getState().status === 'away') return hand.state.setState({ ...REST, says: AWAY })
      if (!o.ok) return hand.state.setState({ ...REST, no: { step, error: o.error } })
      // The bar has the new end at once, so it does not go back and forth.
      void store.do([step]).then(r => !r.ok && !r.late && hand.refuse({ step, error: r.error }))
      this.end()
    }
    const key = (e: KeyboardEvent) => {
      if (!this.pulled) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') this.end()
    }
    const no = () => this.end()
    const opts = { capture: true }
    window.addEventListener('pointermove', move, opts)
    window.addEventListener('pointerup', up, opts)
    window.addEventListener('pointercancel', no, opts)
    window.addEventListener('keydown', key, opts)
    window.addEventListener('blur', no)
    this.off = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move, opts)
      window.removeEventListener('pointerup', up, opts)
      window.removeEventListener('pointercancel', no, opts)
      window.removeEventListener('keydown', key, opts)
      window.removeEventListener('blur', no)
      this.off = null
    }
  }
  private end() {
    this.off?.()
    if (this.hand.now.pull) this.hand.state.setState({ pull: null })
  }
}
const wish = (room: Id, to: Day): Step => step('openOn', { room, to })
