import { z } from 'zod'
import { CLEAN, HORIZON, type Actor, type Booking, type NoticeKind, type Room } from '../types'
import type { Look } from '../look'
import { readReason } from '../read'
import { count, list, searchKey } from '../words'
import { andTakes, DESK, EVERYONE, giveOut, giveToCleaner, job, joins, leastBusy, putFirst, putOnList, shareOut, zDay, zId, zText, type Work } from './kit'

const NO_ROOM = 'I cannot find that room.'
const one = z.object({ room: zId })
const active = (l: Look, id: string) => {
  const r = l.room(id)
  return r && !r.retired ? r : null
}
const reason = (t: string) => {
  const r = readReason(t, 80)
  return r.ok ? r.value : ''
}
/** The room a cleaner is in the middle of, other than this one. */
const busyWith = (l: Look, staff: string | null, not: string): Room | null => (staff ? (l.h.by('rooms', 'cleaner', staff).find(r => r.clean === 'cleaning' && r.id !== not && !r.retired) ?? null) : null)
/** Who would clean a room that nobody has yet, when it begins now. */
const freeHands = (l: Look, room: string) => l.cleaners.filter(s => !busyWith(l, s.id, room)).sort((a, b) => l.order(a.id).length - l.order(b.id).length)[0] ?? null
const lastDay = (l: Look, to: number) => (to > l.today + HORIZON ? `Choose a day before ${l.day(l.today + HORIZON)}.` : '')
/** Who stands in the way of closing a room. */
const inTheWay = (l: Look, r: Room, from: number, to: number, except?: string) => {
  const s = l.h.by('stays', 'room', r.id).find(s => s.id !== except && s.from < s.to && s.from < to && from < s.to)
  return !s ? '' : s.bookingId === null ? `${r.number} is already closed from ${l.day(s.from)}.` : `${l.person(l.booking(s.bookingId)!, true)} has ${r.number} from ${l.day(s.from)}. Move them first.`
}
/** A guest who changed rooms and waited until this one was clean can go in now. */
const letIn = (w: Work, l: Look, guest: Booking | null, room: string) => {
  if (guest && guest.waitingSince !== null && l.isReady(w.state.get('rooms', room)!)) w.set('bookings', guest.id, { waitingSince: null })
}
const SEEN: Record<NoticeKind, string> = { broken: 'something is broken', inside: 'somebody is still inside', empty: 'it looks empty', other: 'a message' }
/** What somebody wrote about a room. Nothing at all is fine for some reports. */
const seenText = (text: string) => (/[\p{L}\p{N}]/u.test(text) ? readReason(text, 200, 'The report') : { ok: true as const, value: '' })
const reportText = (text: string) => {
  const r = seenText(text)
  return r.ok ? r.value : ''
}
/** The same report, however it ends and whatever is written large. */
const sameReport = (a: string, b: string) => {
  const [x, y] = [a, b].map(t => searchKey(t).replace(/[\p{P}\p{S}\s]+$/u, ''))
  return x === y
}
/** A room that a guest waits for goes back on a list at once, so it stays on one. */
const waitedFor = (l: Look, r: Room, by?: Actor) => {
  const b = r.clean === 'dirty' && !r.dnd && !l.closedOn(r.id) ? l.atTheDesk().find(b => l.theirs(b)?.id === r.id) : undefined
  // Housekeeping does not see who the guests are.
  return b ? `${by?.role === 'cleaner' ? 'A guest' : l.person(b, true)} waits for ${r.number}, so it stays on a list. ${l.cleaners.length > 1 ? 'Give it to somebody else' : 'Mark it as clean when it is done'}.` : ''
}
/** Somebody who is marked as away and starts to clean is here after all. */
const backToday = (l: Look, a: { to: string }, by?: Actor) => a.to === 'cleaning' && by?.role === 'cleaner' && l.h.get('staff', by.id)?.awayOn === l.today

export const roomJobs = {
  block: job({
    name: 'Close a room', group: 'Rooms', rule: 'do', who: DESK, needs: 'a room, the dates and the reason',
    help: 'Closes a room for repairs from one day until another (the day it opens again). Nobody may be booked in it then: move them first.',
    args: z.object({ room: zId, from: zDay, to: zDay, why: zText }),
    check(l, a) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      if (a.from < l.today) return 'That first day has passed.'
      if (a.to <= a.from) return 'The room has to open after it closes.'
      const late = lastDay(l, a.to)
      if (late) return late
      const w = readReason(a.why, 80)
      if (!w.ok) return w.error
      const s = inTheWay(l, r, a.from, a.to)
      if (s) return s
      const inside = a.from <= l.today ? l.guestIn(r.id) : null
      return inside && l.overstays(r.id) ? `${l.person(inside, true)} is still in ${r.number}.` : ''
    },
    unusual(l, a) {
      const inside = a.from <= l.today ? l.guestIn(a.room) : null
      return inside ? `${l.person(inside, true)} is still in ${l.room(a.room)!.number} and leaves today.` : ''
    },
    say(l, a) {
      const t = `${l.room(a.room)!.number} ${a.from > l.today ? `from ${l.day(a.from)} ` : ''}until ${l.day(a.to)}: ${reason(a.why)}`
      return [`Close ${t}`, `Closed ${t}`]
    },
    run(w, a, l) {
      const id = w.id()
      w.add('stays', { id, roomId: a.room, bookingId: null, from: a.from, to: a.to, reason: reason(a.why) })
      // Nobody cleans a room that closes today. It is cleaned when it opens again.
      const r = l.room(a.room)!
      if (a.from <= l.today && (r.cleanerId || r.clean === 'cleaning')) w.set('rooms', r.id, { cleanerId: null, cleanOrder: 0, cleanSince: null, ...(r.clean === 'cleaning' && { clean: 'dirty' as const }) })
      return id
    },
  }),

  openOn: job({
    name: 'Change when a closed room opens', group: 'Rooms', rule: 'do', who: DESK, needs: 'a closed room and the day',
    help: 'Moves the day on which a closed room opens again, earlier or later.',
    args: z.object({ room: zId, to: zDay }),
    check(l, a) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      const s = l.closure(r.id)
      if (!s) return `${r.number} is not closed.`
      if (s.to === a.to) return `${r.number} already opens on ${l.day(a.to)}.`
      if (a.to <= Math.max(s.from, l.today)) return a.to === l.today && s.from < l.today ? 'To open it today, open the room.' : 'The room has to open after it closes.'
      return lastDay(l, a.to) || (a.to > s.to ? inTheWay(l, r, s.to, a.to, s.id) : '')
    },
    say(l, a) {
      const r = l.room(a.room)!
      const old = l.closure(r.id)!.to
      const t = `${l.day(a.to)}${a.to < old ? ' already,' : ''} instead of ${l.day(old)}`
      return a.to < old ? [`Open ${r.number} on ${t}`, `${r.number} opens on ${t}`] : [`Keep ${r.number} closed until ${t}`, `Kept ${r.number} closed until ${t}`]
    },
    run(w, a, l) {
      w.set('stays', l.closure(a.room)!.id, { to: a.to })
    },
  }),

  unblock: job({
    name: 'Open a closed room', group: 'Rooms', rule: 'do', who: DESK, needs: 'a room',
    help: 'Opens a room that is closed now, or takes back a closure that has not started. After works the room is cleaned first. clean true: it is clean already.',
    args: z.object({ room: zId, clean: z.boolean().default(false) }),
    check: (l, a) => (!active(l, a.room) ? NO_ROOM : !l.closure(a.room) ? `${l.room(a.room)!.number} is not closed.` : ''),
    say(l, a) {
      const n = l.room(a.room)!.number
      if (l.closure(a.room)!.from > l.today) return [`Keep ${n} open after all`, `Kept ${n} open after all`]
      return a.clean ? [`Open ${n} again, clean and ready`, `Opened ${n} again, clean and ready`] : [`Open ${n} again and have it cleaned`, `Opened ${n} again, and it needs cleaning`]
    },
    run(w, a, l) {
      const s = l.closure(a.room)!
      const guest = l.guestIn(a.room)
      if (s.from < l.today) w.set('stays', s.id, { to: l.today })
      else w.drop('stays', s.id)
      if (s.from > l.today) return
      const r = l.room(a.room)!
      if (a.clean) {
        w.set('rooms', r.id, { clean: r.clean === 'checked' ? 'checked' : 'clean', cleanSince: null, ...(r.clean !== 'clean' && r.clean !== 'checked' && { cleanedBy: r.cleanerId }), cleanerId: null, cleanOrder: 0 })
        return letIn(w, l, guest, r.id)
      }
      w.set('rooms', r.id, { clean: 'dirty', cleanSince: null, cleanedBy: null })
      giveToCleaner(w, l, r)
    },
  }),

  clean: job({
    name: 'Change how clean a room is', group: 'Rooms', rule: 'do', who: EVERYONE, needs: 'a room and how clean it is',
    help: 'dirty: needs cleaning. cleaning: somebody is on it. clean: ready for a guest. checked: clean and looked at by a second person, not by whoever cleaned it.',
    args: z.object({ room: zId, to: z.enum(['dirty', 'cleaning', 'clean', 'checked']) }),
    check(l, a, by) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      if (r.clean === a.to) return `${r.number} is already marked "${CLEAN[a.to].toLowerCase()}".`
      if (a.to === 'checked' && r.clean !== 'clean') return `${r.number} has to be clean before it can be checked.`
      if (a.to === 'checked' && l.hotel.secondLook && by && by.id === r.cleanedBy) return `You cleaned ${r.number}, so somebody else has to check it.`
      if (a.to !== 'cleaning') return ''
      if (r.dnd) return `${r.number} does not want to be disturbed.`
      if (l.closedOn(r.id)) return l.stateOf(r) === 'closed' ? `${r.number} is closed. Open it first.` : `${r.number} closes today. Open it first.`
      const inside = l.guestIn(r.id)
      // Housekeeping does not see who the guests are.
      if (inside && inside.to <= l.today) return `${by?.role === 'cleaner' ? 'The guest' : l.person(inside, true)} is still in ${r.number}.`
      // One pair of hands cleans one room at a time.
      const who = by?.role === 'cleaner' ? by.id : r.cleanerId
      const other = busyWith(l, who, r.id)
      if (other) return `${l.h.get('staff', who)?.name ?? 'Somebody'} is still cleaning ${other.number}. Finish it first.`
      return !who && l.cleaners.length && !freeHands(l, r.id) ? `Everybody is still cleaning another room.` : ''
    },
    say(l, a, by) {
      const t = `${l.room(a.room)!.number} as "${CLEAN[a.to].toLowerCase()}"${backToday(l, a, by) ? `. ${by!.name} is here today after all` : ''}`
      return [`Mark ${t}`, `Marked ${t}`]
    },
    run(w, a, l) {
      const r = l.room(a.room)!
      const done = a.to === 'clean' || a.to === 'checked'
      // When the front desk says that it is clean, the work was done by whoever had the room.
      const cleanedBy = a.to === 'checked' ? r.cleanedBy : a.to === 'clean' ? (w.by.role === 'cleaner' ? w.by.id : r.cleanerId) : null
      w.set('rooms', r.id, { clean: a.to, cleanSince: a.to === 'cleaning' ? w.now : null, cleanedBy: l.h.get('staff', cleanedBy) ? cleanedBy : null, ...(done && { cleanerId: null, cleanOrder: 0 }) })
      if (done) return letIn(w, l, l.guestIn(r.id), r.id)
      // Whoever starts cleaning a room has it from then on.
      const me = w.state.get('staff', w.by.id)
      if (a.to === 'cleaning' && w.by.role === 'cleaner' && me?.role === 'cleaner') {
        if (r.cleanerId !== me.id) putOnList(w, r.id, me.id)
        if (!backToday(l, a, w.by)) return
        w.set('staff', me.id, { awayOn: null })
        giveOut(w)
      } else if (a.to === 'cleaning' && !r.cleanerId) {
        const s = freeHands(l, r.id)
        if (s) putOnList(w, r.id, s.id)
      } else if (!r.dnd && !l.closedOn(r.id)) giveToCleaner(w, l, r)
    },
  }),

  cleaner: job({
    name: 'Give a room to a cleaner', group: 'Rooms', rule: 'do', who: EVERYONE, needs: 'a room and a person',
    help: 'Gives a room to one cleaner. The order follows by itself: rooms that guests wait for come first, then by the time the next guest comes. staff null takes the room off every list.',
    args: z.object({ room: zId, staff: zId.nullable() }),
    check(l, a, by) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      if (a.staff === null) return r.cleanerId === null ? `${r.number} is not on a cleaning list.` : r.clean === 'cleaning' ? `${r.number} is being cleaned right now.` : waitedFor(l, r, by)
      const s = l.h.get('staff', a.staff)
      if (!s || !l.cleaners.includes(s)) return s?.active && s.role === 'cleaner' ? `${s.name} is not here today.` : 'That person does not clean rooms today.'
      if (r.cleanerId === s.id) return `${s.name} already has ${r.number}.`
      if (l.closedOn(r.id)) return l.stateOf(r) === 'closed' ? `${r.number} is closed. Open it first.` : `${r.number} closes today. Open it first.`
      return r.dnd && (l.guestIn(r.id)?.to ?? 0) > l.today ? `${r.number} does not want to be disturbed.` : ''
    },
    unusual(l, a) {
      const r = l.room(a.room)!
      return a.staff !== null && r.clean === 'cleaning' && r.cleanerId ? `${l.cleanerOf(r)!.name} is cleaning ${r.number} now.` : ''
    },
    say(l, a) {
      const n = l.room(a.room)!.number
      const s = l.h.get('staff', a.staff)
      return s ? [`Give ${n} to ${s.name}`, `Gave ${n} to ${s.name}`] : [`Take ${n} off the cleaning lists`, `Took ${n} off the cleaning lists`]
    },
    run(w, a, l) {
      if (a.staff === null) return w.set('rooms', a.room, { cleanerId: null, cleanOrder: 0 })
      // What one person began, another one begins again.
      if (l.room(a.room)!.clean === 'cleaning') w.set('rooms', a.room, { clean: 'dirty', cleanSince: null })
      putOnList(w, a.room, a.staff)
    },
  }),

  cleanFirst: job({
    name: 'Change the cleaning order', group: 'Rooms', rule: 'do', who: EVERYONE, needs: 'a room',
    help: 'Makes this room the next one on its cleaner\'s list. A room that needs cleaning and is on no list goes to the cleaner with the least work.',
    args: one,
    check(l, a) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      if (r.clean === 'cleaning') return `${r.number} is already being cleaned.`
      if (!r.cleanerId) {
        if (r.clean !== 'dirty') return `${r.number} is clean already.`
        if (l.closedOn(r.id)) return l.stateOf(r) === 'closed' ? `${r.number} is closed. Open it first.` : `${r.number} closes today. Open it first.`
        if (r.dnd && l.guestIn(r.id)) return `${r.number} does not want to be disturbed.`
        return l.cleaners.length ? '' : `Nobody cleans today. Mark ${r.number} as clean when it is done.`
      }
      return l.order(r.cleanerId).find(x => x.clean !== 'cleaning')?.id === r.id ? `${r.number} is already next.` : ''
    },
    say(l, a) {
      const r = l.room(a.room)!
      const s = (l.cleanerOf(r) ?? leastBusy(l)!).name
      return [`Clean ${r.number} next, by ${s}`, `Put ${r.number} next on the list of ${s}`]
    },
    run(w, a, l) {
      giveToCleaner(w, l, l.room(a.room)!)
      putFirst(w, a.room)
    },
  }),

  shift: job({
    name: 'Who cleans today', group: 'Rooms', rule: 'ask', who: EVERYONE, needs: 'a cleaner, here or not',
    help: 'here false: this cleaner is not here for the rest of today, for example because they are ill. Their rooms go to the others. here true: they are here after all. Tomorrow they are here again by themselves.',
    args: z.object({ staff: zId, here: z.boolean() }),
    check(l, a, by) {
      const s = l.h.get('staff', a.staff)
      if (!s?.active || s.role !== 'cleaner') return 'That person does not clean rooms.'
      if (by?.role === 'cleaner' && by.id !== s.id) return 'Only the front desk can do that for somebody else.'
      return (s.awayOn !== l.today) === a.here ? `${s.name} is already marked as ${a.here ? 'here' : 'not here'} today.` : ''
    },
    unusual(l, a) {
      const rooms = l.order(a.staff).length
      return !a.here && rooms && l.cleaners.length === 1 ? `Nobody else cleans today, so ${count(rooms, 'room has', 'rooms have')} no cleaner.` : ''
    },
    say(l, a) {
      const s = l.h.get('staff', a.staff)!
      if (a.here) {
        const t = andTakes(l, s.id)
        return [`Mark ${s.name} as here today${t}`, `${s.name} is here today${t}`]
      }
      const rooms = l.order(s.id).map(r => r.number)
      const others = l.cleaners.filter(x => x.id !== s.id)
      const t = rooms.length && others.length ? `, and give ${rooms.length > 4 ? count(rooms.length, 'room') : list(rooms)} to ${others.length > 2 ? 'the others' : list(others.map(x => x.name))}` : ''
      return [`Mark ${s.name} as not here today${t}`, `${s.name} is not here today`]
    },
    run(w, a, l) {
      w.set('staff', a.staff, { awayOn: a.here ? null : l.today })
      if (a.here) joins(w, l, a.staff)
      else shareOut(w, l, a.staff)
    },
  }),

  dnd: job({
    name: 'Do not disturb', group: 'Rooms', rule: 'do', who: EVERYONE, needs: 'a room, on or off',
    help: 'Nobody goes in to clean while this is on. It ends when the guest leaves.',
    args: z.object({ room: zId, on: z.boolean() }),
    check(l, a) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      if (r.dnd === a.on) return `Do not disturb is already ${a.on ? 'on' : 'off'} for ${r.number}.`
      return a.on && !l.guestIn(r.id) ? `Nobody is staying in ${r.number}.` : ''
    },
    say(l, a) {
      const t = `${a.on ? 'on' : 'off'} do not disturb for ${l.room(a.room)!.number}`
      return [`Turn ${t}`, `Turned ${t}`]
    },
    run(w, a, l) {
      const r = l.room(a.room)!
      w.set('rooms', r.id, { dnd: a.on, dndSince: a.on ? l.today : null })
      const stays = (l.guestIn(r.id)?.to ?? 0) > l.today
      if (a.on && stays && r.cleanerId) w.set('rooms', r.id, { cleanerId: null, cleanOrder: 0, cleanSince: null, ...(r.clean === 'cleaning' && { clean: 'dirty' as const }) })
      if (!a.on && r.clean === 'dirty' && !l.closedOn(r.id)) giveToCleaner(w, l, r)
    },
  }),

  notice: job({
    name: 'Report something in a room', group: 'Rooms', rule: 'do', who: EVERYONE, needs: 'a room and what it is',
    help: 'Tells the front desk about a room. broken: something does not work (text says what). inside: somebody is in a room that should be empty. empty: nobody seems to live in a room that should be taken. other: anything else (text).',
    args: z.object({ room: zId, kind: z.enum(['broken', 'inside', 'empty', 'other']), text: zText.default('') }),
    check(l, a) {
      const r = active(l, a.room)
      if (!r) return NO_ROOM
      const t = seenText(a.text)
      if (!t.ok) return t.error
      if (!t.value && a.kind === 'broken') return 'Write down what is broken.'
      if (!t.value && a.kind === 'other') return 'Write down what you saw.'
      return l.notices(r.id).some(n => n.kind === a.kind && (!t.value || sameReport(n.text, t.value))) ? 'The front desk knows about that already.' : ''
    },
    say(l, a) {
      const text = reportText(a.text)
      const s = `${l.room(a.room)!.number}: ${a.kind === 'broken' || a.kind === 'other' ? text : [SEEN[a.kind], text].filter(Boolean).join(', ')}`
      return [`Tell the front desk about ${s}`, `Told the front desk about ${s}`]
    },
    run(w, a) {
      const id = w.id()
      w.add('notices', { id, roomId: a.room, kind: a.kind, text: reportText(a.text), at: w.now, by: w.by.name, done: false })
      return id
    },
  }),

  noticeDone: job({
    name: 'Deal with a report', group: 'Rooms', rule: 'do', who: DESK, needs: 'a report',
    help: 'done true: the front desk has dealt with what somebody saw in a room. done false: it is open again.',
    args: z.object({ notice: zId, done: z.boolean() }),
    check(l, a) {
      const n = l.h.get('notices', a.notice)
      return !n ? 'I cannot find that report.' : n.done === a.done ? `That report is already ${a.done ? 'done' : 'open'}.` : ''
    },
    say(l, a) {
      const n = l.h.get('notices', a.notice)!
      const t = `the report about ${l.room(n.roomId)!.number} as ${a.done ? 'done' : 'open'}: ${n.text || SEEN[n.kind]}`
      return [`Mark ${t}`, `Marked ${t}`]
    },
    run(w, a) {
      w.set('notices', a.notice, { done: a.done })
    },
  }),
}
