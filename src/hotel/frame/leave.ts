// Nothing on a page disappears in one cut. Before another page is drawn, or another view of it, a picture of the old one is taken: it fades while the new one comes, and the sheet of an open booking slides out as fast as the hotel comes back. It is only a picture, nobody can press or read it.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { still } from '@/ui/still'
import type { Place, Places } from '../place'
import s from './frame.module.css'

/** Milliseconds: a page goes, the words of an open booking go, another page comes. */
const [PAGE, WORDS, COMES] = [170, 130, 420]
/** A larger page takes longer to copy than anybody would see it. */
const MOST = 3200
const OPENS = ['b', 'room', 'new']
const opensOn = ({ params }: Place) => OPENS.find(k => k in params) ?? null

/** The curve and the time of the 3D hotel, from tokens.css. */
export function withHotel(): { duration: number; easing: string } {
  const css = getComputedStyle(document.documentElement)
  return { duration: parseFloat(css.getPropertyValue('--with-for')) * 1000 || 1340, easing: css.getPropertyValue('--with').trim() || 'ease-out' }
}

/** A copy that looks the same and does nothing. */
function copyOf(el: HTMLElement): HTMLElement | null {
  if (el.getElementsByTagName('*').length > MOST) return null
  const copy = el.cloneNode(true) as HTMLElement
  // A drawing finds its own colours and edges by their ids, so it keeps them.
  for (const x of [copy, ...copy.querySelectorAll('[id], [name], [autofocus]')]) if (!x.closest('svg')) for (const a of ['id', 'name', 'autofocus']) x.removeAttribute(a)
  return copy
}
/** What was scrolled inside it stays where it was. */
function scrollLike(copy: HTMLElement, el: HTMLElement) {
  const [to, from] = [copy.getElementsByTagName('*'), el.getElementsByTagName('*')]
  const far: [Element, number, number][] = []
  for (let i = 0; i < from.length; i++) {
    const { scrollLeft, scrollTop } = from[i]!
    if (scrollLeft || scrollTop) far.push([to[i]!, scrollLeft, scrollTop])
  }
  for (const [x, left, top] of far) x?.scrollTo({ left, top, behavior: 'instant' })
}
/** How far the sheet of an open booking is out at the moment, as a share of its width. */
function outOf(pool: Element | null | undefined): number {
  if (!pool) return 1
  const { transform } = getComputedStyle(pool)
  return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41 / Math.max(1, (pool as HTMLElement).offsetWidth)
}

export function useLeaving(frame: RefObject<HTMLElement | null>, main: RefObject<HTMLElement | null>, places: Places) {
  useEffect(() => {
    let was = places.get()
    let last: HTMLElement | null = null
    const end = places.subscribe(() => {
      const [from, now] = [was, (was = places.get())]
      const [open, next] = [opensOn(from), opensOn(now)]
      const box = frame.current
      if (!box || still() || innerWidth <= 720) return
      const sheet = open ? box.querySelector<HTMLElement>('[data-open-sheet]') : null
      const pool = (sheet ?? last)?.querySelector('[data-pool]')
      // One that is still on its way in or out goes on from where it is.
      box.style.setProperty('--sheet-from', `${(outOf(pool) * 100).toFixed(1)}%`)
      const other = from.page !== now.page
      const closes = !!open && !next
      const page = main.current
      // A part that belongs to one view of the page only, like the list of the rooms
      const part = !other && !open && !next && from.params.view !== now.params.view ? page?.querySelector<HTMLElement>('[data-leaves]') : null
      if (!other && !closes && !part) {
        if (next && !open) last?.remove()
        return
      }
      last?.remove()
      const ghost = document.createElement('div')
      ghost.className = `${s.frame} ${s.ghost}`
      ghost.inert = true
      ghost.setAttribute('aria-hidden', 'true')
      for (const k of ['data-kind', 'data-page', 'data-open']) {
        const v = box.getAttribute(k)
        if (v !== null) ghost.setAttribute(k, v)
      }
      const ends: Promise<unknown>[] = []
      const pairs: [HTMLElement, HTMLElement][] = []
      const goes = other ? page : part
      if (goes && getComputedStyle(goes).visibility !== 'hidden') {
        const copy = copyOf(goes)
        if (copy) {
          const { left, top, width, height } = goes.getBoundingClientRect()
          Object.assign(copy.style, { position: 'absolute', inset: 'auto', left: `${left}px`, top: `${top}px`, width: `${width}px`, ...(part && { height: `${height}px` }) })
          ghost.append(copy)
          pairs.push([copy, goes])
        }
      }
      if (sheet && !next) {
        const copy = copyOf(sheet)
        if (copy) {
          ghost.append(copy)
          pairs.push([copy, sheet])
        }
      }
      if (!pairs.length) return
      box.append(ghost)
      for (const [copy, el] of pairs) {
        scrollLike(copy, el)
        if (el === goes) {
          ends.push(copy.animate([{ opacity: getComputedStyle(goes).opacity }, { opacity: 0 }], { duration: PAGE, easing: 'ease-out', fill: 'forwards' }).finished)
          continue
        }
        const out = outOf(el.querySelector('[data-pool]'))
        const sheetOf = copy.querySelector('[data-pool]')
        if (sheetOf) ends.push(sheetOf.animate([{ transform: `translateX(${out * 100}%)` }, { transform: 'translateX(100%)' }], { ...withHotel(), fill: 'forwards' }).finished)
        for (const x of copy.querySelectorAll<HTMLElement>('[data-words]')) ends.push(x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: WORDS, easing: 'ease-out', fill: 'forwards' }).finished)
      }
      last = ghost
      void Promise.allSettled(ends).then(() => {
        ghost.remove()
        if (last === ghost) last = null
      })
    })
    return () => {
      end()
      last?.remove()
    }
  }, [frame, main, places])
}

const never = () => () => {}
/** Another page comes: it appears while the hotel is on its way, and its parts rise the last few pixels one after the other. The first page of a visit stands there at once. */
export function useComing(main: RefObject<HTMLElement | null>, page: string | null) {
  // True only while a page that the server has drawn wakes up.
  const drawn = useSyncExternalStore(never, () => false, () => true)
  const [first] = useState(drawn)
  const shown = useRef<string | null | undefined>(first ? page : undefined)
  useLayoutEffect(() => {
    if (shown.current === page) return
    shown.current = page
    const el = main.current!
    if (still()) return
    const all = [el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: COMES, delay: 50, easing: 'cubic-bezier(.3, 0, .3, 1)', fill: 'backwards' })]
    if (innerWidth > 720)
      el.querySelectorAll('[data-rise]').forEach((x, i) => {
        all.push(x.animate([{ transform: 'translateY(18px)' }, { transform: 'none' }], { ...withHotel(), duration: 900, delay: 50 + i * 45, fill: 'backwards' }))
      })
    return () => all.forEach(a => a.cancel())
  }, [main, page])
}
