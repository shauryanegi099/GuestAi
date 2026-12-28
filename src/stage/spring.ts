// Everything that moves is a spring without bounce. It can be sent somewhere else at any moment and keeps its speed, so nothing ever jumps.

/** A few numbers that move together. */
export class Springs {
  readonly at: Float64Array
  readonly speed: Float64Array
  readonly to: Float64Array

  constructor(from: ArrayLike<number>) {
    this.at = Float64Array.from(from)
    this.to = Float64Array.from(from)
    this.speed = new Float64Array(from.length)
  }

  /** Moves on by dt seconds. pace is how quickly it gets there: about 6 / pace seconds. near: what counts as arrived, one number or one for each. Returns false once it has arrived. */
  step(dt: number, pace: number, near: number | ArrayLike<number> = 1e-4): boolean {
    const { at, speed, to } = this
    const fade = Math.exp(-pace * dt)
    let moving = false
    for (let i = 0; i < at.length; i++) {
      const off = at[i]! - to[i]!
      const v = speed[i]!
      if (off === 0 && v === 0) continue
      const push = v + pace * off
      at[i] = to[i]! + (off + push * dt) * fade
      speed[i] = (v - pace * push * dt) * fade
      const close = typeof near === 'number' ? near : near[i]!
      if (Math.abs(at[i]! - to[i]!) < close && Math.abs(speed[i]!) < close * pace) {
        at[i] = to[i]!
        speed[i] = 0
      } else moving = true
    }
    return moving
  }

  jump() {
    this.at.set(this.to)
    this.speed.fill(0)
  }
}

/** One number. */
export class Spring {
  at: number
  to: number
  speed = 0
  constructor(from = 0) {
    this.at = this.to = from
  }
  step(dt: number, pace: number, near = 1e-4): boolean {
    const off = this.at - this.to
    if (off === 0 && this.speed === 0) return false
    const fade = Math.exp(-pace * dt)
    const push = this.speed + pace * off
    this.at = this.to + (off + push * dt) * fade
    this.speed = (this.speed - pace * push * dt) * fade
    if (Math.abs(this.at - this.to) < near && Math.abs(this.speed) < near * pace) {
      this.jump()
      return false
    }
    return true
  }
  jump(to = this.to) {
    this.at = this.to = to
    this.speed = 0
  }
}

export const clamp = (x: number, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x)
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** 0 before a, 1 after b, smooth in between. */
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Softer than ease: starts and ends without a kick. */
export const glide = (t: number) => {
  const x = clamp(t)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
/** The same angle, written so that it is less than half a turn away from `near`. */
export const turnTo = (angle: number, near: number) => angle + Math.round((near - angle) / (2 * Math.PI)) * 2 * Math.PI
