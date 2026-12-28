// A room of the 3D hotel as a small drawing: a clear glass box, seen from its front corner and a little from above. How full it is says what the room is.
import { useId, type CSSProperties } from 'react'
import type { RoomState } from '@/core/types'
import { cx } from './cx'
import s from './glass.module.css'

type Point = readonly [x: number, y: number]
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const n = (x: number) => Math.round(x * 10) / 10

// The corners of a room as the camera of the hotel sees them: left, back, right, front.
const CEILING = [[9.5, 20.5], [88.2, 5], [155, 43], [69, 68.2]] as const
const FLOOR = [[11.2, 111.2], [89.5, 89.8], [152.8, 137.5], [69, 159.2]] as const
/** A place in the room. u: along the front, v: from the back to the front, w: from the ceiling to the floor, each 0 to 1. */
function at(u: number, v: number, w: number): Point {
  const plane = ([left, back, right, front]: typeof CEILING | typeof FLOOR) => mix(mix(left, back, u), mix(front, right, u), v)
  return mix(plane(CEILING), plane(FLOOR), w)
}
const line = (...points: Point[]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('')
const face = (...points: Point[]) => line(...points) + 'Z'
/** A closed shape with soft corners. */
const soft = (round: number, ...points: Point[]) =>
  points.map((p, i) => {
    const near = (q: Point) => mix(p, q, Math.min(0.5, round / Math.hypot(q[0] - p[0], q[1] - p[1])))
    const [a, b] = [near(points.at(i - 1)!), near(points[(i + 1) % points.length]!)]
    return `${i ? 'L' : 'M'}${n(a[0])} ${n(a[1])}Q${n(p[0])} ${n(p[1])} ${n(b[0])} ${n(b[1])}`
  }).join('') + 'Z'

/** What is in the glass keeps this far from its sides, and this far from its ceiling. */
const GAP = 0.026
const HEAD = 0.012
const corners = (gap: number, w: number) => [at(gap, gap, w), at(1 - gap, gap, w), at(1 - gap, 1 - gap, w), at(gap, 1 - gap, w)] as const
const outline = (gap: number, w0: number, w1: number, round: number) => {
  const [[left, back, right], [left0, , right0, front0]] = [corners(gap, w0), corners(gap, w1)]
  return soft(round, left, back, right, right0, front0, left0)
}
const GLASS = outline(0, 0, 1, 1.5)
const INSIDE = outline(GAP, HEAD, 1 - HEAD, 6)

/** What is in the glass, up to its level. Its sides reach far below the floor and are cut off there, so that it can rise and never float. */
function fill(level: number) {
  const [left, back, right, front] = corners(GAP, Math.max(HEAD, 1 - level))
  const deep = ([x, y]: Point): Point => [x, y + 150]
  const [x, y] = front
  return {
    y: n(y),
    all: face(left, back, right, deep(right), deep(front), deep(left)),
    top: face(left, back, right, front),
    right: face(front, right, deep(right), deep(front)),
    /** Bands along the front edges, each wider and fainter: round edges without a blur. They narrow to nothing at the far corners. */
    edges: [1.6, 3.6, 6.5].map(k => face(left, [x, y - k], right, [x, y + k]) + face([x - k, y], [x + k, y], [x + k, y + 150], [x - k, y + 150])),
  }
}
const FILLS = { occupied: fill(1), service: fill(0.53), available: fill(0.15) }
const EMPTY = n(at(GAP, 1 - GAP, 1)[1])

const wall = (u: number, w: number) => at(u, 1 - GAP, w)
const pane = (u0: number, u1: number, w0: number, w1: number) => face(wall(u0, w0), wall(u1, w0), wall(u1, w1), wall(u0, w1))
const WINDOW = pane(0.15, 0.47, 0.2, 0.36) + pane(0.515, 0.835, 0.2, 0.36) + pane(0.15, 0.47, 0.41, 0.75) + pane(0.515, 0.835, 0.41, 0.75)
// The fine drops in a room that is being prepared. Placed by hand, so that they look as if nobody had placed them.
const drops = (wide: number, ...points: Point[]) => points.map(([x, y]) => `M${n(x)} ${n(y)}h${wide}`).join('')
const DROPS =
  drops(1.6, ...([[0.14, 0.62], [0.3, 0.56], [0.33, 0.78], [0.12, 0.86], [0.47, 0.67], [0.55, 0.84], [0.64, 0.57], [0.76, 0.72], [0.89, 0.6], [0.86, 0.87], [0.4, 0.92]] as const).map(([u, w]) => wall(u, w))) +
  drops(0.2, ...([[0.13, 0.58], [0.2, 0.75], [0.12, 0.89], [0.34, 0.63], [0.38, 0.83], [0.52, 0.57], [0.56, 0.73], [0.5, 0.92], [0.7, 0.62], [0.74, 0.84], [0.88, 0.7], [0.89, 0.93]] as const).map(([v, w]) => at(GAP, v, w)))
const TOP_DROPS = drops(1.4, ...([[0.2, 0.28], [0.44, 0.16], [0.7, 0.12], [0.86, 0.36], [0.6, 0.38], [0.36, 0.52], [0.8, 0.66], [0.56, 0.72], [0.22, 0.8], [0.88, 0.88]] as const).map(([u, v]) => at(u, v, 0.47)))

const FRAME = face(...CEILING) + face(...FLOOR) + CEILING.map((p, i) => line(p, FLOOR[i]!)).join('') + line(FLOOR[1], CEILING[2], FLOOR[3])

/** Text that lies flat, its middle in the middle of the room. */
const flat = (w: number) => {
  const [o, x, y] = [at(0.5, 0.52, w), at(1, 0.52, w), at(0.5, 1.02, w)]
  return `matrix(${[x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1]].map(d => (d / 50).toFixed(3)).join()}, ${n(o[0])}, ${n(o[1])})`
}

const WIDE = { small: 26, medium: 52, large: 112 }
const style = (now: number) => ({ '--now': now }) as CSSProperties

export interface GlassProps {
  /** null: no room yet. */
  state: RoomState | null
  size: 'dot' | 'small' | 'medium' | 'large'
  /** Lies on what is in the glass, as in the hotel itself. Only on the large one. */
  number?: string
  /** Pale, for places where the light is not. */
  calm?: boolean
  className?: string
}
/** Never without its word or its number beside it: it is not read aloud. */
export function Glass({ state, size, number, calm, className }: GlassProps) {
  const id = useId()
  const look = cx(s.glass, s[size], s[state ?? 'none'], calm && s.calm, className)
  if (size === 'dot')
    return (
      <svg className={look} width="12" height="16" viewBox="0 0 12 16" aria-hidden="true" style={style({ occupied: 0, service: 7.2, available: 12, closed: 16, none: 16 }[state ?? 'none'])}>
        <clipPath id={id}>
          <rect width="12" height="16" rx="3" />
        </clipPath>
        <g clipPath={`url(#${id})`}>
          <rect className={s.ground} width="12" height="16" />
          <rect className={s.colour} width="12" height="16" />
        </g>
        <rect className={s.empty} x=".7" y=".7" width="10.6" height="14.6" rx="2.3" />
      </svg>
    )

  const level = state && state !== 'closed' ? FILLS[state].y : EMPTY
  const fine = size !== 'small'
  return (
    <svg className={look} width={WIDE[size]} height={Math.round(WIDE[size] * 0.976)} viewBox="0 0 168 164" aria-hidden="true" style={style(level)}>
      <clipPath id={id}>
        <path d={INSIDE} />
      </clipPath>
      <g className={s.body}>
        <path className={s.shadow} d={GLASS} />
        <path className={s.walls} d={GLASS} />
        <path className={s.lid} d={face(...CEILING)} />
      </g>
      <g clipPath={`url(#${id})`}>
        {(['occupied', 'service', 'available'] as const).map(kind => {
          const { y, all, top, right, edges } = FILLS[kind]
          return (
            <g key={kind} className={cx(s.fill, s[`is-${kind}`])} style={{ '--own': y } as CSSProperties}>
              <path className={s.side} d={all} />
              <path className={s.top} d={top} />
              <path className={s.right} d={right} />
              {fine && edges.map(d => <path key={d} className={s.edge} d={d} />)}
              {kind === 'occupied' && <path className={s.window} d={WINDOW} />}
              {kind === 'service' && fine && <path className={s.drops} d={number ? DROPS : DROPS + TOP_DROPS} />}
            </g>
          )
        })}
      </g>
      <g className={s.frame}>
        <path className={s.plate} d={face(...FLOOR)} />
        <path d={FRAME} />
      </g>
      <g className={s.rim}>
        <path d={line(CEILING[0], CEILING[3], CEILING[2]) + line(CEILING[3], FLOOR[3])} />
        <path d={GLASS} />
      </g>
      <path className={s.missing} d={GLASS} />
      {number && size === 'large' && (
        <text className={s.number} style={{ transform: flat((level - CEILING[3][1]) / 91) }} fontSize={n(Math.min(33, 104 / number.length))}>
          {number}
        </text>
      )}
    </svg>
  )
}
