// Removing the personal details of somebody whose stays are over. What the hotel earned stays, who it was goes.
import { z } from 'zod'
import { contactsIn } from '../contacts'
import { eraser, traceOf, type Eraser, type Person, type Trace } from '../erase'
import { isOpen, type Look } from '../look'
import type { HotelState } from '../state'
import type { Guest, Id, Table, Tables, Thread } from '../types'
import { list, sameName } from '../words'
import { job, MANAGER, sentences, zId } from './kit'

/** This is what stays. */
export const FORGOTTEN = 'Former guest'
export const REMOVED = 'The personal details of this guest were removed.'
/** What stands where a message or a note was. */
export const EMPTIED = 'Removed'

/** What people type, and the field in which it is kept. Everything else in these rows comes from the program. */
export const TYPED = { bookings: 'source', stays: 'reason', lines: 'text', notes: 'text', notices: 'text', messages: 'text' } as const
export type Typed = keyof typeof TYPED
/** What somebody typed in this row. "Paid in cash" is from the program. */
export function typedIn(t: Table, row: object): string {
  const r = row as Record<string, string>
  return t in TYPED && !(t === 'lines' && r['kind'] === 'payment') ? r[TYPED[t as Typed]]! : ''
}

/** Whether a row is theirs. ids: them, their bookings and their conversations. */
export const isTheirs = (row: object, ids: ReadonlySet<Id>) => ['id', 'bookingId', 'threadId'].some(k => ids.has((row as Record<string, Id>)[k]!))
/** What becomes of the rows that say who they are and what was said. */
const LEFT: { [T in Table]?: (row: Tables[T]) => Partial<Tables[T]> } = {
  guests: () => ({ name: FORGOTTEN, email: '', phone: '', forgotten: true }),
  threads: () => ({ name: FORGOTTEN, open: false, enquiry: null, forgotten: true }),
  messages: m => ({ text: EMPTIED, ...(m.from === 'guest' && { by: FORGOTTEN }) }),
  notes: () => ({ text: EMPTIED }),
}
/** A row as it is when they are gone. It is the same row when nothing in it was about them. e: takes them out of what people typed. */
export function withoutThem<T extends Table>(t: T, row: Tables[T], ids: ReadonlySet<Id>, e?: Eraser): Tables[T] {
  const [mine, text] = [isTheirs(row, ids), typedIn(t, row)]
  const now = (mine && LEFT[t]?.(row)) || (e && text ? { [TYPED[t as Typed]]: (mine ? e.own : e.other)(text) } : {})
  return Object.entries(now).every(([k, v]) => (row as unknown as Record<string, unknown>)[k] === v) ? row : { ...row, ...now }
}

/** How people can be reached by what they wrote: "my number is 0171 4443322". rooms: "101 102 103" is no number. */
export const reachedBy = (texts: readonly string[], rooms: ReadonlySet<string> = new Set()): Person[] => texts.flatMap(t => contactsIn(t, n => rooms.has(n))).map(c => ({ name: '', ...c }))
export const roomsOf = (h: HotelState): ReadonlySet<string> => new Set(h.all('rooms').map(r => r.number))
/** Whom these people can be taken for in this hotel. more: others from long ago, who are not at hand. */
export function traceIn(h: HotelState, people: readonly Person[], ids: ReadonlySet<Id>, more: readonly Person[] = []): Trace {
  const threads = h.all('threads').filter(t => !t.forgotten)
  const wrote = (all: readonly Thread[]) => all.flatMap(t => h.by('messages', 'thread', t.id).flatMap(m => (m.from === 'guest' ? [m.text] : [])))
  // A family can share one address. But "my friend Quilian Zorrow, 0171 4443322" is about him, whoever wrote it.
  const names = eraser(traceOf(people.map(p => ({ name: p.name, email: '', phone: '' })), [], []), '')
  const others = wrote(threads.filter(t => t.guestId && !ids.has(t.id))).filter(t => names.other(t) === t)
  const rooms = roomsOf(h)
  return traceOf(
    [...people, ...reachedBy(wrote(threads.filter(t => ids.has(t.id))), rooms)],
    [...more, ...reachedBy([...others, ...Object.values(h.hotel.facts)], rooms), ...[...[...h.all('guests'), ...threads].filter(x => !x.forgotten && !ids.has(x.id)), ...h.all('staff')].map(x => ({ email: '', phone: '', ...x }))],
    [...h.all('types').flatMap(t => [t.name, t.beds]), ...h.all('rooms').flatMap(r => [r.number, r.wing])],
  )
}

/** A guest, or somebody who only wrote. */
const personOf = (l: Look, a: { guest: Id | null; thread: Id | null }): Guest | Thread => l.h.get('guests', a.guest) ?? l.h.get('threads', a.thread)!
/** Conversations that belong to no booking, but to this person all the same: their address or number is in them. alike: only the name is the same. */
function talksOf(l: Look, who: Guest | Thread): { same: Thread[]; alike: Thread[] } {
  const e = eraser(traceIn(l.h, [{ email: '', phone: '', ...who }], new Set([who, ...l.h.by('threads', 'guest', who.id)].map(x => x.id))), '')
  const loose = l.h.all('threads').filter(t => !t.guestId && !t.forgotten && t.id !== who.id)
  const same = loose.filter(t => l.h.by('messages', 'thread', t.id).some(m => m.from === 'guest' && e.reaches(m.text)))
  return { same, alike: loose.filter(t => sameName(t.name, who.name) && !same.includes(t)) }
}

export const forgetJobs = {
  forget: job({
    name: 'Remove personal details', group: 'Guests', rule: 'never', personOnly: true, final: 'Personal details that were removed cannot be brought back.', who: MANAGER, needs: 'a manager, and a guest whose stays are over or somebody who only wrote',
    help: 'Only a manager can remove the personal details of a guest, or of somebody who wrote and never booked (thread).',
    args: z.object({ guest: zId.nullable().default(null), thread: zId.nullable().default(null) }),
    check(l, a) {
      const t = l.h.get('threads', a.thread)
      if (a.thread) {
        if (!t || a.guest) return 'I cannot find that conversation.'
        if (t.guestId) return `That conversation is with ${l.writer(t)}. Remove the details of that guest instead.`
        return t.forgotten ? 'Their details are removed already.' : ''
      }
      const g = l.h.get('guests', a.guest)
      if (!g) return 'I cannot find that guest.'
      if (g.forgotten) return 'Their details are removed already.'
      const all = l.h.by('bookings', 'guest', g.id)
      const ahead = all.find(isOpen)
      if (ahead) return `${l.whoIs(g)} still has a booking for ${l.span(ahead.from, ahead.to)}.`
      const unpaid = all.find(b => l.bill(b).due !== 0)
      return unpaid ? `The bill of ${l.whoIs(g)} for ${l.span(unpaid.from, unpaid.to)} is not settled yet.` : ''
    },
    unusual(l, a) {
      const { same, alike } = talksOf(l, personOf(l, a))
      const named = (all: Thread[]) => `The conversation${all.length > 1 ? 's' : ''} with ${list(all.map(t => l.writer(t)))}`
      return sentences(
        same.length ? `${named(same)} ${same.length > 1 ? 'go' : 'goes'} too, because the same email address or phone number is in ${same.length > 1 ? 'them' : 'it'}.` : '',
        alike.length ? `${named(alike)} ${alike.length > 1 ? 'stay' : 'stays'}, because only the name is the same. If it is the same person, remove their details there too.` : '',
      )
    },
    say(l, a) {
      const t = l.h.get('threads', a.thread)
      if (t) return [`Remove the name and the messages of ${l.writer(t)}`, 'Removed the personal details of somebody who wrote']
      return [`Remove the name, contact details, notes and messages of ${l.whoIs(l.h.get('guests', a.guest)!)}`, 'Removed the personal details of a guest']
    },
    run(w, a, l) {
      const who = personOf(l, a)
      const ids = new Set([who, ...l.h.by('bookings', 'guest', who.id), ...l.h.by('threads', 'guest', who.id), ...talksOf(l, who).same].map(x => x.id))
      // Only what is theirs. What was typed about them anywhere else is for the server (src/server/forget.ts), because the record knows what they were called before.
      for (const t of ['guests', 'threads', 'messages'] as const)
        for (const row of l.h.all(t)) {
          const now = withoutThem(t, row, ids)
          if (now !== row) w.set(t, row.id, now)
        }
      for (const n of l.h.all('notes')) if (isTheirs(n, ids)) w.drop('notes', n.id)
    },
  }),
}
