// The day of one room, as the thin glasses draw it: who is in it, when it is prepared, when it is ready, and when the next guest comes.
import type { Minutes } from '@/core/days'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import type { TubePart } from '@/ui/tube'

/** The hotel day ends in the small hours of the next one. */
const END = 28 * 60

export interface RoomDay {
  parts: TubePart[]
  /** When the next guest comes. null: nobody else today. */
  comes: Minutes | null
}
/** Up to this time a scale of hours that begins now has to reach: past the last guest of today, and always some hours ahead. */
export function scaleEnd(l: Look): Minutes {
  const last = Math.max(l.time + 240, ...l.arriving().map(b => (b.eta ?? l.hotel.checkInFrom) + 30))
  return Math.max(l.time + 60, Math.min(END, Math.ceil(last / 60) * 60))
}

export function roomDay(l: Look, id: Id, to: Minutes): RoomDay {
  const room = l.room(id)
  if (!room) return { parts: [], comes: null }
  const now = l.time
  const inside = l.guestIn(id)
  const next = l.arriving().find(b => l.roomOf(b)?.id === id)
  const comes = next ? Math.min(to, Math.max(now, next.eta ?? l.hotel.checkInFrom)) : null
  // They stay, so nothing else happens in it today.
  if (inside && inside.to > l.today && inside.waitingSince === null) return { parts: [{ kind: 'occupied', from: now, to }], comes: null }
  // Nobody gets to it before cleaning ends, so it has no hour today.
  const job = room.cleanerId ? l.plan(room.cleanerId).find(j => j.room.id === id && !j.over) : undefined
  const parts: TubePart[] = []
  if (inside && inside.waitingSince === null) parts.push({ kind: 'occupied', from: now, to: Math.max(now, Math.min(to, job?.late ? job.from : l.leavesBy(inside))) })
  if (job && !(l.isReady(room) && !inside)) parts.push({ kind: 'service', from: Math.max(now, job.from), to: Math.min(to, job.to) })
  const ready = l.readyAt(room)
  const until = comes ?? to
  if (ready !== null && ready < until) parts.push({ kind: 'available', from: Math.max(now, ready), to: until })
  if (comes !== null) parts.push({ kind: 'coming', from: Math.max(comes, ready ?? comes), to })
  return { parts: parts.filter(p => p.to > p.from), comes }
}
