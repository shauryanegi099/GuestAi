// A room is free on every night, and yet no single room is free on all of them. Then guests who are not here yet get another room of the same type, until one room is free from the first night to the last.
// Nobody is told the number of a room before they stand at the desk, so only the hotel notices. Whoever has a note keeps their room: it may say why they have this one.
import type { Day } from './days'
import { step, type Step } from './jobs'
import type { Look } from './look'
import { around, canPlaceAll, placeable, type Nights } from './place'
import { run } from './run'
import type { HotelState } from './state'
import type { Actor, Id, Room } from './types'
import { natural } from './words'

export interface Shuffle {
  /** The room that is free then. */
  room: Room
  /** Who gets another one. */
  moves: Move[]
  /** The same as orders to the hotel, one after the other. */
  steps: Step[]
}
export interface Move {
  booking: Id
  room: Id
}

/** More people than this never change their room for one booking. */
const MOST = 6
/** So much is tried. It counts steps and not time, because the browser and the server have to come to the same answer. */
const TRIES = 40_000

interface Taken {
  from: Day
  to: Day
  /** null: it stays where it is. The room is closed, or somebody lives there, comes today or has a note. */
  id: Id | null
}
type Rooms = Map<Id, Taken[]>
const meets = (x: Taken, from: Day, to: Day) => x.from < to && from < x.to

/** What was found out about one hotel at one moment. A form asks again with every key, and the ways for a refused booking ask the same once more. */
const known = new WeakMap<HotelState, { now: number; all: Map<string, Shuffle | null> }>()

/** The room for which the fewest guests change theirs. null: it cannot be done, or a room is free anyway. */
export function makeRoom(l: Look, typeId: Id, from: Day, to: Day): Shuffle | null {
  let here = known.get(l.h)
  if (here?.now !== l.now) known.set(l.h, (here = { now: l.now, all: new Map() }))
  const key = `${typeId} ${from} ${to}`
  const old = here.all.get(key)
  if (old !== undefined) return old
  const found = search(l, typeId, from, to)
  here.all.set(key, found)
  return found
}
function search(l: Look, typeId: Id, from: Day, to: Day): Shuffle | null {
  if (from < l.today || to <= from || l.canSell(typeId, from, to) > 0) return null
  for (let d = from; d < to; d++) if (l.left(typeId, d) < 1) return null
  const own = l.rooms.filter(r => r.typeId === typeId)
  const now: Rooms = new Map(own.map(r => [r.id, takenOf(l, r)]))
  // Whoever comes today should not have to wait for the room.
  const tries = own.map(room => ({ room, n: now.get(room.id)!.filter(t => meets(t, from, to)).length, wait: from === l.today && !l.isReady(room) })).sort((x, y) => x.n - y.n || Number(x.wait) - Number(y.wait) || natural(x.room.number, y.room.number))
  const work = { left: TRIES }
  const waiting = l.unplaced().filter(b => b.typeId === typeId).map(b => ({ from: Math.max(b.from, l.today), to: b.to }))
  // When somebody has no room already, that is no reason to refuse everybody else.
  const promised = placeable(gapsOf(now), around(waiting, { from, to }))
  const asked = new Set<string>()
  // First with one move, then with two, and so on, so that no more people are moved than necessary.
  for (let most = 1; most <= MOST && work.left > 0; most++)
    for (const { room, n } of tries) {
      if (n > most) break
      const done = give(now, room.id, { from, to, id: null }, most, work)
      // The same people often move the same way when more of them may, and the answer stays the same.
      const what = done && `${room.id} ${done.moves.map(m => `${m.booking}>${m.room}`).join()}`
      if (!done || asked.has(what!)) continue
      asked.add(what!)
      // Somebody who still waits for a room may need the one that would be free. That is quick to see, and the whole hotel is not.
      const steps = promised.length && canPlaceAll(gapsOf(done.rooms), promised) === 'no' ? null : inOrder(now, done.moves)
      if (steps && works(l, steps, room, from, to)) return { room, moves: done.moves, steps }
    }
  return null
}
/** Whether the hotel says yes to all of it. */
function works(l: Look, steps: readonly Step[], room: Room, from: Day, to: Day): boolean {
  const by: Actor = { id: '', name: 'Guest AI', role: 'manager' }
  return run(l.h, [...steps, step('newBooking', { guest: null, name: 'Somebody', type: room.typeId, from, to, people: 1, source: 'Phone', room: room.id })], { now: l.now, by, seed: 'shuffle', via: 'hand' }).ok
}
/** When these rooms are free. */
const gapsOf = (rooms: Rooms): Nights[] =>
  [...rooms.values()].flatMap(taken => {
    const gaps: Nights[] = []
    let from = -Infinity
    for (const t of [...taken].sort((x, y) => x.from - y.from)) {
      if (t.from > from) gaps.push({ from, to: t.from })
      from = Math.max(from, t.to)
    }
    return [...gaps, { from, to: Infinity }]
  })
/** Everything that lies ahead in this room. */
function takenOf(l: Look, room: Room): Taken[] {
  const all: Taken[] = []
  for (const s of l.h.by('stays', 'room', room.id)) {
    if (s.from >= s.to || s.to <= l.today) continue
    const b = l.booking(s.bookingId)
    const free = b?.status === 'booked' && s.from > l.today && s.from === b.from && s.to === b.to && !hasNote(l, b.id)
    all.push({ from: s.from, to: s.to, id: free ? b.id : null })
  }
  // Whoever should have left is still in it tonight.
  if (l.overstays(room.id)) all.push({ from: l.today, to: l.today + 1, id: null })
  return all
}

/** Nobody goes into a room before the guest there has left it. Two who wait for each other change rooms with each other. null: more than two wait in a circle. */
function inOrder(rooms: Rooms, all: readonly Move[]): Step[] | null {
  const now: Rooms = new Map(rooms)
  const was = new Map<Id, { room: Id; stay: Taken }>()
  for (const [room, taken] of rooms) for (const stay of taken) if (stay.id !== null) was.set(stay.id, { room, stay })
  /** Whether they fit into their new room, once these two have left theirs. */
  const fits = (m: Move, other = m) => {
    const { from, to } = was.get(m.booking)!.stay
    return !now.get(m.room)!.some(t => t.id !== other.booking && meets(t, from, to))
  }
  const steps: Step[] = []
  let rest = [...all]
  const done = (...some: Move[]) => {
    for (const m of some) now.set(was.get(m.booking)!.room, now.get(was.get(m.booking)!.room)!.filter(t => t.id !== m.booking))
    for (const m of some) now.set(m.room, [...now.get(m.room)!, was.get(m.booking)!.stay])
    rest = rest.filter(m => !some.includes(m))
  }
  const change = (x: Move, y: Move) => x !== y && x.room === was.get(y.booking)!.room && y.room === was.get(x.booking)!.room && fits(x, y) && fits(y, x)
  while (rest.length) {
    const next = rest.find(m => fits(m))
    if (next) {
      steps.push(step('moveGuest', { booking: next.booking, room: next.room }))
      done(next)
      continue
    }
    const pair = rest.flatMap(x => rest.filter(y => change(x, y)).map(y => [x, y] as const))[0]
    if (!pair) return null
    steps.push(step('swapRooms', { a: pair[0].booking, b: pair[1].booking }))
    done(...pair)
  }
  return steps
}

const hasNote = (l: Look, booking: Id) => {
  for (const n of l.h.by('notes', 'booking', booking)) if (n.text.trim()) return true
  return false
}

/** Puts somebody into this room. Whoever has it in these nights goes into another one, and so on. most: how many may move. */
function give(rooms: Rooms, room: Id, who: Taken, most: number, work: { left: number }): { rooms: Rooms; moves: Move[] } | null {
  const here = rooms.get(room)!
  const out = here.filter(t => meets(t, who.from, who.to))
  if (out.length > most || out.some(t => t.id === null)) return null
  let now: Rooms = new Map(rooms).set(room, [...here.filter(t => !out.includes(t)), who])
  const moves: Move[] = []
  // The longest stay is the hardest to place.
  for (const [i, t] of out.sort((x, y) => y.to - y.from - (x.to - x.from)).entries()) {
    const next = place(now, room, t, most - moves.length - (out.length - i), work)
    if (!next) return null
    now = next.rooms
    moves.push(...next.moves)
  }
  return { rooms: now, moves }
}
/** Another room for somebody. more: how many others may move for that. */
function place(rooms: Rooms, not: Id, who: Taken, more: number, work: { left: number }): { rooms: Rooms; moves: Move[] } | null {
  const could: { id: Id; n: number; waste: number }[] = []
  for (const [id, all] of rooms) {
    if (id === not) continue
    if (work.left-- <= 0) return null
    let [n, fixed, before, after] = [0, false, 30, 30]
    for (const t of all) {
      if (meets(t, who.from, who.to)) {
        n++
        fixed ||= t.id === null
      } else if (t.to <= who.from) before = Math.min(before, who.from - t.to)
      else after = Math.min(after, t.from - who.to)
    }
    // Small gaps are filled first, so that the long ones stay.
    if (!fixed && n <= more) could.push({ id, n, waste: before + after })
  }
  for (const { id } of could.sort((x, y) => x.n - y.n || x.waste - y.waste)) {
    // Whoever has just been given a room keeps it, or two people would take it from each other again and again.
    const done = give(rooms, id, { ...who, id: null }, more, work)
    if (done) return { rooms: done.rooms, moves: [...done.moves, { booking: who.id!, room: id }] }
    if (work.left <= 0) return null
  }
  return null
}
