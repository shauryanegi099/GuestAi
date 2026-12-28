'use client'
// One question with a few answers, above a list: whose, which, since when.
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Menu, type Action } from '@/ui/float'
import { Icon } from '@/ui/icon'
import s from './one.module.css'

export interface OneProps {
  label: string
  /** The answer that counts now. */
  text: string
  /** Somebody has chosen something else than the usual. */
  on?: boolean
  actions: readonly Action[]
}
export const One = ({ label, text, on, actions }: OneProps) => (
  <Menu
    label={label}
    button={
      <Button className={cx(s.one, on && s.on)}>
        <span>{text}</span>
        <Icon name="down" />
      </Button>
    }
    actions={actions}
  />
)
