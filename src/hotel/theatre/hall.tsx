'use client'
import { createContext, use, useEffect, useEffectEvent, useLayoutEffect, useRef, type ComponentProps, type RefObject } from 'react'
import type { BindOptions, StageEvents } from '@/stage/types'
import { useStore } from 'zustand'
import type { Id } from '@/core/types'
import { Bones, Rooms } from '@/ui/bones'
import { cx } from '@/ui/cx'
import type { Light } from './light'
import type { Scene, Theatre } from './theatre'
import s from './hall.module.css'

/** The hotel and its light. The public page and the set-up have them too, long before there is a hotel in the database. */
export const HallContext = createContext<{ theatre: Theatre; light: Light } | null>(null)
export function useHall() {
  const hall = use(HallContext)
  if (!hall) throw new Error('This belongs inside a HallContext')
  return hall
}

const STILL = '(prefers-reduced-motion: reduce)'
const SEEN = 'guest-ai opened'
/** Nobody has seen this hotel in this tab yet. */
function isNew(name: string): boolean {
  try {
    if (sessionStorage.getItem(SEEN) === name) return false
    sessionStorage.setItem(SEEN, name)
    return true
  } catch {
    return false
  }
}
/** A hotel has opened in this tab already, so the next page will most likely show it as it stands. */
export function hasOpened(): boolean {
  try {
    return sessionStorage.getItem(SEEN) !== null
  } catch {
    return true
  }
}
/** Whoever signs in again sees it open again. */
export function closeCurtain() {
  try {
    sessionStorage.removeItem(SEEN)
  } catch {
    // Then it was never opened.
  }
}
/** The hotel, and the light that falls out of it. Behind everything, once for the whole website. opens: with the opening, once for each hotel in this tab. */
export function Hall({ opens = '' }: { opens?: string }) {
  const { theatre, light } = useHall()
  const hotel = useRef<HTMLCanvasElement>(null)
  const beam = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const [a, b] = [hotel.current!, beam.current!]
    const still = matchMedia(STILL)
    let end = [theatre.start(a, still.matches, !!opens && isNew(opens)), light.start(b, still.matches)]
    // The engine keeps this for its whole life, so it starts again when somebody changes the setting.
    const again = () => {
      end.forEach(f => f())
      end = [theatre.start(a, still.matches), light.start(b, still.matches)]
    }
    still.addEventListener('change', again)
    return () => {
      still.removeEventListener('change', again)
      end.forEach(f => f())
    }
  }, [theatre, light, opens])
  return (
    <div className={s.hall} aria-hidden="true">
      <canvas ref={hotel} className={s.hotel} />
      <canvas ref={beam} className={s.beam} />
    </div>
  )
}

/** The place of the hotel on this page. The style decides where it is and how large, the scene what it shows. */
export interface HomeProps extends ComponentProps<'div'> {
  scene: Scene
  bind?: BindOptions
  /** Somebody has pressed a room. */
  onRoom?(room: Id): void
  /** Somebody has pressed something: a room, only a floor, or nothing. */
  onPick?(what: StageEvents['pick']): void
  /** Quiet rooms stand here until the living hotel is there. For places that nothing else fills in the meantime. */
  waits?: boolean
}
export function Home({ scene, bind, onRoom, onPick, waits, className, ...rest }: HomeProps) {
  const { theatre } = useHall()
  const el = useRef<HTMLDivElement>(null)
  const put = useRef<ReturnType<typeof theatre.put>>(null)
  const { hover = false, pick = !!(onRoom || onPick), turn = false, zoom = false } = bind ?? {}
  const press = useEffectEvent((what: StageEvents['pick']) => {
    onPick?.(what)
    if (what.room) onRoom?.(what.room)
  })
  useEffect(() => {
    if (!pick) return
    const home = el.current!
    const ends = [theatre.onPick(p => press(p)), theatre.onOver(room => void (home.style.cursor = room ? 'pointer' : ''))]
    return () => ends.forEach(end => end())
  }, [theatre, pick])
  // Only what stands in it counts, not that it was written anew.
  const now = JSON.stringify(scene)
  useLayoutEffect(() => {
    const home = theatre.put(el.current!, JSON.parse(now) as Scene, hover || pick || turn || zoom ? { hover, pick, turn, zoom } : null)
    put.current = home
    const sizes = new ResizeObserver(() => theatre.measure())
    sizes.observe(el.current!)
    return () => {
      sizes.disconnect()
      home.take()
      put.current = null
    }
    // The scene is only the first one here. The next effect brings the others.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theatre, hover, pick, turn, zoom])
  useLayoutEffect(() => put.current?.show(JSON.parse(now) as Scene), [now])
  return (
    <div {...rest} ref={el} className={cx(s.home, className)} aria-hidden="true">
      {waits && <Waits />}
    </div>
  )
}
function Waits() {
  const here = useStore(useHall().theatre.state, x => x.ready || x.off)
  return (
    <Bones className={cx(s.waits, here && s.here)}>
      <Rooms />
    </Bones>
  )
}

/** Light falls from a room onto this element. */
export function useFall(el: RefObject<HTMLElement | null>, room: Id | null) {
  const { light } = useHall()
  const put = useRef<ReturnType<typeof light.put>>(null)
  const first = useRef(room)
  useLayoutEffect(() => {
    if (!el.current) return
    const one = light.put(el.current, first.current)
    put.current = one
    let seen = false
    // It tells the size once at the beginning, and that is no change.
    const watch = new ResizeObserver(() => (seen ? light.measure() : (seen = true)))
    watch.observe(el.current)
    return () => {
      watch.disconnect()
      one.take()
      put.current = null
    }
  }, [light, el])
  useLayoutEffect(() => {
    first.current = room
    put.current?.from(room)
  }, [room])
}
