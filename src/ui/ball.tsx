import { cx } from './cx'
import s from './ball.module.css'

/** The golden ball: the sign of Guest AI wherever it says or did something. small: in a line of text. The one in the box is alive, see frame/alive.tsx. */
export function Ball({ small, className }: { small?: boolean; className?: string }) {
  return <i className={cx(s.ball, small && s.small, className)} aria-hidden="true" data-ball="" />
}
