import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'
import { Fold } from './fold'
import { Icon } from './icon'
import s from './steps.module.css'

/** What has to be true before somebody can have their room. */
export function Steps({ className, ...rest }: ComponentProps<'ol'>) {
  return <ol {...rest} className={cx(s.steps, className)} />
}

export interface StepProps {
  /** here: the one that matters now. There is only one of it. */
  state: 'done' | 'here' | 'open'
  /** One quiet button at the end of its line. It goes when it has done its work, and the page gives the cursor to its next step. */
  action?: ReactNode
  /** What belongs to it, under its line and over the whole width. */
  more?: ReactNode
  children: ReactNode
}
export function Step({ state, action, more, children }: StepProps) {
  return (
    <li className={cx(s.step, s[state])} aria-current={state === 'here' ? 'step' : undefined}>
      <span className={s.dot} aria-hidden="true">
        <Icon name="check" />
      </span>
      {/* A new element for the large words, so that they come softly and do not grow by a jump. */}
      <p key={state === 'here' ? 'large' : 'small'} className={cx(s.words, state === 'here' && 'say')}>
        {state !== 'here' && <span className="sr">{state === 'done' ? 'Done: ' : 'Still open: '}</span>}
        {children}
      </p>
      {action && <div className={s.action}>{action}</div>}
      <Fold open={!!more} className={s.more}>
        {more}
      </Fold>
    </li>
  )
}
