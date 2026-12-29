'use client'
// The first page anybody sees: the real 3D hotel, and four quiet scenes in which it shows what Guest AI does. Everything said here was worked out by the jobs of the hotel, see story.ts.
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { Hall, HallContext, Home, useHall } from '@/hotel/theatre/hall'
import type { Model, Scene } from '@/hotel/theatre/theatre'
import { buttonClass } from '@/ui/button'
import { cx } from '@/ui/cx'
import { Mark } from '@/ui/icon'
import { Lit } from '@/ui/lit'
import { still } from '@/ui/still'
import { unpack } from './fill'
import { Hand, useHand } from './hand'
import { Nights } from './nights'
import { useOpenDemo } from './open'
import { useGetStarted } from './started'
import { Say, useSaying } from './say'
import { useHolds, useScenes } from './scenes'
import { useSmooth } from './smooth'
import { Fall, Still, Tag, useOff, useReady, useSky } from './sky'
import type { Story } from './story'
import welcome from '@/guide/welcome.module.css'
import s from './public.module.css'

/** The demo hotel opens at this time of the day, and the last scene is the evening of it. */
const [MORNING, EVENING] = [11 + 1 / 3, 19]
const SCENES = 5

export function Public({ story, inside, cloud }: { story: Story; inside: boolean; cloud: boolean }) {
  const model = useMemo((): Model => ({ building: story.building, rooms: story.rooms, states: unpack(story.rooms, story.fill), hour: MORNING }), [story])
  const sky = useSky(model)
  return (
    <HallContext value={sky}>
      <Scenes story={story} model={model} inside={inside} cloud={cloud} />
    </HallContext>
  )
}

function Scenes({ story, model, inside, cloud }: { story: Story; model: Model; inside: boolean; cloud: boolean }) {
  const { theatre } = useHall()
  const track = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLDivElement>(null)
  const { now, go } = useScenes(track, SCENES)
  const holds = useHolds()
  const demo = useOpenDemo()
  const started = useGetStarted(story.lit?.room ?? null, cloud)
  const saying = useSaying(story)
  const hand = useHand(story)
  const leaving = demo.state !== 'here' && holds
  useSmooth(started.going || leaving)
  // Every scene has its own hotel: what somebody did in one of them has not happened in the others.
  const fill = now === 1 ? saying.fill : now === 3 ? hand.fill : story.fill
  const evening = now === 4 && !leaving
  const moved = now === 1 ? saying.moved : null
  const shown = useRef({ now, fill })
  useEffect(() => {
    // Only what was just pressed may be watched on its way. Another scene simply shows its own hotel.
    const pressed = shown.current.now === now && shown.current.fill !== fill
    shown.current = { now, fill }
    theatre.set({ ...model, states: unpack(story.rooms, fill), hour: evening ? EVENING : MORNING }, pressed ? moved : null)
  }, [theatre, model, story, fill, evening, moved, now])

  // Where the scenes stand below each other, the hotel comes along to the one that is seen.
  useEffect(() => {
    const [el, page] = [sky.current!, track.current!]
    const at = page.querySelectorAll<HTMLElement>('[data-scene]')[now]
    const place = () => {
      el.style.setProperty('--at', `${holds ? 0 : (at?.offsetTop ?? 0)}px`)
      theatre.measure(true)
    }
    place()
    if (holds) return
    const fade = now ? el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still() ? 160 : 480, easing: 'ease' }) : null
    const sizes = new ResizeObserver(place)
    sizes.observe(page)
    return () => {
      sizes.disconnect()
      fade?.cancel()
    }
  }, [theatre, now, holds])

  const on = (i: number) => !leaving && now === i
  const section = (i: number, className: string, children: ReactNode, name: string) => (
    <section
      key={i}
      data-scene={i}
      data-on={on(i)}
      className={cx(s.scene, className)}
      aria-labelledby={name}
      // Whoever goes through the page with the keyboard arrives in scenes that are not seen yet.
      onFocus={e => holds && i !== now && e.target.matches(':focus-visible') && go(i, true)}
    >
      {children}
    </section>
  )
  const acts = <Acts demo={demo} onStart={started.go} />
  return (
    <div ref={track} className={s.track}>
      {/* Where the golden ball will be on the next page. */}
      <div ref={started.place} className={cx(welcome.place, s.next)} />
      <div ref={started.view} className={s.view} data-leaving={leaving} data-starting={started.going}>
        <div ref={sky} className={s.sky}>
          <Hall />
          {leaving && <Home className={s.away} scene={demo.opens ? { shot: { kind: 'arrival' }, only: [] } : { shot: { kind: 'building' }, lamp: story.lit?.room }} />}
        </div>
        <header className={s.head}>
          <Link href="/" className={s.brand} aria-label="Guest AI, to the beginning" onClick={e => plainPress(e) && (e.preventDefault(), go(0))}>
            <Mark />
            Guest AI
          </Link>
          <Link href={(inside ? '/today' : '/sign-in') as Route} className={cx(buttonClass({ kind: 'bare' }), s.in)}>
            {inside ? 'To your hotel' : 'Sign in'}
          </Link>
        </header>
        <main>
          {section(0, s.first!, <First key="first" story={story} on={on(0)} acts={acts} onMore={() => go(1)} />, 'first')}
          {section(1, s.say!, <Say story={story} on={on(1)} {...saying} />, 'say')}
          {section(2, s.nights!, <Nights story={story} on={on(2)} />, 'nights')}
          {section(3, s.hand!, <Hand story={story} on={on(3)} {...hand} />, 'hand')}
          {section(4, s.last!, <Last story={story} on={on(4)} acts={acts} />, 'last')}
        </main>
        <p role="status" className={cx(s.wait, demo.state === 'here' && s.none)}>
          {demo.state === 'opening' && <span className="sr">Opening the demo hotel</span>}
          {demo.state === 'long' && 'It takes longer than usual. You can leave this page open.'}
        </p>
      </div>
    </div>
  )
}

/** A press that should stay on this page, and not one that asks for another tab. */
const plainPress = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)

function Acts({ demo: { state, error, open }, onStart }: { demo: ReturnType<typeof useOpenDemo>; onStart(): void }) {
  return (
    <>
      <div data-start="" className={s.acts}>
        <Link
          href={'/welcome' as Route}
          data-stays=""
          className={buttonClass({ kind: 'go', size: 'tall' })}
          onClick={e => {
            if (!plainPress(e)) return
            e.preventDefault()
            onStart()
          }}
        >
          Get started
        </Link>
        <Link
          href={'/demo' as Route}
          prefetch={false}
          // The hotel goes to its next place itself, so nothing may lie over it.
          data-stays=""
          className={buttonClass({ size: 'tall' })}
          aria-busy={state !== 'here'}
          onClick={e => {
            if (!plainPress(e)) return
            e.preventDefault()
            void open()
          }}
        >
          Open the demo hotel
        </Link>
      </div>
      <div role="alert" className={s.error}>
        {error && <p>The demo hotel did not open. {error}</p>}
      </div>
    </>
  )
}
const STATE = { occupied: 'occupied', available: 'available', service: 'being prepared', closed: 'closed' } as const

function First({ story, on, acts, onMore }: { story: Story; on: boolean; acts: ReactNode; onMore(): void }) {
  const { theatre } = useHall()
  const ready = useReady()
  const holds = useHolds()
  const off = useOff()
  const words = useRef<HTMLElement>(null)
  const [over, setOver] = useState<string | null>(null)
  useEffect(() => theatre.onOver(setOver), [theatre])
  const room = story.lit?.room ?? null
  const seen = on ? (story.rooms.find(r => r.id === over) ?? null) : null
  const states = useMemo(() => unpack(story.rooms, story.fill), [story])
  const scene: Scene = { shot: { kind: 'building' }, lamp: room }
  return (
    <>
      <div className={s.stage}>
        {on && <Home className={s.home} scene={scene} bind={{ hover: true, turn: true }} />}
        <Still wide="/public/first-wide.webp" tall="/public/first-tall.webp" first hidden={ready && (on || holds)} />
      </div>
      {on && seen ? <Tag key={seen.id} room={seen.id}>{`${seen.number}, ${STATE[states[seen.id]!]}`}</Tag> : on && room && <Tag room={room} below>{story.lit!.title}</Tag>}
      <Lit as="div" ref={words} className={cx(s.words, off && s.off)}>
        <h1 id="first" data-start="" className={cx('answer', s.big)}>
          Your hotel shows you <br />
          what it needs
        </h1>
        <p data-start="" className="say">A live model of your own building, and an assistant that does the work when you say so.</p>
        {acts}
        <a
          href="#say"
          data-start=""
          className={cx(buttonClass({ kind: 'bare' }), s.more)}
          onClick={e => {
            if (!plainPress(e)) return
            e.preventDefault()
            onMore()
          }}
        >
          See how
        </a>
      </Lit>
      {on && <Fall on={words} room={room} />}
    </>
  )
}

function Last({ story, on, acts }: { story: Story; on: boolean; acts: ReactNode }) {
  const ready = useReady()
  const holds = useHolds()
  const off = useOff()
  const words = useRef<HTMLElement>(null)
  return (
    <>
      <div className={s.stage}>
        {on && <Home className={s.home} scene={{ shot: { kind: holds ? 'floors' : 'building' }, lamp: story.lit?.room }} />}
        <Still wide="/public/last-wide.webp" tall="/public/last-tall.webp" hidden={ready && (on || holds)} />
      </div>
      <Lit as="div" ref={words} className={cx(s.words, off && s.off)}>
        <h2 id="last" data-start="" className={cx('answer', s.big)}>
          Walk through it
        </h2>
        <p data-start="" className="say">The demo hotel has {story.rooms.length} rooms and a busy morning. It is yours alone, so try anything.</p>
        {acts}
        <footer className={s.foot}>
          <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">
            Building outline © OpenStreetMap contributors
          </a>
        </footer>
      </Lit>
      {on && <Fall on={words} room={story.lit?.room ?? null} />}
    </>
  )
}
