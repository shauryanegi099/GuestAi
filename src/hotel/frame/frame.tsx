'use client'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTour } from '@/guide/tour-store'
import { useApp, useLoads, useMe, usePlace } from '../app'
import { NAMES, pagesFor } from '../place'
import { SCREEN } from '../screens'
import { Hall } from '../theatre/hall'
import { Dock } from './dock'
import { Head } from './head'
import { Keys } from './help'
import { useKeys } from './keys'
import { useComing, useLeaving } from './leave'
import { Open } from './open'
import s from './frame.module.css'

/** Only who is being shown around needs it. */
const Tour = lazy(() => import('@/guide/tour'))

/** Where the eyes and the cursor go when another page is chosen, or something opens on it and closes again. */
function useArrive(main: RefObject<HTMLElement | null>, open: string | null) {
  const { places } = useApp()
  const { page } = usePlace()
  const from = useRef<{ el: HTMLElement; at: number; list: Element | null } | null>(null)
  useEffect(() => {
    document.title = `${page ? NAMES[page] : 'Nothing here'} | Guest AI`
  }, [page])
  useLayoutEffect(() => {
    const el = main.current!
    if (open) {
      // What was on the page stays where it was while it fades.
      el.style.setProperty('--was', `${-window.scrollY}px`)
      const was = document.activeElement
      if (was instanceof HTMLElement && el.contains(was)) {
        const list = was.closest('[data-rows]')
        from.current = { el: was, list, at: list ? [...list.querySelectorAll('[data-row]')].indexOf(was) : -1 }
      }
      window.scrollTo(0, 0)
      return
    }
    window.scrollTo(0, page ? places.scrolled(page) : 0)
    // A long list draws the rows of this place before the first picture.
    document.dispatchEvent(new Event('scroll'))
    const back = from.current
    from.current = null
    if (!back || (document.activeElement && document.activeElement !== document.body)) return
    // The guest may have left the list in the meantime. Then the next one is right.
    const rows = back.list?.isConnected ? [...back.list.querySelectorAll<HTMLElement>('[data-row]')] : []
    const to = back.el.isConnected ? back.el : (rows[Math.min(back.at, rows.length - 1)] ?? null)
    to?.focus({ preventScroll: true })
  }, [main, places, page, open])
}

export function Frame() {
  const { places, store, talk } = useApp()
  const { page, params } = usePlace()
  const me = useMe()
  const loads = useLoads()
  const main = useRef<HTMLElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [help, setHelp] = useState(false)
  const toured = useTour(t => t.at !== null)
  useEffect(() => useTour.getState().wake(), [])
  // Which booking it is does not matter here: from one to the next the frame stays as it is.
  const open = 'b' in params ? 'booking' : 'room' in params ? 'room' : 'new' in params ? 'new' : null
  useLeaving(frame, main, places)
  useArrive(main, open)
  useComing(main, page)
  const back = useCallback(() => {
    if (talk.state.getState().open !== null) return talk.show(null)
    if ('line' in places.get().params) return places.set({ line: null })
    places.close()
  }, [talk, places])
  useKeys({
    undo: () => window.dispatchEvent(new Event('guest-ai:undo')),
    again: () => void store.again(),
    back,
    help: () => setHelp(true),
  })
  useEffect(() => {
    talk.see({ screen: page ?? undefined })
  }, [talk, page])
  const Screen = page && pagesFor(me.role).includes(page) ? SCREEN[page] : null
  return (
    <>
      <button type="button" className={s.skip} onClick={() => main.current?.focus()}>
        To the work
      </button>
      <button type="button" className={s.skip} onClick={() => document.getElementById('box')?.focus()}>
        To the box
      </button>
      <Hall opens={me.hotelId} />
      <div ref={frame} className={s.frame} data-kind={page === 'rooms' ? 'hotel' : 'work'} data-page={page ?? undefined} data-open={open ?? undefined}>
        <Head />
        <main ref={main} className={s.main} tabIndex={-1} aria-label={page ? NAMES[page] : undefined}>
          {Screen && <Screen key={`${page} ${loads}`} />}
        </main>
        {open && <Open key={loads} what={open} />}
        <Dock />
      </div>
      <p role="status" className="sr">
        {page && NAMES[page]}
      </p>
      {help && <Keys onClose={() => setHelp(false)} />}
      {toured && (
        <Suspense>
          <Tour />
        </Suspense>
      )}
    </>
  )
}
