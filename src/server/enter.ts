// The door of every page of the hotel: who is looking, and everything the page needs to begin.
import 'server-only'
import type { Route } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { prepared } from '@/ai/reader/prepared'
import type { Prepared, Screen } from '@/ai/types'
import { Look } from '@/core/look'
import { pageNamed, pagesFor } from '@/hotel/place'
import { whoHas, type Me } from './accounts'
import { renewDemo } from './demo'
import { readHotel } from './hotel'
import { startFor, type Start } from './read'
import { tokenFor } from './web'

export interface Guest {
  me: Me
  demo: boolean
  /** The address as it was asked for. */
  path: string
  page: Screen
}
const door = (demo: boolean, path: string) => (demo ? `/demo?to=${encodeURIComponent(path.slice(6))}` : `/sign-in?to=${encodeURIComponent(path)}`) as Route

/** Who is looking, and at which page. Whoever may not be here is led elsewhere now: once the first piece of a page is on its way, that is not possible any more. */
export async function admit(demo: boolean): Promise<Guest> {
  const asked = await headers()
  const path = asked.get('x-path') ?? '/'
  const page = pageNamed(new URL(path, 'http://x').pathname.slice(demo ? 6 : 1))
  if (!page) notFound()
  const me = await whoHas(tokenFor(asked, demo), demo)
  if (!me) redirect(door(demo, path))
  // Whoever has no such page begins at their own.
  if (!pagesFor(me.role).includes(page)) redirect(`${demo ? '/demo' : ''}/${pagesFor(me.role)[0]}` as Route)
  return { me, demo, path, page }
}
/** cards: what needs somebody now. The browser works them out itself a moment later, but the first picture should have them already. */
export async function begin({ me, demo, path }: Guest): Promise<{ start: Start; path: string; cards: Prepared[] }> {
  if (demo) await renewDemo(me.hotelId, { onlyIfOld: true })
  const start = await startFor(me)
  if (!start) redirect(door(demo, path))
  const h = await readHotel(start.me.hotelId)
  return { start, path, cards: h ? prepared(Look.at(h, start.now), start.me) : [] }
}
