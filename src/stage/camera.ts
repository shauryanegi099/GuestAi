// Where the camera stands. A pose turns and tilts around a target. 0 looks north; a positive turn moves the camera to the east.
import { Matrix4, Vector3 } from 'three'
import type { Pose, Rect } from './types'
import { clamp, mix, turnTo } from './spring'

export type V3 = [number, number, number]
export interface Axes {
  right: V3
  up: V3
  /** From the target to the camera. */
  back: V3
}
export function axesOf(azimuth: number, elevation: number): Axes {
  const [sa, ca, se, ce] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation)]
  return { right: [ca, 0, -sa], up: [-se * sa, ce, -se * ca], back: [sa * ce, se, ca * ce] }
}
const dot = (a: ArrayLike<number>, b: V3, i = 0) => a[i]! * b[0] + a[i + 1]! * b[1] + a[i + 2]! * b[2]

/** Free space around the subject, as a share of the picture. */
export interface Pad {
  left: number
  right: number
  top: number
  bottom: number
}
export const padOf = (x: number, y = x): Pad => ({ left: x, right: x, top: y, bottom: y })

/** Finds the closest camera that sees all points, with the subject in the middle of the free space. points: x y z x y z ... */
export function frame(points: ArrayLike<number>, azimuth: number, elevation: number, fov: number, aspect: number, pad: Pad): { target: V3; distance: number } {
  const { right, up, back } = axesOf(azimuth, elevation)
  const ty = Math.tan((fov * Math.PI) / 360)
  const tx = ty * aspect
  // Edges of the free space as slopes, seen from the camera.
  const [l, r] = [-tx * (1 - 2 * pad.left), tx * (1 - 2 * pad.right)]
  const [b, t] = [-ty * (1 - 2 * pad.bottom), ty * (1 - 2 * pad.top)]
  let [ar, al, at, ab, near] = [-Infinity, Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [dot(points, right, i), dot(points, up, i), dot(points, back, i)]
    // z grows towards the camera. x - cx <= r * (cz - z)
    ar = Math.max(ar, x + r * z)
    al = Math.min(al, x + l * z)
    at = Math.max(at, y + t * z)
    ab = Math.min(ab, y + b * z)
    near = Math.max(near, z)
  }
  let cz = Math.max((ar - al) / (r - l), (at - ab) / (t - b), near + 2)
  if (!Number.isFinite(cz)) cz = 10
  // In the direction with room to spare, centre what is seen.
  let [cx, cy] = [ar - r * cz, at - t * cz]
  for (let k = 0; k < 4; k++) {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
    for (let i = 0; i < points.length; i += 3) {
      const d = cz - dot(points, back, i)
      const x = (dot(points, right, i) - cx) / d
      const y = (dot(points, up, i) - cy) / d
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    const mid = cz - near
    cx += ((x0 + x1) / 2 - (l + r) / 2) * mid
    cy += ((y0 + y1) / 2 - (b + t) / 2) * mid
  }
  let far = Infinity
  for (let i = 0; i < points.length; i += 3) far = Math.min(far, dot(points, back, i))
  const mid = (near + far) / 2
  const target: V3 = [0, 1, 2].map(k => right[k]! * cx + up[k]! * cy + back[k]! * mid) as V3
  return { target, distance: cz - mid }
}

/** The camera as numbers for the graphics card, for a picture of width x height pixels. shift: parts of a pixel to the right and up. */
export class Lens {
  readonly matrix = new Matrix4()
  readonly eye = new Vector3()
  axes: Axes = axesOf(0, 0)
  /** Pixels per metre at a distance of one metre. */
  focal = 1
  width = 1
  height = 1

  set(p: Pick<Pose, 'target' | 'azimuth' | 'elevation' | 'distance' | 'fov'>, width: number, height: number, shiftX: number, shiftY: number, near: number, far: number) {
    this.axes = axesOf(p.azimuth, p.elevation)
    const { right, up, back } = this.axes
    const e = this.eye.set(p.target[0] + back[0] * p.distance, p.target[1] + back[1] * p.distance, p.target[2] + back[2] * p.distance)
    const f = 1 / Math.tan((p.fov * Math.PI) / 360)
    this.focal = (f * height) / 2
    this.width = width
    this.height = height
    const [fx, fy, ox, oy] = [(f * height) / width, f, (2 * shiftX) / width, (2 * shiftY) / height]
    const [a, b] = [-(far + near) / (far - near), (-2 * far * near) / (far - near)]
    const row = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k]
    const [x, y] = [row(right, fx), row(up, fy)]
    const at = (v: V3) => -(v[0] * e.x + v[1] * e.y + v[2] * e.z)
    const X: V3 = [x[0] - ox * back[0], x[1] - ox * back[1], x[2] - ox * back[2]]
    const Y: V3 = [y[0] - oy * back[0], y[1] - oy * back[1], y[2] - oy * back[2]]
    const Z = row(back, a)
    this.matrix.set(...X, at(X), ...Y, at(Y), ...Z, at(Z) + b, -back[0], -back[1], -back[2], -at(back))
  }
  /** Position in the picture, in its pixels from the top left, and the distance. */
  project(x: number, y: number, z: number): [number, number, number] {
    const m = this.matrix.elements
    const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!
    const px = (m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w
    const py = (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w
    return [(px * 0.5 + 0.5) * this.width, (0.5 - py * 0.5) * this.height, w]
  }
  /** The way from the camera through a point of the picture. */
  ray(px: number, py: number): V3 {
    const { right, up, back } = this.axes
    const m = this.matrix.elements
    // Take back the small shift.
    const ox = -(m[0]! * back[0] + m[4]! * back[1] + m[8]! * back[2])
    const oy = -(m[1]! * back[0] + m[5]! * back[1] + m[9]! * back[2])
    const x = ((px / this.width) * 2 - 1 - ox) * (this.width / (2 * this.focal))
    const y = (1 - (py / this.height) * 2 - oy) * (this.height / (2 * this.focal))
    const d: V3 = [0, 1, 2].map(k => right[k]! * x + up[k]! * y - back[k]!) as V3
    const l = Math.hypot(...d)
    return [d[0] / l, d[1] / l, d[2] / l]
  }
}

/** A picture between two others: t 0 is a, 1 is b. */
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const k = clamp(t)
  const m = (x: number, y: number) => mix(x, y, k)
  return {
    target: [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])],
    azimuth: m(a.azimuth, turnTo(b.azimuth, a.azimuth)),
    elevation: m(a.elevation, b.elevation),
    // Equal steps of size, not of metres.
    distance: Math.exp(m(Math.log(a.distance), Math.log(b.distance))),
    fov: m(a.fov, b.fov),
    lift: m(a.lift, b.lift),
    open: m(a.open, b.open),
    floor: k < 0.5 ? a.floor : b.floor,
    board: m(a.board, b.board),
  }
}
export const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
