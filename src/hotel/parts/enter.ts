'use client'
import type { KeyboardEvent } from 'react'

const dark = (from: HTMLElement) => from.closest('section')?.querySelector<HTMLElement>('[data-foot] [data-go]')
/** Enter in a field of one line, and nobody else wanted it. */
export const plainEnter = (e: KeyboardEvent<HTMLElement>) =>
  e.key === 'Enter' && !e.defaultPrevented && !e.repeat && !e.nativeEvent.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.target instanceof HTMLInputElement

/** Enter goes on to the next field, and from the last one to the dark button of the panel. It never presses it: what it does is read first. */
export function enterGoesOn(e: KeyboardEvent<HTMLElement>) {
  if (!plainEnter(e)) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('input:not([type="radio"]), input:checked, textarea')].filter(x => x.offsetParent && !x.closest('[inert]'))
  ;(all[all.indexOf(e.target as HTMLElement) + 1] ?? dark(e.currentTarget))?.focus()
}
/** Enter goes to the dark button at once. */
export function enterGoesDown(e: KeyboardEvent<HTMLElement>) {
  const to = plainEnter(e) && dark(e.currentTarget)
  if (!to) return
  e.preventDefault()
  to.focus()
}
