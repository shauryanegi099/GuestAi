'use client'
// The keys that work everywhere. Everything here can also be done with the pointer.
import { useEffect, useEffectEvent } from 'react'
import { useApp, useMe } from '../app'
import { pagesFor } from '../place'

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)
/** "Cmd+Enter" or "Ctrl+Enter" */
export const keyName = (key: string) => (typeof navigator === 'undefined' || isMac() ? `Cmd+${key}` : `Ctrl+${key}`)

const writes = (el: Element | null) => !!el?.closest('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable=true]')
/** Whoever is filling something in means no page. Tables, lists to choose from, menus and the ways to pay use letters and digits themselves. */
const takesKeys = (el: Element | null) => !!el?.closest('input, textarea, select, [contenteditable=true], [role=grid], [role=listbox], [role=menu], [role=dialog], [data-keys]')
export const focusBox = () => document.getElementById('box')?.focus()
/** The dark button that belongs to the newest question. */
const dark = () => [...document.querySelectorAll<HTMLElement>('[data-go]')].filter(b => b.getClientRects().length > 0 && getComputedStyle(b).visibility === 'visible').at(-1)

export function useKeys({ undo, again, back, help }: { undo(): void; again(): void; back(): void; help(): void }) {
  const { places } = useApp()
  const me = useMe()
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return
    const el = e.target instanceof Element ? e.target : null
    const cmd = isMac() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
    const take = (f: () => void) => {
      e.preventDefault()
      // A key that is held down does something once.
      if (!e.repeat) f()
    }
    if (e.key === 'Escape') return back()
    if (cmd && !e.altKey) {
      if (e.key.toLowerCase() === 'k') return take(focusBox)
      if (e.key === 'Enter') return take(() => dark()?.click())
      if (e.key.toLowerCase() === 'z' && !writes(el)) return take(e.shiftKey ? again : undo)
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey || takesKeys(el)) return
    if (e.key === '/') return take(focusBox)
    if (e.key === '?') return take(help)
    if (e.key === 'n' && me.role !== 'cleaner') return take(() => places.open({ new: true }))
    // A page with nights goes to today. Everywhere else it is the way to the first page.
    if (e.key === 't') return take(() => window.dispatchEvent(new Event('guest-ai:today', { cancelable: true })) && places.go(pagesFor(me.role)[0]!))
    if (e.key === 'a' && pagesFor(me.role).includes('chat')) return take(() => places.go('chat'))
    const page = /^[1-9]$/.test(e.key) ? pagesFor(me.role)[Number(e.key) - 1] : undefined
    if (page) take(() => places.go(page))
  })
  useEffect(() => {
    const on = (e: KeyboardEvent) => press(e)
    document.addEventListener('keydown', on)
    return () => document.removeEventListener('keydown', on)
  }, [])
}
