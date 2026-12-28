import { inPace } from '@/server/pace'
import { nightsFor } from '@/server/read'
import { getAs, json, tooFast } from '@/server/web'

// One month at a time, from before what the browser knows from the start.
export const GET = getAs(async (me, q) => {
  const [from, to] = [Number(q.get('from')), Number(q.get('to'))]
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > 100_000 || to - from > 31) return json({ error: 'Not complete.' }, 400)
  return inPace(`nights ${me.hotelId} ${me.id}`, 120) ? ((await nightsFor(me, from, to)) ?? json({ error: 'Not for you.' }, 403)) : tooFast()
})
