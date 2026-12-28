'use client'
// How it looks on a phone: the room on top, its light below, and in the light the one thing to do next. The hotel in it is the living one, and the button works.
import { useRef, useState } from 'react'
import { Home } from '@/hotel/theatre/hall'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Lit } from '@/ui/lit'
import { useHolds } from './scenes'
import { Fall, Still, Tag, useReady } from './sky'
import type { Story } from './story'
import s from './hand.module.css'

export function useHand(story: Story) {
  const [at, setAt] = useState(0)
  return { at, setAt, fill: at ? story.cards[at - 1]!.plan.after : story.fill }
}

export function Hand({ story, on, at, setAt }: { story: Story; on: boolean } & ReturnType<typeof useHand>) {
  const ready = useReady()
  const holds = useHolds()
  const light = useRef<HTMLElement>(null)
  const card = story.cards[at] ?? null
  const past = at ? story.cards[at - 1]!.plan.lines : []
  const room = card?.room ?? null
  return (
    <>
      <div className={s.words}>
        <h2 id="hand" className="answer large">
          The next thing, <br />
          in your hand
        </h2>
        <p className={cx('say', s.lead)}>The room that needs you lights up, and what to do about it lies in its light. One press, and the light moves on.</p>
      </div>
      <div className={s.phone}>
        <div className={s.screen}>
          <p className={s.hotel}>{story.hotel}</p>
          <p className={cx('answer', s.day)}>
            {story.arriving} arriving, {story.leaving} leaving
          </p>
          <div className={s.stage}>
            {on && <Home className={s.home} scene={{ shot: { kind: 'building' }, lamp: room }} />}
            <Still wide="/public/hand.webp" tall="/public/hand.webp" hidden={ready && (on || holds)} />
          </div>
          <Lit as="div" ref={light} className={s.light}>
            <div key={at} className={s.card} role="status">
              {past.length > 0 && <p className={cx('small soft', s.past)}>{past[0]!.past}{past.length > 1 && `, and ${past.length - 1} more`}</p>}
              <h3 className="name">{card ? card.title : 'Nothing is waiting'}</h3>
              <p className={s.why}>{card ? card.why : 'Everybody has what they need. The light is out until somebody needs you.'}</p>
            </div>
            <Button kind={on && card ? 'go' : 'quiet'} size="tall" onClick={() => setAt(card ? at + 1 : 0)}>
              {card ? card.plan.button : 'Once more'}
            </Button>
          </Lit>
          {on && <Fall on={light} room={room} />}
        </div>
      </div>
      {on && room && <Tag room={room}>{story.rooms.find(r => r.id === room)!.number}</Tag>}
    </>
  )
}
