'use client'
// The bar that follows the hand. It lies above everything, at a place of the screen and not of the page.
import { useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from 'zustand'
import { cx } from '@/ui/cx'
import type { Hand } from './carry'
import s from './calendar.module.css'

export function Held({ hand }: { hand: Hand }) {
  const held = useStore(hand.state, h => h.held)
  const is = useStore(hand.state, h => h.is)
  const shows = useCallback((el: HTMLElement | null) => hand.shows(el), [hand])
  return (
    held &&
    createPortal(
      <div ref={shows} className={cx(s.held, is !== 'held' && s.lands)} aria-hidden="true">
        <i className={s.shape} />
        <span>{held.bar.text}</span>
      </div>,
      document.body,
    )
  )
}
