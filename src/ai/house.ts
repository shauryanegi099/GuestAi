// Rooms and the building, as somebody describes them: "rooms 401 to 420", "four floors with 18 rooms". The program finds the places, with the same rules as the page in the settings.
import { FORMS, MOST_FLOORS, numberOf, placesOf, SHARED_PARTS, type NumberStyle } from '@/core/building'
import { step, type Step } from '@/core/jobs'
import { placeKey } from '@/core/jobs/hotel'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { list } from '@/core/words'
import { answersOf, buildingOf, MOST_ON_FLOOR, roomsIn, type Answers, type Planned } from '@/hotel/building/plan'
import { placesFor, planOf, plannedOf } from '@/hotel/screens/settings/view'

export { FORMS, MOST_FLOORS, MOST_ON_FLOOR, SHARED_PARTS }

/** ["401-420", "12a"] is 21 rooms. A string says what is wrong. */
export function numbersIn(all: readonly string[]): string[] | string {
  const out: string[] = []
  for (const text of all) {
    const [, a, b] = /^\s*(\d{1,6})\s*(?:-|–|to)\s*(\d{1,6})\s*$/.exec(text) ?? []
    if (!a || !b) {
      out.push(text.trim())
      continue
    }
    if (Number(b) < Number(a) || Number(b) - Number(a) > 500) return `"${text}" is not a stretch of room numbers.`
    for (let n = Number(a); n <= Number(b); n++) out.push(String(n).padStart(a.length, '0'))
  }
  return [...new Set(out)]
}
/** The floor of the model that a number belongs to, as the rooms that are there are numbered. */
function floorsOf(l: Look): (n: string) => number | null {
  const head = (n: string) => (/^\d{3,}$/.test(n) ? n.slice(0, -2) : null)
  const known = l.rooms.flatMap(r => (h => (h === null ? [] : [{ h, floor: r.floor }]))(head(r.number)))
  const off = known.length ? known[0]!.floor - Number(known[0]!.h) : 0
  return n => (h => (h === null ? null : (known.find(k => k.h === h)?.floor ?? Number(h) + off)))(head(n))
}
/** New rooms with these numbers. Where the building has no place for them, it grows: more floors, or longer floors. */
export function roomsWith(l: Look, numbers: readonly string[], type: Id): Step | string {
  const there = numbers.filter(n => l.roomNumbered(n))
  if (there.length) return `${list(there.slice(0, 8))} ${there.length === 1 ? 'is' : 'are'} there already.`
  const floorOf = floorsOf(l)
  const own = l.hotel.building
  const high = Math.max(own.floors, ...numbers.map(n => floorOf(n) ?? 1))
  if (high > MOST_FLOORS || numbers.some(n => (floorOf(n) ?? 1) < 1)) return `A building has 1 to ${MOST_FLOORS} floors, and these numbers do not fit to the ones that are there.`
  // Without a word about the floor, or on a floor that is there, a free place is enough.
  const simple = high === own.floors ? placesFor(l, numbers, type) : null
  if (simple && simple.without === null && simple.rooms.every(r => (floorOf(r.number) ?? r.floor) === r.floor)) return step('addRooms', { rooms: simple.rooms })
  const now = plannedOf(l)
  const answers = answersOf(own, now)
  const scheme = answers.numbers ?? { style: 'sides' as const }
  for (let perFloor = answers.perFloor; perFloor <= MOST_ON_FLOOR; perFloor++) {
    const building = buildingOf({ ...answers, floors: high, perFloor }, own)
    // Everybody who is there keeps number and type.
    const old = new Set(now.map(r => r.number))
    const kept = roomsIn(building, own, now, null, type).filter(r => old.has(r.number))
    if (kept.length < now.length) continue
    const taken = new Set(kept.map(placeKey))
    const left = placesOf(building).filter(p => !taken.has(placeKey(p)))
    const added: Planned[] = []
    const later: string[] = []
    const take = (at: number, number: string) => {
      const [p] = left.splice(at, 1)
      added.push({ number, type, wing: p!.wing, floor: p!.floor, side: p!.side, slot: p!.slot })
    }
    for (const n of numbers) {
      const at = left.findIndex(p => p.floor === (floorOf(n) ?? p.floor) && numberOf(p, scheme) === n)
      if (at < 0) later.push(n)
      else take(at, n)
    }
    const fits = later.every(n => {
      const at = left.findIndex(p => p.floor === (floorOf(n) ?? p.floor))
      if (at >= 0) take(at, n)
      return at >= 0
    })
    if (fits) return step('setBuilding', { building, rooms: [...kept, ...added] })
  }
  return `There is no place for so many rooms. A floor can have at most ${MOST_ON_FLOOR}.`
}

export interface Shape {
  floors?: number | undefined
  rooms_per_floor?: number | undefined
  shape?: (typeof FORMS)[number] | undefined
  roof?: 'pitched' | 'flat' | undefined
  parts?: (typeof SHARED_PARTS)[number][] | undefined
  numbers?: NumberStyle | undefined
}
/** Another shape or size of the building. What nobody spoke about stays. */
export function buildingWith(l: Look, a: Shape, type: Id): Step | string {
  const was = answersOf(l.hotel.building, plannedOf(l))
  const next: Answers = {
    ...was,
    ...(a.shape && { form: a.shape }), ...(a.floors !== undefined && { floors: a.floors }), ...(a.rooms_per_floor !== undefined && { perFloor: a.rooms_per_floor }),
    ...(a.roof && { roof: a.roof }), ...(a.parts && { shared: SHARED_PARTS.filter(p => a.parts!.includes(p)) }), ...(a.numbers && { numbers: { ...was.numbers, style: a.numbers } }),
  }
  if (a.parts && next.form === 'own') return 'This building was drawn for the hotel, so its parts can only change together with a shape. That replaces the drawing. Ask the person first.'
  const p = planOf(l, next, type)
  return p.same ? 'That would change nothing.' : step('setBuilding', { building: p.building, rooms: p.rooms })
}
