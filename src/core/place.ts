// Can every booking that has no room yet still get one room for all its nights? Counting free rooms night by night cannot tell: two free nights in two different rooms are no stay.
// Nobody knows a quick way that is always right. So those who find a room in any case are left out first, which is nearly everybody, and for the others only so much is tried.
import type { Day } from './days'
import type { Look } from './look'
import type { Id, Room } from './types'

export interface Nights {
  from: Day
  to: Day
}
/** Nights in a row in which one room is free, and who is in it while we try. night: the last one for which it was given away. */
interface Gap extends Nights {
  has: Need[]
  night: Day
}
/** Somebody who needs a room. could: the gaps that are long enough. weight: how often it was hard to find one. */
interface Need extends Nights {
  could: Gap[]
  weight: number
}
/** perhaps: every night has enough free rooms, and it would take too long to be sure. */
export type Answer = 'yes' | 'no' | 'perhaps'

const meet = (x: Nights, y: Nights) => x.from < y.to && y.from < x.to
const long = (x: Nights) => x.to - x.from
const byStart = (x: Nights, y: Nights) => x.from - y.from
/** From the first of these nights to the last. They are in order of their beginning. */
const hull = (l: readonly Nights[]): [Day, Day] => [l[0]!.from, l.reduce((d, x) => Math.max(d, x.to), l[0]!.to)]
/** How many of these days come before this one. They are in order. */
function before(days: readonly Day[], day: Day): number {
  let [from, to] = [0, days.length]
  while (from < to) {
    const middle = (from + to) >> 1
    if (days[middle]! < day) from = middle + 1
    else to = middle
  }
  return from
}

/** gaps: when the rooms of one type are free. stays: what still needs a room. most: how much is tried, so that no page ever waits for it. It counts steps and not time, because the browser and the server have to come to the same answer. */
export function canPlaceAll(gaps: readonly Nights[], stays: readonly Nights[], most?: number): Answer {
  return place(gaps, hardOnes(gaps, stays), most)
}

/** Whoever has more rooms to choose from than others want on the same nights finds one in any case. Without them, the same is true of the next one, and so on. Returns who is left. lost: nights for which any one of the rooms may be given away. */
function hardOnes(gaps: readonly Nights[], stays: readonly Nights[], lost?: Nights): Nights[] {
  let left = stays.filter(s => s.from < s.to).sort(byStart)
  if (!left.length) return left
  const [first, last] = hull(left)
  // How many rooms each of them could have: free from the day they come at the latest, until the day they leave at the earliest.
  const rooms = new Map<Nights, number>()
  const begin = Array.from({ length: last - first }, (): Day[] => [])
  for (const g of gaps) if (g.from < last && g.to > first) begin[Math.max(g.from, first) - first]!.push(Math.min(g.to, last))
  const until = new Array<number>(last - first + 1).fill(0)
  let day = first
  for (const s of left) {
    for (; day <= s.from; day++) for (const to of begin[day - first]!) until[to - first]!++
    let n = lost && meet(s, lost) ? -1 : 0
    for (let d = last; d >= s.to; d--) n += until[d - first]!
    rooms.set(s, n)
  }
  for (let n = 0; n !== left.length; ) {
    n = left.length
    const starts = left.map(s => s.from)
    const [hard, ends]: [Nights[], Day[]] = [[], []]
    for (const [i, s] of [...left].sort((x, y) => x.to - y.to).entries()) {
      const others = before(starts, s.to) - i - 1 + hard.length - before(ends, s.from + 1)
      if (rooms.get(s)! > others) continue
      hard.push(s)
      ends.push(s.to)
    }
    left = hard.sort(byStart)
  }
  return left
}

/** A room for each of them. */
function place(gaps: readonly Nights[], stays: readonly Nights[], most = 400_000): Answer {
  if (!stays.length) return 'yes'
  const work = { left: most }
  const needs: Need[] = stays.map(({ from, to }) => ({ from, to, could: [], weight: 1 }))
  const [first, last] = hull(needs)
  const starts = needs.map(s => s.from)
  for (const { from, to } of gaps) {
    if (from >= last || to <= first) continue
    const g: Gap = { from: Math.max(from, first), to: Math.min(to, last), has: [], night: -1 }
    for (let i = before(starts, from); i < needs.length && starts[i]! < to; i++, work.left--) if (needs[i]!.to <= to) needs[i]!.could.push(g)
    if (work.left < 0) return enough(gaps, needs) ? 'perhaps' : 'no'
  }
  if (!eachNight(needs, work)) return 'no'
  if (juggle(needs, work)) return 'yes'
  // What cannot be done is nearly always a handful of them who are in each other's way: the ones it was the hardest to find a room for.
  const heavy = [...needs].sort((x, y) => y.weight - x.weight)
  work.left = most / 2
  for (let n = 8; ; n *= 2) {
    const some = new Set(heavy.slice(0, n))
    const answer = search(needs.filter(s => some.has(s)), work)
    if (answer === 'no' || n >= needs.length) return answer
    if (answer === 'perhaps') return enough(gaps, needs) ? 'perhaps' : 'no'
  }
}

/** At least as many free rooms as people who need one, night by night. */
function enough(gaps: readonly Nights[], needs: readonly Nights[]): boolean {
  const [first, last] = hull(needs)
  const change = new Array<number>(last - first + 1).fill(0)
  const add = ({ from, to }: Nights, n: number) => {
    if (from >= last || to <= first) return
    change[Math.max(from, first) - first]! += n
    change[Math.min(to, last) - first]! -= n
  }
  for (const g of gaps) add(g, 1)
  for (const s of needs) add(s, -1)
  let free = 0
  return change.every(n => (free += n) >= 0)
}

/** Whoever needs a room in the same night needs one of their own. The first to come takes the one that is taken again the soonest. This finds nearly every no. */
function eachNight(needs: readonly Need[], work: { left: number }): boolean {
  let here: Need[] = []
  for (const [i, next] of needs.entries()) {
    here = [...here.filter(s => s.to > next.from), next]
    if (needs[i + 1]?.from === next.from) continue
    for (const s of here) {
      let best: Gap | undefined
      for (const g of s.could) if (g.night !== next.from && (!best || g.to < best.to)) best = g
      if (!best) return false
      best.night = next.from
      work.left -= 1 + s.could.length
    }
    if (work.left < 0) break
  }
  return true
}

/** The longest stay first, each into the shortest gap. Whoever finds none takes the room of those who are the easiest to move, and they look again. This finds nearly every yes. */
function juggle(needs: readonly Need[], work: { left: number }): boolean {
  const queue = [...needs].sort((x, y) => long(x) - long(y))
  for (let s = queue.pop(); s; s = queue.pop()) {
    let best: Gap | undefined
    let [least, tight] = [Infinity, Infinity]
    for (const g of s.could) {
      let [cost, from, to] = [0, g.from, g.to]
      for (const x of g.has) {
        if (x.to <= s.from) from = Math.max(from, x.to)
        else if (x.from >= s.to) to = Math.min(to, x.from)
        else cost += x.weight
      }
      if (cost < least || (cost === least && to - from < tight)) [best, least, tight] = [g, cost, to - from]
      work.left -= 1 + g.has.length
    }
    if (!best || work.left < 0) return false
    if (least) {
      const out = best.has.filter(x => meet(x, s!))
      best.has = best.has.filter(x => !out.includes(x))
      queue.push(...out)
      s.weight++
    }
    best.has.push(s)
  }
  return true
}

/** Every possibility, one day after the other. What has failed once is not tried again. */
function search(needs: readonly Need[], work: { left: number }): Answer {
  const failed = new Set<string>()
  const go = (i: number, rooms: readonly Nights[]): boolean => {
    const s = needs[i]
    if (!s) return true
    const now = rooms.filter(r => r.to > r.from && r.to > s.from).map(r => ({ from: Math.max(r.from, s.from), to: r.to })).sort((x, y) => x.to - y.to || x.from - y.from)
    // A step here takes much longer than elsewhere.
    work.left -= 200 + 12 * now.length
    const key = `${i} ${now.map(r => (r.from === s.from ? r.to : `${r.from}-${r.to}`)).join()}`
    if (work.left < 0 || failed.has(key)) return false
    let last = -1
    for (const r of now) {
      // Rooms that are free until the same day are all alike.
      if (r.from > s.from || r.to < s.to || r.to === last) continue
      last = r.to
      if (go(i + 1, [...now.filter(x => x !== r), { from: s.to, to: r.to }])) return true
      // Nights that end when the next guest comes are always a good choice.
      if (r.to === s.to) break
    }
    failed.add(key)
    return false
  }
  return go(0, [...new Set(needs.flatMap(s => s.could))]) ? 'yes' : work.left < 0 ? 'perhaps' : 'no'
}

/** Only who has to do with these nights: whoever needs a room on one of them, whoever needs one together with them, and so on. */
export function around(stays: readonly Nights[], nights: Nights): Nights[] {
  let { from, to } = nights
  for (const s of [...stays].sort(byStart)) if (meet(s, { from, to })) to = Math.max(to, s.to)
  for (const s of [...stays].sort((x, y) => y.to - x.to)) if (meet(s, { from, to })) from = Math.min(from, s.from)
  return stays.filter(s => from <= s.from && s.to <= to)
}

/** Who waits for a room of this type. */
const waiting = (l: Look, typeId: Id, without?: Id): Nights[] =>
  l.unplaced().filter(b => b.typeId === typeId && b.id !== without).map(b => ({ from: Math.max(b.from, l.today), to: b.to })).filter(s => s.from < s.to)

/** When a room is free. Somebody who should have left has it tonight. */
function gapsOf(l: Look, room: Room, without?: Id): Nights[] {
  const gaps: Nights[] = []
  let from = l.overstays(room.id) ? l.today + 1 : -Infinity
  for (const s of l.h.by('stays', 'room', room.id)) {
    if (s.from >= s.to || s.to <= from || (without !== undefined && s.bookingId === without)) continue
    if (s.from > from) gaps.push({ from, to: s.from })
    from = s.to
  }
  return [...gaps, { from, to: Infinity }]
}
const allGaps = (l: Look, typeId: Id, without?: Id) => l.rooms.flatMap(r => (r.typeId === typeId ? gapsOf(l, r, without) : []))

/** Whether everybody who waits for a room of this type can still have one. without: a booking that is not there. nights: only what has to do with these. */
export function promise(l: Look, typeId: Id, { without, nights }: { without?: Id; nights?: Nights } = {}): Answer {
  const all = waiting(l, typeId, without)
  const needs = nights ? around(all, nights) : all
  if (!needs.length) return 'yes'
  const gaps = allGaps(l, typeId, without)
  const hard = hardOnes(gaps, needs)
  return place(gaps, nights ? around(hard, nights) : hard)
}
export const promiseHolds = (l: Look, typeId: Id, what?: Parameters<typeof promise>[2]): boolean => promise(l, typeId, what) !== 'no'

/** Whoever of these can have a room, together with the ones before them. */
export function placeable(gaps: readonly Nights[], stays: readonly Nights[]): Nights[] {
  const some: Nights[] = []
  // All at once, and only when that is too many, half of them and then the other half.
  const add = (all: readonly Nights[]) => {
    if (!all.length) return
    if (canPlaceAll(gaps, [...some, ...all]) !== 'no') return void some.push(...all)
    if (all.length === 1) return
    const half = all.length >> 1
    add(all.slice(0, half))
    add(all.slice(half))
  }
  add(stays.filter(s => gaps.some(g => g.from <= s.from && s.to <= g.to)))
  return some
}
/** Whether so many more can have a room of this type for these nights. Whoever waits for one and can have it keeps it. Somebody who finds none whatever happens is no reason to refuse everybody else. */
export function selling(l: Look, typeId: Id, nights: Nights, without?: Id): (n: number) => boolean {
  const gaps = allGaps(l, typeId)
  const needs = around(waiting(l, typeId, without), nights)
  const fit = (waits: readonly Nights[], n: number) => place(gaps, around(hardOnes(gaps, [...waits, ...Array.from({ length: n }, () => nights)]), nights)) !== 'no'
  let still: readonly Nights[] | undefined
  return n => {
    if (fit(needs, n)) return true
    // Nearly always everybody who waits can have a room, and then it is simply one too many.
    still ??= placeable(gaps, needs)
    return still.length < needs.length && fit(still, n)
  }
}

/** Which rooms of this type can be given away for these nights, so that everybody who waits still finds one. without: who gets it. */
export function sparing(l: Look, typeId: Id, nights: Nights, without?: Id): (room: Room) => boolean {
  const needs = around(waiting(l, typeId, without), nights)
  if (!needs.length) return () => true
  const gaps = allGaps(l, typeId, without)
  const hard = around(hardOnes(gaps, needs, nights), nights)
  if (!hard.length) return () => true
  /** When rooms are free once one that is free like this is given away. */
  const after = (own: Nights) => {
    const i = gaps.findIndex(g => g.from === own.from && g.to === own.to)
    return [...gaps.slice(0, i), ...gaps.slice(i + 1), { from: own.from, to: nights.from }, { from: nights.to, to: own.to }]
  }
  let gives = (own: Nights) => place(after(own), hard) !== 'no'
  if (!promiseHolds(l, typeId, { nights })) {
    // Somebody finds no room whatever happens. That is no reason to keep one from everybody else, but whoever comes from another type still needs one that is left over every night.
    const b = without ? l.booking(without) : null
    const waits = l.unplaced().some(x => x.id === without && x.typeId === typeId)
    const has = (d: Day) => waits || (!!b && l.stays(b).some(s => s.from <= d && d < s.to && l.room(s.roomId)?.typeId === typeId))
    let own = true
    for (let d = nights.from; d < nights.to; d++) {
      if (has(d)) continue
      own = false
      if (l.left(typeId, d) < 1) return () => false
    }
    // Those who can have a room keep it as far as possible.
    const still = (free: readonly Nights[]) => placeable(free, needs).length
    const most = own ? Math.max(0, ...gaps.filter(g => g.from <= nights.from && nights.to <= g.to).map(g => still(after(g)))) : still(gaps)
    gives = own => still(after(own)) >= most
  }
  // Rooms that are free from the same day until the same day are all alike.
  const known = new Map<string, boolean>()
  return room => {
    const own = gapsOf(l, room, without).find(g => g.from <= nights.from && nights.to <= g.to)
    if (!own) return false
    const key = `${own.from} ${own.to}`
    if (!known.has(key)) known.set(key, gives(own))
    return known.get(key)!
  }
}
