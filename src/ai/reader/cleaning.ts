// Cleaning: how clean a room is, which one comes first, and the sign on the door.
import { step, type Step } from '@/core/jobs'
import { sayTime } from '@/core/days'
import { CLEAN, type Room, type Staff } from '@/core/types'
import { list } from '@/core/words'
import type { Reply } from '../types'
import { jobFor, readyWords } from './about-rooms'
import type { Fit } from './grammar'
import { adding, already, bookingOf, isHere, now, plan, roomIn, roomsIn, say, staffIn, tryOut, works } from './help'
import { inTheDay } from './period'
import { Chain } from './repairs'
import { order, wish, type Rule } from './rule'
import type { Talk, Who } from './talk'

const seen = (rooms: readonly Room[]) => ({ show: { rooms: rooms.map(r => r.id) } })
/** What the answer is about: these rooms, and "it" when there is only one. */
export const about = (t: Talk, rooms: readonly Room[]) => ({ ...seen(rooms), ...now(t, null, rooms.length === 1 ? rooms[0] : null) })
export const the = (f: Fit, t: Talk) => roomsIn(t, f.get('ROOMS') ?? [f.the('ROOM')])
export const names = (rooms: readonly Room[]) => `${list(rooms.map(r => r.number))} ${rooms.length === 1 ? 'is' : 'are'}`
/** Does it in every room that is not so yet, and names the others. */
export function each(t: Talk, rooms: readonly Room[], isSo: (r: Room) => boolean, words: (so: readonly Room[]) => string, steps: (r: Room) => Step[]): Reply {
  const so = rooms.filter(isSo)
  const said = so.length ? words(so) : ''
  if (so.length === rooms.length) return already(said, about(t, rooms))
  return plan(t, rooms.filter(r => !so.includes(r)).flatMap(steps), { say: said, ...about(t, rooms) })
}

// ---- how clean it is
type Clean = 'dirty' | 'cleaning' | 'clean' | 'checked'
export function mark(t: Talk, rooms: readonly Room[], to: Clean, by?: Staff): Reply {
  const l = t.look
  const [room] = rooms
  if (rooms.length === 1 && to === 'dirty' && room!.clean === to && l.cleanerOf(room!)) return already(onList(t, room!), about(t, rooms))
  // Looked at by a second person, but nobody had said that it was clean.
  if (to === 'checked' && rooms.some(r => r.clean === 'dirty' || r.clean === 'cleaning')) t.guessed = true
  const r = each(t, rooms, r => r.clean === to || (to === 'clean' && r.clean === 'checked'), so => `${names(so)} already marked "${CLEAN[so.length === 1 ? so[0]!.clean : to].toLowerCase()}".`, r => [
    ...(by && to === 'cleaning' && r.cleanerId !== by.id ? [step('cleaner', { room: r.id, staff: by.id })] : []),
    ...(to === 'checked' && r.clean !== 'clean' ? [step('clean', { room: r.id, to: 'clean' })] : []),
    step('clean', { room: r.id, to }),
  ])
  if (r.steps || to !== 'cleaning' || rooms.length > 1) return r
  // Whoever begins the next room has mostly finished the last one, and only forgot to say so.
  const who = by?.id ?? (t.by.role === 'cleaner' ? t.by.id : room!.cleanerId)
  const last = l.rooms.find(x => x.clean === 'cleaning' && x.cleanerId === who)
  if (!last || !works(t, [step('clean', { room: last.id, to: 'clean' }), step('clean', { room: room!.id, to })])) return r
  return { ...r, choose: [{ text: `${last.number} is clean, start ${room!.number}`, ask: `${last.number} is clean and start cleaning ${room!.number}` }] }
}
/** "215 is on the list of Amira and should be ready at 1:10 pm." */
function onList(t: Talk, r: Room): string {
  const s = t.look.cleanerOf(r)
  const at = t.look.readyAt(r)
  return `${r.number} is ${r.clean === 'cleaning' ? `being cleaned${s ? ` by ${s.id === t.by.id ? 'you' : s.name}` : ''}` : s?.id === t.by.id ? 'on your list' : `on the list of ${s?.name}`}${at === null ? '' : ` and should be ready at ${sayTime(at)}`}.`
}
/** What somebody still has to clean. */
const left = (t: Talk, staff: string) => t.look.order(staff).filter(r => r.clean === 'dirty' || r.clean === 'cleaning')
/** The next rooms on their lists, in the order they were said. */
function first(t: Talk, rooms: readonly Room[]): Reply {
  const chain = new Chain(t)
  const go = (r: Room) => step('cleanFirst', { room: r.id })
  const so: Room[] = []
  // The last one is put first, then the one before it, and so on.
  for (const r of [...rooms].reverse()) {
    const error = chain.add(go(r))
    if (error && !error.includes('already')) return plan(t, [go(r)], about(t, rooms))
    if (error) so.unshift(r)
  }
  // Was already next, and still is when the others have come first.
  const words = so.flatMap(r => {
    const o = tryOut({ look: chain.look, by: t.by }, [go(r)])
    return o.ok ? [] : [o.error]
  }).join(' ')
  return chain.steps.length ? plan(t, chain.steps, { say: words, ...about(t, rooms) }) : already(words, about(t, rooms))
}
/** Whoever has the shortest list. */
export const shortest = (l: Talk['look'], not?: string): Staff | undefined => l.cleaners.filter(s => s.id !== not).sort((a, b) => l.order(a.id).length - l.order(b.id).length)[0]
/** "Clean 215 before 2 pm": it comes next if it would be late otherwise. Whoever asked hears when it is ready. */
function cleanBy(t: Talk, room: Room, by: number): Reply {
  const more = about(t, [room])
  const inside = t.look.guestIn(room.id)
  const isClean = t.look.isReady(room)
  if (isClean && t.look.stateOf(room) === 'available') return already(`${room.number} is ready now.`, more)
  if (isClean && inside && inside.to > t.look.today) return already(`${room.number} is clean already.`, more)
  // While somebody lives there it is never ready for the next guest, and it gets cleaned all the same.
  const done = (l: Talk['look']) => {
    const job = jobFor(l, room)
    return l.readyAt(room) ?? (job && !job.late ? job.to : null)
  }
  const at = done(t.look)
  if (at !== null && at <= by) return already(`${room.number} should be ready at ${sayTime(at)}.`, more)
  const chain = new Chain(t)
  const error = chain.add(step('cleanFirst', { room: room.id }))
  const then = done(chain.look)
  if (error || then === null || (at !== null && then >= at)) return say(at === null ? `${readyWords(t, room)}.` : `${room.number} should be ready at ${sayTime(at)}. It cannot be sooner.`, more)
  return plan(t, chain.steps, { say: `Cleaned next, ${room.number} is ready at ${sayTime(then)}${then > by ? `, not by ${sayTime(by)}` : ''}.`, unsure: true, ...more })
}
/** "Clean 215": it needs cleaning, whoever does it. */
export function pleaseClean(t: Talk, rooms: readonly Room[]): Reply {
  const todo = rooms.filter(r => r.clean === 'clean' || r.clean === 'checked')
  if (todo.length) return plan(t, todo.map(r => step('clean', { room: r.id, to: 'dirty' })), { ...about(t, rooms), say: `${names(todo)} marked clean now.`, unsure: true })
  const free = rooms.filter(r => !r.cleanerId)
  if (!free.length) {
    const choose = rooms.filter(r => r.clean === 'dirty').slice(0, 3).map(r => ({ text: `Clean ${r.number} next`, ask: `clean ${r.number} first` }))
    return already(rooms.slice(0, 4).map(r => onList(t, r)).join(' '), { ...about(t, rooms), ...(choose.length && { choose }) })
  }
  const chain = new Chain(t)
  for (const r of free) {
    const s = shortest(chain.look)
    if (!s) return plan(t, [step('cleanFirst', { room: r.id })], about(t, rooms))
    const error = chain.add(step('cleaner', { room: r.id, staff: s.id }))
    if (error) return say(error, about(t, rooms))
  }
  return plan(t, chain.steps, { ...about(t, rooms), unsure: true })
}

/** Something for the room that this guest lives in. */
function ofGuest(t: Talk, who: Who, steps: (r: Room) => Step[], words = ''): Reply {
  const b = bookingOf(t, who, isHere)
  const r = t.look.roomOf(b)
  return b.status === 'in' && r ? plan(t, steps(r), { say: words, show: { booking: b.id, rooms: [r.id] }, ...now(t, b, r) }) : say(`${t.look.person(b)} is not here yet.`, now(t, b))
}
const STAYS_ON = 'It stays on until somebody turns it off.'
/** The sign on the door. */
export const quiet = (t: Talk, f: Fit, on: boolean): Reply =>
  each(t, the(f, t), r => r.dnd === on, so => `Do not disturb is already ${on ? 'on' : 'off'} for ${list(so.map(r => r.number))}.`, r => [step('dnd', { room: r.id, on })])

export const cleaningRules: Rule[] = [
  order(`
    ROOMS (is|are) [already] (clean|cleaned|ready|done|finished|spotless|made up)
    ROOMS (has|have) been (cleaned|done|made up)
    ROOMS (was|were|got) (cleaned|done|made up) [already] [today]
    ROOMS (clean|cleaned|done|ready|finished)
    (mark|set|put|change) ROOMS [as] (clean|cleaned|ready|done|finished)
    (set|change) ROOMS to (clean|cleaned|ready|done|finished)
    (finished|cleaned|done|done with|finished with|finished cleaning|completed) ROOMS
    (i|we) [have|am|are] (finished|cleaned|did|done|done with|finished with|finished cleaning|completed) ROOMS
    STAFF [has|is] (finished|cleaned|did|done|done with|finished with|finished cleaning|completed) ROOMS
    STAFF [has|is] (finished|done) [with|in|cleaning] ROOMS
    (finish|complete) ROOMS
  `, (f, t) => {
    const rooms = the(f, t)
    // "Check out Nora and clean", said at the desk: that is work for somebody, and no news.
    const work = f.get('ROOMS')?.[0]?.said === '' && f.said(t, 'clean') && t.by.role !== 'cleaner' && rooms[0]!.clean === 'dirty'
    // "Priya's room ready" could just as well be a question.
    if (f.get('ROOMS')?.some(x => x.of) && t.words.length < 4) t.guessed = true
    return work ? null : mark(t, rooms, 'clean')
  }),
  wish(`
    STAFF [has|is] (finished|cleaned|did|done|done with|finished with|completed) (all [of]|) (his|her|their|my|) rooms
    [all [of]] CREW rooms (is|are) (clean|cleaned|ready|done|finished)
    (mark|set) [all [of]] CREW rooms [as|to] (clean|cleaned|ready|done|finished)
  `, (f, t) => {
    const s = staffIn(t, f.get('STAFF') ?? f.the('CREW'))
    const rooms = left(t, s.id)
    return rooms.length ? mark(t, rooms, 'clean') : say(`${s.name} has no rooms left on the list.`)
  }),
  // Only somebody who cleans can mean their own list with "everything".
  wish(`
    (everything|all rooms|all [of] rooms|all work) (is|are) (clean|cleaned|ready|done|finished) [now]
    i (am|have) (done|finished) [with] (everything|all rooms|all) [today]
    (mark|set) (everything|all rooms) [as|to] (clean|cleaned|done|finished)
    all (done|clean|finished|cleaned)
  `, (_, t) => {
    if (t.by.role !== 'cleaner') return null
    const rooms = left(t, t.by.id)
    return rooms.length ? mark(t, rooms, 'clean') : say('There are no rooms left on your list.')
  }),
  order(`
    ROOMS (is|are) being (cleaned|done|made up)
    (start|begin|started|starting) [cleaning|with|on] ROOMS
    i [have] (start|started|begin|begun|am starting|am cleaning|am doing|am in|am on) [cleaning|with|on] ROOMS
    (mark|set) ROOMS [as|to] (being cleaned|cleaning|in progress|started)
    STAFF (started|starts|is starting|is cleaning|is doing|is on|is in|has started|begins|began) [cleaning|with|on] ROOMS
  `, (f, t) => {
    const s = f.get('STAFF')
    return mark(t, the(f, t), 'cleaning', s && staffIn(t, s))
  }),
  order(`
    ROOMS (is|are) [still] (dirty|unclean|mess|filthy) [again]
    ROOMS (is|are) (not clean|not ready|not cleaned|not done) [yet]
    ROOMS (is|are) not (really|properly|quite|very|that) clean
    ROOMS (failed|did not pass) [check|inspection]
    ROOMS (needs|need) [another|new] (cleaning|to be cleaned|clean) [again]
    ROOMS (has|have|is|are) to be cleaned [again]
    clean ROOMS again
    (redo|reclean) ROOMS
    ROOMS (is|are) [all] ready (to be cleaned|to clean|for cleaning|for housekeeping|for you to clean)
    ROOMS can be cleaned [now|again]
    ROOMS [still] dirty [again]
    (mark|set|put|change) ROOMS [as|to] (dirty|not clean|unclean|not ready|needs cleaning)
    [(mark|put)] ROOMS (to be cleaned|for cleaning)
  `, (f, t) => {
    const rooms = the(f, t)
    // The guests are out, so the sign on the door is what kept the cleaner away.
    if (f.said(t, 'can') && rooms.every(r => r.dnd)) return { ...quiet(t, f, false), unsure: true }
    // "118 is not clean yet" is no news while somebody is on it.
    if (f.said(t, 'yet', 'still') && rooms.every(r => r.clean === 'dirty' || r.clean === 'cleaning')) return pleaseClean(t, rooms)
    return mark(t, rooms, 'dirty')
  }),
  order('(mark|put) ROOMS to clean', (f, t) => {
    const rooms = the(f, t)
    const said = rooms.map(r => r.number).join(', ')
    return say(`${rooms.length === 1 ? 'Is it' : 'Are they'} clean now, or still to be cleaned?`, { choose: [{ text: 'Clean now', ask: `mark ${said} as clean` }, { text: 'To be cleaned', ask: `mark ${said} as dirty` }], ...about(t, rooms) })
  }),
  order(`
    ROOMS (is|are) [already] (checked|inspected|approved|looked at)
    ROOMS (has|have) been (checked|inspected|approved)
    ROOMS (was|were) (checked|inspected|approved)
    ROOMS (checked|inspected|approved)
    ROOMS (passed|passes) [check|inspection]
    (i|we) [have] (checked|inspected|approved|looked at) ROOMS
    (mark|set) ROOMS [as|to] (checked|inspected|approved|clean and checked)
  `, (f, t) => mark(t, the(f, t), 'checked')),
  order(`
    (clean|do|finish|make up|prepare) ROOMS (first|next)
    (clean|do) first ROOMS
    ROOMS (first|next)
    (prioritise|prioritize|rush|hurry|hurry up with) [cleaning [of]] ROOMS
    (put|move) ROOMS (first|next|on top|to top) [(on|of) [cleaning] list]
    (put|move) ROOMS (on|to) top of [cleaning] list
    make ROOMS (next|first|priority)
    ROOMS (has|have|is|are) (priority|urgent|next|first)
    (start|begin) with ROOMS
    clean ROOMS before (everything else|all others|others|rest|anything else)
  `, (f, t) => (f.said(t, 'with') && !f.said(t, 'hurry') && t.by.role === 'cleaner' ? mark(t, the(f, t), 'cleaning') : first(t, the(f, t)))),
  wish('(can|could) ROOMS be (cleaned|done|ready) (first|next|now|soon|sooner|earlier)', (f, t) => first(t, the(f, t))),
  order('[(clean|do)] ROOMS first [and] then ROOMS', (f, t) => first(t, f.all('ROOMS').flatMap(p => roomsIn(t, p)))),
  order(`
    (clean|do) ROOM before ROOM
    ROOM is more (important|urgent) than ROOM
  `, (f, t) => {
    const [a, b] = f.all('ROOM').map(p => roomIn(t, p)) as [Room, Room]
    if (a.cleanerId !== b.cleanerId) return say(`${a.number} and ${b.number} are not on the same list.`, about(t, [a, b]))
    return { ...first(t, [a]), unsure: true }
  }),
  order(`
    clean ROOM [first] (before|by|until) TIME [today]
    (get|have) ROOM (clean|cleaned|ready) (before|by|until) TIME [today]
    ROOM (must|should|has to|needs to) be (clean|cleaned|ready|done) (before|by|until|at) TIME [today]
    [we] need ROOM [ready|clean|cleaned] (before|by|until|at) TIME [today]
  `, (f, t) => cleanBy(t, roomIn(t, f.the('ROOM')), inTheDay(f.the('TIME')))),
  order(`
    clean ROOMS
    (clean|make up|prepare|tidy up) ROOMS
    (get|have) ROOMS (clean|cleaned|ready)
    send (cleaner|housekeeper|housekeeping) to [clean] ROOMS
    send (somebody|someone) to clean ROOMS
    ROOMS (should|must) be cleaned
    (make sure|ensure|see that|see to it that) ROOMS (is|are|gets|get) (clean|cleaned|done|ready)
  `, (f, t) => pleaseClean(t, the(f, t))),
  wish(`
    (can|could) (somebody|someone|anybody|anyone) clean ROOMS [today]
    (somebody|someone) (should|must|has to|needs to) clean ROOMS [today|again]
    (we|i) need ROOMS cleaned [today]
  `, (f, t) => pleaseClean(t, the(f, t))),
]

/** The sign on the door. It is what keeps a cleaner out. */
export const signRules: Rule[] = [
  order(`
    do not disturb ROOMS [today|tonight]
    do not disturb (for|in|on) ROOMS [today|tonight]
    ROOMS (does|do) not want to be disturbed
    ROOMS (should|must) not be disturbed
    ROOMS [is|has|have|wants|want] [on] do not disturb [on|sign] [(on|at) door]
    there is do not disturb [sign] (on|at|in) [door of] ROOMS
    turn on do not disturb (for|in|on) ROOMS
    turn do not disturb on (for|in|on) ROOMS
    (put|set) ROOMS (on|to) do not disturb
    (put|set|switch) do not disturb (on|for|in) ROOMS
    do not disturb on for ROOMS
    leave ROOMS alone
    (nobody|no one) (disturbs|should disturb) ROOMS
  `, (f, t) => quiet(t, f, true)),
  // The sign on the door is what keeps the cleaner out.
  wish(`
    ROOMS (does|do) not want (cleaning|housekeeping|to be cleaned|service) [today]
    ROOMS (wants|want) no (cleaning|housekeeping|service) [today]
  `, (f, t) => adding(quiet(t, f, true), STAYS_ON)),
  wish(`
    GUEST (wants|want|needs|need) no (cleaning|housekeeping|service) [today]
    GUEST (does|do) not (want|need) (cleaning|housekeeping|service|(his|her|their) room [to be] cleaned|room [to be] cleaned) [today]
  `, (f, t) => ofGuest(t, f.the('GUEST'), r => [step('dnd', { room: r.id, on: true })], STAYS_ON)),
  // Their room is clean for them, and still they want somebody to come.
  wish(`
    GUEST (wants|want|needs|need|would like|asks for|asked for) ((his|her|their|its|) room [to be] cleaned|cleaning|housekeeping|clean room) [today|now]
    GUEST (would like|wants) to have (his|her|their|) room cleaned [today|now]
  `, (f, t) => ofGuest(t, f.the('GUEST'), r => [...(r.dnd ? [step('dnd', { room: r.id, on: false })] : []), step('clean', { room: r.id, to: 'dirty' })])),
  order(`
    do not disturb GUEST
    GUEST (does|do) not want to be disturbed
    GUEST (wants|asked) not to be disturbed
  `, (f, t) => ofGuest(t, f.the('GUEST'), r => [step('dnd', { room: r.id, on: true })])),
  order(`
    ROOMS (can|may) be disturbed [again]
    turn off do not disturb (for|in|on) ROOMS
    turn do not disturb off (for|in|on) ROOMS
    do not disturb off [(for|in)] ROOMS
    ROOMS do not disturb off
    (take|remove|end|stop|cancel|clear|no more) do not disturb (from|for|in|on) ROOMS
    take do not disturb off ROOMS
    take ROOMS off do not disturb
    ROOMS no longer (wants|has|needs) do not disturb
  `, (f, t) => quiet(t, f, false)),
]
