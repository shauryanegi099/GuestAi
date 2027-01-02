// Light rests on one thing at a time. It leaves the room the words are about and falls onto them, and when that is solved it moves on.
import type { Id } from '@/core/types'
import { glide, mixBeam, paint, type Beam } from './beam'
import type { Theatre } from './theatre'

interface Lit {
  el: HTMLElement
  room: Id | null
}
const FIRST = 1100
const NEXT = 1000
/** From one thing to quite another one the hotel travels as well. The light goes out, and falls again when most of that way is done. */
const WAITS = 420
const AWAY = 180
/** A surface higher than this is a whole panel, not a line or a card. */
const HIGH = 400

export class Light {
  private canvas: HTMLCanvasElement | null = null
  private paper: CanvasRenderingContext2D | null = null
  private points: ImageData | null = null
  private step = 3
  private lit: Lit[] = []
  private shown: Beam | null = null
  /** What stands on the canvas now, so that nothing is painted twice. */
  private painted = ''
  private from: Beam | null = null
  private since = 0
  private ms = 0
  /** The old light goes out first. */
  private goes = false
  private frame = 0
  private still = false

  constructor(private readonly theatre: Theatre) {}

  start(canvas: HTMLCanvasElement, still: boolean): () => void {
    this.canvas = canvas
    this.paper = canvas.getContext('2d')
    this.still = still
    const size = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      this.step = w > 900 ? 3 : 2
      canvas.width = Math.ceil(w / this.step)
      canvas.height = Math.ceil(h / this.step)
      this.points = this.paper?.createImageData(canvas.width, canvas.height) ?? null
      this.painted = ''
      this.move(0)
    }
    // What the light lies on may be scrolled, on its own or with the page.
    const scrolled = () => this.ask()
    document.addEventListener('scroll', scrolled, { capture: true, passive: true })
    const sizes = new ResizeObserver(size)
    sizes.observe(canvas)
    size()
    const offs = [
      this.theatre.onMove(() => this.ask()),
      // It falls when the hotel has arrived.
      this.theatre.state.subscribe((now, was) => now.ready && !now.opening && (!was.ready || was.opening) && this.move(FIRST, true)),
    ]
    return () => {
      sizes.disconnect()
      document.removeEventListener('scroll', scrolled, { capture: true })
      offs.forEach(f => f())
      cancelAnimationFrame(this.frame)
      this.frame = 0
      this.canvas = this.paper = this.points = this.shown = null
    }
  }

  /** Light falls from this room onto this element. The one that asked last has it. */
  put(el: HTMLElement, room: Id | null): { from(room: Id | null): void; take(): void } {
    const one: Lit = { el, room }
    this.lit.push(one)
    this.other()
    return {
      from: next => {
        if (next === one.room) return
        one.room = next
        this.move(this.shown ? NEXT : FIRST)
      },
      take: () => {
        this.lit = this.lit.filter(x => x !== one)
        this.other()
      },
    }
  }
  /** Something on the page has another size or place now. While the light is still on its way, it looks for itself. */
  measure = () => {
    if (this.goes || performance.now() < this.since + this.ms) this.ask()
    else this.move(0)
  }
  /** It rests on something else from now on. */
  private other() {
    if (!this.shown) return this.move(FIRST, true)
    this.move(AWAY)
    this.goes = !this.still
  }

  private move(ms: number, fresh = false) {
    this.from = fresh ? null : this.shown
    this.since = performance.now()
    this.ms = this.still ? 0 : ms
    this.goes = false
    this.ask()
  }
  private ask() {
    if (!this.frame && this.canvas) this.frame = requestAnimationFrame(this.draw)
  }

  /** Where the light should be now. */
  private goal(): Beam | null {
    const one = this.lit[this.lit.length - 1]
    if (!one?.room || !this.canvas || this.theatre.state.getState().opening) return null
    const at = this.theatre.where(one.room)
    if (!at) return null
    const c = this.canvas.getBoundingClientRect()
    const pool = (one.el.querySelector('[data-pool]') ?? one.el).getBoundingClientRect()
    const [left, top, right, bottom] = [pool.left - c.left, pool.top - c.top, pool.right - c.left, pool.bottom - c.top]
    // Beside the words the room throws its light to the right, above them it lets it fall down.
    if (left > at.x + at.half / 2 && top < at.y) {
      // The lower side of the room stays the lower side of the light, so that it turns like a lamp when it was falling down before.
      const x = left + 110
      return { px: at.x + at.half, py: at.y - at.half * 0.3, qx: at.x + at.half, qy: at.y + at.half * 1.2, ax: x, ay: -190, bx: x, by: c.height + 230, lands: 0.82, cut: 1e5, k: 1, reach: 1 }
    }
    // The window is below the middle of its roof.
    const y = at.y + at.half * 0.9
    if (bottom <= y + 20) return null
    const lamp = { px: at.x - at.half * 0.9, py: y, qx: at.x + at.half * 0.9, qy: y }
    if (bottom - top > HIGH) {
      // The upper edge of a high surface is enough, all of it is lit. There the light is not wider than the surface, unless that goes on to the edge of the window.
      const end = top + 70
      const wide = at.half * 3.6
      const ax = Math.max(at.x - wide, left > 8 ? left + 40 : -80)
      const bx = Math.min(at.x + wide, right < c.width - 8 ? right - 40 : c.width + 80)
      return end <= y + 20 ? null : { ...lamp, ax, ay: end, bx, by: end, lands: Math.max(0.05, (top - y) / (end - y)), cut: end, k: 1, reach: 1 }
    }
    // On a wide surface the light falls on the part that matters.
    const aim = one.el.querySelector('[data-aim]')?.getBoundingClientRect()
    const [first, last] = [left > 8 ? left + 30 : left - 70, right < c.width - 8 ? right - 30 : right + 100]
    const start = aim ? Math.max(first, Math.min(aim.left - c.left - 140, at.x - at.half * 3)) : first
    return { ...lamp, ax: start, ay: bottom, bx: last, by: bottom, lands: Math.max(0.05, (top - y) / (bottom - y)), cut: bottom, k: 1, reach: 1 }
  }

  private draw = (now: number) => {
    this.frame = 0
    const { canvas, paper, points } = this
    if (!canvas || !paper || !points) return
    if (this.goes && now >= this.since + this.ms) {
      this.move(FIRST, true)
      this.since += WAITS
    }
    const goal = this.goes ? null : this.goal()
    const t = this.ms ? Math.min(1, Math.max(0, (now - this.since) / this.ms)) : 1
    const p = glide(t)
    // It goes with the page it lay on, and that fades at once.
    const gone = t * (2 - t)
    if (goal) this.shown = !this.from ? { ...goal, reach: p } : t < 1 ? mixBeam(this.from, goal, p) : goal
    else this.shown = this.from && t < 1 ? { ...this.from, k: this.from.k * (1 - gone) } : null
    const what = JSON.stringify(this.shown)
    if (what !== this.painted) {
      if (this.shown) paint(points.data, canvas.width, canvas.height, this.step, this.shown)
      else points.data.fill(0)
      paper.putImageData(points, 0, 0)
      this.painted = what
    }
    if (t < 1) this.ask()
    else this.from = this.shown
  }
}
