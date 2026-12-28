import { inPace } from '@/server/pace'
import { reportFor } from '@/server/read'
import { getAs, json, tooFast } from '@/server/web'

export const GET = getAs(async (me, q) => {
  const [from, to] = [Number(q.get('from')), Number(q.get('to'))]
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > 100_000 || to - from > 400) return json({ error: 'Not complete.' }, 400)
  return inPace(`report ${me.hotelId} ${me.id}`, 60) ? ((await reportFor(me, from, to)) ?? json({ error: 'Not for you.' }, 403)) : tooFast()
})
