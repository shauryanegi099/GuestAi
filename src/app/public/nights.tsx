'use client'
// Fourteen nights under one hand. The hotel, the numbers and the words follow at once.
import { useState, type CSSProperties } from 'react'
import type { RoomState } from '@/core/types'
import { Home } from '@/hotel/theatre/hall'
import { cx } from '@/ui/cx'
import { Glass } from '@/ui/glass'
import { countsOf, unpack } from './fill'
import { useHolds } from './scenes'
import { Still, useReady } from './sky'
import type { Story } from './story'
import s from './nights.module.css'

const STATES: [RoomState, string][] = [['occupied', 'taken'], ['available', 'free'], ['service', 'being prepared'], ['closed', 'closed']]

export function Nights({ story, on }: { story: Story; on: boolean }) {
  const ready = useReady()
  const holds = useHolds()
  const [at, setAt] = useState(0)
  const night = story.nights[at]!
  const counts = countsOf(night.fill)
  const all = story.rooms.length
  return (
    <>
      <div className={s.stage}>
        {on && <Home className={s.home} scene={{ shot: { kind: 'board' }, rooms: unpack(story.rooms, night.fill) }} />}
        <Still wide="/public/nights-wide.webp" tall="/public/nights-tall.webp" hidden={ready && (on || holds)} />
      </div>
      <div className={s.words}>
        <h2 id="nights" className="answer large">
          See any night
        </h2>
        <p className={cx('say', s.lead)}>Every room of the hotel, two weeks ahead. Slide through them.</p>
      </div>
      <div className={s.told}>
        <p className="name">{night.name}</p>
        <p className="soft">
          {night.sold} of {all} rooms sold
        </p>
        <ul className={s.counts}>
          {STATES.map(([state, word]) => (
            <li key={state}>
              <Glass state={state} size="small" />
              <b>{counts[state]}</b> <span className="soft">{word}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={s.nightsAhead} style={{ '--many': story.nights.length } as CSSProperties}>
        <input
          type="range"
          className={s.range}
          min={0}
          max={story.nights.length - 1}
          value={at}
          aria-label="Night"
          aria-valuetext={`${night.name}, ${night.sold} of ${all} rooms sold`}
          onChange={e => setAt(Number(e.target.value))}
        />
        <ol aria-hidden="true">
          {story.nights.map((n, i) => (
            <li key={n.name} data-on={i === at}>
              <span className={s.tube}>
                <span style={{ transform: `scaleY(${(n.sold / all).toFixed(3)})` }} />
              </span>
              <span>
                {n.weekday[0]}
                <span className={s.rest}>{n.weekday.slice(1)}</span>
              </span>
              <b>{n.date}</b>
            </li>
          ))}
        </ol>
      </div>
    </>
  )
}
