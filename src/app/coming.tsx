'use client'
// Between two pages. Whoever presses a link and gets no answer within a moment sees the outline of the page that is coming. It is never seen when the next page is quick.
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { HotelBones } from '@/hotel/frame/bones'
import { pageNamed } from '@/hotel/place'
import { GOES } from '@/ui/goes'
import { DoorBones, FrontBones } from './public/bones'
import s from './coming.module.css'

/** So long nobody notices that they wait. */
const MOMENT = 250
/**
 * The address of the page that is waited for, or nothing. This is not a state of the component on purpose: React draws the next page in the
 * background while this one is still here, and a state that both of them change can lose the change of the page that is seen.
 */
const next = createStore<{ to: string }>(() => ({ to: '' }))

export function Coming() {
  const path = usePathname()
  const { to } = useStore(next)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = (to: string) => {
      const from = location.pathname
      clearTimeout(timer)
      // The pages inside a hotel change the address at once. Then nothing is being waited for.
      timer = setTimeout(() => location.pathname === from && next.setState({ to }), MOMENT)
    }
    const stop = () => {
      clearTimeout(timer)
      next.setState({ to: '' })
    }
    const press = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = e.target instanceof Element ? e.target.closest('a') : null
      if (!link?.href || link.target || link.download || link.dataset.stays !== undefined) return
      const to = new URL(link.href)
      if (to.origin === location.origin && to.pathname !== location.pathname) wait(to.pathname)
    }
    const goes = (e: Event) => wait(new URL((e as CustomEvent<string>).detail, location.href).pathname)
    // Somebody who comes back with the Back button finds the page as they left it.
    const back = (e: PageTransitionEvent) => e.persisted && stop()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && stop()
    addEventListener('click', press)
    addEventListener(GOES, goes)
    addEventListener('pageshow', back)
    addEventListener('popstate', stop)
    addEventListener('keydown', key)
    return () => {
      stop()
      removeEventListener('click', press)
      removeEventListener(GOES, goes)
      removeEventListener('pageshow', back)
      removeEventListener('popstate', stop)
      removeEventListener('keydown', key)
    }
    // Every page begins with nothing to wait for.
  }, [path])
  if (!to) return null
  const name = to.replace(/^\/demo(?=\/|$)/, '')
  const page = to.startsWith('/demo') && !name ? 'today' : pageNamed(name.slice(1))
  return (
    <div className={s.coming}>
      <p role="status" className="sr">
        One moment
      </p>
      {page ? <HotelBones page={page} /> : to === '/' ? <FrontBones /> : <DoorBones />}
    </div>
  )
}
