// The questions about a building, and what becomes of its rooms when an answer changes. Settings and the set-up of a new hotel ask the same ones.
import {
  buildingFrom, FORMS, MOST_FLOORS, numberOf, placesOf, SHARED_PARTS,
  type Building, type Form, type NumberScheme, type NumberStyle, type Place, type Roof, type RoomPlace, type RoomWing, type SharedPart, type Side, type Wing,
} from '@/core/building'
import { placeKey } from '@/core/jobs/hotel'
import { same } from '@/core/jobs/kit'
import type { Id } from '@/core/types'
import { list, natural } from '@/core/words'

export const MOST_ON_FLOOR = 60
export interface Answers {
  /** own: it was drawn for this hotel. Its floors, its rooms and its roof can change, everything else needs one of the five shapes. */
  form: Form | 'own'
  floors: number
  perFloor: number
  roof: Roof
  shared: readonly SharedPart[]
  /** null: the hotel has numbers of its own, and they stay. */
  numbers: NumberScheme | null
}
/** One room of the hotel, or of the plan for it. */
export interface Planned extends Place {
  number: string
  type: Id
}

export const FORM_NAMES: Record<Form | 'own', string> = { own: 'As it is', straight: 'Straight', corner: 'Corner', u: 'U shape', courtyard: 'Courtyard', tower: 'Tower' }
export const PART_NAMES: Record<SharedPart, string> = { reception: 'Reception', restaurant: 'Restaurant', pool: 'Pool', hall: 'Event hall' }
export const STYLES: readonly { key: NumberStyle; text: string }[] = [{ key: 'sides', text: 'Odd and even sides' }, { key: 'order', text: 'Round the floor' }]
const SCHEMES: readonly NumberScheme[] = STYLES.flatMap(s => ([1, 0] as const).map(lowest => ({ style: s.key, lowest })))

const isRooms = (w: Wing): w is RoomWing => w.kind === 'rooms'
const perFloorOf = (places: readonly Place[], floors: number) => Math.max(...Array.from({ length: floors }, (_, i) => places.filter(p => p.floor === i + 1).length))

/** What the building looks like in the words of the questions. */
export function answersOf(building: Building, rooms: readonly Planned[]): Answers {
  const { floors } = building
  const perFloor = Math.min(MOST_ON_FLOOR, perFloorOf(placesOf(building), floors))
  const roof: Roof = building.wings.some(w => isRooms(w) && w.roof === 'flat') ? 'flat' : 'pitched'
  const labels = new Set(building.wings.flatMap(w => (w.kind === 'shared' && w.label ? [w.label] : [])))
  const shared = SHARED_PARTS.filter(p => labels.has(PART_NAMES[p]))
  const form = FORMS.find(form => same(buildingFrom({ form, floors, roomsPerFloor: perFloor, roof, shared }), building)) ?? 'own'
  return { form, floors, perFloor, roof, shared: form === 'own' ? guessed(building) : shared, numbers: schemeOf(building, rooms) }
}
/** What a drawn building has besides its rooms, for the day on which somebody chooses one of the shapes. */
function guessed(building: Building): SharedPart[] {
  const words = building.wings.flatMap(w => (w.kind === 'shared' && w.label ? [w.label.toLowerCase()] : [])).join(' ')
  const LIKE: Record<SharedPart, RegExp> = { reception: /reception|lobby|entrance/, restaurant: /restaurant|bar|breakfast|dining|cafe/, pool: /pool|spa/, hall: /hall|event|conference|meeting|ballroom/ }
  return SHARED_PARTS.filter(p => LIKE[p].test(words))
}

/** How the rooms are numbered, if nearly all of them follow one of the usual ways. */
export function schemeOf(building: Building, rooms: readonly Planned[]): NumberScheme | null {
  if (!rooms.length) return SCHEMES[0]!
  const at = new Map(placesOf(building).map(p => [placeKey(p), p]))
  const hits = SCHEMES.map(scheme => ({ scheme, n: rooms.filter(r => (p => p && numberOf(p, scheme) === r.number)(at.get(placeKey(r)))).length }))
  const best = hits.reduce((a, b) => (b.n > a.n ? b : a))
  return best.n >= rooms.length * 0.9 ? best.scheme : null
}

/** The same building with so many rooms on its fullest floor, which is the lowest one. They are shared out over the sides of its corridors as before. */
function withRooms(b: Building, perFloor: number): Building {
  const sides = b.wings.filter(isRooms).flatMap(w => (Object.entries(w.sides) as [Side, number][]).filter(([, n]) => n > 0).map(([side, n]) => ({ wing: w.id, side, n })))
  const now = sides.reduce((sum, s) => sum + s.n, 0)
  // A floor with more rooms than the question allows stays as it is until somebody gives another number.
  if (!now || Math.min(MOST_ON_FLOOR, now) === perFloor) return b
  const got = sides.map(s => Math.floor((s.n / now) * perFloor))
  // No wing is left without a room.
  sides.forEach((s, i) => {
    if (sides.every((o, k) => o.wing !== s.wing || got[k] === 0)) got[i] = 1
  })
  const short = sides.map((s, i) => ({ i, left: (s.n / now) * perFloor - got[i]! })).sort((x, y) => y.left - x.left || x.i - y.i)
  for (let k = 0, more = perFloor - got.reduce((x, y) => x + y, 0); more > 0; more--, k++) got[short[k % short.length]!.i]!++
  return { ...b, wings: b.wings.map(w => (isRooms(w) ? { ...w, sides: Object.fromEntries(sides.flatMap((s, i) => (s.wing === w.id ? [[s.side, got[i]!]] : []))) } : w)) }
}

/** own: the building as it was drawn, for whoever keeps its shape. */
export function buildingOf(a: Answers, own: Building): Building {
  if (a.form !== 'own') return buildingFrom({ form: a.form, floors: a.floors, roomsPerFloor: a.perFloor, roof: a.roof, shared: a.shared })
  const floors = Math.max(1, Math.min(MOST_FLOORS, a.floors))
  const wings = own.wings.map((w): Wing => {
    if (w.kind === 'canopy') return w
    if (w.kind === 'shared') return { ...w, floors: Math.min(w.floors, floors) }
    const { roof: _, ...rest } = w
    // A lower wing stays lower. The ones that reach the top still do.
    return { ...rest, floors: w.floors === own.floors ? floors : Math.min(w.floors, floors), ...(a.roof === 'flat' && { roof: 'flat' as const }) }
  })
  return withRooms({ floors, wings }, Math.max(1, Math.min(MOST_ON_FLOOR, a.perFloor)))
}

/** The first number that nobody has yet, counted on from the highest one of the floor. */
function free(place: RoomPlace, scheme: NumberScheme, used: ReadonlySet<string>): string {
  const usual = numberOf(place, scheme)
  if (!used.has(usual)) return usual
  const head = usual.slice(0, -2)
  for (let n = 1; ; n++) {
    const next = `${head}${String(n).padStart(2, '0')}`
    if (!used.has(next)) return next
  }
}

/**
 * The rooms of the new building. Whoever has a place in both keeps it, with number and type. A room whose place is gone moves to a new one, on its own floor if possible.
 * A place without a room was left out on purpose and stays empty. What is new gets the next numbers and this type.
 */
export function roomsIn(building: Building, was: Building, rooms: readonly Planned[], numbers: NumberScheme | null, type: Id): Planned[] {
  const places = placesOf(building)
  const usual = numbers ?? SCHEMES[0]!
  const [there, before] = [new Map(rooms.map(r => [placeKey(r), r])), new Set(placesOf(was).map(placeKey))]
  const empty = (p: Place) => before.has(placeKey(p)) && !there.has(placeKey(p))
  const now = schemeOf(was, rooms)
  if (numbers && !same(numbers, now)) {
    // Every room gets the number of its place. The room with that number brings its own type along.
    const types = new Map(rooms.map(r => [r.number, r.type]))
    return places.filter(p => !empty(p)).map(p => (number => ({ ...bare(p), number, type: types.get(number) ?? there.get(placeKey(p))?.type ?? type }))(numberOf(p, numbers)))
  }
  const out = new Map<string, Planned>()
  const fresh: RoomPlace[] = []
  const lost = new Set(rooms)
  for (const p of places) {
    const r = there.get(placeKey(p))
    if (r) {
      out.set(placeKey(p), { ...bare(p), number: r.number, type: r.type })
      lost.delete(r)
    } else if (!empty(p)) fresh.push(p)
  }
  const moves = [(r: Planned, p: RoomPlace) => numberOf(p, usual) === r.number, (r: Planned, p: RoomPlace) => p.floor === r.floor, () => true]
  for (const fits of moves)
    for (const r of lost) {
      const at = fresh.findIndex(p => fits(r, p))
      if (at < 0) continue
      const [p] = fresh.splice(at, 1)
      out.set(placeKey(p!), { ...bare(p!), number: r.number, type: r.type })
      lost.delete(r)
    }
  const used = new Set([...out.values()].map(r => r.number))
  for (const p of fresh) {
    const number = free(p, usual, used)
    used.add(number)
    out.set(placeKey(p), { ...bare(p), number, type })
  }
  // In walking order, as everywhere else.
  return places.flatMap(p => out.get(placeKey(p)) ?? [])
}
const bare = ({ wing, floor, side, slot }: Place): Place => ({ wing, floor, side, slot })

// ---- in words

/** "301 to 328", "118, 120 and 122", "101 to 110 and 201 to 210". Numbers that follow each other are one stretch from three on. */
export function numbersText(numbers: readonly string[], most = 4): string {
  const stretches: string[][] = []
  for (const n of [...numbers].sort(natural)) {
    const last = stretches.at(-1)
    const before = last?.at(-1)
    if (before && /^\d+$/.test(before) && /^\d+$/.test(n) && before.length === n.length && Number(n) === Number(before) + 1) last!.push(n)
    else stretches.push([n])
  }
  const parts = stretches.flatMap(x => (x.length > 2 ? [{ text: `${x[0]} to ${x.at(-1)}`, rooms: x.length }] : x.map(text => ({ text, rooms: 1 }))))
  if (parts.length <= most) return list(parts.map(p => p.text))
  return list([...parts.slice(0, most - 1).map(p => p.text), `${parts.slice(most - 1).reduce((n, p) => n + p.rooms, 0)} more`])
}

export interface Difference {
  added: string[]
  gone: string[]
}
export function differs(rooms: readonly Planned[], next: readonly Planned[]): Difference {
  const [old, now] = [new Set(rooms.map(r => r.number)), new Set(next.map(r => r.number))]
  return { added: next.filter(r => !old.has(r.number)).map(r => r.number), gone: rooms.filter(r => !now.has(r.number)).map(r => r.number) }
}
