// Sentences somebody could say here, with real names and rooms of this hotel. Not all of them work today: examples.ts tries them first.
import type { Look } from '@/core/look'
import { unitOf } from '@/core/money'
import type { Actor, Booking } from '@/core/types'
import type { Screen } from '../types'
import { firstName } from './names'

/** Guests, rooms and colleagues that make good examples right now. */
function cast(l: Look) {
  const { cleaners, types, today } = l
  /** The first name, unless several people have it: that would only lead to a question. */
  const call = (b: Booking | undefined) => {
    if (!b) return ''
    const n = firstName(l.name(b))
    return l.h.by('bookings', 'status', b.status).filter(x => firstName(l.name(x)) === n).length === 1 ? n : l.name(b)
  }
  const plan = cleaners.flatMap(s => l.plan(s.id))
  const inside = l.staying()
  const guest = inside.find(b => b.to > today + 1) ?? inside[0]
  const dirty = plan.find(j => j.room.clean === 'dirty' && !j.waitsFor)?.room ?? l.rooms.find(r => r.clean === 'dirty')
  const unit = unitOf(l.hotel.currency)
  return {
    guest: call(guest),
    guestRoom: guest && l.roomOf(guest)?.number,
    comes: call(l.arriving()[0] ?? l.arriving(today + 1)[0]),
    leaves: call(l.leaving().find(b => l.bill(b).due <= 0)),
    owes: call(l.leaving().find(b => l.bill(b).due > 0) ?? inside.find(b => l.bill(b).due > 0)),
    busy: plan.find(j => j.room.clean === 'cleaning')?.room.number,
    dirty: dirty?.number,
    cleaner: firstName(cleaners[0]?.name ?? ''),
    other: firstName((dirty && cleaners.find(s => s.id !== dirty.cleanerId)?.name) ?? ''),
    free: l.rooms.find(r => l.stateOf(r) === 'available' && !l.conflict(r.id, today, today + 3))?.number,
    closed: l.rooms.find(r => l.closure(r.id))?.number,
    type: types[0]?.name ?? 'room',
    price: l.money(types[0]?.price ?? 0, true),
    lunch: l.money(Math.max(unit, Math.round((types[0]?.price ?? 0) / 8 / unit) * unit), true),
    /** "7 Jan" */
    day: (d: number) => l.day(today + d).replace(/^\w+ /, ''),
  }
}

type Maybe = string | undefined | false
/** Sentences that fit a screen, the most useful ones first. */
export function ideas(l: Look, screen: Screen, by: Actor): string[] {
  const c = cast(l)
  const some = (list: Maybe[]) => list.filter(s => !!s) as string[]
  if (by.role === 'cleaner') return some([c.busy && `${c.busy} is clean`, 'What is next?', c.dirty && `Start ${c.dirty}`, c.free && `The shower in ${c.free} is broken`, 'Which rooms are dirty?', c.free && `Is ${c.free} free tonight?`])
  const { parking, door } = l.hotel.facts
  const byScreen: Record<Screen, Maybe[]> = {
    chat: [c.guest && `Print the guest folio for ${c.guest}`, 'Registration cards for everybody arriving today', 'Print the daily report'],
    today: [c.leaves && `Check out ${c.leaves}`, 'Who arrives today?', l.unplaced().length > 0 && 'Give rooms to the unassigned bookings', c.guest && `Find ${c.guest} another room`, 'Who still has to pay?', 'What is free tonight?', 'How full are we tomorrow?'],
    calendar: ['What is free next weekend?', c.guest && `${c.guest} is staying one more night`, c.free && `Close ${c.free} tomorrow for painting`, c.comes && `When does ${c.comes} leave?`, 'How full are we next week?', 'Which nights are sold out?'],
    rooms: ['Which rooms are ready?', c.free && `Close ${c.free} until tomorrow, the shower leaks`, c.guestRoom && `Who is in ${c.guestRoom}?`, 'Which rooms are closed?', c.dirty && `When is ${c.dirty} ready?`, 'What is free tonight?'],
    bookings: [`Book a ${c.type} for Ann Lee from ${c.day(14)} to ${c.day(16)}, 1 person`, c.guest && `Where is ${c.guest}?`, c.owes && `How much does ${c.owes} owe?`, c.comes && `${c.comes} arrives at 6 pm`, 'Who arrives tomorrow?', 'Which bookings have no room?'],
    housekeeping: [c.busy && `${c.busy} is clean`, c.dirty && c.other && `Give ${c.dirty} to ${c.other}`, c.dirty && `Clean ${c.dirty} first`, c.cleaner && `When is ${c.cleaner} done?`, 'Which rooms are dirty?', 'What has to be cleaned today?', 'Which rooms are ready?'],
    messages: ['Who is waiting for an answer?', c.comes && door && 'Text everyone arriving today about the door', c.guest && `Tell ${c.guest} that breakfast starts at 8 tomorrow`, c.owes && `Remind ${c.owes} to pay`, 'What do we tell guests about parking?', 'When is breakfast?'],
    prices: ['Raise weekend prices 10% next month', `How much is a ${c.type} tomorrow?`, 'Any price ideas?', `Set ${c.type} to ${c.price} tomorrow`, 'What is the shortest stay next weekend?', 'What are the prices next weekend?'],
    payments: ['How much money came in today?', 'Who still owes us money?', 'How much did guests pay by card yesterday?', 'Show me the payments of last week'],
    reports: ['How full were we last week?', 'How much did we earn yesterday?', 'Where do our bookings come from?', 'How much money came in today?', 'How full are we next month?'],
    record: ['What did Guest AI do today?', 'What happened yesterday?', 'What did I do today?', 'Undo my last change'],
    settings: ['Breakfast is from 7 to 11 am', 'Check-out is until 11 am', parking ? 'Is there parking?' : 'Parking is free', `${c.type} sleeps ${(l.types[0]?.sleeps ?? 2) + 1} now`, 'What room types do we have?', 'When is check-in?'],
  }
  return some([...byScreen[screen], c.guest && `Charge ${c.guest} ${c.lunch} for lunch`, 'Who arrives today?', 'What is free tonight?', 'Which rooms are ready?', 'What is important today?', 'When is check-out?'])
}

/** What the chat offers before anybody has written, in groups. Only sentences that work right now may be shown, see works(). */
export function offers(l: Look): { title: string; asks: string[] }[] {
  const c = cast(l)
  const some = (title: string, list: Maybe[]) => ({ title, asks: list.filter(s => !!s) as string[] })
  return [
    some('Papers', [c.guest && `Print the guest folio for ${c.guest}`, c.leaves && `Print the invoice for ${c.leaves}`, 'Registration cards for everybody arriving today', 'Print the cleaning list', 'Print the daily report']),
    some('Guests', ['Who arrives today?', c.leaves && `Check out ${c.leaves}`, c.guest && `${c.guest} is staying one more night`, 'Who arrives tomorrow?']),
    some('Rooms', ['What is free tonight?', c.dirty && `When is ${c.dirty} ready?`, 'Which rooms are dirty?', l.unplaced().length > 0 && 'Give rooms to the unassigned bookings', c.free && `Close ${c.free} tomorrow for painting`]),
    some('Money', ['Who still has to pay?', 'How full were we last week?', 'How much money came in today?', 'Any price ideas?']),
  ]
}

/** "How do I book a room?" is answered with sentences that do it. Empty when nobody knows what is meant. */
export function howTo(l: Look, by: Actor, about: string): string[] {
  const c = cast(l)
  const topics: [RegExp, Maybe[]][] = [
    [/\bcancel/, [c.comes && `Cancel ${c.comes}`]],
    [/\b(walk ?in|book|bookings?|reserve|reservations?)\b/, [`Book a ${c.type} for Ann Lee from ${c.day(14)} to ${c.day(16)}, 1 person`, `Walk-in, Ann Lee, 2 nights, ${c.type}`]],
    [/\bcheck.*\bout\b/, [c.leaves && `Check out ${c.leaves}`]],
    [/\bcheck.*\bin\b|\barriv/, [c.comes && `Check in ${c.comes}`, c.comes && `${c.comes} arrives at 6 pm`]],
    [/\b(move|switch|swap|change|give).*\brooms?\b|\bmove\b/, [c.guest && c.free && `Move ${c.guest} to ${c.free}`, c.guest && `Find ${c.guest} another room`]],
    [/\b(extend|longer|shorten|dates?|nights?|stay)\b/, [c.guest && `${c.guest} is staying one more night`]],
    [/\b(refund|money back)\b/, [c.guest && `Refund ${c.guest} ${c.lunch}, broken heating`]],
    [/\bdiscount\b/, [c.guest && `Give ${c.guest} ${c.lunch} off for the noise`]],
    [/\b(print|invoices?|folios?|receipts?|papers?|pdf)\b/, [c.guest && `Print the invoice for ${c.guest}`, c.guest && `Print the guest folio for ${c.guest}`, 'Print the daily report']],
    [/\b(charge|bill|extras?|minibar)\b/, [c.guest && `Charge ${c.guest} ${c.lunch} for lunch`, c.guest && `Show the bill of ${c.guest}`]],
    [/\b(pay|paid|payments?|cash|card)\b/, [c.owes && `${c.owes} paid by card`, 'Who still has to pay?']],
    [/\b(prices?|rates?)\b/, ['Raise weekend prices 10% next month', `Set ${c.type} to ${c.price} tomorrow`, 'Any price ideas?']],
    [/\b(unblock|reopen|open)\b/, [c.closed && `Open ${c.closed} again`]],
    [/\b(close|block|repair|out of (service|order)|broken)\b/, [c.free && `Close ${c.free} until tomorrow, the shower leaks`]],
    [/\b(clean|cleaning|cleaned|dirty|housekeeping|cleaners?)\b/, [c.busy && `${c.busy} is clean`, c.dirty && c.other && `Give ${c.dirty} to ${c.other}`, c.dirty && `Clean ${c.dirty} first`]],
    [/\b(messages?|text|write|send|emails?|tell|reply|answer)\b/, [c.guest && `Tell ${c.guest} that breakfast starts at 8 tomorrow`, c.owes && `Remind ${c.owes} to pay`]],
    [/\bnotes?\b/, [c.guest && `Note for ${c.guest}: allergic to nuts`]],
    [/\b(breakfast|parking|wifi|facts?|door|check in time|check out time)\b/, ['Breakfast is from 7 to 11 am', 'Check-out is until 11 am']],
  ]
  if (by.role === 'cleaner') return [c.busy && `${c.busy} is clean`, c.dirty && `Start ${c.dirty}`, 'What is next?'].filter(s => !!s) as string[]
  return (topics.find(([words]) => words.test(about))?.[1] ?? []).filter(s => !!s) as string[]
}
