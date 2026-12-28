'use client'
// One sentence, and what Guest AI makes of it. The plan is the one that the demo hotel gets for the same sentence.
import { useRef, useState } from 'react'
import type { Id } from '@/core/types'
import { Home } from '@/hotel/theatre/hall'
import { Button } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Icon } from '@/ui/icon'
import { Lit } from '@/ui/lit'
import { Acts, Say as Voice } from '@/ui/say'
import { unpack } from './fill'
import { useHolds } from './scenes'
import { Fall, Still, useReady } from './sky'
import type { Story } from './story'
import s from './say.module.css'

type Move = { from: Id; to: Id } | null
export function useSaying(story: Story) {
  const [at, setAt] = useState(0)
  const [done, setDone] = useState<readonly number[]>([])
  const [moved, setMoved] = useState<Move>(null)
  const plan = story.sayings[at]?.plan ?? null
  const yes = done.includes(at)
  return {
    at,
    yes,
    moved,
    fill: yes && plan ? plan.after : story.fill,
    choose(i: number) {
      setMoved(null)
      setAt(i)
    },
    act() {
      setMoved(plan?.move ?? null)
      setDone([...done, at])
    },
    undo() {
      setMoved(plan?.move ? { from: plan.move.to, to: plan.move.from } : null)
      setDone(done.filter(i => i !== at))
    },
  }
}

export function Say({ story, on, at, yes, choose, act, undo }: { story: Story; on: boolean } & ReturnType<typeof useSaying>) {
  const ready = useReady()
  const holds = useHolds()
  const words = useRef<HTMLElement>(null)
  const it = story.sayings[at]
  if (!it) return null
  const { plan, only, shows } = it
  // Afterwards the light rests on the room where the guest is now.
  const room = (yes && plan?.move?.to) || only[0] || null
  return (
    <>
      <div className={s.stage}>
        {/* From the narrow side the roofs hide the rooms while the floors stand apart. */}
        {on && (
          <Home
            className={s.home}
            bind={{ turn: true }}
            scene={{ shot: { kind: holds ? 'floors' : 'building' }, lamp: room, only: only.length ? only : null, move: plan && !yes ? plan.move : null, ...(shows && { rooms: unpack(story.rooms, shows) }) }}
          />
        )}
        <Still wide="/public/say-wide.webp" tall="/public/say-tall.webp" hidden={ready && (on || holds)} />
      </div>
      <Lit as="div" ref={words} className={s.words}>
        <h2 id="say" className="answer large">
          Say it once
        </h2>
        <p className={cx('say', s.lead)}>Guest AI finds the room, works out every step and shows it to you. Nothing happens before you say yes.</p>
        <ul className={s.sentences} aria-label="Sentences to try">
          {story.sayings.map((x, i) => (
            <li key={x.sentence}>
              <button type="button" className={cx('say', s.sentence)} aria-pressed={i === at} onClick={() => choose(i)}>
                {`“${x.sentence}”`}
              </button>
            </li>
          ))}
        </ul>
        <div className={s.answer}>
          <Voice small live key={at} className={s.voice}>
            {it.say && <p>{it.say}</p>}
            {plan && (
              <ol className={s.lines} data-done={yes}>
                {plan.lines.map(x => (
                  <li key={x.now}>
                    <span className={s.tick}>
                      <Icon name="check" />
                    </span>
                    {yes ? x.past : x.now}
                  </li>
                ))}
              </ol>
            )}
            {it.rows.length > 0 && (
              <ul className={s.rows}>
                {it.rows.map(x => (
                  <li key={x.text}>
                    <span>{x.text}</span> <span className="soft">{x.sub}</span>
                  </li>
                ))}
              </ul>
            )}
            {plan && (
              <Acts>
                {yes ? (
                  <Button onClick={undo}>Undo</Button>
                ) : (
                  <Button kind={on ? 'go' : 'quiet'} onClick={act}>
                    {plan.button}
                  </Button>
                )}
              </Acts>
            )}
          </Voice>
        </div>
      </Lit>
      {on && <Fall on={words} room={room} />}
    </>
  )
}
