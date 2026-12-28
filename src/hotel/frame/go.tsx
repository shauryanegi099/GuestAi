'use client'
import type { ComponentProps, MouseEvent } from 'react'
import type { Screen } from '@/ai/types'
import { useApp, usePlace } from '../app'
import type { Params } from '../place'

/** A plain press, not one that wants a new tab or window. */
export const isPlain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

type Props = Omit<ComponentProps<'a'>, 'href'> & ({ to: Screen; params?: Params; open?: never } | { open: Params; to?: never; params?: never })
/** A link to a page, or to something that opens on this page. Everything a link can do works: a new tab, copying, going back. */
export function Go({ to, params, open, onClick, ...rest }: Props) {
  const { places } = useApp()
  usePlace()
  return (
    <a
      {...rest}
      href={to ? places.href(to, params) : places.hrefOpen(open!)}
      onClick={e => {
        onClick?.(e)
        if (e.defaultPrevented || !isPlain(e)) return
        e.preventDefault()
        if (to) places.go(to, params)
        else places.open(open!)
      }}
    />
  )
}
