// Pointer, touch and trackpad. A plain wheel and a vertical swipe always belong to the page.
import type { BindOptions } from './types'

export interface Hands {
  /** The pointer rests here, in CSS pixels of the canvas. null: it left. */
  over(x: number, y: number): void
  leave(): void
  /** A click or a tap. pressed: the time stamp of the event it began with. */
  pick(x: number, y: number, pressed: number): void
  /** Dragged by this many CSS pixels. up is always 0 for touch. */
  turn(right: number, up: number): void
  /** The hand let go with this speed, CSS pixels per second. */
  release(right: number, up: number): void
  /** The hand took hold. */
  hold(): void
  /** Larger or smaller around a point. */
  zoom(by: number, x: number, y: number): void
  /** Moved with two fingers. */
  pan(right: number, down: number): void
}

/** Elements whose swipes are ours, how many bindings need that, and what was written there before. */
const swipes = new WeakMap<HTMLElement, { uses: number; before: string }>()
/** Sideways swipes belong to the building, vertical ones to the page. The answer gives them back, once nobody needs them any more. */
function claimSwipes(element: HTMLElement): () => void {
  const claim = swipes.get(element) ?? { uses: 0, before: element.style.touchAction }
  claim.uses++
  swipes.set(element, claim)
  element.style.touchAction = 'pan-y'
  return () => {
    if (--claim.uses) return
    swipes.delete(element)
    element.style.touchAction = claim.before
  }
}

export function bindHands(element: HTMLElement, canvas: HTMLCanvasElement, options: BindOptions, hands: Hands): () => void {
  const { hover = true, pick = true, turn = false, zoom = false } = options
  const stop = new AbortController()
  const on = { signal: stop.signal }
  const giveBack = turn || zoom ? claimSwipes(element) : null
  const down = new Map<number, { x: number; y: number }>()
  let first: { id: number; x: number; y: number; dragging: boolean; far: boolean; track: { x: number; y: number; t: number }[] } | null = null
  let over = false

  const place = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const pair = () => {
    const [a, b] = [...down.values()] as [{ x: number; y: number }, { x: number; y: number }]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) }
  }
  const letGo = (id: number) => {
    if (element.hasPointerCapture(id)) element.releasePointerCapture(id)
  }
  /** This hand leads from here on. far: it has already done something, so it is no click any more. */
  const lead = (id: number, x: number, y: number, t: number, far: boolean) => {
    first = { id, x, y, dragging: false, far, track: [{ x, y, t }] }
    if (turn) hands.hold()
  }

  element.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      down.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (down.size === 1) lead(e.pointerId, e.clientX, e.clientY, e.timeStamp, false)
      else if (first) first.far = true
    },
    on,
  )
  element.addEventListener(
    'pointermove',
    e => {
      // The button was let go somewhere else, over a menu or outside of the window, and nobody told us. Then nothing is held any more.
      if (e.pointerType !== 'touch' && !(e.buttons & 1) && down.has(e.pointerId)) up(e, false)
      const was = down.get(e.pointerId)
      if (was && down.size === 2 && zoom) {
        const a = pair()
        was.x = e.clientX
        was.y = e.clientY
        const b = pair()
        const [x, y] = place({ clientX: b.x, clientY: b.y })
        hands.pan(b.x - a.x, b.y - a.y)
        hands.zoom(b.far / a.far, x, y)
        return
      }
      if (was && first && e.pointerId === first.id) {
        const [dx, dy] = [e.clientX - was.x, e.clientY - was.y]
        const touch = e.pointerType === 'touch'
        const away = Math.hypot(e.clientX - first.x, e.clientY - first.y)
        if (away > (touch ? 9 : 4)) first.far = true
        if (first.far && turn && !first.dragging) {
          first.dragging = true
          element.setPointerCapture(e.pointerId)
          if (over) {
            over = false
            hands.leave()
          }
        }
        if (first.dragging) {
          was.x = e.clientX
          was.y = e.clientY
          first.track.push({ x: e.clientX, y: e.clientY, t: e.timeStamp })
          if (first.track.length > 12) first.track.shift()
          hands.turn(dx, touch ? 0 : dy)
        }
        if (first.dragging || touch) return
      }
      if (hover && e.pointerType !== 'touch') {
        over = true
        hands.over(...place(e))
      }
    },
    on,
  )
  const up = (e: PointerEvent, done: boolean) => {
    if (!down.delete(e.pointerId)) return
    letGo(e.pointerId)
    if (first?.id !== e.pointerId) return
    const f = first
    first = null
    const [rest] = down
    if (rest) {
      // After a pinch, the finger that stays goes on turning the building.
      const [id, { x, y }] = rest
      lead(id, x, y, e.timeStamp, true)
    } else if (f.dragging) {
      // The speed of the last tenth of a second.
      const recent = f.track.filter(p => e.timeStamp - p.t < 100)
      const [a, b] = [recent[0], recent[recent.length - 1]]
      const t = a && b ? (b.t - a.t) / 1000 : 0
      if (done && a && b && t > 0.008) hands.release((b.x - a.x) / t, e.pointerType === 'touch' ? 0 : (b.y - a.y) / t)
      else hands.release(0, 0)
    } else {
      if (turn) hands.release(0, 0)
      if (!done || !pick || f.far) return
      // After a tap the browser sends a click to whatever lies here by then. That may be a page that this very tap has opened.
      if (e.pointerType === 'touch') e.target?.addEventListener('touchend', x => x.cancelable && x.preventDefault(), { once: true, passive: false })
      hands.pick(...place(e), f.track[0]!.t)
    }
  }
  element.addEventListener('pointerup', e => up(e, true), on)
  element.addEventListener('pointercancel', e => up(e, false), on)
  element.addEventListener('lostpointercapture', e => up(e, false), on)
  element.addEventListener(
    'pointerleave',
    e => {
      if (e.pointerType === 'touch') return
      if (!first?.dragging) up(e, false)
      if (over) {
        over = false
        hands.leave()
      }
    },
    on,
  )
  if (zoom) {
    element.addEventListener(
      'wheel',
      e => {
        if (!e.ctrlKey && !e.metaKey) return
        e.preventDefault()
        const step = e.deltaMode === 1 ? 16 : 1
        hands.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * step)) * 0.0085), ...place(e))
      },
      { ...on, passive: false },
    )
    // Safari tells about a pinch on the trackpad in its own way.
    let size = 1
    type Pinch = Event & { scale: number; clientX: number; clientY: number }
    element.addEventListener(
      'gesturestart',
      e => {
        e.preventDefault()
        size = 1
      },
      { ...on, passive: false },
    )
    element.addEventListener(
      'gesturechange',
      e => {
        e.preventDefault()
        if (down.size > 1) return
        const g = e as Pinch
        hands.zoom(g.scale / size, ...place(g))
        size = g.scale
      },
      { ...on, passive: false },
    )
  }
  return () => {
    if (stop.signal.aborted) return
    stop.abort()
    for (const id of down.keys()) letGo(id)
    giveBack?.()
    // The element may go while a hand still holds the building.
    if (first && turn) hands.release(0, 0)
    if (over) hands.leave()
  }
}
