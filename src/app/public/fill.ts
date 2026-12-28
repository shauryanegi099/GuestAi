// The state of every room in one short text, one letter for each room in the order of the list. Fourteen nights would otherwise be longer than the rest of the page.
import type { Id, RoomState } from '@/core/types'

const LETTER = { occupied: 'o', available: 'a', service: 's', closed: 'c' } as const satisfies Record<RoomState, string>
const STATE: Readonly<Record<string, RoomState>> = Object.fromEntries(Object.entries(LETTER).map(([state, letter]) => [letter, state as RoomState]))

export const pack = (states: readonly RoomState[]) => states.map(s => LETTER[s]).join('')
export const unpack = (rooms: readonly { id: Id }[], fill: string): Record<Id, RoomState> => Object.fromEntries(rooms.map((r, i) => [r.id, STATE[fill[i] ?? ''] ?? 'available']))

export type Counts = Record<RoomState, number>
export function countsOf(fill: string): Counts {
  const n: Counts = { occupied: 0, available: 0, service: 0, closed: 0 }
  for (const letter of fill) n[STATE[letter] ?? 'available']++
  return n
}
