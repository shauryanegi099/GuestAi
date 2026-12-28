'use client'
// Everything about a bar in one line above it: when the pointer rests there, or at once with the keyboard. It never takes a press.
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { createPortal } from 'react-dom'
import type { Id } from '@/core/types'
import { useApp } from '../app'
import { useAwake } from '../use-media'
import s from './tag.module.css'

/** Whoever only crosses the page with the mouse should not see one after the other. */
const REST = 300
const GAP = 7

export interface TagHandle {
  /** room: it is shown in the 3D hotel as well. now: without waiting. */
  over(bar: Element, text: string, room: Id | null, now?: boolean): void
  hide(): void
}
export function Tag({ ref }: { ref: Ref<TagHandle> }) {
  const { theatre } = useApp()
  const awake = useAwake()
  const el = useRef<HTMLDivElement>(null)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  useImperativeHandle(ref, () => {
    const hide = () => {
      clearTimeout(wait.current)
      const tag = el.current
      if (!tag || tag.hidden) return
      tag.hidden = true
      theatre.point(null)
    }
    return {
      hide,
      over(bar, text, room, now = false) {
        clearTimeout(wait.current)
        const show = () => {
          const tag = el.current
          if (!tag || !bar.isConnected) return
          tag.textContent = text
          tag.hidden = false
          // The name is always on the screen, also when the bar begins far outside.
          const [b, name] = [bar.getBoundingClientRect(), (bar.firstElementChild ?? bar).getBoundingClientRect()]
          const x = Math.max(8, Math.min(name.left - 10, innerWidth - tag.offsetWidth - 8))
          const y = b.top - tag.offsetHeight - GAP
          tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y < 4 ? b.bottom + GAP : y)}px)`
          theatre.point(room)
        }
        // From one bar to the next there is no more waiting.
        if (now || el.current?.hidden === false) show()
        else wait.current = setTimeout(show, REST)
      },
    }
  }, [theatre])
  useEffect(
    () => () => {
      clearTimeout(wait.current)
      theatre.point(null)
    },
    [theatre],
  )
  return awake && createPortal(<div ref={el} hidden className={s.tag} aria-hidden="true" />, document.body)
}
