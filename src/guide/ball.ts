// The one golden ball. It lives in the root of the website and stays while the pages below it change. A page only says where it should be, just as with the hotel (see hotel/theatre), and it glides there.
import { createStore } from 'zustand/vanilla'
import type { gsap as Gsap } from 'gsap'
import { still } from '@/ui/still'
import { BALL, Orb, RAISED, type Mood } from './orb'

/** Its middle and how wide it is, in pixels of the window. */
export interface Place {
  x: number
  y: number
  d: number
}
interface Parts {
  /** The white that opens from it, and closes into it. */
  veil: HTMLElement
  ball: HTMLElement
  canvas: HTMLCanvasElement
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const middle = (el: HTMLElement): Place | null => {
  const r = el.getBoundingClientRect()
  return r.width < 4 || r.height < 4 ? null : { x: r.x + r.width / 2, y: r.y + r.height / 2, d: Math.min(r.width, r.height) }
}
/** How much of the open white is its soft edge. */
const SOFT = 0.42
/** The page that comes next has this long to say where it should be. */
const PATIENCE = 12_000

export class Ball {
  /** there: it can be seen. plain: this computer cannot draw it, so a simple golden ball stands for it. */
  readonly state = createStore(() => ({ there: false, plain: false, covers: false }))
  private parts: Parts | null = null
  private orb: Orb | null = null
  private gsap: typeof Gsap | null = null
  private homes: HTMLElement[] = []
  private at: Place = { x: 0, y: 0, d: 0 }
  private from: Place | null = null
  /** On the way: 0 it has just left, 1 it has arrived. */
  private way = { k: 1 }
  /** How far the white is open: 0 not at all, 1 over everything. */
  private white = { k: 0 }
  /** For how wide a ball its canvas is drawn. */
  private wide = 0
  private sizes: ResizeObserver | null = null
  private goes: ReturnType<typeof setTimeout> | undefined
  private mood: Mood = 'calm'

  start(parts: Parts): () => void {
    this.parts = parts
    this.sizes = new ResizeObserver(() => this.follow())
    this.homes.forEach(h => this.sizes!.observe(h))
    const follow = () => this.follow()
    addEventListener('scroll', follow, { capture: true, passive: true })
    addEventListener('resize', follow)
    if (this.homes.length) this.come()
    return () => {
      removeEventListener('scroll', follow, { capture: true })
      removeEventListener('resize', follow)
      this.sizes?.disconnect()
      this.sizes = null
      this.orb?.end()
      this.orb = null
      this.parts = null
      this.wide = 0
      clearTimeout(this.goes)
      this.state.setState({ there: false, covers: false })
    }
  }
  /** GSAP moves it. It is fetched with the first sight of a page that needs it. */
  async load() {
    this.gsap ??= (await import('gsap')).gsap
    return this.gsap
  }

  // ---- what it is doing
  is(mood: Mood) {
    this.mood = mood
    this.orb?.is(mood)
  }
  loud(x: number) {
    this.orb?.loud(x)
  }
  word() {
    this.orb?.word()
  }

  // ---- where it is
  /** It comes out of this place, for example a lit window, and is nowhere else. */
  appear(place: Place) {
    this.kill()
    this.way.k = 1
    this.at = place
    this.show()
    this.lay()
  }
  /** This is its place now, for as long as the element is on the page. */
  put(el: HTMLElement, seconds = 1.15): () => void {
    clearTimeout(this.goes)
    this.homes.push(el)
    this.sizes?.observe(el)
    this.come(seconds)
    return () => {
      this.homes = this.homes.filter(h => h !== el)
      this.sizes?.unobserve(el)
      if (this.homes.length) return this.come()
      // Between two pages it waits for the next one. If none wants it, it goes.
      clearTimeout(this.goes)
      this.goes = setTimeout(() => !this.homes.length && this.leave(), this.state.getState().covers ? PATIENCE : 120)
    }
  }
  private get home() {
    return this.homes.at(-1)
  }
  private come(seconds = 1.15) {
    const to = this.home && middle(this.home)
    if (!this.parts || !to) return
    if (!this.state.getState().there) {
      this.at = to
      this.way.k = 1
      this.show()
      return this.lay()
    }
    const { at, gsap } = this
    if (Math.hypot(at.x - to.x, at.y - to.y) < 1 && Math.abs(at.d - to.d) < 1) return this.follow()
    this.from = { ...at }
    this.draw(Math.max(at.d, to.d))
    if (!gsap || still()) {
      this.way.k = 1
      return this.follow()
    }
    this.way.k = 0
    gsap.killTweensOf(this.way)
    gsap.to(this.way, { k: 1, duration: seconds, ease: 'power3.inOut', onUpdate: () => this.follow(), onComplete: () => this.follow() })
  }
  /** Where its place is now, which can have moved, and how far it is on the way there. */
  follow() {
    const to = this.home && middle(this.home)
    if (!to || !this.parts) return
    const { k } = this.way
    const from = this.from
    if (k >= 1 || !from) {
      this.at = to
      this.from = null
      this.draw(to.d)
    } else {
      // A thrown ball does not fly in a straight line.
      const high = Math.sin(k * Math.PI) * Math.min(60, Math.hypot(to.x - from.x, to.y - from.y) * 0.09)
      // Its size changes evenly for the eye: from 10 to 20 is as much as from 100 to 200.
      this.at = { x: mix(from.x, to.x, k), y: mix(from.y, to.y, k) - high, d: Math.exp(mix(Math.log(Math.max(4, from.d)), Math.log(to.d), k)) }
    }
    this.lay()
  }
  /** Draws it as large as it is needed. Between two sizes the canvas is only stretched. */
  private draw(d: number) {
    const { parts, orb } = this
    if (!parts || Math.abs(this.wide - d) < 1) return
    this.wide = d
    const whole = d / BALL
    parts.ball.style.width = parts.ball.style.height = `${whole}px`
    parts.ball.style.margin = `${-whole / 2}px 0 0 ${-whole / 2}px`
    orb?.size(whole)
  }
  private lay() {
    const { parts, at } = this
    if (!parts) return
    if (!this.wide) this.draw(Math.max(at.d, 24))
    const scale = at.d / this.wide
    parts.ball.style.transform = `translate3d(${at.x}px, ${at.y + (RAISED * at.d) / 2}px, 0) scale(${scale})`
    this.open()
  }
  private open() {
    const { parts, at } = this
    if (!parts) return
    const { k } = this.white
    const far = Math.hypot(Math.max(at.x, innerWidth - at.x), Math.max(at.y, innerHeight - at.y))
    const { style } = parts.veil
    style.visibility = k > 0 ? 'visible' : 'hidden'
    if (k >= 1) return void (style.background = 'var(--sheet)')
    // Light has no edge. So the white ends softly, and the wider it is, the softer.
    const wide = (far + 4) * k * (1 + SOFT)
    style.background = k ? `radial-gradient(circle at ${at.x}px ${at.y}px, var(--sheet) ${wide * (1 - SOFT)}px, rgb(255 253 252 / 0.72) ${wide * (1 - SOFT * 0.6)}px, rgb(255 253 252 / 0.24) ${wide * (1 - SOFT * 0.25)}px, rgb(255 253 252 / 0) ${wide}px)` : 'none'
  }

  private show() {
    const { parts } = this
    if (!parts) return
    if (!this.orb && !this.state.getState().plain) {
      try {
        this.orb = new Orb(parts.canvas, still(), plain => this.state.setState({ plain }))
        this.orb.is(this.mood)
        if (this.wide) this.orb.size(this.wide / BALL)
      } catch {
        this.state.setState({ plain: true })
      }
    }
    this.orb?.sleep(false)
    this.state.setState({ there: true })
  }
  /** It shrinks into this, for example into the sign of Guest AI in the box, and is gone. */
  into(el: Element | null) {
    const to = el?.getBoundingClientRect()
    const { gsap } = this
    this.homes = []
    clearTimeout(this.goes)
    if (!gsap || still() || !to?.width || !this.state.getState().there) return this.leave()
    this.kill()
    const from = { ...this.at }
    const [x, y] = [to.x + to.width / 2, to.y + to.height / 2]
    this.way.k = 0
    gsap.to(this.way, {
      k: 1,
      duration: 0.75,
      ease: 'power2.inOut',
      onUpdate: () => {
        const { k } = this.way
        this.at = { x: mix(from.x, x, k), y: mix(from.y, y, k) - Math.sin(k * Math.PI) * 46, d: Math.exp(mix(Math.log(from.d), Math.log(to.height * 0.7), k)) }
        this.lay()
      },
      onComplete: () => !this.homes.length && this.leave(),
    })
  }
  /** Waits until a page has a place for it, but not longer than this. */
  async wanted(most: number): Promise<void> {
    const from = performance.now()
    while (!this.homes.length && performance.now() - from < most) await new Promise(done => setTimeout(done, 30))
  }
  private leave() {
    this.white.k = 0
    this.open()
    this.state.setState({ there: false, covers: false })
    // It fades out by itself, see the style sheet, and only then it may stop.
    setTimeout(() => !this.state.getState().there && this.orb?.sleep(true), 400)
  }
  private kill() {
    this.gsap?.killTweensOf(this.way)
    this.gsap?.killTweensOf(this.white)
  }

  // ---- the white
  /** Light opens from it until the whole page is white. Below it another page can come. */
  async cover(seconds = 1.05): Promise<void> {
    this.state.setState({ covers: true })
    await this.open_(1, seconds, 'power2.inOut')
  }
  /** The white is not needed any more: the page below is just as white. */
  bare() {
    this.gsap?.killTweensOf(this.white)
    this.white.k = 0
    this.open()
    this.state.setState({ covers: false })
  }
  /** The light goes back into it, and around it the page that has come can be seen. */
  async uncover(seconds = 1.25): Promise<void> {
    if (!this.state.getState().covers) return
    await this.open_(0, seconds, 'power2.inOut')
    if (this.white.k > 0) return
    this.state.setState({ covers: false })
    if (!this.homes.length) this.leave()
  }
  private open_(k: number, duration: number, ease: string): Promise<void> {
    const { gsap, white } = this
    if (!gsap || still()) {
      white.k = k
      this.open()
      return Promise.resolve()
    }
    gsap.killTweensOf(white)
    return new Promise(done => void gsap.to(white, { k, duration, ease, onUpdate: () => this.open(), onComplete: done, onInterrupt: done }))
  }
}
export const ball = new Ball()
