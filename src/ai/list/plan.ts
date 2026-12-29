// A list of guests becomes bookings, each with a room. It works the same for a file that this program reads by itself and for a list that Claude has read.
import { step, type Step } from '@/core/jobs'
import type { Day, Minutes } from '@/core/days'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { SOURCES, type Actor, type Id, type Room } from '@/core/types'
import { count, list, nameKey, people as sayPeople, sameName, upperFirst } from '@/core/words'
import type { Draft, Row } from '../types'

/** One line of the list. */
export interface Coming {
  name: string
  email: string
  phone: string
  from: Day
  to: Day
  /** null: the list does not say it. */
  people: number | null
  type: Id | null
  /** The kind of room in the words of the list, when no type here is called that. */
  says: string
  /** The number of a room, in the words of the list. */
  room: string
  floor: number | null
  source: string
  eta: Minutes | null
  note: string
}
export const NOBODY: Omit<Coming, 'from' | 'to'> = { name: '', email: '', phone: '', people: null, type: null, says: '', room: '', floor: null, source: '', eta: null, note: '' }

/** What the person wants for all of them. */
export interface Wishes {
  type: Id | null
  people: number | null
  floor: number | null
  /** Rooms close to each other. */
  near: boolean
  /** Give everybody a room now. */
  rooms: boolean
}
export const NO_WISHES: Wishes = { type: null, people: null, floor: null, near: false, rooms: true }

/** So many can be booked at once. A bus has 60 seats. */
export const MOST = 200
/** So many letters of a file are read: about 1,000 lines. */
export const MOST_TEXT = 120_000

export interface Planned {
  steps: Step[]
  /** What the steps do not say by themselves. */
  say: string
  /** Who is not booked, and why. Pressing one opens the form with what is known. */
  rows: Row[]
}

const roomKey = (text: string) => text.toLowerCase().replace(/^room\b|[^\p{L}\p{N}]+/gu, '')
const overlap = (a: Coming, b: Coming) => a.from < b.to && b.from < a.to
/** The same person in the same nights, twice in one list. */
const isSame = (a: Coming, b: Coming) => nameKey(a.name) === nameKey(b.name) && a.from === b.from && a.to === b.to && roomKey(a.room) === roomKey(b.room) && a.says === b.says && a.type === b.type
/** Two names with one room and the same nights are one booking. */
function together(all: readonly Coming[]): Coming[] {
  const out: { g: Coming; others: Coming[] }[] = []
  for (const g of all) {
    const key = roomKey(g.room)
    const same = key ? out.find(o => roomKey(o.g.room) === key && o.g.from === g.from && o.g.to === g.to) : undefined
    if (same) same.others.push(g)
    else out.push({ g, others: [] })
  }
  return out.map(({ g, others }) => {
    if (!others.length) return g
    const n = others.length + 1
    const each = [g, ...others].map(x => x.people)
    // "2 people" in the lines of both of them are the two of them.
    const whole = each.every(p => p === n) ? n : each.reduce<number>((sum, p) => sum + (p ?? 1), 0)
    const names = others.map(o => o.name).filter(x => x && !sameName(x, g.name))
    return { ...g, people: whole, note: [names.length ? `With ${list(names)}.` : '', g.note, ...others.map(o => o.note)].filter(Boolean).join(' ') }
  })
}
/** "Elena Ruiz and Bo Ek", or "Elena Ruiz, Bo Ek and 5 more" */
const some = (names: readonly string[]) => (names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : list([...names]))

export function planList(look: Look, by: Actor, lines: readonly Coming[], wishes: Wishes, until?: number): Planned {
  const guests = together(lines)
  const named = guests.map(g => (g.room ? (look.roomNumbered(g.room) ?? null) : null))
  const [steps, rows]: [Step[], Row[]] = [[], []]
  /** What has to be said, with the names it is about. */
  const about = { full: [] as string[], other: [] as string[], floor: [] as string[], waits: [] as string[], twice: [] as string[], doubles: [] as string[], says: new Map<string, string[]>(), unknown: [] as string[] }
  let l = look
  let last: Room | null = null
  let [booked, alone] = [0, 0]
  const place = new Map(look.rooms.map((r, i) => [r.id, i]))

  guests.forEach((g, i) => {
    const own = named[i] ?? null
    const people = g.people ?? wishes.people ?? 1
    const known = g.name ? look.guestsNamed(g.name).filter(x => sameName(x.name, g.name)) : []
    const draft = (type: Id | null): Draft => ({ guest: null, name: g.name, email: g.email, phone: g.phone, type, room: null, from: g.from, to: g.to, people, note: g.note })
    const leave = (why: string, type: Id | null = null) => rows.push({ text: g.name || 'No name', sub: why, draft: draft(type) })
    // The same list once more books nobody a second time.
    const there = known.flatMap(x => look.h.by('bookings', 'guest', x.id)).find(b => (b.status === 'booked' || b.status === 'in') && b.from === g.from && b.to === g.to)
    if (there) return void about.twice.push(g.name)
    // Somebody with the same name and another address is somebody else.
    const old = known.length === 1 && !known[0]!.forgotten && /\s/.test(g.name.trim()) && (!g.email || !known[0]!.email || g.email.toLowerCase() === known[0]!.email.toLowerCase()) ? known[0]! : null

    const floor = g.floor ?? wishes.floor
    /** Rooms that this list gives to somebody else stay free for them. */
    const theirs = new Set(guests.flatMap((o, k) => (k !== i && named[k] && overlap(o, g) ? [named[k]!.id] : [])))
    const roomsOf = (type: Id) => {
      const all = l.roomsToPick(type, g.from, g.to).filter(r => !theirs.has(r.id))
      const there = floor === null ? all : all.filter(r => r.floor === floor)
      const from = last
      return wishes.near && from ? [...there].sort((a, b) => Math.abs(a.floor - from.floor) - Math.abs(b.floor - from.floor) || Math.abs(place.get(a.id)! - place.get(from.id)!) - Math.abs(place.get(b.id)! - place.get(from.id)!)) : there
    }
    const free = own && l.freeRooms(own.typeId, g.from, g.to).some(r => r.id === own.id) ? own : null
    // The kind of a room that is taken only counts while there is another one like it.
    const like = own && !free && l.types.some(t => t.id === own.typeId && t.sleeps >= people) && l.canSell(own.typeId, g.from, g.to) > 0 ? own.typeId : null
    let type = (free ? free.typeId : null) ?? g.type ?? like ?? wishes.type
    let [oddType, oddFloor] = [false, false]
    if (!type) {
      // The cheapest one that is large enough, and one with a room on the floor they want.
      const fit = l.types.filter(t => t.sleeps >= people && l.canSell(t.id, g.from, g.to) > 0 && l.minStay(t.id, g.from) <= g.to - g.from)
      const cost = (t: { id: Id }) => l.cost(t.id, g.from, g.to)
      const best = fit.sort((a, b) => (floor === null ? 0 : Number(!roomsOf(a.id).length) - Number(!roomsOf(b.id).length)) || a.sleeps - b.sleeps || cost(a) - cost(b))[0]
      type = best?.id ?? l.types.filter(t => t.sleeps >= people).sort((a, b) => cost(a) - cost(b))[0]?.id ?? null
      if (!type) return void leave(l.types.length ? `No room sleeps ${people}. Make two bookings.` : 'There are no rooms yet.')
      oddType = !!g.says && !!best
    }
    let rooms = wishes.rooms ? (free ? [free] : roomsOf(type)) : []
    if (wishes.rooms && !free && floor !== null && !rooms.length) {
      rooms = l.roomsToPick(type, g.from, g.to).filter(r => !theirs.has(r.id))
      oddFloor = rooms.length > 0
    }
    const args = {
      guest: old?.id ?? null, name: old?.name ?? g.name, email: g.email, phone: g.phone, type, from: g.from, to: g.to, people,
      source: (SOURCES as readonly string[]).includes(g.source) ? g.source : 'Email', eta: g.eta, note: g.note.slice(0, 500),
    }
    const attempt = (room: Room | null) => {
      const s = step('newBooking', { ...args, room: room?.id ?? null })
      return { s, room, o: run(l.h, [s], { now: look.now, by, seed: `list${i}`, via: 'ai', ...(until !== undefined && { until }) }) }
    }
    let t = attempt(rooms[0] ?? null)
    if (!t.o.ok && t.room) t = attempt(null)
    if (!t.o.ok) return void leave(t.o.error, type)
    l = Look.at(t.o.state, look.now)
    steps.push(t.s)
    booked += people
    if (oddType) about.says.set(g.says, [...(about.says.get(g.says) ?? []), g.name])
    if (oddFloor && t.room) about.floor.push(g.name)
    if (guests.some((o, k) => k < i && isSame(o, g)) && !about.doubles.includes(g.name)) about.doubles.push(g.name)
    if (g.people === null && wishes.people === null) alone++
    if (own && !free) about.full.push(`${g.name} (${own.number})`)
    if (free && g.type && g.type !== free.typeId) about.other.push(`${free.number} is a ${look.type(free.typeId).name}`)
    if (g.room && !own) about.unknown.push(g.room)
    if (t.room) last = t.room
    else if (wishes.rooms) about.waits.push(g.name)
  })

  const n = steps.length
  const is = (names: readonly string[]) => (names.length === 1 ? 'is' : 'are')
  const say = [
    n ? `${count(n, 'booking')} for ${sayPeople(booked)}${wishes.rooms && !about.waits.length ? `, ${n === 1 ? 'with a room' : 'each with a room'}` : ''}.` : '',
    about.waits.length ? `${some(about.waits)} ${about.waits.length === 1 ? 'waits' : 'wait'} for a room.` : '',
    about.full.length ? `Not free in these nights, so they get another room: ${some(about.full)}.` : '',
    about.unknown.length ? `No room here is called ${some(about.unknown.map(x => `"${x}"`))}.` : '',
    about.other.length ? `${upperFirst(some(about.other))}, and not what the list says.` : '',
    ...[...about.says].slice(0, 3).map(([says, names]) => `No type here is called "${says}", so ${some(names)} ${names.length === 1 ? 'gets' : 'get'} what fits.`),
    about.floor.length ? `That floor is full for ${some(about.floor)}, who ${is(about.floor)} on another one.` : '',
    alone ? `${alone === n ? 'The list does not say' : `For ${count(alone, 'guest')} the list does not say`} how many people come, so I took one for each.` : '',
    about.doubles.length ? `${some(about.doubles)} ${about.doubles.length === 1 ? 'stands' : 'stand'} in the list more than once and ${about.doubles.length === 1 ? 'gets' : 'get'} a booking each time.` : '',
    about.twice.length ? `${some(about.twice)} ${is(about.twice)} booked for these nights already.` : '',
    rows.length ? `${rows.length === 1 ? 'One is' : `${rows.length} are`} not booked. Press ${rows.length === 1 ? 'it' : 'one'} to change it.` : '',
  ].filter(Boolean).join(' ')
  return { steps, say, rows }
}
