// The words that go to a guest. They never promise what may still change, such as the number of a room. Pure.
import { firstName } from '@/ai/button'
import { fullDay, sayTime } from '@/core/days'
import type { Look } from '@/core/look'
import type { Booking } from '@/core/types'
import { count, list, people } from '@/core/words'
import { span } from './lines'

/** There is a way to reach them. */
export function canWrite(l: Look, b: Booking): boolean {
  const g = l.guest(b)
  return !g.forgotten && (!!g.email || !!g.phone || l.h.by('threads', 'guest', g.id).length > 0)
}
/** all: what was booked together, for the same guest. */
export function confirmation(l: Look, all: readonly Booking[]): string {
  const [b] = all
  if (!b) return ''
  const same = all.every(x => x.from === b.from && x.to === b.to)
  // Ten rooms of the same kind stand there once.
  const kinds = new Map<string, number>()
  for (const x of all) {
    const kind = `${l.type(x.typeId).name}, ${people(x.people)}${same ? '' : `, ${span(l, x.from, x.to)}`}`
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
  }
  const each = [...kinds].map(([kind, n]) => (n > 1 ? `${n} times ${kind}` : kind)).join('; ')
  const what = each.length > 400 ? count(all.length, 'room') : each
  const total = all.reduce((sum, x) => sum + l.bill(x).charged, 0)
  const refs = list(all.map(x => String(x.ref)))
  return `Hello ${firstName(l.name(b))}, your booking${all.length > 1 ? 's' : ''} ${refs} at ${l.hotel.name} ${all.length > 1 ? 'are' : 'is'} confirmed: ${what}${same ? `, ${span(l, b.from, b.to)}, ${count(b.to - b.from, 'night')}` : ''}, ${l.money(total)} in total. Check-in is from ${sayTime(l.hotel.checkInFrom)}.`
}
/** A letter that somebody has changed, after the booking has changed as well: what is different in our words becomes different in theirs. null: they have written this part in their own way. */
export function carried(text: string, was: string, now: string): string | null {
  if (text.split(was).length === 2) return text.replace(was, () => now)
  const [old, next] = [was.split(' '), now.split(' ')]
  const least = Math.min(old.length, next.length)
  let [first, last] = [0, 0]
  while (first < least && old[first] === next[first]) first++
  while (last < least - first && old[old.length - 1 - last] === next[next.length - 1 - last]) last++
  // A number on its own may stand in two places. With the words around it, it does not.
  for (let more = 1; more <= Math.max(first, last); more++) {
    const [a, z] = [Math.max(0, first - more), Math.max(0, last - more)]
    const part = old.slice(a, old.length - z).join(' ')
    if (was.split(part).length !== 2) continue
    return text.split(part).length === 2 ? text.replace(part, () => next.slice(a, next.length - z).join(' ')) : null
  }
  return null
}
/** After a change of the days. */
export const newDates = (l: Look, b: Booking) =>
  `Hello ${firstName(l.name(b))}, your booking ${b.ref} at ${l.hotel.name} is from ${fullDay(b.from)} to ${fullDay(b.to)}, ${count(b.to - b.from, 'night')}. The price is ${l.money(l.bill(b).charged)}. We look forward to seeing you.`
