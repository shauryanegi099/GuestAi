// The fall of light: where it is, and where it must not be.
import { describe, expect, it } from 'vitest'
import { glide, mixBeam, paint, strength, type Beam } from '@/hotel/theatre/beam'

const [W, H, STEP] = [480, 300, 3]
const points = new Uint8ClampedArray(W * H * 4)
const at = (x: number, y: number) => points[(Math.floor(y / STEP) * W + Math.floor(x / STEP)) * 4 + 3]!
/** Out of a room high at the left, into a panel that begins at 800. */
const right: Beam = { px: 520, py: 180, qx: 520, qy: 300, ax: 910, ay: -190, bx: 910, by: 1130, lands: 0.82, cut: 1e5, k: 1, reach: 1 }
/** Out of a room, down onto a band between 520 and 700. */
const down: Beam = { px: 760, py: 350, qx: 810, qy: 350, ax: 720, ay: 700, bx: 1340, by: 700, lands: 0.5, cut: 700, k: 1, reach: 1 }

describe('the light', () => {
  it('ends on the edge of what it lights, not at a slant before it', () => {
    paint(points, W, H, STEP, right)
    // Everywhere between its two sides it goes as far as the panel, right below the lamp as well as above it.
    for (let y = 10; y < 890; y += 10) {
      const t = (890 - 520) / (910 - 520)
      const [top, bottom] = [180 + (-190 - 180) * t, 300 + (1130 - 300) * t]
      if (y < top + 40 || y > bottom - 40) continue
      expect(at(890, y), `y ${y}`).toBeGreaterThan(200)
    }
    // Along its way it never becomes darker by a jump.
    for (const y of [240, 400, 600]) {
      let was = at(530, y)
      for (let x = 533; x < 900; x += 3) {
        expect(Math.abs(at(x, y) - was), `at ${x}, ${y}`).toBeLessThan(60)
        was = at(x, y)
      }
    }
  })
  it('touches nothing behind the lamp, and nothing below what it falls on', () => {
    paint(points, W, H, STEP, right)
    for (let y = 1; y < 900; y += 20) expect(at(515, y)).toBe(0)
    paint(points, W, H, STEP, down)
    for (let x = 1; x < 1440; x += 20) {
      expect(at(x, 340)).toBe(0)
      expect(at(x, 704)).toBe(0)
    }
    expect(at(900, 690)).toBeGreaterThan(200)
  })
  it('has nothing to paint without strength, before it falls, and without a way to go', () => {
    for (const b of [{ ...down, k: 0 }, { ...down, reach: 0 }, { ...down, ax: 760, ay: 350, bx: 810, by: 350 }]) {
      points.fill(9)
      paint(points, W, H, STEP, b)
      expect(points.some(v => v !== 0)).toBe(false)
    }
  })
  it('goes over from one place to another without a gap', () => {
    for (let i = 0; i <= 10; i++) {
      const b = mixBeam(down, right, glide(i / 10))
      paint(points, W, H, STEP, b)
      let lit = 0
      for (let j = 3; j < points.length; j += 4) if (points[j]! > 100) lit++
      expect(lit, `after ${i} tenths`).toBeGreaterThan(1500)
    }
    expect(mixBeam(down, right, 0)).toEqual(down)
    expect(mixBeam(down, right, 1)).toEqual(right)
  })
  it('is never brighter than full, and glides from 0 to 1', () => {
    for (let t = -0.2; t <= 1.2; t += 0.01) {
      expect(strength(Math.max(0, Math.min(1, t)))).toBeLessThanOrEqual(1)
      expect(glide(t)).toBeGreaterThanOrEqual(0)
      expect(glide(t)).toBeLessThanOrEqual(1)
    }
  })
})
