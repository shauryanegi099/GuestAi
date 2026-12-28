import type { ComponentProps, ElementType } from 'react'
import { cx } from './cx'
import s from './lit.module.css'

/**
 * The lit surface: what somebody is working on. Its edge is crisp near the lamp and soft far from it.
 * How far it reaches beyond its words is set with --pool, for example "0 -40px".
 */
export function Lit({ as: Tag = 'section', on = true, className, children, ...rest }: ComponentProps<'section'> & { as?: ElementType; on?: boolean }) {
  return (
    <Tag {...rest} className={cx(s.light, s.lit, !on && s.off, className)}>
      <span className={s.pool} aria-hidden="true" data-pool />
      {children}
    </Tag>
  )
}
