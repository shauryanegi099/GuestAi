import type { ReactNode } from 'react'
import { Ball } from './ball'
import { cx } from './cx'
import s from './say.module.css'

/** What Guest AI says: its ball and a sentence. small: in the size of everything else. live: read aloud when it changes. */
export function Say({ children, small, live, className }: { children: ReactNode; small?: boolean; live?: boolean; className?: string }) {
  return (
    <div className={cx(s.voice, className)}>
      <Ball />
      <div className={cx(small ? undefined : 'say', s.words)} role={live ? 'status' : undefined}>
        {children}
      </div>
    </div>
  )
}

/** A row of buttons under what was said. */
export function Acts({ children, under, className }: { children: ReactNode; under?: 'say'; className?: string }) {
  return <div className={cx(s.acts, under && s.under, className)}>{children}</div>
}

/** An empty list: one sentence, and at most one button that leads on. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className={s.empty}>
      <p>{children}</p>
      {action}
    </div>
  )
}
