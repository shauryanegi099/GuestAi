// What an answer of Guest AI opens: the words of its button, and the address that belongs to it.
import type { Context, Reply, Screen, Show } from '@/ai/types'
import { iso } from '@/core/days'
import type { Look } from '@/core/look'
import type { Role } from '@/core/types'
import { NAMES, pagesFor, type Params, type Place } from './place'

/** The nights that an answer is about, as the address of a page has them. */
export function nightsAt(page: Screen, { from, to }: Show): Params {
  if (from === undefined) return {}
  if (page === 'reports' || page === 'payments') return { from: iso(from), to: iso((to ?? from + 1) - 1) }
  return page === 'calendar' || page === 'prices' ? { day: iso(from) } : page === 'rooms' ? { night: iso(from) } : {}
}
/** The page that an answer is about. null: none, or one that this person does not have. */
export function pageOf(show: Show, role: Role): Screen | null {
  const page = show.screen ?? (show.thread ? 'messages' : null)
  return page && pagesFor(role).includes(page) ? page : null
}
/** The words of the button below an answer. null: it is on the screen already, or this person does not have the page. */
export function opens({ show }: Reply, { look, role, page, params, nights }: Place & { look: Look; role: Role; nights: Context['nights'] }): string | null {
  const b = show?.booking ? look.booking(show.booking) : undefined
  if (b) return String(b.ref) === params.b ? null : `Open ${look.name(b)}`
  const screen = show?.screen && pagesFor(role).includes(show.screen) ? show.screen : null
  if (!show || !screen) return null
  if (screen !== page) return `Open ${NAMES[screen]}`
  // This page is open, but it shows other nights, or another place of it.
  if (show.from !== undefined) {
    const { from, to = from + 1 } = show
    const same = nights ? nights.from === from && nights.to === to : nightsAt(screen, show).day === params.day
    return same ? null : to - from === 1 ? 'Show this night' : 'Show these nights'
  }
  if (!show.at || Object.entries(show.at).every(([k, v]) => params[k] === v)) return null
  return screen === 'record' && !show.at.tab ? 'Show only these' : 'Show it'
}
