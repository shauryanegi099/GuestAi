// The way of the camera while the rooms go from the building to the board or back. It is worked out before it begins: at 33 places on the way, where everything stands then and from where all of it
// is seen. So nothing ever leaves the picture, and the camera does one thing after the other: it steps back, it follows the rooms, it turns and looks down on the board.
import { axesOf, frame, type Pad } from './camera'
import { clamp, ease, mix, turnTo } from './spring'

const STOPS = 32
/** As long as most rooms are not there yet, the camera does not look down more steeply than this. */
const FLAT = 0.84
/** Numbers of a pose: x y z, turn, tilt, distance (as a logarithm), field of view, lift, open. */
const SIZE = 9

/** How far the floors are apart, and how open the building is, when the rooms have come so far. */
export const liftAt = (from: number, to: number, at: number) => mix(from, to, ease(0, 0.5, at))

export class Rail {
  private readonly stops: number[][]

  /**
   * from: the picture of the building. to: the picture of the board. Both as numbers.
   * things: points of everything that is seen when the rooms have come so far, x y z x y z.
   * aspect, pad: the shape of the picture, and what stays free at its edges.
   */
  constructor(from: readonly number[], to: readonly number[], things: (at: number, lift: number) => ArrayLike<number>, aspect: number, pad: Pad) {
    const start = from.slice(0, SIZE)
    const end = to.slice(0, SIZE)
    end[3] = turnTo(end[3]!, start[3]!)
    // A large turn waits until most rooms have left, so that one sees where they go.
    const large = clamp((Math.abs(end[3]! - start[3]!) - 0.4) / 0.8)
    const steep = start[4]! >= FLAT
    const points: ArrayLike<number>[] = []
    const stops: number[][] = []
    for (let i = 0; i <= STOPS; i++) {
      const at = i / STOPS
      const lift = liftAt(start[7]!, end[7]!, at)
      const seen = (points[i] = things(at, lift))
      const azimuth = mix(start[3]!, end[3]!, ease(mix(0.08, 0.02, large), mix(0.9, 0.54, large), at))
      const elevation = steep ? mix(start[4]!, end[4]!, ease(0.1, 1, at)) : mix(mix(start[4]!, FLAT, ease(0, 0.42, at)), end[4]!, ease(0.46, 1, at))
      const fov = mix(start[6]!, end[6]!, ease(0, 0.9, at))
      const f = seen.length ? frame(seen, azimuth, elevation, fov, aspect, pad) : { target: end.slice(0, 3), distance: Math.exp(end[5]!) }
      // The roof stays as it is until nothing is left of the building. Otherwise it would come back for a moment.
      stops.push([...f.target, azimuth, elevation, Math.log(f.distance), fov, lift, mix(start[8]!, end[8]!, ease(0.2, 0.5, at))])
    }
    // It begins and ends exactly in the two pictures.
    const [first, last] = [stops[0]!.slice(), stops[STOPS]!.slice()]
    for (const k of [0, 1, 2, 5]) {
      smooth(stops, k)
      const [a, b] = [start[k]! - first[k]!, end[k]! - last[k]!]
      const near = k === 5 ? start[5]! - first[5]! < -0.3 : start[5]! - first[5]! < -0.3
      stops.forEach((s, i) => (s[k]! += a * (1 - ease(0, near ? 0.24 : 0.4, i / STOPS)) + b * ease(0.62, 1, i / STOPS)))
    }
    // Where something would leave the picture, the camera steps back.
    const close = start[5]! - first[5]! < -0.3
    const back = stops.map((s, i) => (i === 0 || i === STOPS || (close && i < STOPS * 0.22) ? 0 : missing(s, points[i]!, aspect, pad)))
    const wide = back.map((_, i) => Math.max(back[i - 1] ?? 0, back[i]!, back[i + 1] ?? 0))
    for (let round = 0; round < 3; round++) for (const [i, v] of wide.map((v, i) => ((wide[i - 1] ?? v) + 2 * v + (wide[i + 1] ?? v)) / 4).entries()) wide[i] = Math.max(v, back[i]!)
    stops.forEach((s, i) => (s[5]! += wide[i]! * ease(0, 0.08, i / STOPS) * (1 - ease(0.94, 1, i / STOPS))))
    stops[0] = start
    stops[STOPS] = end
    this.stops = stops
  }

  /** The pose when the rooms have come so far, as the first nine numbers. */
  at(at: number, out = new Float64Array(SIZE)): Float64Array {
    const x = clamp(at) * STOPS
    const i = Math.min(STOPS - 1, Math.floor(x))
    const t = x - i
    const { stops } = this
    const [a, b, c, d] = [stops[Math.max(0, i - 1)]!, stops[i]!, stops[i + 1]!, stops[Math.min(STOPS, i + 2)]!]
    // A smooth line through all places.
    for (let k = 0; k < SIZE; k++) {
      const [p, q, r, s] = [a[k]!, b[k]!, c[k]!, d[k]!]
      out[k] = q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)))
    }
    return out
  }
}

/** Takes the corners out of one row of numbers. Both ends stay. */
function smooth(stops: number[][], k: number) {
  for (let round = 0; round < 4; round++) {
    const now = stops.map(s => s[k]!)
    for (let i = 1; i < stops.length - 1; i++) stops[i]![k] = (now[i - 1]! + 2 * now[i]! + now[i + 1]!) / 4
  }
}
/** How much farther away the camera has to stand to see all points, in steps of the logarithm of its distance. */
function missing(s: readonly number[], points: ArrayLike<number>, aspect: number, pad: Pad): number {
  const { right, up, back } = axesOf(s[3]!, s[4]!)
  const distance = Math.exp(s[5]!)
  const ty = Math.tan((s[6]! * Math.PI) / 360)
  const tx = ty * aspect
  const [l, r, b, t] = [tx * (1 - 2 * pad.left), tx * (1 - 2 * pad.right), ty * (1 - 2 * pad.bottom), ty * (1 - 2 * pad.top)]
  let more = 0
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i]! - s[0]!, points[i + 1]! - s[1]!, points[i + 2]! - s[2]!]
    const [u, v, w] = [x * right[0] + z * right[2], x * up[0] + y * up[1] + z * up[2], x * back[0] + y * back[1] + z * back[2]]
    more = Math.max(more, u / r + w, -u / l + w, v / t + w, -v / b + w)
  }
  return Math.max(0, Math.log(more / distance))
}
