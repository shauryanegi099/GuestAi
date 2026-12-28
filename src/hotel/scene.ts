// Which rooms something is about, so that the hotel can show it while somebody reads the words.
import type { Show } from '@/ai/types'
import type { Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'

export interface Stage {
  only: Id[]
  /** Somebody would go from one room to another. */
  move: { from: Id; to: Id } | null
  /** Whose stay it is about, for the calendar. */
  bookings?: Id[]
  /** What would be done. */
  steps?: readonly Step[]
}

export function stageOf(l: Look, steps: readonly Step[]): Stage {
  const only = new Set<Id>()
  const bookings = new Set<Id>()
  const moves: { from: Id; to: Id }[] = []
  const roomOf = (booking: unknown) => {
    const b = typeof booking === 'string' ? l.booking(booking) : undefined
    return b ? l.roomOf(b)?.id : undefined
  }
  for (const s of steps) {
    const a = s.args as { booking?: unknown; room?: unknown; a?: unknown; b?: unknown }
    for (const id of [a.booking, a.a, a.b]) if (typeof id === 'string' && l.booking(id)) bookings.add(id)
    const now = roomOf(a.booking)
    const room = typeof a.room === 'string' && l.room(a.room) ? a.room : undefined
    if (now && room && now !== room && s.job !== 'block') moves.push({ from: now, to: room })
    const pair = s.job === 'swapRooms' ? [roomOf(a.a), roomOf(a.b)] : []
    for (const id of [now, room, ...pair]) if (id) only.add(id)
  }
  // Two lines at once would be a tangle.
  return { only: [...only], move: moves.length === 1 ? moves[0]! : null, bookings: [...bookings], steps }
}
/** The rooms that an answer or a card points to. */
export function stageFor(l: Look, show: Show | undefined): Stage {
  const b = show?.booking ? l.booking(show.booking) : undefined
  const own = b && l.roomOf(b)?.id
  return { only: [...new Set([...(show?.rooms ?? []), ...(own ? [own] : [])])], move: null, ...(b && { bookings: [b.id] }) }
}
