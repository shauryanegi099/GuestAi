import type { Saved } from '@/core/types'
import { savedFor } from '@/core/view'
import { whoHas } from '@/server/accounts'
import { db } from '@/server/db'
import { live, news, type Gate } from '@/server/live'
import { inDemo, tokenIn } from '@/server/web'

/** Who is asking, how far their hotel is, and what they may see of a change. */
const gate: Gate = async request => {
  const me = await whoHas(tokenIn(request), inDemo(request))
  if (!me) return null
  const hotel = await db.of('hotels').one({ _id: me.hotelId }, { fields: { version: 1 } })
  return hotel ? { hotel: me.hotelId, version: hotel.version, person: me.id, session: me.session, kind: me.role, view: body => savedFor(me.role, body as Saved) } : null
}

/** A browser that asks wants an answer. One that listens wants a line that stays open. */
export const GET = (request: Request) => (request.headers.get('accept')?.includes('application/json') ? news(request, gate) : live(request, gate))
// Otherwise Next answers it with GET, and nobody reads that line.
export const HEAD = GET
