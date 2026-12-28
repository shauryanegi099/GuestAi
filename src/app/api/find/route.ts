import { inPace } from '@/server/pace'
import { find } from '@/server/read'
import { getAs, tooFast } from '@/server/web'

export const GET = getAs(async (me, q) =>
  inPace(`find ${me.hotelId} ${me.id}`, 120) && inPace(`find ${me.hotelId}`, 1500) ? find(me, { text: q.get('q')?.slice(0, 200), id: q.get('id')?.slice(0, 80) }) : tooFast(),
)
