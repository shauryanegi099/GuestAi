// Can these changes be put into this hotel? No means that something was missed, and a fresh copy is needed.
import type { HotelState } from './state'
import type { Change, Id, Table } from './types'

const PARENTS: { [T in Table]?: Record<string, Table> } = {
  rooms: { typeId: 'types', cleanerId: 'staff', cleanedBy: 'staff' },
  bookings: { guestId: 'guests', typeId: 'types' },
  stays: { roomId: 'rooms', bookingId: 'bookings' },
  lines: { bookingId: 'bookings', voids: 'lines', of: 'lines' },
  notes: { bookingId: 'bookings' },
  notices: { roomId: 'rooms' },
  threads: { guestId: 'guests' },
  messages: { threadId: 'threads' },
  rates: { typeId: 'types' },
}

export function fits(h: HotelState, changes: readonly Change[]): boolean {
  const added = new Set(changes.filter(c => !c.was && c.now).map(c => `${c.t} ${c.id}`))
  return changes.every(c => {
    if (c.was && !h.get(c.t, c.id)) return false
    if (!c.now) return true
    const row = c.now as unknown as Record<string, Id | null>
    return Object.entries(PARENTS[c.t] ?? {}).every(([field, t]) => row[field] === null || !!h.get(t, row[field]) || added.has(`${t} ${row[field]}`))
  })
}
