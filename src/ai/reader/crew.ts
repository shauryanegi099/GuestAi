// Who cleans: the lists of the cleaners, sharing the work, and who is not here today.
import { step } from '@/core/jobs'
import { sayTime } from '@/core/days'
import type { Room, Staff } from '@/core/types'
import { count, list, upperFirst } from '@/core/words'
import type { Reply } from '../types'
import { about, each, names, shortest, the } from './cleaning'
import { goodDay } from './dates'
import { plan, roomIn, say, staffIn } from './help'
import { Lists, MOST_ROOMS } from './lists'
import { Chain } from './repairs'
import { order, wish, type Rule } from './rule'
import type { Talk } from './talk'

export const give = (t: Talk, rooms: readonly Room[], s: Staff): Reply =>
  each(t, rooms, r => r.cleanerId === s.id, so => `${s.id === t.by.id ? 'You already have' : `${s.name} already has`} ${list(so.map(r => r.number))}.`, r => [step('cleaner', { room: r.id, staff: s.id })])
/** Gives the rooms of one cleaner to another one, or to all others, the shortest list first. */
function share(t: Talk, from: Staff, to?: Staff): Reply {
  const chain = new Chain(t)
  const rooms = t.look.order(from.id).filter(r => r.clean !== 'cleaning')
  if (!rooms.length) return say(`${from.id === t.by.id ? 'You have' : `${from.name} has`} no rooms to give away.`)
  for (const r of rooms.slice(0, 40)) {
    const s = to ?? shortest(chain.look, from.id)
    if (!s) return say(`There is nobody else to clean the rooms of ${from.name}.`)
    chain.add(step('cleaner', { room: r.id, staff: s.id }))
  }
  return plan(t, chain.steps.length ? chain.steps : [step('cleaner', { room: rooms[0]!.id, staff: to!.id })], { show: { screen: 'housekeeping', rooms: rooms.map(r => r.id) }, ...(!to && { unsure: true }) })
}
/** Rooms that nobody has go to whoever is done first. Then the longest list gives rooms to the shortest, as long as everybody is home earlier for it. */
function even(t: Talk, who: readonly Staff[]): Reply {
  const lists = new Lists(t.look, who)
  for (const r of t.look.withoutCleaner().slice(0, MOST_ROOMS)) lists.give(r, lists.byEnd()[0]!.id)
  lists.even()
  const { steps } = lists
  const { cleanUntil } = t.look.hotel
  const last = Math.max(...who.map(s => lists.end(s.id)))
  const left = lists.over().length
  // One by one for a few people. Nobody works until the next morning, so then only what is left counts.
  const each = who.length <= 4 && last < 24 * 60
  const ends = each ? list(who.map(s => `${s.name} is done at ${sayTime(lists.end(s.id))}`)) : left ? `${count(left, 'room')} ${left === 1 ? 'is' : 'are'} still left when cleaning ends at ${sayTime(cleanUntil)}` : `everybody is done by ${sayTime(last)}`
  const over = each && last > cleanUntil ? ` Cleaning ends at ${sayTime(cleanUntil)}, so it is too much for today.` : ''
  const show = { screen: 'housekeeping' as const, rooms: steps.flatMap(s => (s.job === 'cleaner' ? [s.args.room] : [])) }
  return steps.length ? plan(t, steps, { say: `Then ${ends}.${over}`, unsure: true, show }) : say(`The lists are even already. ${upperFirst(ends)}.${over}`, { show })
}
/** Somebody goes home, or is here after all. */
const shift = (t: Talk, s: Staff, here: boolean) => plan(t, [step('shift', { staff: s.id, here })], { show: { screen: 'housekeeping', rooms: here ? [] : t.look.order(s.id).map(r => r.id) } })

export const crewRules: Rule[] = [
  order(`
    (give|assign|reassign|pass|hand|move|switch|transfer) ROOMS [from STAFF] to STAFF
    (give|assign) STAFF ROOMS
    STAFF (does|do|takes|take|cleans|gets|will do|will take|will clean|should do|should clean|should take|can do|can take|can clean) ROOMS [today]
    STAFF (does|do|takes|take|gets|will do|will take) ROOMS from STAFF
    let STAFF (do|clean|take|have) ROOMS [instead [of STAFF]]
    (ask|tell|get) STAFF to (clean|do|take|make up|start with) ROOMS
    (have|make) STAFF (clean|do|take) ROOMS
    send STAFF to [clean] ROOMS
    ROOMS (goes|go|is|are) (to|for) STAFF
    ROOMS to STAFF
    (put|add) ROOMS (on|to|onto|in) CREW [cleaning] (list|rooms)
    (put|add) ROOMS (on|to|onto) [cleaning] list of STAFF
    add ROOMS to STAFF
    (put|set) STAFF on ROOMS
    assign STAFF to ROOMS
    ROOMS (should|will) be (cleaned|done) by STAFF
  `, (f, t) => {
    const rooms = the(f, t)
    // "Let Joel clean 119 instead of Amira" names the new one first.
    const [a, b] = f.said(t, 'instead') || (f.said(t, 'from') && !f.said(t, 'to')) ? [...f.all('STAFF')].reverse() : f.all('STAFF')
    const to = staffIn(t, b ?? a ?? f.the('CREW'))
    const other = b && rooms.find(r => r.cleanerId !== staffIn(t, a!).id && r.cleanerId !== to.id)
    if (other) return say(`${other.number} is ${other.cleanerId ? `on the list of ${t.look.cleanerOf(other)?.name}` : 'on no cleaning list'}, not of ${staffIn(t, a!).name}.`, about(t, rooms))
    return give(t, rooms, to)
  }),
  order(`
    (give|pass|hand|move|assign|transfer) [all [of]] CREW [remaining|other] (rooms|list|work) to STAFF
    (give|pass|hand|move|assign|transfer) [all] [remaining|other] (rooms|list|work) of STAFF to STAFF
    STAFF (does|do|takes|take|takes over|gets|cleans|will do|will take|should do|should take|can take) [all] CREW (rooms|list|work)
    STAFF (does|do|takes|take|gets|cleans|will do|will take|should do|should take|can take) [all] (rooms|list|work) of STAFF
    (give|pass|hand|assign|transfer) STAFF [all] [remaining|other] (rooms|list|work) of STAFF
    (give|pass|hand|assign|transfer) STAFF [all] CREW (rooms|list|work)
    STAFF takes over (from|for) STAFF
  `, (f, t) => {
    // "Joel's rooms to Amira" and "the rooms of Joel to Amira", but "Amira takes the rooms of Joel".
    const [a, b] = f.get('CREW') ? [f.the('CREW'), f.the('STAFF')] : f.said(t, 'to') ? [f.the('STAFF'), f.the('STAFF', 1)] : [f.the('STAFF', 1), f.the('STAFF')]
    const [from, to] = [staffIn(t, a), staffIn(t, b)]
    return from.id === to.id ? null : share(t, from, to)
  }),
  order(`
    STAFF (is|am) (sick|ill|off|away|absent|on holiday|on vacation|at home|not here|not in|not coming|not working|not well|unwell) [today]
    STAFF (called in|reported|called) sick [today]
    STAFF (has|takes|took) (day off|day off today|today off|free today|free day)
    STAFF did not (come|show up|turn up) [to work] [today]
    STAFF (does not work|do not work|does not come|cannot come|can not come|will not come|does not come in) [in] [today]
    STAFF (went home|goes home|go home|has gone home|had to leave|has to leave|have to leave|has to go|have to go|is going home|am going home|has left) [early] [sick] [today]
    [today] STAFF (is|am) (sick|ill|off|away|absent|not here|not coming)
    STAFF (is|am) (done|finished) for (today|day)
    CREW (shift|day|work) is (over|done|finished) [now|for today]
  `, (f, t) => shift(t, staffIn(t, f.the('STAFF')), false)),
  order(`
    STAFF (is|am|feels|is feeling) (here|back|in|working|well again|better|better again|fit again) [again|after all] [today] [and (is|am) (here|back) [again] [today]]
    STAFF (is|am) not (sick|ill|away|off|absent) [today] [anymore|any more|after all]
    STAFF (works|work|comes|came|is coming|has come) [in] [today|after all|today after all]
    (mark|set) STAFF as (here|back|working) [today]
  `, (f, t) => shift(t, staffIn(t, f.the('STAFF')), true)),
  order('(mark|set) STAFF as (sick|ill|away|off|absent|not here) [today]', (f, t) => shift(t, staffIn(t, f.the('STAFF')), false)),
  // Who works is only known for today, so nothing is written down for another day.
  order(`
    STAFF (is|will be) (sick|ill|off|away|absent|not here|not coming|on holiday|on vacation) [on|from|until] DAY
    STAFF (does not work|do not work|does not come|cannot come|can not come|will not come|has day off|takes day off) [on|from|until] DAY
  `, (f, t) => {
    const s = staffIn(t, f.the('STAFF'))
    const day = goodDay(f.the('DAY'))
    if (day === t.look.today) return shift(t, s, false)
    return say(`I can only write down who is here today. Say it again on ${t.look.day(day)}, and I share out the rooms of ${s.name}.`, { show: { screen: 'housekeeping' } })
  }),
  // Only the day is known, and no hours.
  order(`
    STAFF (leaves|leave|goes|go|goes home|go home|stops|stop|finishes|finish|has to leave|have to leave|has to go|have to go|can only stay|works|work|is here) [only] (early|earlier|at TIME|until TIME) [DAY]
    STAFF (comes|come|starts|start|begins|begin|arrives|works|work|is here|is coming|will come) [only] (late|later|at TIME|from TIME|from TIME (to|until) TIME) [DAY]
    STAFF (is|am|will be) late [DAY]
  `, (f, t) => {
    const s = staffIn(t, f.the('STAFF'))
    const leaves = f.said(t, 'leaves', 'goes', 'stops', 'finishes', 'leave', 'go')
    return say('I only know who is here today, not from when until when.', { show: { screen: 'housekeeping' }, ...(leaves && s.awayOn !== t.look.today && s.role === 'cleaner' && { choose: [{ text: `${s.name} is not here today`, sub: 'The others get the rooms', ask: `${s.name} is not here today` }] }) })
  }),
  wish(`
    (share|split|divide|spread|distribute|balance|even out|level) [out] [all] [cleaning|dirty] (rooms|lists|list|work|cleaning) [evenly|fairly] [(between|among|to|with|over) [all] (cleaners|everybody|everyone|team|housekeepers|both|us)] [evenly|fairly]
    (share|split|divide|spread|distribute|balance) [out] [all] [cleaning|dirty] (rooms|lists|work|cleaning) [evenly] (between|among) STAFF and STAFF [evenly]
    (share|split|divide) (CREW (rooms|list|work)|(rooms|list|work) of STAFF) with STAFF [evenly]
    make lists (even|equal|fair)
  `, (f, t) => {
    const said = [...f.all('STAFF'), ...f.all('CREW')].map(c => staffIn(t, c))
    const who = said.length ? [...new Map(said.map(s => [s.id, s])).values()] : t.look.cleaners
    return who.length < 2 ? say(who.length ? `${who[0]!.name} is the only one who cleans today.` : 'Nobody cleans today.', { show: { screen: 'housekeeping' } }) : even(t, who)
  }),
  // "Amira has too many rooms": others take some, if that makes the lists more even.
  wish(`
    give STAFF (fewer|less) (rooms|work) [today]
    STAFF (has|have) (too many rooms|too much work|too much to do|too much|so many rooms|so much work) [today]
    STAFF (needs|need) (help|less work|fewer rooms|help with cleaning|help with rooms) [today]
    STAFF (cannot|will not|does not) (do|finish|clean|manage) (all|everything|all rooms|all of them|that many|it all) [today]
    take [away] (some|few) rooms (from|off) STAFF
  `, (f, t) => {
    const s = staffIn(t, f.the('STAFF'))
    const show = { show: { screen: 'housekeeping' as const, rooms: t.look.order(s.id).map(r => r.id) } }
    if (s.role !== 'cleaner') return say(`${s.name} has no cleaning list.`, show)
    if (!t.look.cleaners.some(x => x.id !== s.id)) return say(`Nobody else cleans today, so ${s.name} has every room.`, show)
    const r = even(t, t.look.cleaners)
    const moves = (r.steps ?? []).flatMap(x => (x.job === 'cleaner' ? [{ from: t.look.room(x.args.room)?.cleanerId, to: x.args.staff }] : []))
    if (moves.some(x => x.from === s.id && x.to !== s.id) && !moves.some(x => x.to === s.id && x.from !== s.id)) return r
    return say(`${s.name} has ${count(t.look.order(s.id).length, 'room')}. The lists are as even as they can be.`, show)
  }),
  // Nobody is here: everybody who is on duty is marked as away, after a yes.
  wish(`
    (nobody|no one|no cleaner) (can clean|cleans|is here to clean|works|comes|is here|will clean) today
    we have no (cleaner|cleaners|housekeeping) today
    all cleaners are (ill|sick|away|off) [today]
  `, (_, t) => {
    const all = t.look.cleaners
    const housekeeping = { show: { screen: 'housekeeping' as const } }
    return all.length ? plan(t, all.map(s => step('shift', { staff: s.id, here: false })), housekeeping) : say('Nobody is marked as here today already.', housekeeping)
  }),
  wish('(share|split|divide) (CREW (rooms|list|work)|(rooms|list|work) of STAFF) [(between|among|with) (others|rest|everyone)] [evenly]', (f, t) => share(t, staffIn(t, f.get('CREW') ?? f.the('STAFF')))),
  order(`
    (give|assign) all [dirty|open|remaining|unassigned|uncleaned|free] rooms to STAFF
    (give|assign) all rooms (that are dirty|that need cleaning|without cleaner|nobody has|with no cleaner) to STAFF
    STAFF (does|takes|cleans|should do|should clean|should take) (everything|all rooms|all dirty rooms|rest) [today]
    (give|assign) (everything|rest|rest of rooms) to STAFF
  `, (f, t) => {
    const s = staffIn(t, f.the('STAFF'))
    const free = f.said(t, 'unassigned', 'without', 'nobody', 'no', 'rest')
    const rooms = t.look.rooms.filter(r => r.clean === 'dirty' && r.cleanerId !== s.id && (!free || !r.cleanerId))
    if (!rooms.length) return say(free ? 'Every dirty room is already on a list.' : `${s.name} already has every dirty room.`)
    return rooms.length > 40 ? say(`${count(rooms.length, 'room')} at once is too much. Say which ones.`) : { ...give(t, rooms, s), unsure: true }
  }),
  order(`
    (take|remove|get) ROOMS (off|from) [all|every] [cleaning] (list|lists|plan)
    (take|remove|get) ROOMS (off|from) CREW [cleaning] (list|rooms|plan)
    (take|remove|get) ROOMS (off|from) [cleaning] (list|plan) of STAFF
    (take|remove) ROOMS (off|from|away from) STAFF
    (unassign|unschedule) ROOMS [from STAFF]
    (nobody|no one) (cleans|should clean|has to clean|needs to clean|does) ROOMS [today]
    (do not|no need to) clean ROOMS [today]
    ROOMS (needs|need) no cleaning [today]
    skip ROOMS [today]
  `, (f, t) => {
    const rooms = the(f, t)
    const c = f.get('CREW') ?? f.get('STAFF')
    const s = c && staffIn(t, c)
    const other = s && rooms.find(r => r.cleanerId !== s.id)
    if (other) return say(`${other.number} is ${other.cleanerId ? `on the list of ${t.look.cleanerOf(other)?.name}, not of ${s.name}` : 'not on a cleaning list'}.`, about(t, rooms))
    return each(t, rooms, r => !r.cleanerId, so => `${names(so)} not on a cleaning list.`, r => [step('cleaner', { room: r.id, staff: null })])
  }),
  order(`
    (leave|keep|save) ROOM (for later|for end|until later|until end)
    (skip|leave) ROOM for now
    (do|clean) ROOM (last|later|at end)
    ROOM (can wait|last|comes last)
    (put|move) ROOM (last|to end|to bottom|at end) [of list]
  `, (f, t) => {
    const r = roomIn(t, f.the('ROOM'))
    return say(`A room cannot wait on the list. ${r.cleanerId ? 'Say which one comes first, or take it off.' : `${r.number} is on no list.`}`, { ...(r.cleanerId && { choose: [{ text: `Take ${r.number} off the list`, ask: `take ${r.number} off the list` }] }), ...about(t, [r]) })
  }),
  order(`
    (cancel|stop|skip) (cleaning|housekeeping|room service|service) (of|for|in) ROOMS [today]
    no (cleaning|housekeeping) (for|in) ROOMS [today]
  `, (f, t) => {
    const rooms = the(f, t)
    const on = rooms.filter(r => r.cleanerId)
    if (!on.length) return say(`${names(rooms)} on no cleaning list.`, about(t, rooms))
    return say(`${list(on.map(r => `${r.number} is on the list of ${t.look.cleanerOf(r)?.name}`))}.`, { choose: [{ text: `Take ${on.length === 1 ? 'it' : 'them'} off the list`, ask: `take ${list(on.map(r => r.number))} off the list` }], ...about(t, rooms) })
  }),
]
