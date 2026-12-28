// What is under the pointer. Worked out exactly from the same numbers the picture is drawn from.
import type { V3 } from './camera'
import type { LiveRoom } from './rooms'

/** Distance to a box, or Infinity. */
export function hitBox(o: V3, d: V3, low: V3, high: V3): number {
  let [t0, t1] = [0, Infinity]
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]!) < 1e-12) {
      if (o[i]! < low[i]! || o[i]! > high[i]!) return Infinity
      continue
    }
    const a = (low[i]! - o[i]!) / d[i]!
    const b = (high[i]! - o[i]!) / d[i]!
    t0 = Math.max(t0, Math.min(a, b))
    t1 = Math.min(t1, Math.max(a, b))
    if (t0 > t1) return Infinity
  }
  return t0
}

/** Tiles and what carries them, metres. */
export const THICK = 0.2

/** Distance to a solid roof: x0 z0 x1 z1, height of the eaves, height of the ridge above them, and how much shorter its two ends are at the eaves. */
export function hitRoof(o: V3, d: V3, ridge: 'x' | 'z', b: ArrayLike<number>): number {
  const [x0, z0, x1, z1, y, rise] = [b[0]!, b[1]!, b[2]!, b[3]!, b[4]!, b[5]!]
  const top = y + rise + THICK
  const half = (ridge === 'x' ? z1 - z0 : x1 - x0) / 2
  const mid = ridge === 'x' ? (z0 + z1) / 2 : (x0 + x1) / 2
  // Inside is where every one of these is at most zero: nx ny nz and a shift.
  const s = rise / half
  const [v0, v1] = [b[6]! / half, b[7]! / half]
  const sides: [number, number, number, number][] = [
    [0, -1, 0, y],
    // Both ends, straight or cut along a valley, then the eaves.
    ...(ridge === 'x' ? ([[1, 0, v1, -x1 - v1 * mid], [1, 0, -v1, -x1 + v1 * mid], [-1, 0, v0, x0 - v0 * mid], [-1, 0, -v0, x0 + v0 * mid], [0, 0, 1, -z1], [0, 0, -1, z0]] as [number, number, number, number][]) : ([[v1, 0, 1, -z1 - v1 * mid], [-v1, 0, 1, -z1 + v1 * mid], [v0, 0, -1, z0 - v0 * mid], [-v0, 0, -1, z0 + v0 * mid], [1, 0, 0, -x1], [-1, 0, 0, x0]] as [number, number, number, number][])),
    ridge === 'x' ? [0, 1, s, -top - s * mid] : [s, 1, 0, -top - s * mid],
    ridge === 'x' ? [0, 1, -s, -top + s * mid] : [-s, 1, 0, -top + s * mid],
  ]
  let [t0, t1] = [0, Infinity]
  for (const [nx, ny, nz, c] of sides) {
    const at = nx * o[0] + ny * o[1] + nz * o[2] + c
    const by = nx * d[0] + ny * d[1] + nz * d[2]
    if (Math.abs(by) < 1e-12) {
      if (at > 0) return Infinity
      continue
    }
    const t = -at / by
    if (by < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return Infinity
  }
  return t0
}

/** Distance to what is in a room, and to its glass. */
export function hitRoom(o: V3, d: V3, r: LiveRoom): { solid: number; glass: number } {
  const n = r.now
  if (n.fade < 0.3 || n.high < 0.3) return { solid: Infinity, glass: Infinity }
  const [c, s] = [Math.cos(n.turn), Math.sin(n.turn)]
  const turn = (x: number, z: number): [number, number] => [c * x - s * z, s * x + c * z]
  const [ox, oz] = turn(o[0] - n.x, o[2] - n.z)
  const [dx, dz] = turn(d[0], d[2])
  const from: V3 = [ox, o[1] - n.y, oz]
  const to: V3 = [dx, d[1], dz]
  const [w, p] = [n.wide / 2, n.deep / 2]
  return {
    solid: r.fill.at > 0.03 ? hitBox(from, to, [-w + 0.07, 0, -p + 0.07], [w - 0.07, n.top, p - 0.07]) : Infinity,
    glass: hitBox(from, to, [-w, 0, -p], [w, n.high, p]),
  }
}
