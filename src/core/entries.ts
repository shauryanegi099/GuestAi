// What stands in the record after something was done, and what it was about. The server, the browser and the demo hotel write it with the same words.
import { same } from './jobs/kit'
import { JOBS } from './jobs'
import type { Group } from './jobs/kit'
import type { Done } from './run'
import type { HotelState } from './state'
import type { Blocked, Change, Entry, Id } from './types'

export type Draft = Pick<Entry, 'id' | 'lines' | 'jobs' | 'undo' | 'undoes'> & { changes: Change[] }

/** One entry for everything that can be taken back together, and one for each thing that cannot be taken back. */
export function entriesOf(done: readonly Done[], seed: string): Draft[] {
  const soft = done.filter(d => !d.final)
  const groups = [...(soft.length ? [soft] : []), ...done.filter(d => d.final).map(d => [d])]
  return groups.map((g, i) => ({ id: i ? `${seed}+${i}` : seed, lines: g.map(d => d.past), jobs: g.map(d => d.job), undo: g[0]!.final ? 'final' : 'yes', undoes: null, changes: g.flatMap(d => d.changes) }))
}

/** Every booking, guest, conversation and room that these changes touched. after: the hotel with them in it. Then the rooms of these bookings belong to it as well: who came and what they paid is a part of the story of their room. */
export function aboutOf(changes: readonly Change[], after?: HotelState): Id[] {
  const all = changes.flatMap(c => [
    ...(['bookings', 'guests', 'threads', 'rooms'].includes(c.t) ? [c.id] : []),
    ...[c.was, c.now].flatMap(r => ['bookingId', 'guestId', 'threadId', 'roomId'].flatMap(k => (r as Partial<Record<string, Id>> | null)?.[k] ?? [])),
  ])
  const theirs = after ? [...new Set(all)].flatMap(id => after.by('stays', 'booking', id).map(s => s.roomId)) : []
  return [...new Set([...all, ...theirs])]
}
/** Which of these, newest first, is in the way of taking an older one back. */
export function inTheWay<T extends { changes: readonly Change[] }>(newer: readonly T[], { t, id, key, booking }: Blocked): T | undefined {
  const of = (row: unknown, k: string) => (row as Record<string, unknown> | null)?.[k]
  // A line on a bill is never changed. Another line takes it back.
  return newer.find(x => x.changes.some(c => c.t === t && (c.id === id ? !key || !same(of(c.was, key), of(c.now, key)) : t === 'lines' && !!booking && of(c.now, 'bookingId') === booking)))
}
/** A new building is about all rooms. So many of them travel with an entry. */
export const FEW = 400

/** The kinds of things that are done in a hotel, in the order in which people look for them. */
export const GROUPS: readonly Group[] = ['Guests', 'Money', 'Rooms', 'Messages', 'Prices', 'Hotel']
/** The names of everything of one kind, as they stand in an entry. How people sign in belongs to the hotel, although it is no job. */
export const jobsIn = (group: string): string[] => [...Object.entries(JOBS).flatMap(([name, j]) => (j.group === group ? [name] : [])), ...(group === 'Hotel' ? ['signIn'] : [])]
