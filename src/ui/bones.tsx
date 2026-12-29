// What is still coming, in the shape that it will have, so that no page is ever empty. Whoever listens hears the words of the page instead.
import type { ComponentProps } from 'react'
import { cx } from './cx'
import s from './bones.module.css'

/** Everything in it is still coming. */
export const Bones = ({ className, ...rest }: ComponentProps<'div'>) => <div {...rest} className={cx(s.bones, className)} aria-hidden="true" />

/** One word, one line or one button that is still coming. */
export const Bone = ({ w, h = 12, round, className }: { w: number | string; h?: number; round?: number; className?: string }) => <i className={cx(s.bone, className)} style={{ width: w, height: h, ...(round !== undefined && { borderRadius: round }) }} />

const LINES = [[128, 84], [104, 66], [146, 92], [96, 74], [134, 60], [116, 88], [150, 70], [108, 96], [124, 62], [140, 80], [100, 90], [130, 68]] as const
/** Lines of a list that are still coming. high: the height of one. */
export const Lines = ({ many, high = 34, className }: { many: number; high?: number; className?: string }) => (
  <div className={cx(s.lines, className)}>
    {Array.from({ length: many }, (_, i) => LINES[i % LINES.length]!).map(([a, b], i) => (
      <div key={i} style={{ height: high }}>
        <Bone w={a} />
        <Bone w={b} />
        <Bone w={Math.round(b * 0.8)} />
        <Bone w={Math.round(a * 0.6)} />
        <Bone w={48} />
      </div>
    ))}
  </div>
)

// A row of rooms, seen as the hotel is seen: along its front, into its depth, and up.
const [U, V, W] = [[45, -12], [-27, -15], [0, -40]] as const
const SHARE = 0.9
const at = (i: number, floor: number, u: number, v: number, w: number) => {
  const [a, b, c] = [i + u * SHARE, v * SHARE, floor + w * SHARE]
  return `${Math.round((40 + a * U[0] + b * V[0] + c * W[0]) * 10) / 10} ${Math.round((226 + a * U[1] + b * V[1] + c * W[1]) * 10) / 10}`
}
const face = (...points: string[]) => `M${points.join('L')}Z`
const [LONG, HIGH] = [9, 2]
/** The rooms of a hotel that is still coming: two quiet floors. */
export function Rooms({ className }: { className?: string }) {
  const places = Array.from({ length: LONG * HIGH }, (_, n) => [LONG - 1 - (n % LONG), Math.floor(n / LONG)] as const)
  return (
    <svg viewBox="0 0 460 236" className={cx(s.rooms, className)} aria-hidden="true">
      <path opacity="0.1" d={places.map(([i, f]) => face(at(i, f, 0, 0, 0), at(i, f, 1, 0, 0), at(i, f, 1, 0, 1), at(i, f, 0, 0, 1))).join('')} />
      <path opacity="0.17" d={Array.from({ length: HIGH }, (_, f) => face(at(0, f, 0, 0, 0), at(0, f, 0, 1, 0), at(0, f, 0, 1, 1), at(0, f, 0, 0, 1))).join('')} />
      <path opacity="0.055" d={places.map(([i, f]) => face(at(i, f, 0, 0, 1), at(i, f, 1, 0, 1), at(i, f, 1, 1, 1), at(i, f, 0, 1, 1))).slice(LONG).join('')} />
    </svg>
  )
}
