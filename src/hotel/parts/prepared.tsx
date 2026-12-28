'use client'
// What Guest AI has prepared for this page: one sentence, why, and one button. While the pointer is at the button, the rooms it is about stand out.
import { useState } from 'react'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Acts, Say } from '@/ui/say'
import { useDark, useOpen } from '../app'
import type { Card } from '../cards'
import { Act } from './act'
import { useMark } from './mark'
import { useOffer } from './use-cards'

export function Prepared({ card, className, more }: { card: Card; className?: string; /** The class of the reason. */ more?: string }) {
  const open = useOpen()
  const go = useDark('page')
  const { says, stage, how } = useOffer(card)
  const [error, setError] = useState('')
  const [near, setNear] = useState(false)
  useMark(near ? stage : null)
  const mark = { onPointerEnter: () => setNear(true), onPointerLeave: () => setNear(false), onFocus: () => setNear(true), onBlur: () => setNear(false) }
  return (
    <>
      <Say live className={className}>
        {error || (
          <>
            {card.title}. <span className={cx('soft', more)}>{card.offer ?? card.why}</span>
          </>
        )}
      </Say>
      <Acts>
        {card.steps ? (
          <Act {...mark} kind={go} steps={card.steps} how={how} title={says.join('\n')} onRefused={setError}>
            {card.button}
          </Act>
        ) : (
          <Button {...mark} kind={go} onClick={() => open.show(card.show)}>
            {card.button}
          </Button>
        )}
      </Acts>
    </>
  )
}
