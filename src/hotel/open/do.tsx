'use client'
// The button for one thing that the rules of an open booking or room offer.
import { Button, type ButtonProps } from '@/ui/button'
import { useApp } from '../app'
import { Act } from '../parts/act'
import type { LineName, Press, Question } from './booking/next'

/** What the panel does with a press that is not finished with it. */
export interface On<L extends string = LineName> {
  /** null: something else is being chosen now. */
  ask(what: Question | null): void
  line(line: L | null): void
  later(): void
  /** These words go into the message to the guest. */
  tell(words: string): void
  /** The letter begins again. Only where there is one. */
  anew?(): void
}
/** onDone: it is on the screen, or nothing more is wanted here. */
export function Do<L extends string>({ press: p, on, onDone, ...rest }: Omit<ButtonProps, 'onClick' | 'submit'> & { press: Press<L>; on: On<L>; onDone?(): void }) {
  const { places } = useApp()
  if ('steps' in p)
    return (
      <Act {...rest} steps={p.steps} onDone={onDone}>
        {p.text}
      </Act>
    )
  const act = () => {
    if ('ask' in p) on.ask(p.ask)
    else if ('line' in p) on.line(p.line)
    else if ('booking' in p) places.open({ b: p.booking, line: p.part })
    else if ('again' in p) places.open({ new: p.again })
    else if ('later' in p) on.later()
    else if ('tell' in p) on.tell(p.tell)
    else if ('anew' in p) on.anew?.()
    else {
      onDone?.()
      places.close()
    }
  }
  return (
    <Button {...rest} data-unfolds={'line' in p ? '' : undefined} onClick={act}>
      {p.text}
    </Button>
  )
}
