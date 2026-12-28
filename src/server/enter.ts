// The door of every page of the hotel: who is looking, and everything the page needs to begin.
import 'server-only'
import type { Route } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { prepared } from '@/ai/reader/prepared'
import type { Prepared } from '@/ai/types'
import { Look } from '@/core/look'
import { pageNamed, pagesFor } from '@/hotel/place'
import { whoHas } from './accounts'
import { renewDemo } from './demo'
import { readHotel } from './hotel'
import { startFor, type Start } from './read'
import { tokenFor } from './web'

/** cards: what needs somebody now. The browser works them out itself a moment later, but the first picture should have them already. */
export async function enter(demo: boolean): Promise<{ start: Start; path: string; cards: Prepared[] }> {
  const asked = await headers()
  const path = asked.get('x-path') ?? '/'
  const name = new URL(path, 'http://x').pathname.slice(demo ? 6 : 1)
  if (!pageNamed(name)) notFound()
  const me = await whoHas(tokenFor(asked, demo), demo)
  if (me && demo) await renewDemo(me.hotelId, { onlyIfOld: true })
  const start = me && (await startFor(me))
  if (!start) redirect((demo ? `/demo?to=${encodeURIComponent(path.slice(6))}` : `/sign-in?to=${encodeURIComponent(path)}`) as Route)
  // Whoever has no such page begins at their own.
  if (!pagesFor(start.me.role).some(s => s === name)) redirect(`${demo ? '/demo' : ''}/${pagesFor(start.me.role)[0]}` as Route)
  const h = await readHotel(start.me.hotelId)
  return { start, path, cards: h ? prepared(Look.at(h, start.now), start.me) : [] }
}
