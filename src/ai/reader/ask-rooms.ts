// Questions about rooms: who is in one, which ones are closed or dirty, and what kinds there are.
import { sayTime, type Day } from '@/core/days'
import { STATE, type Booking, type Room, type RoomType } from '@/core/types'
import { count, list, lowerFirst, people, plain } from '@/core/words'
import type { Reply } from '../types'
import { apart, guestName, howNear, isLeft, isNew, isOpen, jobFor, kinds, nextGuest, noTime, numbers, reported, roomRow, shown, stateWords, takenFrom, toClean, typeWords } from './about-rooms'
import { answerTo } from './answer'
import { tooMany } from './ask-free'
import { summary } from './ask-guest'
import type { Fit } from './grammar'
import { cut, now, onDay, onlyDesk, open, roomIn, rows, say } from './help'
import { BACK, NIGHT, nights } from './period'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

// ---- one room
const about = (t: Talk, r: Room, b?: Booking | null) => ({ show: { rooms: [r.id], ...(b && { booking: b.id }) }, looked: [`Room ${r.number}`], ...now(t, b, r) })
const nextName = (t: Talk, b: Booking) => (t.by.role === 'cleaner' ? 'The next guest' : t.look.person(b, true))
/** "Priya Nair comes today at 1:30 pm" */
const comes = (t: Talk, b: Booking) => (b.waitingSince !== null ? `${nextName(t, b)} is here and waits for it` : `${nextName(t, b)} comes ${onDay(t, b.from)}${b.from === t.look.today ? ` at ${sayTime(b.eta ?? t.look.hotel.checkInFrom)}` : ''}`)

/** Everything about a room, in a few sentences. */
function room(t: Talk, r: Room): Reply {
  const l = t.look
  const inside = l.guestIn(r.id)
  const next = nextGuest(l, r)
  const job = inside && inside.waitingSince === null && isOpen(r) ? jobFor(l, r) : null
  const text = [
    `${stateWords(t, r)}.`,
    job && !job.late && `${l.cleanerOf(r)!.name} cleans it at about ${sayTime(job.from)}.`,
    r.dnd && 'Do not disturb is on.',
    next && `${comes(t, next)}.`,
    ...l.notices(r.id).slice(0, 2).map(n => reported(l, n)),
  ]
  return say(text.filter(Boolean).join(' '), about(t, r, inside))
}
function whoIsIn(t: Talk, r: Room, day: Day): Reply {
  const l = t.look
  const s = day === l.today ? null : l.stayOn(r.id, day)
  const b = day === l.today ? (l.guestIn(r.id) ?? l.booking(l.stayOn(r.id, day)?.bookingId)) : l.booking(s?.bookingId)
  const more = about(t, r, b)
  if (day < l.today - BACK) return say('That is more than two months ago. I cannot see it here.', { ...more, lost: true })
  if (t.by.role === 'cleaner') return b?.status === 'booked' || !b ? { ...room(t, r), say: `Nobody. ${room(t, r).say}` } : say(`A guest ${day < l.today ? 'was' : 'is'} in ${r.number}${day === l.today ? ` until ${l.day(b.to)}` : ''}.`, more)
  if (!b) return say(s ? `Nobody. ${r.number} ${day < l.today ? 'was' : 'is'} closed: ${lowerFirst(s.reason)}.` : day === l.today ? `Nobody. ${stateWords(t, r)}.` : `Nobody ${onDay(t, day)}.`, more)
  if (day < l.today) return say(`${l.person(b)}, from ${l.span(b.from, b.to)}.`, more)
  return say(b.status === 'in' ? summary(t, b) : `${l.person(b)} gets ${r.number} from ${l.span(Math.max(b.from, day), b.to)}.`, more)
}
/** Whoever had the room before the guest who has it now. */
function wasIn(t: Talk, r: Room): Reply {
  onlyDesk(t)
  const l = t.look
  const gone = l.h.by('stays', 'room', r.id).flatMap(s => l.booking(s.bookingId) ?? []).filter(b => b.status === 'out')
  const b = gone.sort((a, b) => b.to - a.to)[0]
  return say(b ? `${l.person(b)}, from ${l.span(b.from, b.to)}.` : 'Nobody in the last weeks, as far as I can see.', about(t, r, b))
}
function whoIsNext(t: Talk, r: Room): Reply {
  const l = t.look
  const b = nextGuest(l, r)
  return say(b ? `${comes(t, b)}, ${people(b.people)}, until ${l.day(b.to)}.` : `Nobody has booked ${r.number} yet.`, about(t, r, b))
}
/** Whether anybody may go in. */
const quiet = (t: Talk, r: Room): Reply => say(r.dnd ? `Yes. Do not disturb is on for ${r.number}${r.dndSince === null ? '' : `, since ${t.look.day(r.dndSince)}`}.` : `No. Do not disturb is off for ${r.number}.`, about(t, r))
/** "Is 104 free?" and "is 104 taken?" */
function isFree(t: Talk, f: Fit): Reply {
  const l = t.look
  const r = roomIn(t, f.the('ROOM'))
  const p = nights(t, f)
  if (p.from < l.today) return whoIsIn(t, r, p.from)
  const taken = f.said(t, 'taken', 'occupied', 'booked')
  const [yes, no] = taken ? ['No', 'Yes'] : ['Yes', 'No']
  const more = { ...about(t, r), show: { rooms: [r.id], from: p.from, to: p.to } }
  const s = l.conflict(r.id, p.from, p.to)
  const inside = p.from === l.today ? l.guestIn(r.id) : null
  // The guest before is still in it, but not for this night.
  if (inside && inside.to <= l.today && (!s || s.from > l.today)) return say(l.tooLate(inside) ? `${no}. ${stateWords(t, r)}.` : `${taken ? 'Yes' : 'Not yet'}. ${guestName(t, inside)} is in ${r.number} until ${sayTime(l.leavesBy(inside))}. Then it is free tonight.`, more)
  if (!s) {
    const next = takenFrom(l, r, p.from)
    return say(`${yes}, ${r.number} is free ${p.words}.${next ? ` From ${l.day(next.from)} it is ${next.bookingId ? 'taken' : 'closed'}.` : ''}${p.from === l.today && l.stateOf(r) === 'service' ? ' It still has to be cleaned.' : ''}`, more)
  }
  const b = l.booking(s.bookingId)
  // Two guests on one day: the one who is still in it, and the one who comes.
  if (inside && b && b.id !== inside.id) return say(`${no}. ${guestName(t, inside)} has it until ${l.tooLate(inside) ? 'they leave' : `${sayTime(l.leavesBy(inside))} today`}, and ${nextName(t, b).replace(/^The/, 'the')} from ${l.span(s.from, s.to)}.`, more)
  return say(`${no}. ${b ? `${guestName(t, b)} has ${r.number} from ${l.span(s.from, s.to)}` : `${r.number} is closed until ${l.day(s.to)}: ${lowerFirst(s.reason)}`}.`, more)
}
/** The first night when nobody has it. */
function whenFree(t: Talk, r: Room): Reply {
  const l = t.look
  let day = l.today
  for (const s of l.ahead(r.id)) {
    if (s.from > day) break
    day = s.to
  }
  const inside = day === l.today ? l.guestIn(r.id) : null
  const more = { ...about(t, r), show: { rooms: [r.id], from: day } }
  if (inside && l.tooLate(inside)) return say(`${stateWords(t, r)}. It is free as soon as they have left.`, more)
  const from = day > l.today ? `from ${l.day(day)}` : inside ? `from ${sayTime(l.leavesBy(inside))} today` : 'now'
  const until = takenFrom(l, r, day)
  const leaving = l.guestIn(r.id)
  const today = day > l.today && leaving && leaving.to <= l.today ? `${guestName(t, leaving)} has it until ${l.tooLate(leaving) ? 'they leave' : `${sayTime(l.leavesBy(leaving))} today`}, and the next guest comes after that. ` : ''
  return say(`${today}${r.number} is free ${from}${until ? ` until ${l.day(until.from)}` : ''}.${day === l.today && l.stateOf(r) === 'service' ? ' It still has to be cleaned.' : ''}`, more)
}
/** What the guest in it wrote about the room, if something has to be done about it. */
function complaint(t: Talk, r: Room): string {
  const l = t.look
  const b = l.guestIn(r.id)
  if (!b || t.by.role === 'cleaner') return ''
  const x = l.h.by('threads', 'guest', b.guestId).find(x => x.open && answerTo(l, x.id).steps?.length)
  const text = x && l.h.by('messages', 'thread', x.id).filter(m => m.from === 'guest').at(-1)?.text
  return text ? `${l.person(b)} wrote: "${cut(text, 160)}"` : ''
}
/** Why a room is closed, or what is the matter with it. */
function matter(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const place = f.get('ROOM')
  // "Is that repaired" is about the room that was spoken of last.
  const r = place ? roomIn(t, place) : l.room(t.context.room)
  if (!r) return null
  const s = l.closure(r.id)
  const c = f.where('TEXT')
  // "Is the lamp in 118 broken" is only about the lamp.
  const thing = c ? t.words.slice(c.from, c.to).map(w => w.w).filter(w => w.length > 1) : []
  const seen = l.h.by('notices', 'room', r.id).filter(n => !thing.length || thing.some(w => n.text.toLowerCase().includes(w)))
  const left = seen.filter(n => !n.done).reverse()
  // "Why is 109 closed" is not about what else may be wrong with it.
  const asks = !thing.length && f.said(t, 'broken', 'wrong', 'working', 'fixed', 'repaired', 'matter', 'up', 'ok', 'okay', 'fine', 'problem', 'problems', 'fault', 'faults', 'report', 'reports', 'reported')
  const text = [s && `${r.number} ${s.from > l.today ? 'will be' : 'is'} closed from ${l.span(s.from, s.to)}: ${lowerFirst(s.reason)}.`, ...left.slice(0, 3).map(n => reported(l, n)), asks && complaint(t, r)].filter(Boolean)
  if (text.length) return say(text.join(' '), about(t, r))
  if (!thing.length && !asks) return say(`${r.number} is not closed. ${stateWords(t, r)}.`, about(t, r))
  const done = seen.at(-1)
  return say(done ? `That is dealt with: ${lowerFirst(done.text)}. ${stateWords(t, r)}.` : `I know of no fault in ${r.number}. ${stateWords(t, r)}.`, about(t, r))
}

/** "Was a jacket found?" Everything that somebody reported like that, also when it is dealt with. */
function found(t: Talk, f: Fit): Reply {
  const l = t.look
  const c = f.where('TEXT')
  const things = c ? t.words.slice(c.from, c.to).map(w => w.w.replace(/s$/, '')).filter(w => w.length > 2 && !['the', 'any', 'her', 'his', 'our', 'their', 'something', 'anything'].includes(w)) : []
  const fits = (text: string) => (things.length ? things.some(w => text.toLowerCase().includes(w)) : /\b(found|forgot|forgotten|lost|left)\b/i.test(text))
  const all = l.h.all('notices').filter(n => fits(n.text)).sort((a, b) => b.at - a.at)
  return say(all.length ? `${count(all.length, 'report')} about that.` : 'Nobody has reported that.', { ...rows(all, n => ({ text: `Room ${l.room(n.roomId)?.number}: ${n.text}`, sub: `${n.by}, ${l.when(n.at)}`, room: n.roomId })), looked: ['Reports from rooms'] })
}

// ---- many rooms
interface Group {
  /** "3 rooms are closed" */
  words: string
  has(r: Room): boolean
  /** What stands behind each of them. */
  sub(r: Room): string
}
/** "Amira, ready at 1:30 pm" */
function byWhom(t: Talk, r: Room): string {
  const l = t.look
  const who = l.cleanerOf(r)?.name ?? (r.clean === 'cleaning' ? 'Somebody' : '')
  if (!who) return isLeft(l, r) ? 'When the guest has left' : 'No cleaner yet'
  const job = jobFor(l, r)
  const at = l.readyAt(r) ?? job?.to ?? null
  return `${who}, ${job?.late ? 'as soon as the guest has left' : at === null ? noTime(t, r) : `ready at ${sayTime(at)}`}`
}
/** Which rooms somebody asks for. null: that cannot be said of a room. */
function groupOf(t: Talk, f: Fit): Group | null {
  const l = t.look
  const said = (...words: string[]) => f.said(t, ...words)
  const not = said('not')
  const type = (r: Room) => l.type(r.typeId).name
  if (said('disturb', 'disturbed', 'want')) return { words: 'not to be disturbed', has: r => r.dnd, sub: r => (r.dndSince === null ? 'Do not disturb' : `Since ${l.day(r.dndSince)}`) }
  if (said('closed', 'blocked', 'service', 'order')) return not ? { words: 'not closed', has: r => l.stateOf(r) !== 'closed', sub: r => STATE[l.stateOf(r)] } : { words: 'closed', has: r => l.stateOf(r) === 'closed', sub: r => `Until ${l.day(l.closure(r.id)!.to)}: ${lowerFirst(l.closure(r.id)!.reason)}` }
  if (said('cleaner', 'nobody', 'unassigned')) return { words: 'dirty and on no list', has: r => r.clean === 'dirty' && !r.cleanerId && l.stateOf(r) !== 'closed', sub: () => 'No cleaner' }
  if (said('checked', 'inspected')) return not ? { words: 'clean, but not checked yet', has: r => r.clean === 'clean' && l.stateOf(r) === 'available', sub: type } : { words: 'checked', has: r => r.clean === 'checked', sub: () => 'Checked' }
  if (said('occupied', 'taken', 'full', 'used')) return not ? { words: 'not taken', has: r => l.stateOf(r) !== 'occupied', sub: r => STATE[l.stateOf(r)] } : { words: 'taken', has: r => l.stateOf(r) === 'occupied', sub: r => (t.by.role === 'cleaner' ? 'Taken' : l.name(l.guestIn(r.id)!)) }
  if (said('cleaned') && said('being')) return not ? null : { words: 'being cleaned', has: r => r.clean === 'cleaning', sub: r => byWhom(t, r) }
  if (said('cleaning', 'to', 'need', 'must', 'who')) {
    const all = new Set(toClean(l))
    return not || said('no') ? { words: 'clean', has: r => !all.has(r) && l.stateOf(r) !== 'closed', sub: type } : { words: 'still to be cleaned', has: r => all.has(r), sub: r => byWhom(t, r) }
  }
  // "Not dirty" is clean, "not clean" is not.
  if (said('dirty', 'unclean') !== not) return { words: 'dirty or being cleaned', has: r => isOpen(r) && l.stateOf(r) !== 'closed', sub: r => byWhom(t, r) }
  return { words: 'clean and free', has: r => l.stateOf(r) === 'available' && l.isReady(r), sub: type }
}
function which(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const group = groupOf(t, f)
  if (!group) return null
  const own = kinds(t, f)
  const floor = f.get('FLOOR')
  const all = l.rooms.filter(r => own.some(x => x.id === r.typeId) && (floor === undefined || r.floor === floor))
  const rooms = all.filter(r => group.has(r))
  const later = group.words === 'closed' ? all.filter(r => (l.closure(r.id)?.from ?? 0) > l.today) : []
  const text = rooms.length ? `${count(rooms.length, 'room')} ${rooms.length === 1 ? 'is' : 'are'} ${group.words}${rooms.length <= 12 ? `: ${numbers(rooms)}` : ''}.` : `No room is ${group.words}.`
  return say(`${text}${later.length ? ` ${numbers(later)} will be closed later.` : ''}`, { ...rows(rooms, r => roomRow(t, r, group.sub(r))), ...shown(rooms), looked: ['Rooms'] })
}
function types(t: Talk, f: Fit): Reply {
  const l = t.look
  const all = kinds(t, f)
  const of = (x: RoomType) => l.rooms.filter(r => r.typeId === x.id)
  if (isNew(l, all)) return say(`${typeWords(all[0]!)}. ${isNew(l, all)}`, { looked: ['Rooms'], ...(t.by.role === 'manager' && { show: { screen: 'settings', at: { part: 'rooms' } } }) })
  if (all.length === 1) return say(`${typeWords(all[0]!)}. There ${of(all[0]!).length === 1 ? 'is' : 'are'} ${of(all[0]!).length}.`, { ...shown(of(all[0]!)), looked: ['Rooms'] })
  const price = (x: RoomType) => (t.by.role === 'cleaner' ? '' : `, normally ${l.money(x.price, true)}`)
  return say(`${count(all.reduce((n, x) => n + of(x).length, 0), 'room')} of ${count(all.length, 'type')}.`, { ...rows(all, x => ({ text: x.name, sub: `${count(of(x).length, 'room')}, sleeps ${x.sleeps}${price(x)}` })), looked: ['Rooms'] })
}
/** "What is the cheapest room", "which rooms sleep four" */
function sorted(t: Talk, f: Fit): Reply {
  const l = t.look
  const p = nights(t, f)
  const guests = f.get('PEOPLE') ?? f.get('NUMBER') ?? 1
  const cheap = f.said(t, 'cheapest', 'expensive', 'best')
  if (cheap) onlyDesk(t)
  const cost = (x: RoomType) => l.price(x.id, Math.max(l.today, p.from))
  const most = f.said(t, 'expensive', 'best') ? -1 : 1
  const all = l.types.filter(x => x.sleeps >= guests && !isNew(l, [x])).sort((a, b) => (cheap ? (cost(a) - cost(b)) * most : b.sleeps - a.sleeps))
  const [first] = all
  if (!first) return tooMany(l, guests)
  const words = (x: RoomType) => `sleeps ${x.sleeps}${t.by.role === 'cleaner' ? '' : `, ${l.money(cost(x), true)} ${p.words}, ${count(Math.max(0, l.left(x.id, Math.max(l.today, p.from))), 'room')} free`}`
  return say(`${first.name}: ${words(first)}.`, { ...(all.length > 1 && rows(all, x => ({ text: x.name, sub: words(x) }))), looked: ['Rooms', ...(cheap ? ['Prices'] : [])] })
}
/** "How many floors do we have" */
function floors(t: Talk): Reply {
  const all = [...new Set(t.look.rooms.map(r => r.floor))].sort((a, b) => a - b)
  return say(`${count(all.length, 'floor')} with rooms.`, { ...rows(all, n => ({ text: `Floor ${n}`, sub: count(t.look.rooms.filter(r => r.floor === n).length, 'room') })), looked: ['Rooms'] })
}
function floorOf(t: Talk, floor: number): Reply {
  const l = t.look
  const all = l.rooms.filter(r => r.floor === floor)
  if (!all.length) return say(`There are no rooms on floor ${floor}.`, { show: { screen: 'rooms' } })
  const each = (['occupied', 'available', 'service', 'closed'] as const).map(s => ({ s, rooms: all.filter(r => l.stateOf(r) === s) })).filter(x => x.rooms.length)
  return say(`${count(all.length, 'room')} ${all.length === 1 ? 'is' : 'are'} on floor ${floor}.`, { rows: each.map(x => ({ text: STATE[x.s], sub: `${count(x.rooms.length, 'room')}: ${numbers(x.rooms)}` })), show: { rooms: all.map(r => r.id) }, looked: ['Rooms'] })
}
/** What still has to be cleaned on a floor. "Is floor 1 done" gets a yes or a no first. */
function leftOn(t: Talk, floor: number, asked: boolean): Reply {
  if (!t.look.rooms.some(r => r.floor === floor)) return floorOf(t, floor)
  const open = toClean(t.look).filter(r => r.floor === floor)
  if (!open.length) return { ...floorOf(t, floor), say: `${asked ? 'Yes. ' : ''}Nothing on floor ${floor} is left to clean.` }
  return say(`${asked ? 'Not yet. ' : ''}${count(open.length, 'room')} on floor ${floor} ${open.length === 1 ? 'is' : 'are'} still to be cleaned.`, { ...rows(open, r => roomRow(t, r, byWhom(t, r))), ...shown(open), looked: ['Rooms'] })
}

// ---- the sentences
/** "Which rooms have a sofa bed": the words have to stand in the beds of a type. */
function withBeds(t: Talk, f: Fit): Reply | null {
  const c = f.where('TEXT')!
  const words = t.words.slice(c.from, c.to).map(x => x.w.replace(/s$/, ''))
  if (!words.some(w => /^(bed|sofabed|bunk|futon|mattress)$/.test(w))) return null
  const wanted = words.filter(w => !['bed', 'a', 'an', 'the', 'one', 'with', 'and', 'or', 'in', 'it', 'them'].includes(w))
  const has = t.look.types.filter(x => wanted.every(w => plain(x.beds).includes(w)))
  const all = has.length ? has : t.look.types
  const rooms = has.flatMap(x => t.look.rooms.filter(r => r.typeId === x.id))
  const text = has.length === 1 ? `${has[0]!.name}: ${lowerFirst(has[0]!.beds)}. There ${rooms.length === 1 ? 'is' : 'are'} ${rooms.length}.` : has.length ? `${count(rooms.length, 'room')} of ${count(has.length, 'type')}.` : 'No room has that. These are the beds here.'
  return say(text, { ...(has.length !== 1 && rows(all, x => ({ text: x.name, sub: x.beds }))), ...(rooms.length && shown(rooms)), looked: ['Rooms'] })
}
/** "The nearest free room to 118" */
function nearestTo(t: Talk, f: Fit): Reply {
  const l = t.look
  const from = roomIn(t, f.the('ROOM'))
  const types = kinds(t, f)
  const free = l.rooms.filter(r => r.id !== from.id && l.freeNow(r) && types.some(x => x.id === r.typeId)).sort((a, b) => apart(a, from) - apart(b, from))
  const [best] = free
  if (!best) return say(`No ${f.get('TYPE') ? list(types.map(x => x.name)).replace(' and ', ' or ') : 'room'} is free and ready now.`, about(t, from))
  const few = free.slice(0, 4)
  return say(`${best.number} is free, ${howNear(best, from)} ${from.number}.`, { ...(few.length > 1 && rows(few, r => roomRow(t, r, `${l.type(r.typeId).name}, floor ${r.floor}`))), ...shown(few), looked: ['Rooms'] })
}

const ON_FLOOR = '(on|in) FLOOR'
const NEED = '(need cleaning|need no cleaning|do not need cleaning|need to be cleaned|have to be cleaned|must be cleaned|do not want to be disturbed|do not want cleaning|want no cleaning|have no cleaner|have do not disturb|are not to be disturbed|has nobody)'
const BEFORE = '(dirty|clean|unclean|closed|blocked|ready|occupied|taken|full|used|checked|inspected|being cleaned|to be cleaned|to clean|out of service|out of order|unassigned|cleaned)'

export const roomQuestions: Rule[] = [
  // ---- one room
  question(`
    who (is|sleeps|stays|lives) [staying] [in] ROOM [now|tonight]
    who (is|will be|sleeps|stays) [staying] [in] ROOM (DAY|STAY)
    who (was|slept|stayed|had) [staying] [in] ROOM [on] PASTDAY
    who (has|gets|booked|needs) ROOM [(DAY|STAY)]
    is [there] (anyone|anybody|someone|somebody|guest) [staying|still] in ROOM [now|tonight|DAY]
    was (anyone|anybody|someone|somebody) [staying] in ROOM [on] PASTDAY
    whose room is ROOM
    ROOM is still (occupied|taken|in use)
  `, (f, t) => whoIsIn(t, roomIn(t, f.the('ROOM')), f.get('PASTDAY')?.day ?? f.get('DAY')?.day ?? f.get('STAY')?.from ?? t.look.today)),
  question(`
    who (was|slept|stayed) [staying] [in] ROOM [last|before]
    who (had|left) ROOM [last|before]
    who was [the] last (guest|person) (in|of) ROOM
  `, (f, t) => wasIn(t, roomIn(t, f.the('ROOM')))),
  question(`
    who (is|comes|is coming|arrives|gets) next [in|into|to] ROOM
    who (comes|is coming|arrives|goes) [next] (in|into|to) ROOM [next]
    when (is|does|comes) next (guest|booking|arrival) [come|arrive] (in|into|for|to) ROOM
    when (do|does|will) (they|he|she|people|guests|next guests) (come|arrive|check in|move in) (in|into|to) ROOM
    how many (people|guests|persons) (come|are coming|arrive|check in|move|are) [next] (in|into|to|for) ROOM
    (what|who) is next (booking|guest) (in|for|of) ROOM
    who (has|gets|takes|sleeps in) ROOM next
    who (has|gets|takes|comes into|comes to|is in) ROOM after (that|GUEST)
  `, (f, t) => whoIsNext(t, roomIn(t, f.the('ROOM')))),
  question(`
    is ROOM [still] (free|available|vacant|empty|taken|occupied|booked|open) ${NIGHT}
    ROOM [still] (free|available|vacant) ${NIGHT}
    can (we|i) (sell|use|book|give away) ROOM ${NIGHT}
  `, (f, t) => isFree(t, f)),
  // "Can I go into 109" depends on who is in it now.
  question(`
    (can|may) (i|we) [already] (go into|go in|go to|enter|clean|start with|start in|start|do|get into|open) ROOM [now|already|yet]
    is ROOM ready to be cleaned [now|already|yet]
  `, (f, t) => {
    const l = t.look
    const r = roomIn(t, f.the('ROOM'))
    const b = l.guestIn(r.id)
    const more = about(t, r, b)
    if (r.dnd) return say(`No. Do not disturb is on for ${r.number}.`, more)
    if (!b) return say(`Yes. ${stateWords(t, r)}.`, more)
    if (b.to > l.today) return say(`${guestName(t, b)} is in ${r.number} until ${l.day(b.to)}, so knock first.`, more)
    return say(`Not yet. ${guestName(t, b)} has ${r.number} until ${l.tooLate(b) ? 'they leave' : `${sayTime(l.leavesBy(b))} today`}.`, more)
  }),
  question(`
    is do not disturb on [(for|in|at) ROOM]
    (is|has|does) ROOM [still] [on|have] do not disturb [on]
    (does|do) ROOM [still] not want to be disturbed
  `, (f, t) => {
    const place = f.get('ROOM')
    return place || t.look.room(t.context.room) ? quiet(t, place ? roomIn(t, place) : t.look.room(t.context.room)!) : null
  }),
  question(`
    (when|from when|how soon) (is|will|can) ROOM [be] (free|available|vacant|empty|sold) [again|next]
    (until|till) when is ROOM (free|available|empty)
    how long is ROOM (free|available|empty)
  `, (f, t) => whenFree(t, roomIn(t, f.the('ROOM')))),
  question(`
    why is ROOM (closed|blocked|not free|not available|out of service|out of order)
    (until when|how long|till when|since when|for how long) is ROOM (closed|blocked|out of service|out of order)
    is ROOM (closed|blocked|broken|out of service|out of order|working|ok|okay|fine|open|repaired|fixed) [again|yet|already|now]
    (is|are) TEXT (in|of) ROOM [still] (broken|working|fixed|ok|okay|repaired|closed|leaking) [again|yet|already|now]
    (has|have) TEXT (in|of) ROOM been (repaired|fixed) [yet|already]
    (what is|what) (wrong|broken|up|the matter) (in|with) ROOM
    is [there] (anything|something) (wrong|broken|up|the matter) (in|with) ROOM
    (is there|are there) [a|any] (problem|problems|fault|faults|report|reports) (in|with|about|for) ROOM
    (what|what else) (was|has been|is) (reported|broken|wrong) (in|from|about) ROOM
    [(any|are there [any])] (reports|problems|faults) (in|from|about|with) ROOM
    is (that|this) (repaired|fixed|dealt with|solved|working) [again|yet|already|now]
    when (does|will|is) ROOM (open|reopen|opening|be open) [again]
  `, (f, t) => matter(t, f)),
  question(`
    (what|which) type [of room] is ROOM
    what (kind|sort) of room is ROOM
    (which|what) floor is ROOM [on]
    where is ROOM
    how many (people|guests) (fit in|can sleep in|fit into|can stay in) ROOM
    (what|which) beds (does|has) ROOM [have]
    how big is ROOM
    what is in ROOM
  `, (f, t) => {
    const r = roomIn(t, f.the('ROOM'))
    return say(`${r.number} is on floor ${r.floor}. ${typeWords(t.look.type(r.typeId))}.`, about(t, r))
  }),
  question(`
    ROOM
    (show|open|find|see|go to|take me to) [me] ROOM
  `, (f, t) => open(room(t, roomIn(t, f.the('ROOM'))))),
  question(`
    (check|where is|tell me about|what about|what is with|how is|what is going on in|status of) [me] ROOM
    [(show|tell|give)] [me] (everything|all|more) (about|on|of) ROOM
    what is ROOM status
    status ROOM
  `, (f, t) => room(t, roomIn(t, f.the('ROOM')))),

  question(`
    (was|were) [any] TEXT found [(in|at) hotel|today|yesterday]
    (did|has|have) (anybody|anyone|somebody|someone|we|you|housekeeping) (find|found) TEXT
    [show|show me] lost and found
    what [things] (was|were|has been) (found|left behind|forgotten|lost) [today|yesterday]
    (who|did anybody|did anyone) (found|find) (something|anything) [today]
  `, (f, t) => found(t, f)),

  // ---- many rooms
  question(`
    (which|what) (room|rooms|type|types|room types|kind of room) (has|have|comes with|come with|got) TEXT
    (do we have|have we|is there|are there|show|show me|find) [any] (room|rooms) with TEXT
  `, (f, t) => withBeds(t, f)),
  question(`
    [(where is|which is|what is|show|show me|find|find me)] [our] (nearest|closest|next) [free|available] (room|TYPE) to ROOM
    (which|what) [free|available] (room|TYPE) is (nearest|closest) to ROOM
    (is there|do we have|have we) [any] (free|available) (room|TYPE) (near|next to|close to|beside|by|around) ROOM
  `, (f, t) => nearestTo(t, f)),
  question(`
    (which|what|how many) (rooms|TYPE) (are|is) [still] [not] ${BEFORE} [now] [${ON_FLOOR}]
    (which|what|how many) (rooms|TYPE) ${ON_FLOOR} (are|is) [still] [not] ${BEFORE} [now]
    (which|what|how many) (rooms|TYPE) [${ON_FLOOR}] ${NEED} [${ON_FLOOR}]
    what is [still] [not] ${BEFORE} [now] [${ON_FLOOR}]
    what needs (cleaning|to be cleaned) [today] [${ON_FLOOR}]
    who (cleans|is cleaning|does|has|has to clean|is doing) [rooms (on|of)] FLOOR [today|now]
    [show|show me|list|any|are there any] [all] (dirty|clean|unclean|closed|blocked|ready|occupied|taken|unassigned|checked|inspected) (rooms|TYPE) [${ON_FLOOR}]
    is (any|a) room (dirty|closed|blocked|out of service|out of order) [${ON_FLOOR}]
  `, (f, t) => which(t, f)),
  question('(is|are) [all] [rooms (on|of)] FLOOR [all] [already] (clean|cleaned|done|finished|ready) [now|yet|already]', (f, t) => leftOn(t, f.the('FLOOR'), true)),
  question(`
    (what|how much|how many|which rooms|how many rooms) (is|are) [still] (left|to do|left to do|missing|to be done) [to (clean|do)] ${ON_FLOOR}
    what do we [still] have to (clean|do) ${ON_FLOOR}
    how far (are (we|you|they)|is cleaning) (on|with) FLOOR
    how is FLOOR (going|doing|looking)
  `, (f, t) => leftOn(t, f.the('FLOOR'), false)),
  question(`
    how many rooms (do we have|have we|are there|does hotel have|has hotel)
    how many TYPE (do we have|have we|are there)
    (what|which) (types|room types|types of (room|rooms)|kinds of (room|rooms)|rooms) (do we have|are there|does hotel have|have we)
    [show|list] [me] [all] room types
    TYPE
    (show|show me|list|where are|which are|which rooms are) [all|our] TYPE
    how many (people|guests) (fit|can sleep|sleep|can stay) in TYPE
    (what is|what is in|tell me about|describe) TYPE
  `, (f, t) => types(t, f)),
  question(`
    (what|which) (room|type) is [the|our] (cheapest|biggest|largest|most expensive|best) ${NIGHT}
    [(what|which) is] [the|our] (cheapest|biggest|largest|most expensive|best) (room|type) ${NIGHT}
    (which|what) (rooms|types|room types) (sleep|are for|fit|have beds for) (PEOPLE|NUMBER)
  `, (f, t) => sorted(t, f)),
  question(`
    how many floors (do we have|are there|have we|does hotel have)
    (which|what) floors (do we have|are there|have we|does hotel have)
  `, (_, t) => floors(t)),
  question(`
    [show|show me|open|go to|see|take me to] FLOOR
    [show|list] [all] rooms ${ON_FLOOR}
    (which|what|how many) rooms (are|do we have|have we|are there) ${ON_FLOOR}
    what is ${ON_FLOOR}
  `, (f, t) => floorOf(t, f.the('FLOOR'))),
]
