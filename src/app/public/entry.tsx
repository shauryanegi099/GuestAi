'use client'
// The frame of every page on which somebody gets into the hotel: the building, one lit window, and what has to be typed in its light.
import { useMemo, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import type { Building } from '@/core/building'
import type { Id } from '@/core/types'
import { Hall, HallContext, Home } from '@/hotel/theatre/hall'
import type { StageRoom } from '@/stage/types'
import { cx } from '@/ui/cx'
import { Mark } from '@/ui/icon'
import { Lit } from '@/ui/lit'
import { unpack } from './fill'
import { useHolds } from './scenes'
import { Fall, Still, useReady, useSky } from './sky'
import s from './entry.module.css'

export interface Place {
  building: Building
  rooms: StageRoom[]
  fill: string
  /** The light falls out of this one. */
  room: Id
}

export function Entry({ place, children }: { place: Place; children: ReactNode }) {
  const sky = useSky(useMemo(() => ({ building: place.building, rooms: place.rooms, states: unpack(place.rooms, place.fill), hour: 11 }), [place]))
  return (
    <HallContext value={sky}>
      <div className={s.page}>
        <Hall />
        <header className={s.head}>
          <Link href="/" className={s.brand} aria-label="Guest AI, to the first page">
            <Mark />
            Guest AI
          </Link>
        </header>
        <Scene room={place.room}>{children}</Scene>
      </div>
    </HallContext>
  )
}

function Scene({ room, children }: { room: Id; children: ReactNode }) {
  const ready = useReady()
  const holds = useHolds()
  const words = useRef<HTMLElement>(null)
  return (
    <>
      <div className={s.stage}>
        <Home className={s.home} scene={{ shot: { kind: holds ? 'floors' : 'building' }, lamp: room, only: [room] }} />
        <Still wide="/public/door-wide.webp" tall="/public/door-tall.webp" first hidden={ready} />
      </div>
      <Lit as="main" ref={words} className={s.words}>
        <div className={s.column}>
          {children}
          <noscript>
            <p className={s.below}>This page works only with JavaScript turned on.</p>
          </noscript>
        </div>
      </Lit>
      <Fall on={words} room={room} />
    </>
  )
}

/** The words above the fields. */
export const Title = ({ children, below }: { children: string; below?: ReactNode }) => (
  <>
    <h1 className="answer" tabIndex={-1}>
      {children}
    </h1>
    {below && <p className={cx('say', s.below)}>{below}</p>}
  </>
)
