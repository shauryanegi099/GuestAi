// The fall of light, worked out point by point: narrow and crisp at the room, wide and soft where it lands. It is painted small and shown large, which costs nothing and has no steps.

/** All in pixels of the page. p and q are the two sides of the lamp, a and b the ends of these two edges of the light. It begins on the line between p and q and ends on the one between a and b. */
export interface Beam {
  px: number
  py: number
  qx: number
  qy: number
  ax: number
  ay: number
  bx: number
  by: number
  /** How far along the way the lit surface begins, 0 to 1. */
  lands: number
  /** Nothing is painted below this. */
  cut: number
  /** How strong, 0 to 1. */
  k: number
  /** How far it has fallen, 0 to 1. */
  reach: number
}
const KEYS = ['px', 'py', 'qx', 'qy', 'ax', 'ay', 'bx', 'by', 'lands', 'cut', 'k', 'reach'] as const
export function mixBeam(a: Beam, b: Beam, t: number): Beam {
  const out = { ...b }
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t
  return out
}
export const glide = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const soft = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
/** Bright at the lamp, a little less on the way, full where it lands. */
export const strength = (u: number) => (u < 0.14 ? 0.6 * soft(u / 0.14) : u < 0.5 ? 0.6 - 0.1 * soft((u - 0.14) / 0.36) : u < 0.97 ? 0.5 + 0.5 * soft(((u - 0.5) / 0.47) ** 1.6) : 1)

/** Width of the edge at the lamp, and how much wider it is where it lands, in pixels. */
const EDGE = 3
const BLUR = 20
/** The colour of light, and of the surface it lands on (--light). */
const WHITE = [255, 255, 255] as const
const LANDED = [255, 255, 255] as const

/** Paints into width x height points, each `step` pixels of the page wide. */
export function paint(into: Uint8ClampedArray, width: number, height: number, step: number, b: Beam) {
  into.fill(0)
  const [mx, my] = [(b.px + b.qx) / 2, (b.py + b.qy) / 2]
  const [ex, ey] = [(b.ax + b.bx) / 2 - mx, (b.ay + b.by) / 2 - my]
  if (b.k <= 0.002 || b.reach <= 0 || Math.hypot(ex, ey) < 1) return
  // Distance to each of the four sides, more than zero inside the light.
  const edge = (x0: number, y0: number, x1: number, y1: number, inX: number, inY: number) => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1
    let [nx, ny] = [-(y1 - y0) / l, (x1 - x0) / l]
    if ((inX - x0) * nx + (inY - y0) * ny < 0) [nx, ny] = [-nx, -ny]
    return { nx, ny, c: -(x0 * nx + y0 * ny) }
  }
  const e1 = edge(b.px, b.py, b.ax, b.ay, mx + ex / 2, my + ey / 2)
  const e2 = edge(b.qx, b.qy, b.bx, b.by, mx + ex / 2, my + ey / 2)
  const near = edge(b.px, b.py, b.qx, b.qy, mx + ex, my + ey)
  const far = edge(b.ax, b.ay, b.bx, b.by, mx, my)
  const bottom = Math.min(height, Math.ceil(b.cut / step))
  for (let j = 0; j < bottom; j++) {
    const y = (j + 0.5) * step
    let i4 = j * width * 4
    for (let i = 0; i < width; i++, i4 += 4) {
      const x = (i + 0.5) * step
      // How far along the way: 0 at the lamp, 1 where it ends, whatever way these two lines lie.
      const gone = x * near.nx + y * near.ny + near.c
      if (gone <= 0) continue
      const t = gone / (gone + x * far.nx + y * far.ny + far.c)
      if (!(t > 0 && t <= 1.05)) continue
      const blur = EDGE + BLUR * t
      const d1 = x * e1.nx + y * e1.ny + e1.c
      if (d1 <= -blur) continue
      const d2 = x * e2.nx + y * e2.ny + e2.c
      if (d2 <= -blur) continue
      const sides = soft((d1 + blur) / (2 * blur)) * soft((d2 + blur) / (2 * blur))
      const u = Math.min(1, t / b.lands)
      const fallen = soft((b.reach * 1.24 - t) / 0.24)
      if (fallen <= 0) continue
      const middle = Math.min(d1, d2) / (Math.max(d1 + d2, 1) / 2)
      const o = strength(u)
      const strong = (o + (1 - o) * 0.22 * soft(middle * 1.6)) * sides * fallen * b.k
      const w = soft(u)
      into[i4] = WHITE[0] + (LANDED[0] - WHITE[0]) * w
      into[i4 + 1] = WHITE[1] + (LANDED[1] - WHITE[1]) * w
      into[i4 + 2] = WHITE[2] + (LANDED[2] - WHITE[2]) * w
      into[i4 + 3] = 255 * strong
    }
  }
}
