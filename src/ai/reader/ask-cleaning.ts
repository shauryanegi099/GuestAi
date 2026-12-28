// Questions about cleaning: who does which rooms and until when, how long a room takes, who is here today, and what was reported from the rooms.
import { sayTime } from '@/core/days'
import { step } from '@/core/jobs'
import type { CleaningJob, Look } from '@/core/look'
import type { Booking, Room, Staff } from '@/core/types'
import { count, list, lowerFirst, upperFirst } from '@/core/words'
import type { Reply, Row } from '../types'
import { guestName, isLeft, isOpen, jobFor, neededBy, nextGuest, noTime, numbers, readyWords, reportWords, roomRow, shown, stateWords, toClean, wantedAt } from './about-rooms'
import type { Fit } from './grammar'
import { now, onDay, roomIn, roomsIn, rows, say, staffIn, works } from './help'
import { guestsAt } from './names'
import { inTheDay } from './period'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

const LISTS = ['Cleaning lists']
const doneAt = (jobs: readonly CleaningJob[]) => `done at ${sayTime(Math.max(...jobs.map(j => j.to)))}`
/** How much of it nobody gets to today: "only 2 fit in before cleaning ends at 5:00 pm". Empty when everything fits. */
function tooMuch(l: Look, jobs: readonly CleaningJob[]): string {
  const end = sayTime(l.hotel.cleanUntil)
  const fit = jobs.filter(j => !j.over).length
  if (fit === jobs.length) return ''
  if (!l.cleaningHours) return `cleaning ended at ${end}`
  return `${fit ? `only ${fit}` : jobs.length === 1 ? 'it does not' : 'none of them'} ${fit > 1 || jobs.length === 1 ? 'fit' : 'fits'} in before cleaning ends at ${end}`
}

// ---- the list of one person
/** "11:40 am to 12:30 pm, after Nora Pelletier leaves, needed at 3:00 pm". Nobody promises a time that is after the end of cleaning. */
function jobWords(t: Talk, j: CleaningJob): string {
  const l = t.look
  const guest = j.waitsFor && (t.by.role === 'cleaner' ? 'the guest' : l.person(j.waitsFor, true))
  const next = neededBy(l, j.room)
  return [
    j.room.clean === 'cleaning' ? `being cleaned until ${sayTime(j.to)}` : j.over ? 'not today any more' : j.late ? `as soon as ${guest} has left` : `${sayTime(j.from)} to ${sayTime(j.to)}`,
    guest && !j.late && !j.over && `after ${guest} leaves`,
    j.service && 'the guest stays',
    next && (next.waitingSince !== null ? 'the next guest is waiting' : `needed at ${sayTime(next.eta ?? l.hotel.checkInFrom)}${!j.over && j.to > wantedAt(l, next) ? ', too late' : ''}`),
  ].filter(Boolean).join(', ')
}
/** What somebody has to clean, in which order and until when. next: only the room that comes now. floor: only the rooms on this one. */
export function cleaning(t: Talk, s: Staff, next = false, floor?: number): Reply {
  const l = t.look
  const you = s.id === t.by.id
  const [name, has, is] = you ? ['You', 'have', 'are'] : [s.name, 'has', 'is']
  const jobs = l.plan(s.id).filter(j => floor === undefined || j.room.floor === floor)
  const where = floor === undefined ? '' : ` on floor ${floor}`
  if (!jobs.length) return say(`${name} ${has} no rooms ${s.role === 'cleaner' ? 'left ' : ''}to clean${where}.${s.awayOn === l.today ? ` ${name} ${is} not here today.` : ''}`, { looked: LISTS, ...(s.role === 'cleaner' && { show: { screen: 'housekeeping' } }) })
  const look = { ...rows(jobs, j => roomRow(t, j.room, upperFirst(jobWords(t, j)))), show: { rooms: jobs.map(j => j.room.id) }, looked: LISTS }
  const busy = jobs.find(j => j.room.clean === 'cleaning')
  const j = jobs.find(j => j !== busy && !j.over)
  if (next && busy && !j) return say(`${name} ${is} in the last room${jobs.length > 1 ? ' for today' : ''}, ${busy.room.number}.`, look)
  const more = tooMuch(l, jobs)
  if (!next || !j) return say(`${name} ${has} ${count(jobs.length, 'room')} left${where}${more ? `, but ${more}` : ` and should be ${doneAt(jobs)}`}.`, look)
  return say(`${busy ? `First ${busy.room.number}, until ${sayTime(busy.to)}. Then ` : ''}${j.room.number}: ${jobWords(t, j)}.`, { ...look, ...now(t, null, j.room) })
}

/** Whether every room on the list is ready when its guest comes. */
function onTime(t: Talk, s: Staff): string {
  const l = t.look
  const late = l.plan(s.id).filter(j => {
    const next = neededBy(l, j.room)
    return next && (j.over || j.to > wantedAt(l, next))
  }).map(j => j.room)
  return late.length ? `${numbers(late)} will not be ready in time.` : 'Every room will be ready in time.'
}

// ---- everybody's list
function allCleaning(t: Talk): Reply {
  const l = t.look
  const staff = l.cleaners.map(s => ({ s, jobs: l.plan(s.id) }))
  const jobs = staff.flatMap(x => x.jobs)
  const free = l.withoutCleaner()
  // A room that somebody leaves today goes on a list by itself when they are gone.
  const [now, later] = [free.filter(r => !isLeft(l, r)), free.filter(r => isLeft(l, r))]
  const n = jobs.length + now.length
  if (!n && !later.length) return say('Every room is clean.', { looked: LISTS })
  const more = tooMuch(l, jobs)
  const until = !staff.length ? ', and nobody cleans today' : more ? `, but ${more}` : jobs.length ? `, ${doneAt(jobs)}` : ''
  const gone = later.length === 1 ? 'its guest has left' : 'their guests have left'
  const late = l.arriving().filter(b => l.roomOf(b) && l.lateFor(b)).length
  const text = [
    n > 0 && `${count(n, 'room')} ${n === 1 ? 'has' : 'have'} to be cleaned${until}.`,
    later.length > 0 && (n ? `${later.length} more ${later.length === 1 ? 'follows' : 'follow'} when ${gone}.` : `${count(later.length, 'room')} ${later.length === 1 ? 'has' : 'have'} to be cleaned when ${gone}.`),
    late > 0 && `${count(late, 'room')} will not be ready in time.`,
    staff.length > 0 && now.length > 0 && `Nobody is on ${numbers(now)} yet.`,
  ]
  return say(text.filter(Boolean).join(' '), {
    ...rows(staff, x => ({ text: x.s.name, sub: x.jobs.length ? `${count(x.jobs.length, 'room')}: ${numbers(x.jobs.map(j => j.room))}. ${upperFirst(tooMuch(l, x.jobs) || doneAt(x.jobs))}` : 'No rooms' })),
    show: { rooms: [...jobs.map(j => j.room), ...free].map(r => r.id) },
    looked: LISTS,
  })
}
/** The rooms that guests need today, the first one first. Whoever cleans sees only their own. */
function urgent(t: Talk): Reply {
  const l = t.look
  const staff = t.by.role === 'cleaner' ? l.cleaners.filter(s => s.id === t.by.id) : l.cleaners
  const jobs = staff.flatMap(s => l.plan(s.id)).flatMap(j => {
    const next = neededBy(l, j.room)
    return next ? [{ j, at: wantedAt(l, next) }] : []
  }).sort((a, b) => a.at - b.at)
  const [first] = jobs
  if (!first) return say('No room is needed today before it is clean.', { looked: LISTS })
  const { room, over, to } = first.j
  const next = (over || to > first.at) && works(t, [step('cleanFirst', { room: room.id })]) && [{ text: `Clean ${room.number} next`, ask: `clean ${room.number} first` }]
  return say(`${room.number}: ${jobWords(t, first.j)}.`, { ...(next && { choose: next }), ...(jobs.length > 1 && rows(jobs, x => roomRow(t, x.j.room, upperFirst(jobWords(t, x.j))))), show: { rooms: jobs.map(x => x.j.room.id) }, looked: [...LISTS, 'Arrivals'] })
}
/** "Is everything ready for tonight": the rooms of everybody who still comes today. */
function forArrivals(t: Talk): Reply {
  const l = t.look
  const all = l.arriving().map(b => ({ b, room: l.roomOf(b) }))
  if (!all.length) return say('Nobody else arrives today.', { looked: LISTS })
  const open = all.filter(x => !x.room || !l.isReady(x.room))
  const rooms = all.flatMap(x => x.room ?? [])
  if (!open.length) return say(all.length === 1 ? `Yes. ${rooms[0]!.number} is ready for today's arrival.` : `Yes. The rooms for all ${all.length} arrivals of today are ready.`, { ...shown(rooms), looked: LISTS })
  const ready = all.length - open.length
  const row = ({ b, room }: (typeof all)[number]): Row => (t.by.role !== 'cleaner' ? { text: l.name(b), sub: room ? readyWords(t, room) : 'No room yet', booking: b.id } : room ? roomRow(t, room, readyWords(t, room)) : { text: 'A guest', sub: 'No room yet' })
  return say(`Not yet. ${ready ? `${ready} of ${all.length} rooms for today's arrivals ${ready === 1 ? 'is' : 'are'} ready.` : `No room for today's ${count(all.length, 'arrival')} is ready.`}`, { ...rows(open, row), ...shown(open.flatMap(x => x.room ?? [])), looked: LISTS })
}
/** "Is everything clean?" */
function isAllClean(t: Talk): Reply {
  const r = allCleaning(t)
  return { ...r, say: `${toClean(t.look).length ? 'Not yet' : 'Yes'}. ${r.say}` }
}

// ---- one room
/** "Is 205 ready?" gets a yes or a no first. "When" and "how long" do not. */
function yesOrNo(t: Talk, f: Fit, all: readonly Room[]): string {
  const l = t.look
  const said = (...words: string[]) => f.said(t, ...words)
  if (said('when', 'how', 'tomorrow')) return ''
  if (said('today')) return all.every(r => isOpen(r) && !r.dnd) ? 'Yes. ' : 'No. '
  if (said('dirty') || (said('need', 'have', 'want') && said('cleaning', 'cleaned'))) return all.some(isOpen) ? 'Yes. ' : 'No. '
  if (said('being')) return all.every(r => r.clean === 'cleaning') ? 'Yes. ' : 'No. '
  if (all.some(isOpen)) return 'Not yet. '
  if (said('checked')) return all.every(r => r.clean === 'checked') ? 'Yes. ' : 'Not yet. '
  if (said('ready') && !all.every(r => l.stateOf(r) === 'available')) {
    const inside = all.flatMap(r => l.guestIn(r.id) ?? [])
    return !inside.length ? 'No. ' : inside.every(b => b.to <= l.today) ? 'Not yet. ' : ''
  }
  return said('ready') && !all.every(r => l.isReady(r)) ? 'Not yet. ' : 'Yes. '
}
function ready(t: Talk, f: Fit, howLong = false): Reply {
  const all = roomsIn(t, f.get('ROOMS') ?? [f.the('ROOM')])
  return say(`${yesOrNo(t, f, all)}${all.slice(0, 6).map(r => readyWords(t, r, howLong)).join('. ')}.`, { ...shown(all), looked: LISTS, ...now(t, null, all.length === 1 ? all[0] : null) })
}
/** "Will 205 be ready by 2 pm?" Without a time: before the next guest comes. */
function readyBy(t: Talk, f: Fit): Reply {
  const l = t.look
  const r = roomIn(t, f.the('ROOM'))
  const more = { ...shown([r]), looked: [...LISTS, 'Arrivals'], ...now(t, null, r) }
  const next = neededBy(l, r)
  const said = f.get('TIME')
  const by = said ? inTheDay(said) : next && wantedAt(l, next)
  const at = l.readyAt(r)
  if (by === null) return say(`Nobody needs it today. ${readyWords(t, r, false)}.`, more)
  const comes = said || !next ? '' : next.waitingSince !== null ? `, and ${lowerName(t, next)} is waiting` : `, and ${lowerName(t, next)} comes at ${sayTime(by)}`
  if (at === null) return say(`${readyWords(t, r, false)}${comes}.`, more)
  return say(`${at <= by ? 'Yes' : 'No'}. ${at <= l.time ? `${r.number} is ready now` : `${r.number} should be ready at ${sayTime(at)}`}${comes}.`, more)
}
const lowerName = (t: Talk, b: Booking) => (t.by.role === 'cleaner' ? 'the next guest' : t.look.person(b, true))
/** When the next guest needs it, and whether it will be ready. */
function needed(t: Talk, r: Room): Reply {
  const l = t.look
  const next = nextGuest(l, r)
  const more = { ...shown([r]), looked: ['Arrivals', ...LISTS], ...now(t, null, r) }
  if (!next) return say(`Nobody has booked ${r.number} yet. ${stateWords(t, r)}.`, more)
  if (next.waitingSince !== null) return say(`${guestName(t, next)} is waiting for ${r.number} now. ${readyWords(t, r, true)}.`, more)
  const at = l.readyAt(r)
  const late = at !== null && at > wantedAt(l, next)
  return say(`${r.number} is needed ${onDay(t, next.from)} at ${sayTime(next.eta ?? l.hotel.checkInFrom)}. ${at !== null && at > l.time && next.from === l.today ? `It should be ready at ${sayTime(at)}${late ? ', too late for that' : ''}` : stateWords(t, r)}.`, more)
}
function whoCleans(t: Talk, r: Room, past = false): Reply {
  const l = t.look
  const s = l.cleanerOf(r)
  const did = past && l.h.get('staff', r.cleanedBy)
  if (past && !isOpen(r)) return say(`${did ? `${did.id === t.by.id ? 'You' : did.name} cleaned ${r.number}` : 'That is not written down'}. ${stateWords(t, r)}.`, { ...shown([r]), looked: LISTS, ...now(t, null, r) })
  const job = jobFor(l, r)
  const at = l.readyAt(r) ?? (job && !job.late ? job.to : null)
  const more = { ...shown([r]), looked: LISTS, ...now(t, null, r) }
  const when = at !== null ? `, ready at ${sayTime(at)}` : isOpen(r) && !job ? `, but ${noTime(t, r)}` : ''
  if (s) return say(`${s.id === t.by.id ? 'You' : s.name} ${r.clean === 'cleaning' ? `${s.id === t.by.id ? 'are' : 'is'} cleaning ${r.number} now` : `${s.id === t.by.id ? 'have' : 'has'} ${r.number} on the list`}${when}.`, more)
  return say(r.clean === 'dirty' && l.stateOf(r) !== 'closed' ? `Nobody yet. ${r.number} is dirty and on no list.` : `Nobody. ${stateWords(t, r)}.`, more)
}
/** Who could clean a room that nobody has yet: whoever is done first. */
function whoCould(t: Talk, r: Room): Reply {
  const l = t.look
  const end = (s: Staff) => l.plan(s.id).at(-1)?.to ?? l.time
  const s = [...l.cleaners].sort((a, b) => end(a) - end(b))[0]
  if (l.cleanerOf(r) || !s) return whoCleans(t, r)
  return say(`${s.name} is done first, at ${sayTime(end(s))}.`, { choose: [{ text: `Give ${r.number} to ${s.name}`, ask: `give ${r.number} to ${s.name}` }], ...shown([r]), looked: LISTS, ...now(t, null, r) })
}
/** What somebody has cleaned. It is only known as long as the room stays clean. */
function hasCleaned(t: Talk, s: Staff): Reply {
  const rooms = t.look.rooms.filter(r => r.cleanedBy === s.id)
  const who = s.id === t.by.id ? 'you' : s.name
  const rest = cleaning(t, s)
  return { ...rest, say: `${rooms.length ? `${count(rooms.length, 'room')} that ${rooms.length === 1 ? 'is' : 'are'} clean now ${rooms.length === 1 ? 'was' : 'were'} cleaned by ${who}: ${numbers(rooms)}` : `No room that is clean now was cleaned by ${who}`}. ${rest.say}` }
}

// ---- who is here, and how it is done in this hotel
const WORK = { manager: 'Manager', desk: 'Front desk', cleaner: 'Housekeeping' }
/** Everybody who works in this hotel, or only those with one kind of work. */
function team(t: Talk, f: Fit): Reply {
  const only = f.said(t, 'manager', 'managers', 'boss') ? 'manager' : f.said(t, 'cleaner', 'cleaners', 'housekeeper', 'housekeepers', 'housekeeping') ? 'cleaner' : f.said(t, 'front desk', 'reception') ? 'desk' : null
  const all = t.look.h.all('staff').filter(s => s.active && (!only || s.role === only))
  const text = !all.length ? 'Nobody yet.' : all.length < 4 ? `${list(all.map(s => s.name))}.` : `${count(all.length, 'person', 'people')} work here.`
  return say(text, { ...(!only && rows(all, s => ({ text: s.name, sub: WORK[s.role] }))), looked: ['Colleagues'] })
}
/** Who cleans today, and who does not. */
function onDuty(t: Talk, f: Fit): Reply {
  const l = t.look
  const here = l.cleaners
  const away = l.h.all('staff').filter(s => s.active && s.role === 'cleaner' && s.awayOn === l.today)
  const asked = f.said(t, 'ill', 'sick', 'away', 'off', 'absent', 'not', 'holiday')
  const text = [
    here.length ? `${list(here.map(s => s.name))} ${here.length === 1 ? 'cleans' : 'clean'} today.` : 'Nobody cleans today.',
    away.length ? `${list(away.map(s => s.name))} ${away.length === 1 ? 'is' : 'are'} not here today.` : asked ? 'Nobody is away.' : '',
  ].filter(Boolean)
  return say((asked ? text.reverse() : text).join(' '), { ...rows(here, s => ({ text: s.name, sub: l.plan(s.id).length ? `${count(l.plan(s.id).length, 'room')}, ${tooMuch(l, l.plan(s.id)) || doneAt(l.plan(s.id))}` : 'No rooms' })), looked: ['Colleagues', ...LISTS] })
}
function isHere(t: Talk, s: Staff, asked: 'here' | 'away'): Reply {
  if (s.role !== 'cleaner') return say(`I only know who cleans today. ${s.name} works at the front desk.`)
  const here = s.awayOn !== t.look.today
  return say(`${here === (asked === 'here') ? 'Yes' : 'No'}. ${s.name} is ${here ? '' : 'not '}here today.`, { looked: ['Colleagues'] })
}
/** The hours, how often, and whether somebody looks at a clean room before it is given to a guest. */
function customs(t: Talk, f: Fit): Reply {
  const { cleanFrom, cleanUntil, serviceEvery: every, secondLook } = t.look.hotel
  const [often, check] = [f.said(t, 'often'), f.said(t, 'check', 'checks', 'checked', 'inspect', 'inspects', 'inspected')]
  const service = every === 0 ? 'While a guest stays, their room is only cleaned when somebody asks for it.' : `While a guest stays, their room is cleaned every ${every === 1 ? 'day' : `${every} days`}.`
  return say(often ? service : check ? (secondLook ? 'Yes. After the cleaning, somebody else checks the room before a guest gets it.' : 'No. A clean room is ready for the next guest.') : `Rooms are cleaned from ${sayTime(cleanFrom)} to ${sayTime(cleanUntil)}.`, { looked: ['Hotel settings'] })
}

// ---- what was seen in the rooms
/** Everything the front desk has not dealt with yet, and with repairs also the rooms that are closed for them. */
function reports(t: Talk, f: Fit): Reply {
  const l = t.look
  const repairs = f.said(t, 'broken', 'repaired', 'fixed', 'repair', 'repairs', 'faults', 'defects', 'damages')
  const who = f.get('STAFF')
  const by = who && staffIn(t, who)
  const all = l.notices().filter(n => (!repairs || n.kind === 'broken') && (!by || n.by === by.name))
  const closed = repairs && !by ? l.rooms.filter(r => l.stateOf(r) === 'closed') : []
  const text = [
    all.length ? `${count(all.length, 'report')} ${all.length === 1 ? 'is' : 'are'} open${by ? ` from ${by.name}` : ''}.` : closed.length ? '' : `There are no open reports${by ? ` from ${by.name}` : ''}.`,
    closed.length && `${count(closed.length, 'room')} ${closed.length === 1 ? 'is' : 'are'} closed: ${numbers(closed)}.`,
  ]
  const line = all.map(n => ({ text: `Room ${l.room(n.roomId)?.number}`, sub: `${reportWords(n)}. ${n.by} ${l.when(n.at)}`, room: n.roomId }))
  return say(text.filter(Boolean).join(' '), { ...rows([...line, ...closed.map(r => roomRow(t, r, `Closed until ${l.day(l.closure(r.id)!.to)}: ${lowerFirst(l.closure(r.id)!.reason)}`))], x => x), show: { rooms: [...new Set([...all.map(n => n.roomId), ...closed.map(r => r.id)])] }, looked: ['Reports from rooms'] })
}

export const cleaningQuestions: Rule[] = [
  question(`
    how long (will it|does it|will that|is it going to|will everything|will (cleaning|housekeeping)|does (cleaning|housekeeping)) [still] take [for all rooms|for everything|today|in total|altogether|to finish|until we are done|until everything is (clean|done)]
    how much longer (will it|does it|will cleaning|does cleaning) take
  `, (f, t) => (t.context.room && !f.said(t, 'everything', 'all', 'cleaning', 'housekeeping') ? null : allCleaning(t))),

  // ---- one room
  question(`
    (is|are) ROOMS [already] (ready|clean|cleaned|done|dirty|checked|finished) [yet|already|now]
    (has|have) ROOMS been (cleaned|done|checked) [yet|already]
    when [is|are|will|will be] ROOMS [be] (ready|clean|cleaned|done|finished)
    (is|are) ROOMS being cleaned
    (does|do) ROOMS (need cleaning|want cleaning|need to be cleaned|have to be cleaned|want to be cleaned)
    (is|are|will|does|do) ROOMS [be|get] cleaned today
  `, (f, t) => ready(t, f)),
  question(`
    how long (until|before) ROOMS (is|are) (ready|clean|cleaned|done|finished|free)
    how [much] (long|longer) (until|before|for) ROOMS
    how [much] (long|longer) (does|do|will|is|are) ROOMS [still] (take|need|be)
    how long (does|will) it take (until|before) ROOMS (is|are) (ready|clean|cleaned|done|finished|free)
    how long (does|will) it take [to] clean ROOMS
    how (soon|quickly) (is|are|can|will|will be) ROOMS [be] (ready|clean|cleaned|done|finished)
    how many (minutes|hours) until ROOMS (is|are) (ready|clean|done|finished)
  `, (f, t) => ready(t, f, true)),
  question(`
    (will|is|can) ROOM [be] (ready|clean|done|finished) (by|before|until|at) TIME
    (will|is|can) ROOM [be] (ready|clean|done|finished) (in time|on time|early enough) [for GUEST] [today]
    will ROOM be (ready|clean|done|finished) for GUEST [in time|on time] [today]
    is ROOM late [today]
  `, (f, t) => readyBy(t, f)),
  question(`
    (when|by when|until when) (must|should|does|has|need|needs) ROOM [have|need] [to] be (ready|clean|cleaned|done|finished|free)
    (when|by when) (is|do we need|do they need|will they need) ROOM [needed]
    (until when|how long) (do i|do we) have (for|in) ROOM
    is ROOM needed [today|now]
  `, (f, t) => needed(t, roomIn(t, f.the('ROOM')))),
  question(`
    (who|which cleaner) (cleans|is cleaning|does|has|is doing|is on|will clean|should clean|cleaned) ROOM [today]
    (who|which cleaner) has ROOM on (list|their list|his list|her list)
  `, (f, t) => {
    // "Who has 109" is about the guest.
    if (f.said(t, 'has') && !f.said(t, 'list', 'cleaner')) return null
    return whoCleans(t, roomIn(t, f.the('ROOM')), f.said(t, 'cleaned'))
  }),
  question('(who|which cleaner) (cleans|is cleaning|will clean|cleaned) ROOMS [today]', (f, t) => {
    const all = roomsIn(t, f.the('ROOMS'))
    return say(all.slice(0, 6).map(r => whoCleans(t, r, f.said(t, 'cleaned')).say).join(' '), { ...shown(all), looked: LISTS })
  }),
  question('(did|has|have) STAFF [already] (do|done|clean|cleaned|finish|finished) ROOMS [yet|already|today]', (f, t) => ready(t, f)),
  question(`
    (who|which cleaner) (can|could|should) (clean|do|take) ROOM [today|quickly|first]
  `, (f, t) => whoCould(t, roomIn(t, f.the('ROOM')))),

  question(`
    is ROOM (mine|my room|for me|on (my|our) list) [today]
    do i (have|clean) ROOM [today]
  `, (f, t) => {
    const r = roomIn(t, f.the('ROOM'))
    const a = whoCleans(t, r)
    return { ...a, say: `${t.look.cleanerOf(r)?.id === t.by.id ? 'Yes' : 'No'}. ${a.say}` }
  }),
  question(`
    (which|what) (room|rooms) (is|are) [the] [most] (urgent|important|needed first|needed next)
    (which|what) (room|rooms) (must|should|has to|have to) be (ready|clean|cleaned|done|finished) (first|next|soonest)
    (which|what) (room|rooms) (do we need|is needed|are needed) (first|next|soonest)
    who needs (room|rooms) (first|next|soonest)
  `, (_, t) => urgent(t)),

  // ---- one person
  question(`
    (what|which rooms|how many rooms) (did|has|have) STAFF [already] (clean|cleaned|do|done) [already] [today|so far|so far today|until now]
  `, (f, t) => (f.said(t, 'room', 'rooms', 'clean', 'cleaned') ? hasCleaned(t, staffIn(t, f.the('STAFF'))) : null)),
  question(`
    what (does|do|should|must|has|have|will) STAFF [still] [have|has] [to] [do|clean|get] [today|next|now|first]
    (what|which rooms|which room|what rooms) (is|are) STAFF (doing|cleaning|on|up to) [today|next|now]
    (which rooms|what rooms|which room|what) (does|do|should) STAFF [still] (have|clean|do|clean first|start with) [to clean] [today|next|left|first]
    (what is|show|show me|open|what is on) CREW (list|rooms|work|plan|cleaning list|day) [today]
    CREW (list|rooms|plan|work|cleaning list)
    how many rooms (does|do|has|have) STAFF [still] [have] [left] [to clean|to do] [today]
    how much [work] (does|do|has|have) STAFF [still] (have|left|have left) [to clean|to do] [today]
    when (is|will|are|am) STAFF [be] (done|finished|free|ready) [today]
    when (do|does|must|should) STAFF [have to|need to] (be (done|finished|ready)|finish|stop) [today]
    is STAFF (done|finished|busy|free) [yet|already]
    where is STAFF [now]
    how is STAFF doing
  `, (f, t) => cleaning(t, staffIn(t, f.get('STAFF') ?? f.the('CREW')), f.said(t, 'next', 'first'))),
  question(`
    (which rooms|what rooms|how many rooms|what) (does|do|should|has|have) STAFF [still] [have|has] [to] [clean|do] [left] (on|in) FLOOR [today]
    (which|what) rooms (on|in) FLOOR (does|do|should|has|have) STAFF [still] [have|clean|do|to clean] [today]
    [show|show me] CREW rooms (on|in) FLOOR [today]
    (which|what) rooms (on|in) FLOOR are (mine|for me|on my list)
  `, (f, t) => {
    const who = f.get('STAFF') ?? f.get('CREW')
    const s = who ? staffIn(t, who) : t.look.h.get('staff', t.by.id)
    return s ? cleaning(t, s, false, f.the('FLOOR')) : null
  }),
  question(`
    [(what|which room) (is|comes)] next [room]
    what now
    what (is|comes) next on list
    (which room|what) (is|comes) (next|first)
    where (do i|should i) (go|start|begin) [next|now|first]
    what is left [to (do|clean)]
  `, (_, t) => {
    const me = t.look.h.get('staff', t.by.id)
    return t.by.role === 'cleaner' && me ? cleaning(t, me, true) : null
  }),
  question(`
    how many are left [to (do|clean)]
    am i (late|on time|in time)
    (which|what) rooms (are|is) mine
    do i [still] have (a lot|lot|much|many rooms) [left] [to (do|clean)]
    how (long|much longer) do i (need|work|have to work|stay|take) [today|still]
    how much do i [still] have [left] [to (do|clean)] [today]
    when (is my shift|is my day|am i) (over|done|finished)
    (when can|can|may) i go home [now|already|today]
  `, (f, t) => {
    const me = t.look.h.get('staff', t.by.id)
    if (t.by.role !== 'cleaner' || !me) return null
    const r = cleaning(t, me)
    return f.said(t, 'late', 'time') ? { ...r, say: `${onTime(t, me)} ${r.say}` } : r
  }),

  question('[who is|what about|tell me about|show|show me] STAFF', (f, t) => {
    const who = f.the('STAFF')
    // "Nora" is rather the guest, when there is one.
    if (!who.staff.length || /^(me|myself|i)$/i.test(who.said) || guestsAt(t.look, t.words, who.from, who.to).length) return null
    const s = staffIn(t, who)
    return s.role === 'cleaner' ? cleaning(t, s) : say(`${s.name} ${s.role === 'manager' ? 'is a manager' : 'works at the front desk'}.`, { looked: ['Colleagues'] })
  }),

  // ---- everybody
  question(`
    (is everything|are all rooms) (clean|cleaned|ready|done) [yet|already|now]
  `, (_, t) => isAllClean(t)),
  question(`
    (is everything|are all rooms|are rooms) (clean|cleaned|ready|done) [yet|already|now] for (tonight|today|today's arrivals|today's guests|arrivals|new guests|guests|guests of today|evening)
    (are|is) [all] (arrivals|rooms (for|of) (tonight|today|arrivals|new guests|today's arrivals|today's guests)) ready [yet|already|now]
  `, (_, t) => forArrivals(t)),
  question(`
    (what|which rooms|what rooms|how many rooms) (has|have|needs|need|is|are) [still] [left] to be (cleaned|done) [today]
    (what|which rooms|how many rooms) (is|are) [still] (left|open) [to clean] [today]
    how (much|much cleaning|much work) is [still] left [to (clean|do)] [today]
    when (are|will) (we|they|cleaners) [be] (done|finished|ready) [with (cleaning|rooms)] [today]
    who (cleans|is cleaning|has to clean) [what] [today|now]
    (show|show me|what is|how is) [the] [housekeeping|cleaning] (plan|list|lists|going) [today]
    how (is|far is) [the] (cleaning|housekeeping) [going|doing] [today]
    when (is|will) (cleaning|housekeeping|everything) [be] (done|finished|clean|ready) [today]
    how far are (we|you) with [the] (cleaning|rooms)
    who has [the] (most|fewest|fewer|least|less|more) rooms
    which rooms are [still] not (done|finished|cleaned) [yet]
    who (has time|is free|is not busy|can help|is done first|finishes first) [today]
  `, (f, t) => {
    const me = t.look.h.get('staff', t.by.id)
    return t.by.role === 'cleaner' && me && f.said(t, 'left', 'open') ? cleaning(t, me) : allCleaning(t)
  }),
  question(`
    who works here
    who (is|are) [in|on] [our|my] (team|staff|colleagues|people here)
    (show|show me|list) [our|my|all] (team|staff|colleagues)
    who is [our|my] (manager|boss)
    who are [our|my] (managers|cleaners|housekeepers)
    who (is|works) (at|in) (front desk|reception|housekeeping)
  `, (f, t) => team(t, f)),
  question(`
    who (works|is working|is on duty|is on shift|is at work|is on) [here] [today|now]
    who (is|are) (ill|sick|away|off|absent|not here|not in|not working|on holiday) [today]
    (which|what|how many) (cleaners|colleagues|housekeepers|people) (are|is|do we have|work|clean|are working|have we) [here|in|on duty|away|ill|sick|off|absent] [today|now]
    is (everybody|everyone|all|anyone|anybody|somebody|someone) (here to clean|ill|sick|away|off|absent) [today]
  `, (f, t) => onDuty(t, f)),
  question(`
    is STAFF (here|working|in|at work|on duty|coming|cleaning) [today]
    (does|will) STAFF (work|come|clean|be here|come in) [today]
  `, (f, t) => (f.the('STAFF').staff.length ? isHere(t, staffIn(t, f.the('STAFF')), 'here') : null)),
  question(`
    is STAFF (ill|sick|away|off|absent|not here|at home|on holiday) [today]
  `, (f, t) => isHere(t, staffIn(t, f.the('STAFF')), 'away')),

  // ---- how it is done here
  question(`
    how often (do we|do you|does housekeeping|do cleaners) clean [occupied|all|taken|guest] [rooms] [of guests [who stay]]
    how often are [occupied|all|taken|guest] rooms [of guests [who stay]] cleaned
    (when|from when|until when|what time|from when to when|how long|how late) (do we|does housekeeping|do cleaners|can we) (clean|work|start|start cleaning|finish|stop|stop cleaning) [rooms]
    (when|until when|from when) are rooms cleaned
    what are [our|the] (cleaning hours|cleaning times|housekeeping hours|hours of housekeeping|hours for cleaning)
    (does|do) (somebody|someone|anybody|we|a second person) (check|inspect) [clean|cleaned] rooms [after cleaning|again]
    (do|must) [clean|cleaned] rooms [have to|need to] be (checked|inspected)
  `, (f, t) => customs(t, f)),

  // ---- reports
  question(`
    what (was|has been|is|did cleaners|did housekeeping) [still] (reported|report) [today|now] [(from|in|by) (rooms|cleaners|housekeeping)]
    [(show|show me|list|what|which|any|are there|are there any|do we have|do we have any)] [all|the|new|open] (reports|problems|faults|defects|repairs|damages) (are there|are open|do we have|) [open] [today] [(in|from|about) (rooms|cleaners|housekeeping|hotel)]
    what is [still] (broken|damaged) [today|now] [in hotel|in rooms]
    is (anything|something) (broken|damaged|reported) [today|now] [in hotel|in rooms]
    what (has|needs|must) [to] be (repaired|fixed) [today|now]
    what needs (repair|fixing)
    which rooms (have|has) [a|an|open] (problem|problems|report|reports|fault|faults|defect)
    what did STAFF (report|find|see|notice) [today]
    did STAFF (report|find|see|notice) (anything|something) [today]
    what (has|have) STAFF reported [today]
  `, (f, t) => reports(t, f)),
]
