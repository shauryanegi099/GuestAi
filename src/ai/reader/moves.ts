// Which room a guest has: giving one, changing it, swapping two.
import { step } from '@/core/jobs'
import { sayTime } from '@/core/days'
import type { ArgsOf } from '@/core/jobs'
import type { Booking, Room } from '@/core/types'
import { list } from '@/core/words'
import type { Choice, Reply } from '../types'
import { apart, howNear } from './about-rooms'
import type { Fit } from './grammar'
import { about, already, bookingOf, first, isLiveNow, now, plan, refusal, roomIn, say, showing, typeIn, unique, whose, works } from './help'
import { Chain } from './repairs'
import { order, wish, type Rule } from './rule'
import { moveBack } from './record'
import { onlyRoom, roomBefore } from './slots'
import type { Place, Talk, Who } from './talk'

export const MOVE = '(move|switch|transfer|shift|relocate|change|put|send)'
export const WANTS = '(wants|want|would like|needs|need|asks|prefers)'
const ANOTHER = '(another|a different|different|a new|new|some other|a better|better)'
/** What can be asked of another room. */
const BETTER = '(quieter|quiet|bigger|larger|cheaper|warmer|nicer|better)'
const KIND = `(${BETTER}|clean|ready|free|empty|available)`
const BEST = '(best|nicest|biggest|largest|most expensive|cheapest)'
/** What they pay for a room of another type. */
const SAME_PRICE = '([(at|for|with|and)] (old|same|booked|agreed) (price|rate)|for free|free of charge|(without|at no|for no) (extra|additional) (cost|charge|charges|fee)|without (charging|paying) [them] (more|extra|anything))'
const NEW_PRICE = '((at|for) (new|its|usual|normal|regular) (price|rate)|(and|with) [(charge|charging)] [them] (difference|new price|new rate)|(and|but) (she|he|they) (pays|pay) (difference|new price|new rate|more))'
const PRICE = `[(${SAME_PRICE}|${NEW_PRICE})]`
const priceOf = (f: Fit, t: Talk): ArgsOf<'moveGuest'>['price'] => (/\bdifference\b|\b(new|its|usual|normal|regular) (price|rate)\b|\bpays? more\b/.test(t.words.slice(f.from, f.to).map(w => w.w).join(' ')) ? 'new' : 'keep')

/** Rooms this booking can really get, tried out, best first. */
export function roomsThatWork(t: Talk, b: Booking, most: number, wanted: (r: Room) => boolean = () => true, order?: (a: Room, b: Room) => number): Room[] {
  const out: Room[] = []
  const fit = t.look.roomsFor(b).filter(wanted)
  for (const r of (order ? fit.sort(order) : fit).slice(0, 30)) {
    if (out.length === most) break
    if (works(t, [step('moveGuest', { booking: b.id, room: r.id })])) out.push(r)
  }
  return out
}
export const roomChoice = (t: Talk, b: Booking) => (r: Room): Choice => ({ text: `Room ${r.number}`, sub: `${t.look.type(r.typeId).name}, floor ${r.floor}`, ask: `move booking ${b.ref} to ${r.number}` })
/** Somebody who still has a night here, or one to come. not: whoever is in this room already is not meant. */
const movable = (t: Talk, not?: Room) => (b: Booking) => isLiveNow(b) && b.to > t.look.today && (!not || t.look.roomOf(b)?.id !== not.id)

function toRoom(t: Talk, b: Booking, room: Room, price: ArgsOf<'moveGuest'>['price'] = 'keep'): Reply {
  const l = t.look
  const old = l.roomOf(b)
  const steps = [step('moveGuest', { booking: b.id, room: room.id, ...(price === 'new' && { price }) })]
  const more = { show: { booking: b.id, part: 'stay' as const, rooms: [...(old ? [old.id] : []), room.id] }, ...now(t, b, room) }
  if (old?.id === room.id && isLiveNow(b)) return already(refusal(t, steps), more)
  const r = plan(t, steps, more)
  // It helps to know how long the wait would be.
  const ready = r.steps || l.guestIn(room.id) || l.stateOf(room) !== 'service' ? null : l.readyAt(room)
  return ready === null ? r : { ...r, say: `${r.say} It should be ready at ${sayTime(ready)}.` }
}
function move(t: Talk, who: Who, place: Place, f?: Fit, from?: Place): Reply {
  const room = roomIn(t, place)
  const b = bookingOf(t, who, movable(t, room))
  const old = t.look.roomOf(b)
  const said = from && roomIn(t, from)
  if (said && old?.id !== said.id) return say(old ? `${t.look.person(b)} is in ${old.number}, not in ${said.number}.` : `${t.look.person(b)} has no room yet.`, { choose: [{ text: `Move ${first(t, b)} to ${room.number}`, ask: `move booking ${b.ref} to ${room.number}` }], ...now(t, b) })
  return toRoom(t, b, room, f && priceOf(f, t))
}

/** "a quieter room on a higher floor": what can be known is used, what cannot be is said. */
function another(t: Talk, b: Booking, f?: Fit): Reply {
  const l = t.look
  const old = l.roomOf(b)
  if (!isLiveNow(b) || b.to <= l.today) return plan(t, [step('moveGuest', { booking: b.id, room: old?.id ?? l.rooms[0]?.id ?? '' })], showing(t, b))
  const has = (...words: string[]) => !!f?.said(t, ...words)
  const floor = f?.get('FLOOR')
  const wanted: ((r: Room) => boolean)[] = []
  if (floor !== undefined) wanted.push(r => r.floor === floor)
  else if (old && has('higher', 'upstairs', 'up')) wanted.push(r => r.floor > old.floor)
  else if (old && has('lower', 'downstairs')) wanted.push(r => r.floor < old.floor)
  const kind = f?.get('TYPE')
  const type = kind && typeIn(t, kind)
  if (type) wanted.push(r => r.typeId === type.id)
  if (has('clean', 'ready')) wanted.push(r => l.isReady(r))
  const price = (r: Room) => l.type(r.typeId).price
  const base = l.type(old?.typeId ?? b.typeId)
  if (has('bigger', 'larger') || (has('upgrade') && !type)) wanted.push(r => l.type(r.typeId).sleeps > base.sleeps || price(r) > base.price)
  if (has('cheaper') || (has('downgrade') && !type)) wanted.push(r => price(r) < base.price)
  const sleeps = (r: Room) => l.type(r.typeId).sleeps
  const best = has('best', 'nicest')
  const order = best || has('most expensive') ? (x: Room, y: Room) => price(y) - price(x) : has('biggest', 'largest') ? (x: Room, y: Room) => sleeps(y) - sleeps(x) || price(y) - price(x) : has('cheapest') ? (x: Room, y: Room) => price(x) - price(y) : undefined
  const room = roomsThatWork(t, b, 1, r => wanted.every(w => w(r)), order)[0]
  if (!room) {
    // Whoever is here already needs a clean room at once. One that is waiting for the cleaner may be worth the wait.
    const soon = b.status !== 'in' ? undefined : l.freeRooms(null, l.today, b.to, b.id)
      .filter(r => r.id !== old?.id && l.type(r.typeId).sleeps >= b.people && l.stateOf(r) === 'service' && !l.guestIn(r.id) && wanted.every(w => w(r)))
      .map(r => ({ r, at: l.readyAt(r) ?? Infinity })).sort((x, y) => x.at - y.at)[0]
    if (soon && soon.at < Infinity) return say(`No ${wanted.length ? 'such ' : 'other '}room is ready for ${first(t, b)} now. ${soon.r.number} should be clean at ${sayTime(soon.at)}.`, { choose: [{ text: `Clean ${soon.r.number} next`, sub: l.type(soon.r.typeId).name, ask: `clean ${soon.r.number} first` }], show: { booking: b.id, rooms: [soon.r.id] }, ...now(t, b) })
    const others = wanted.length ? roomsThatWork(t, b, 3) : []
    return say(`No ${wanted.length ? 'such ' : 'other '}room is free for ${first(t, b)} until ${l.day(b.to)}.${others.length ? ' These are.' : ''}`, { ...(others.length && { choose: others.map(roomChoice(t, b)) }), ...showing(t, b, 'stay') })
  }
  const unknown = has('quieter', 'quiet') ? 'quiet' : has('view') ? 'have a view' : has('warmer', 'nicer', 'better', 'sunnier') ? 'nicer' : ''
  const r = toRoom(t, b, room, f && priceOf(f, t))
  if (best) return { ...r, unsure: true, say: 'The type with the highest price counts as the best here.' }
  return unknown ? { ...r, unsure: true, say: `I do not know which rooms ${unknown === 'have a view' ? unknown : `are ${unknown}`}. ${room.number} is on floor ${room.floor}.` } : r
}
/** Gives every one of these bookings a room, one after the other. */
function placeAll(t: Talk, bookings: readonly Booking[], also = '', limit = 12): Reply {
  if (!bookings.length) return say('Every booking has a room.')
  const chain = new Chain(t)
  const stuck: string[] = []
  for (const b of bookings.slice(0, limit)) {
    const l = chain.look
    const room = l.roomsFor(b).slice(0, 30).find(r => chain.works(step('moveGuest', { booking: b.id, room: r.id })))
    if (room) chain.add(step('moveGuest', { booking: b.id, room: room.id }))
    else stuck.push(l.person(b))
  }
  const words = [also, stuck.length ? `No room is free for ${list(stuck)}.` : '', bookings.length > limit ? `These are the first ${limit} of ${bookings.length}.` : ''].filter(Boolean).join(' ')
  if (!chain.steps.length) return say(words, { show: { booking: bookings[0]!.id } })
  return plan(t, chain.steps, { say: words, ...(stuck.length && { unsure: true }), show: { rooms: chain.steps.flatMap(s => (s.job === 'moveGuest' ? [s.args.room] : [])) } })
}
function giveRoom(t: Talk, who: readonly Who[], f: Fit): Reply {
  const l = t.look
  const list = unique(who.map(w => bookingOf(t, w, b => isLiveNow(b) && !l.roomOf(b))))
  const homeless = list.filter(b => !l.roomOf(b))
  if (homeless.length === list.length && !f.get('TYPE')) return placeAll(t, list)
  const [b] = list
  if (list.length > 1) return placeAll(t, homeless, `${list.filter(b => !homeless.includes(b)).map(b => `${l.person(b)} already has ${l.roomOf(b)!.number}`).join('. ')}.`)
  return l.roomOf(b!) && !f.get('TYPE') ? toRoom(t, b!, l.roomOf(b!)!) : another(t, b!, f)
}

/** How far two rooms are from each other: 1 is next door, on the same side of the same corridor. */
/** "Give Callum a room next to Nadia": the closest one that he can have. */
function near(t: Talk, b: Booking, other: Booking): Reply {
  const l = t.look
  const [own, theirs] = [l.roomOf(b), l.roomOf(other)]
  if (b.id === other.id) return say('Next to whom?', showing(t, b))
  if (!theirs) return own ? near(t, other, b) : nearBoth(t, b, other)
  const [room] = roomsThatWork(t, b, 1, r => r.id !== theirs.id, (x, y) => apart(x, theirs) - apart(y, theirs))
  if (own && (!room || apart(own, theirs) <= apart(room, theirs))) return already(`${own.number} is ${howNear(own, theirs)} ${theirs.number}. No free room is closer.`, showing(t, b, 'stay'))
  if (!room) return say(`No room is free for ${l.person(b)}.`, showing(t, b, 'stay'))
  const r = toRoom(t, b, room)
  return r.steps ? { ...r, unsure: true, say: `${room.number} is ${howNear(room, theirs)} ${theirs.number}.` } : r
}
/** Neither of them has a room yet: the two that are closest to each other. */
function nearBoth(t: Talk, a: Booking, b: Booking): Reply {
  const [first, second] = [a, b].map(x => t.look.roomsFor(x).slice(0, 60))
  const pairs = first!.flatMap(x => second!.flatMap(y => (x.id === y.id ? [] : [[x, y] as const]))).sort((p, q) => apart(...p) - apart(...q))
  for (const [x, y] of pairs.slice(0, 20)) {
    const steps = [step('moveGuest', { booking: a.id, room: x.id }), step('moveGuest', { booking: b.id, room: y.id })]
    if (works(t, steps)) return plan(t, steps, { unsure: true, say: `${x.number} is ${howNear(x, y)} ${y.number}.`, show: { rooms: [x.id, y.id] } })
  }
  return say(`No two rooms are free for ${t.look.person(a)} and ${t.look.person(b)}.`, showing(t, a))
}
/** "Move Elena back", "her old room": where she slept before. Taking the last move back is better than a new one. */
function backAgain(t: Talk, who: Who): Reply {
  const undo = moveBack(t, who.from, who.to)
  if (undo) return undo
  const b = bookingOf(t, who, movable(t))
  const room = roomBefore(t, b)
  return room ? toRoom(t, b, room) : say(`${t.look.person(b)} had no other room before.`, showing(t, b, 'stay'))
}
/** "Free up 109": whoever is in it, or comes next, gets another room. */
function clearOut(t: Talk, f: Fit): Reply {
  const l = t.look
  const room = roomIn(t, f.the('ROOM'))
  const inside = l.guestIn(room.id)
  if (inside && inside.to <= l.today) return say(`${l.person(inside)} leaves ${room.number} today.`, { choose: [{ text: 'Check out now', ask: `check out booking ${inside.ref}` }], ...showing(t, inside, 'stay') })
  const b = inside ?? nextIn(t, room)
  return b ? another(t, b, f) : already(`Nobody is in ${room.number}.`, { show: { rooms: [room.id] }, ...now(t, null, room) })
}

/** Whoever has this room next, when nobody is in it tonight. */
const nextIn = (t: Talk, room: Room): Booking | null => t.look.ahead(room.id).map(s => t.look.booking(s.bookingId)).find(b => b && movable(t)(b)) ?? null
/** Two guests get another room than they had, so somebody says yes to it, also when none of them is here yet. */
const exchange = (t: Talk, a: Booking, b: Booking) =>
  plan(t, [step('swapRooms', { a: a.id, b: b.id })], { ...(a.status !== 'in' && b.status !== 'in' && { unsure: true }), show: { rooms: [a, b].flatMap(x => t.look.roomOf(x)?.id ?? []) }, ...now(t, a) })
function swap(t: Talk, who: readonly [Who, Who]): Reply {
  const l = t.look
  const fits = (b: Booking) => movable(t)(b) && !!l.roomOf(b)
  const empty = who.flatMap(w => (w.kind === 'room' && !w.bookings.some(fits) ? [w.room!] : []))
  if (!empty.length) return exchange(t, bookingOf(t, who[0], fits), bookingOf(t, who[1], fits))
  const show = { rooms: empty.map(r => r.id) }
  // Only one of the two rooms has a guest, so that guest can simply move.
  const guest = who.find(w => w.kind !== 'room' || w.bookings.some(fits))
  if (guest) {
    const b = bookingOf(t, guest, fits)
    const room = empty[0]!
    const inside = l.guestIn(room.id)
    const words = inside ? `${l.person(inside)} leaves ${room.number} today` : `Nobody is in ${room.number}`
    if (!works(t, [step('moveGuest', { booking: b.id, room: room.id })])) return say(`${words}, so there is nothing to swap.`, { show, ...now(t, b) })
    return say(`${words}.`, { choose: [{ text: `Move ${first(t, b)} to ${room.number}`, ask: `move booking ${b.ref} to ${room.number}` }], show, ...now(t, b) })
  }
  const [a, b] = empty.map(r => nextIn(t, r))
  if (!a || !b) return say(`Nobody is in ${empty.map(r => r.number).join(' or ')}, so there is nothing to swap.`, { show })
  // Only the numbers were said, so it helps to hear who that would be.
  t.guessed = true
  const r = exchange(t, a, b)
  return r.steps ? r : { ...r, say: `${l.person(a)} has ${empty[0]!.number} from ${l.day(a.from)}, and ${l.person(b)} has ${empty[1]!.number} from ${l.day(b.from)}. ${r.say}` }
}

/** "Elena wants her room": the one that she has. */
const isOwn = (f: Fit) => f.the('ROOM').of?.kind === 'pronoun'

export const moveRules: Rule[] = [
  order(`
    ${MOVE} GUEST [over|back] (to|into|in) ROOM [instead] ${PRICE}
    ${MOVE} GUEST from ROOM [over] (to|into|in) ROOM [instead] ${PRICE}
    (give|assign|offer) GUEST ROOM ${PRICE}
    (give|assign) ROOM to GUEST ${PRICE}
    (reassign|assign) GUEST to ROOM ${PRICE}
    ${MOVE} OWNER room to ROOM ${PRICE}
    ${MOVE} (room|rooms) (of|for) GUEST to ROOM ${PRICE}
    GUEST (moves|goes|gets|takes) [back] [to|into] ROOM ${PRICE}
    GUEST to ROOM
  `, (f, t) => {
    const places = f.all('ROOM')
    const to = places.at(-1)!
    return / old room$/i.test(to.said) ? backAgain(t, whose(f)) : move(t, whose(f), to, f, places.length > 1 ? places[0] : undefined)
  }),
  wish(`
    GUEST ${WANTS} [to] [(go|move|switch|change|be moved)] [to|into|in] ROOM
    GUEST (should|could|can|must|has to|have to) (go|move|switch|change|be moved|have|get|take|be|stay|sleep) [to|into|in] ROOM
    GUEST (is|are) (moving|going) to ROOM
    GUEST [already] (changes|switches|changed|switched|moved|went) [back] [to|into] ROOM
    GUEST (is|sleeps|stays|lives) [now] in ROOM
    ROOM is for GUEST
  `, (f, t) => (isOwn(f) ? null : move(t, f.the('GUEST'), f.the('ROOM')))),
  wish(`
    GUEST ${WANTS} [to go] [back] [to|into] (her|his|their) (old|first|previous|last) room [back]
    ${MOVE} GUEST back [to (her|his|their) (old|first|previous|last) room]
    GUEST (goes|moves) back [to (her|his|their) (old|first|previous|last) room]
    give GUEST (her|his|their) (old|first|previous|last) room [back]
    GUEST ${WANTS} [(in|into|to have)] same room (as|like) (last time|before|last year)
    same room (as|like) (last time|before|last year) for GUEST
  `, (f, t) => backAgain(t, f.the('GUEST'))),
  wish(`
    (free up|clear out|vacate|clear) ROOM
    (${MOVE}|get) (everyone|everybody|guest|guests|whoever is) out of ROOM
    (i|we) need ROOM (for (someone|somebody|another guest|other guests|other people) [else]|empty|free|back)
    find another room for (whoever is in|guest in|guests in) ROOM
  `, (f, t) => clearOut(t, f)),
  wish(`
    (find|get|give) GUEST [${ANOTHER}] room (next to|near|near to|close to|beside) GUEST
    (${MOVE}|place) GUEST [closer] (next to|near|near to|close to|beside|to) GUEST
    GUEST ${WANTS} [(to be|to sleep|a room)] (next to|near|near to|close to|beside) GUEST
  `, (f, t) => {
    const [a, b] = f.all('GUEST')
    // "Move Elena to 110" is a move, and "move Elena to Nora" could be anything.
    return f.said(t, 'next', 'near', 'close', 'closer', 'beside') ? near(t, bookingOf(t, a!, movable(t)), bookingOf(t, b!, movable(t))) : null
  }),
  wish(`
    (${MOVE}|place|give) GUESTS [rooms] (next to|near|near to|close to|beside) each other
    (${MOVE}|place|give) GUESTS (next door to each other|close together|together|on same floor)
    (find|give|get) GUESTS (rooms|two rooms) [that are] (next to each other|close together|side by side|on same floor|together)
    GUESTS (want|wants|would like|need) [(to be|to sleep|rooms)] (next to each other|close to each other|close together|near each other|on same floor)
  `, (f, t) => {
    const who = f.the('GUESTS')
    return who.length === 2 ? near(t, ...(who.map(w => bookingOf(t, w, movable(t))) as [Booking, Booking])) : null
  }),
  order(`${MOVE} GUESTS [over|back] (to|into|in) ROOM`, (f, t) => {
    if (f.the('GUESTS').length < 2) return null
    const { number } = roomIn(t, f.the('ROOM'))
    return say(`${number} is one room, for one booking. Who should get it?`, { choose: f.the('GUESTS').map(w => bookingOf(t, w, isLiveNow)).slice(0, 4).map(b => ({ text: t.look.name(b), sub: about(t, b), ask: `move booking ${b.ref} to ${number}` })) })
  }),
  order(`${MOVE} MOVES`, (f, t) => {
    const chain = new Chain(t)
    const pairs = f.the('MOVES').map(([who, place]) => {
      const room = roomIn(t, place)
      return [bookingOf(t, who, movable(t, room)), room] as const
    })
    const [a, b] = pairs
    if (pairs.length === 2 && t.look.roomOf(a![0])?.id === b![1].id && t.look.roomOf(b![0])?.id === a![1].id) return exchange(t, a![0], b![0])
    for (const [b, room] of pairs) {
      const error = chain.add(step('moveGuest', { booking: b.id, room: room.id }))
      if (error) return say(error, { show: { booking: b.id, rooms: [room.id] } })
    }
    return plan(t, chain.steps, { show: { rooms: pairs.map(([, r]) => r.id) } })
  }),
  order(`
    (find|get|give) GUEST ${ANOTHER} room
    (find|get|give) GUEST [${ANOTHER}] room (that|which) is [already] (ready|clean|free|available) [now|already]
    ${MOVE} GUEST [to|into] ${ANOTHER} room
    ${MOVE} OWNER room
    (change|switch) room (of|for) GUEST
    find ${ANOTHER} room for GUEST
  `, (f, t) => another(t, bookingOf(t, whose(f), movable(t)), f)),
  order(`
    (${MOVE}|(find|get|give)) GUEST [to|into] ([another|different] ${KIND} room|(another|different) room|room|somewhere quieter|somewhere) [on|to] ((higher|lower) floor|FLOOR)
    (${MOVE}|(find|get|give)) GUEST [to|into|in] [another|different] ${KIND} room ${PRICE}
    (${MOVE}|(find|get|give)) GUEST [to|into] [another|different] room with view
    (${ANOTHER}|other) [${KIND}] room for GUEST
    ${BETTER} room for GUEST
    ${MOVE} GUEST (to|on) ((higher|lower) floor|FLOOR)
    ${MOVE} GUEST (upstairs|downstairs)
    (${MOVE}|(find|get|give)) GUEST [to|into|in] [another|different] TYPE ${PRICE}
    (${MOVE}|(find|get|give)) GUEST [to|into|in] ${BEST} [free|available] room ${PRICE}
  `, (f, t) => {
    // "Change 109 to a corner king" is about the room itself.
    if (f.get('TYPE') && f.the('GUEST').kind === 'room' && f.said(t, 'change')) return null
    const b = bookingOf(t, f.the('GUEST'), movable(t))
    const own = t.look.roomOf(b)
    const type = f.get('TYPE') && typeIn(t, f.the('TYPE'))
    if (!type || own?.typeId !== type.id || f.said(t, 'another', 'different')) return another(t, b, f)
    const other = roomsThatWork(t, b, 3, r => r.typeId === type.id)
    return say(`${t.look.person(b)} already has ${own.number}, ${type.name}.`, { ...(other.length && { choose: other.map(roomChoice(t, b)) }), ...showing(t, b, 'stay') })
  }),
  order(`
    (upgrade|downgrade) GUEST ${PRICE}
    (upgrade|downgrade) GUEST (to|into) TYPE ${PRICE}
    give GUEST (upgrade|downgrade) [(to|into) TYPE] ${PRICE}
  `, (f, t) => another(t, bookingOf(t, f.the('GUEST'), movable(t)), f)),
  order(`
    ${MOVE} GUEST
    ${MOVE} GUEST (elsewhere|somewhere [else]|somewhere [else] to)
  `, (f, t) => {
    // "Put Elena" and "change 109" could be about anything.
    if (f.said(t, 'put', 'change', 'send')) return null
    const b = bookingOf(t, f.the('GUEST'), movable(t))
    const free = isLiveNow(b) && b.to > t.look.today ? roomsThatWork(t, b, 4) : []
    return free.length ? say(`To which room? These are free for ${first(t, b)}.`, { choose: free.map(roomChoice(t, b)), ...showing(t, b, 'stay') }) : another(t, b, f)
  }),
  wish(`
    GUEST (${WANTS}|gets|should get) [to have|to get] (${ANOTHER} room|[another] ${KIND} room|${BEST} [free] room|upgrade)
    GUEST (${WANTS}|gets|should get|can have) [to have|to get] [another] [${KIND}] room [on|to] ((higher|lower) floor|FLOOR)
    GUEST (${WANTS}|gets|should get|can have) [to have|to get] [upgrade to] TYPE ${PRICE}
    GUEST ${WANTS} to (move|change|switch) [room|rooms]
    (is there|do we have|have we|can we find) [any] (${ANOTHER}|other) [${KIND}] room for GUEST
    (is there|do we have|have we|can we find) [any] ${BETTER} room for GUEST
  `, (f, t) => another(t, bookingOf(t, f.the('GUEST'), movable(t)), f)),
  order(`
    (find|give|assign|get|choose) (room|rooms) (for|to) GUESTS
    (find|give|assign|get) GUESTS (room|rooms|their rooms)
    (put|place|get) GUESTS (in|into) [(any|some|free)] room
    (place|assign) GUESTS
  `, (f, t) => {
    const who = f.the('GUESTS')
    // "Assign 204" does not say to whom.
    return who.every(w => onlyRoom(t, w) && !w.bookings.length) ? null : giveRoom(t, who, f)
  }),
  wish(`
    GUESTS (needs|need|still needs|still need|has no|have no|still has no|still have no|is without|are without) (room|rooms) [yet|so far|at the moment]
    (put|place) GUESTS (anywhere|somewhere|wherever there is room|wherever)
    (is there|do we have|have we|) [any] [free] room for GUESTS
  `, (f, t) => {
    const who = f.the('GUESTS')
    // "A room for 126" says nothing yet.
    return who.every(w => onlyRoom(t, w)) ? null : giveRoom(t, who, f)
  }),
  order(`
    (find|give|assign|get|choose) (room|rooms) (for|to) [all] (unassigned|unplaced|homeless|open) (bookings|booking|guests|guest|reservations|arrivals)
    (find|give|assign|get|choose) (room|rooms) (for|to) [all] (bookings|guests|reservations|arrivals) (without (room|rooms)|that have no room|who have no room|that need (one|room)|who need (one|room))
    (find|give|assign|get|choose) [all] (unassigned|unplaced) (bookings|booking|guests|guest|reservations) (room|rooms)
    (assign|place) [all] [unassigned|unplaced|missing|open] (bookings|booking|guests|rooms|reservations) [without (room|rooms)]
    (find|give|assign|get|choose) (everyone|everybody) [(without (one|room)|who has none|who needs one)] room
    (find|give|assign|get|choose) (room|rooms) (for|to) (everyone|everybody|all) [(without (one|room)|who has none|who needs one)]
  `, (_, t) => placeAll(t, t.look.unplaced())),
  order(`
    (swap|exchange|switch|trade) [(rooms|room) (of|for|between)] GUESTS [around]
    change (rooms|room) (of|for|between) GUESTS
    (swap|exchange|switch|trade) GUEST [with|for] GUEST
    (swap|exchange|switch|trade) (rooms|room) (of|between) GUEST (with|and) GUEST
    (swap|exchange|switch|trade) OWNER room with GUEST
    GUESTS (swap|exchange|switch|trade) (rooms|room)
    let GUESTS (swap|exchange|switch|trade) [rooms|room]
  `, (f, t) => {
    const who = f.get('GUESTS') ?? [...(f.get('OWNER') ? [f.the('OWNER')] : []), ...f.all('GUEST')]
    return who.length === 2 ? swap(t, [who[0]!, who[1]!]) : null
  }),
  order('(swap|exchange|switch|trade) [two] [rooms|guests]', () => say('Which two rooms or guests should change places?')),
  order('(swap|exchange|switch|trade) GUEST', (f, t) => {
    const b = bookingOf(t, f.the('GUEST'), isLiveNow)
    return say(`With which guest or room should ${t.look.person(b)} change places?`, showing(t, b))
  }),
  wish('GUESTS (want|wants|would like|have|need) to (swap|exchange|switch|trade) [rooms|room]', (f, t) => (f.the('GUESTS').length === 2 ? swap(t, [f.the('GUESTS')[0]!, f.the('GUESTS')[1]!]) : null)),
]
