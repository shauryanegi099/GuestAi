// Orders for a whole floor: who cleans it, that it is clean, and closing it for a while.
import type { Room } from '@/core/types'
import { count } from '@/core/words'
import { isLeft, isOpen, toClean } from './about-rooms'
import { mark, pleaseClean } from './cleaning'
import { give } from './crew'
import type { Fit } from './grammar'
import { rows, say, staffIn, stop } from './help'
import { close, reopen } from './rooms'
import { order, wish, type Rule } from './rule'
import type { Talk } from './talk'

/** More rooms than this in one order are more than anybody can look over before they say yes. */
const MOST = 40
const WHOLE = '([all|whole|entire] FLOOR|[all] [my] [dirty] rooms (on|of) [whole|entire] FLOOR)'

/** The rooms of the floor that an order is about. none: what is said when there are none, as in "No room on floor 2 is closed." */
function onFloor(t: Talk, f: Fit, fits: (r: Room) => boolean, none: string): Room[] {
  const floor = f.the('FLOOR')
  const all = t.look.rooms.filter(r => r.floor === floor)
  if (!all.length) return stop(`There are no rooms on floor ${floor}.`, { show: { screen: 'rooms' } })
  const rooms = all.filter(fits)
  if (!rooms.length) return stop(`No room on floor ${floor} ${none}.`, { show: { rooms: all.map(r => r.id) } })
  return rooms.length > MOST ? stop(`${count(rooms.length, 'room')} at once is too much. Say which ones.`) : rooms
}
/** What nobody has begun to clean, whoever has it on a list. */
function notBegun(t: Talk, f: Fit): Room[] {
  const all = new Set(toClean(t.look))
  return onFloor(t, f, r => r.clean !== 'cleaning' && all.has(r), 'has to be cleaned now')
}

export const floorRules: Rule[] = [
  // "Amira takes floor 1 and Joel floor 2" is how many mornings begin.
  order(`
    (give|assign|pass|hand|move) ${WHOLE} to STAFF
    (give|assign) STAFF ${WHOLE}
    STAFF (does|do|takes|take|cleans|gets|will do|will take|will clean|should do|should clean|should take|can do|can take|can clean) ${WHOLE} [today]
    let STAFF (do|clean|take|have) ${WHOLE} [today]
    put STAFF on FLOOR [today]
    FLOOR (goes to|is for|to|for) STAFF [today]
  `, (f, t) => give(t, notBegun(t, f), staffIn(t, f.the('STAFF')))),
  wish('STAFF [is on|am on|works on|starts on|has] FLOOR [today]', (f, t) => give(t, notBegun(t, f), staffIn(t, f.the('STAFF')))),
  // Nobody was named. Whoever has the shortest list gets what nobody has yet.
  wish(`
    clean ${WHOLE} [today]
    ${WHOLE} (must|should|has to|have to|needs to|need to) be cleaned [today]
    ${WHOLE} (needs|need) cleaning [today]
  `, (f, t) => {
    // "Clean rooms on floor 1" asks for a list of them.
    if (f.said(t, 'clean') && f.said(t, 'rooms') && !f.said(t, 'the', 'all')) return null
    const rooms = onFloor(t, f, r => r.clean === 'dirty', 'has to be cleaned now')
    const free = rooms.filter(r => !r.cleanerId)
    if (free.length) return pleaseClean(t, free)
    return say(`${count(rooms.length, 'room')} on floor ${f.the('FLOOR')} ${rooms.length === 1 ? 'is' : 'are'} on a cleaning list already.`, { ...rows(rooms, r => ({ text: `Room ${r.number}`, sub: t.look.cleanerOf(r)!.name, room: r.id })), show: { screen: 'housekeeping', rooms: rooms.map(r => r.id) } })
  }),
  wish(`
    ${WHOLE} (is|are) [all] [already] (clean|cleaned|done|finished|ready) [now]
    (i|we) [have|am|are] (finished|cleaned|did|done|done with|finished with) ${WHOLE}
    STAFF [has|is] (finished|cleaned|did|done|done with|finished with) ${WHOLE}
    (mark|set) ${WHOLE} [as|to] (clean|cleaned|done|finished|ready)
  `, (f, t) => {
    const mine = (r: Room) => t.by.role !== 'cleaner' || r.cleanerId === t.by.id
    // A room that somebody leaves today is not clean before they are gone.
    return mark(t, onFloor(t, f, r => isOpen(r) && !!r.cleanerId && mine(r) && !isLeft(t.look, r), t.by.role === 'cleaner' ? 'is on your list' : 'has to be cleaned now'), 'clean')
  }),
  wish(`
    (close|block|shut) ${WHOLE} [on|for] STAY [(for|because of|because|due to) TEXT]
    (close|block|shut) ${WHOLE} (for|because of|because|due to) TEXT [on|for] STAY
    (close|block|shut) ${WHOLE} [(for|because of|because|due to) TEXT]
  `, (f, t) => (t.by.role === 'cleaner' ? say('Only the front desk can close rooms.') : close(t, f, f.get('STAY') ?? null, true, onFloor(t, f, r => !t.look.closure(r.id), 'is open')))),
  // "Open floor 1" can also mean the screen. That is a question.
  order(`
    (open|reopen|unblock) ${WHOLE} again
    (reopen|unblock) ${WHOLE}
  `, (f, t) => reopen(t, onFloor(t, f, r => !!t.look.closure(r.id), 'is closed'))),
]
