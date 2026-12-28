import { jobsIn } from '@/core/entries'
import { entriesFor } from '@/core/view'
import { query } from '@/server/db'
import { readLog } from '@/server/hotel'
import { getAs } from '@/server/web'

// before and id: the last entry that the browser has already. booking or room: only what happened to this one. who: only what this colleague did, or "ai". what: only one kind of thing. until: only what was done before this moment.
export const GET = getAs(async (me, q) => {
  const [booking, room, who, what] = ['booking', 'room', 'who', 'what'].map(k => q.get(k)?.slice(0, 80) || undefined)
  // Housekeeping knows nothing of bookings.
  if (booking && me.role === 'cleaner') return { entries: [] }
  const whole = (k: string, most: number) => {
    const n = Number(q.get(k))
    return Number.isSafeInteger(n) && n > 0 && n < most ? n : undefined
  }
  const version = whole('before', 2 ** 31)
  const after = version ? { version, id: (q.get('id') ?? '').slice(0, 80) } : undefined
  const ai = who === 'ai'
  return { entries: entriesFor(me.role, await readLog({ query }, me.hotelId, { most: 60, role: me.role, after, about: booking ?? room, only: ai ? 'ai' : undefined, by: ai ? undefined : who, jobs: what ? jobsIn(what) : undefined, until: whole('until', 2 ** 53) })) }
})
