// A hotel's building, in metres: x grows east, y grows north. The 3D model is generated from this alone.
export type Side = 'north' | 'south' | 'east' | 'west'

export interface RoomWing {
  id: string
  kind: 'rooms'
  x: [number, number]
  y: [number, number]
  /** Floors this wing has. Rooms are on every one of them. */
  floors: number
  /** Direction of the corridor. Rooms line one or both of its long sides. */
  ridge: 'x' | 'y'
  /** Rooms per floor on each side. */
  sides: Partial<Record<Side, number>>
  /** Rooms are always under glass, so that they can be seen. Pitched if left out. */
  roof?: Roof
}

export interface SharedWing {
  id: string
  kind: 'shared'
  label?: string
  x: [number, number]
  y: [number, number]
  floors: number
  ridge: 'x' | 'y'
  /** Height of the roof above the top floor, in floors. 0 is a flat roof. */
  rise: number
  windows: 'rows' | 'tall' | 'none'
  dormers?: { side: Side; count: number }
  water?: boolean
  glassEnd?: Side
}

export interface CanopyWing {
  id: string
  kind: 'canopy'
  x: [number, number]
  y: [number, number]
}

export type Wing = RoomWing | SharedWing | CanopyWing
export type Roof = 'pitched' | 'flat'

export interface Building {
  floors: number
  wings: Wing[]
}

/** Where a room sits: the wing, its floor, the side of the corridor, and its place along that side from west to east (or south to north). */
export interface Place {
  wing: string
  floor: number
  side: Side
  slot: number
}

/** The demo hotel. Outline: © OpenStreetMap contributors. Heights and room layout were read from public photos. */
export const PRESQUE_ISLE: Building = {
  floors: 2,
  wings: [
    { id: 'main', kind: 'rooms', x: [-35, 26.6], y: [-10, 12], floors: 2, ridge: 'x', sides: { south: 14, north: 14 } },
    { id: 'front', kind: 'shared', label: 'Reception and restaurant', x: [-63, -35], y: [-29, 19], floors: 2, ridge: 'y', rise: 1.56, windows: 'rows', dormers: { side: 'west', count: 5 } },
    { id: 'pool', kind: 'shared', label: 'Pool', x: [-6.6, 13.3], y: [-33, -10], floors: 1, ridge: 'y', rise: 0.94, windows: 'rows', water: true },
    { id: 'event-link', kind: 'shared', x: [26.6, 53], y: [-10, 12], floors: 2, ridge: 'x', rise: 1.2, windows: 'tall' },
    { id: 'event', kind: 'shared', label: 'Event center', x: [53, 75], y: [-27, 31], floors: 2, ridge: 'y', rise: 1.43, windows: 'none', glassEnd: 'north' },
    { id: 'event-side', kind: 'shared', x: [43.4, 56], y: [31, 36.5], floors: 1, ridge: 'x', rise: 0.31, windows: 'none' },
    { id: 'entrance', kind: 'canopy', x: [-46, -38], y: [19, 29] },
  ],
}

// ---- rooms and their numbers

/** Every room place, with what is needed to give it a number. */
export interface RoomPlace extends Place {
  /** 1, 2, 3 and so on round the floor: along the right side of the corridor to its end, and back along the other side. */
  along: number
  /** Odd on one side of the corridor, even on the other. The same as along where no corridor has rooms on both sides. */
  paired: number
  /** The highest of these two numbers on any floor. All rooms of a hotel have as many digits as it needs. */
  highest: { along: number; paired: number }
}
/** sides: odd numbers on one side, even ones on the other. order: one after the other round the floor. */
export type NumberStyle = 'sides' | 'order'
export interface NumberScheme {
  style: NumberStyle
  /** What the lowest floor is called: 1 gives 101, 0 gives 001. */
  lowest?: 0 | 1
}

/** The two long sides of a wing. The first one has the odd numbers. */
export const sidesOf = (wing: { ridge: 'x' | 'y' }): readonly [Side, Side] => (wing.ridge === 'x' ? ['south', 'north'] : ['west', 'east'])
const roomWings = (b: Building) => b.wings.filter((w): w is RoomWing => w.kind === 'rooms')

interface Stretch {
  wing: RoomWing
  /** Its places are passed in the order in which they are counted. */
  ahead: boolean
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.01
/** The way through the corridors of one floor: from wing to wing without turning back, beginning at the end that is most to the left. */
function walkOf(wings: readonly RoomWing[]): Stretch[] {
  const mid = ([a, b]: [number, number]) => (a + b) / 2
  /** Where somebody enters a wing, or leaves it. */
  const door = ({ wing: w, ahead }: Stretch, out: boolean): [number, number] => {
    const i = ahead === out ? 1 : 0
    return w.ridge === 'x' ? [w.x[i], mid(w.y)] : [mid(w.x), w.y[i]]
  }
  const both = (wing: RoomWing): Stretch[] => [{ wing, ahead: true }, { wing, ahead: false }]
  let best: { walk: Stretch[]; far: number; from: [number, number] } | null = null
  for (const first of wings.flatMap(both)) {
    const walk = [first]
    let far = 0
    while (walk.length < wings.length) {
      const at = door(walk[walk.length - 1]!, true)
      const next = wings
        .filter(w => !walk.some(s => s.wing === w))
        .flatMap(both)
        .map(s => (([x, y]) => ({ s, far: Math.hypot(x - at[0], y - at[1]) }))(door(s, false)))
        .reduce((a, b) => (b.far < a.far - 0.01 ? b : a))
      walk.push(next.s)
      far += next.far
    }
    const from = door(first, false)
    const better = !best || (near(far, best.far) ? (near(from[0], best.from[0]) ? from[1] < best.from[1] - 0.01 : from[0] < best.from[0]) : far < best.far)
    if (better) best = { walk, far, from }
  }
  return best?.walk ?? []
}

/** Every room place in walking order: floor by floor, wing after wing, and from side to side along the corridor. */
export function placesOf(building: Building): RoomPlace[] {
  const out: RoomPlace[] = []
  const highest = { along: 0, paired: 0 }
  const wings = roomWings(building)
  const facing = wings.some(w => sidesOf(w).every(s => (w.sides[s] ?? 0) > 0))
  let walk: Stretch[] = []
  for (let floor = 1; floor <= building.floors; floor++) {
    const here = wings.filter(w => floor <= w.floors)
    if (here.length !== walk.length) walk = walkOf(here)
    const [right, left]: [RoomPlace[], RoomPlace[]] = [[], []]
    for (const { wing: w, ahead } of walk) {
      const [first, second] = sidesOf(w)
      // Whoever walks east has the south on the right hand, and whoever walks north the east.
      const hands = (w.ridge === 'x') === ahead ? ([first, second] as const) : ([second, first] as const)
      const most = Math.max(w.sides[first] ?? 0, w.sides[second] ?? 0)
      for (let step = 0; step < most; step++)
        hands.forEach((side, i) => {
          const rooms = w.sides[side] ?? 0
          if (step >= rooms) return
          const hand = i ? left : right
          const place = { wing: w.id, floor, side, slot: ahead ? step : rooms - 1 - step, along: 0, paired: hand.length * 2 + 1 + i, highest }
          hand.push(place)
          out.push(place)
          if (!facing) place.along = place.paired = right.length + left.length
        })
    }
    // Round the floor: along the right side to the end, and back along the other one.
    if (facing) [...right, ...left.reverse()].forEach((place, i) => (place.along = i + 1))
    for (const p of [...right, ...left]) {
      highest.along = Math.max(highest.along, p.along)
      highest.paired = Math.max(highest.paired, p.paired)
    }
  }
  return out
}

/** The usual number of a room: floor x 100 + place. With more than 99 rooms on a floor it is floor x 1000 + place, so that no number is there twice. */
export function numberOf(place: RoomPlace, scheme: NumberScheme | NumberStyle = 'sides'): string {
  const { style, lowest = 1 } = typeof scheme === 'string' ? { style: scheme } : scheme
  const count = style === 'sides' ? 'paired' : 'along'
  return `${place.floor - 1 + lowest}${String(place[count]).padStart(Math.max(2, String(place.highest[count]).length), '0')}`
}

export interface Area {
  x: [number, number]
  y: [number, number]
}
/** Between the window and the edge of the building. */
const RIM = 0.86
const DEEPEST = 7.7
const WIDEST = 5.6
/** The floor area of one room, in metres. */
export function roomArea(wing: RoomWing, side: Side, slot: number): Area {
  const lengthwise = wing.ridge === 'x'
  const [a0, a1] = lengthwise ? wing.x : wing.y
  const [c0, c1] = lengthwise ? wing.y : wing.x
  const both = sidesOf(wing).every(s => (wing.sides[s] ?? 0) > 0)
  const pitch = (a1 - a0) / Math.max(1, wing.sides[side] ?? 1)
  const half = Math.min(pitch - Math.min(0.4, pitch * 0.1), WIDEST) / 2
  const mid = a0 + (slot + 0.5) * pitch
  const deep = Math.min(DEEPEST, both ? (c1 - c0 - 2.4) / 2 - RIM : c1 - c0 - RIM - 2.4)
  const low = side === 'south' || side === 'west'
  const along: [number, number] = [mid - half, mid + half]
  const across: [number, number] = low ? [c0 + RIM, c0 + RIM + deep] : [c1 - RIM - deep, c1 - RIM]
  return lengthwise ? { x: along, y: across } : { x: across, y: along }
}

type Span = [number, number]
/**
 * The building as it is shown: no room is narrower than usual, so that its number can always be read. A wing with more rooms than fit into it grows longer, and whatever stands beyond it moves along.
 * Only the picture grows. The hotel keeps the building it was given, so with fewer rooms it is as short as before.
 */
export function roomy(building: Building): Building {
  let wings = building.wings
  for (const k of ['x', 'y'] as const) {
    const other = k === 'x' ? 'y' : 'x'
    const tight = wings.flatMap(w => {
      if (w.kind !== 'rooms' || w.ridge !== k) return []
      const by = (Math.max(0, ...sidesOf(w).map(s => w.sides[s] ?? 0)) * ROOM) / (w[k][1] - w[k][0])
      return by > 1.005 ? [{ at: w[k], by }] : []
    })
    if (!tight.length) continue
    // Between two ends of any parts everything grows alike, so what touched before still touches, and nothing runs into anything else.
    const cuts = [...new Set(wings.flatMap(w => w[k]))].sort((a, b) => a - b)
    const to = new Map([[cuts[0]!, cuts[0]!]])
    cuts.slice(1).forEach((c, i) => {
      const from = cuts[i]!
      const by = Math.max(1, ...tight.filter(t => t.at[0] <= from && t.at[1] >= c).map(t => t.by))
      to.set(c, to.get(from)! + (c - from) * by)
    })
    const was = wings
    /** Whether another part begins where this one ends. */
    const meets = (w: Wing, end: number) => was.some(o => o !== w && o[k].some(e => Math.abs(e - end) < 0.06) && Math.min(o[other][1], w[other][1]) - Math.max(o[other][0], w[other][0]) > 0.02)
    wings = was.map(w => {
      const [a, b] = [to.get(w[k][0])!, to.get(w[k][1])!]
      const long = w[k][1] - w[k][0]
      const [before, after] = [meets(w, w[k][0]), meets(w, w[k][1])]
      // A pool does not become longer because the corridor beside it does.
      const own = (w.kind === 'rooms' && w.ridge === k) || (before && after) || b - a <= long + 0.01
      const start = before ? a : after ? b - long : (a + b - long) / 2
      const span: Span = own ? [cm(a), cm(b)] : [cm(start), cm(start + long)]
      return { ...w, [k]: span }
    })
  }
  return wings === building.wings ? building : { ...building, wings }
}

/** Metres from one floor to the next in the model. Tall buildings have lower floors, as in reality. */
export const floorHeight = (floors: number) => 4.8 - 1.1 * Math.min(1, Math.max(0, (floors - 2) / 10))

// ---- checking

export const MOST_FLOORS = 30
const WHAT: Record<Wing['kind'], string> = { rooms: 'wing with rooms', shared: 'shared part', canopy: 'canopy' }
const SIDES: readonly unknown[] = ['north', 'south', 'east', 'west'] satisfies Side[]
const WINDOWS: readonly unknown[] = ['rows', 'tall', 'none'] satisfies SharedWing['windows'][]
const ROOFS: readonly unknown[] = ['pitched', 'flat'] satisfies Roof[]
const nameOf = (w: Wing) => (w.kind === 'shared' && w.label ? `"${w.label}"` : `the ${WHAT[w.kind]} "${w.id}"`)
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const overlap = (a: Area, b: Area, slack = 0.02) => Math.min(a.x[1], b.x[1]) - Math.max(a.x[0], b.x[0]) > slack && Math.min(a.y[1], b.y[1]) - Math.max(a.y[0], b.y[0]) > slack
const isSpan = (s: unknown): s is [number, number] => Array.isArray(s) && s.length === 2 && s.every(n => typeof n === 'number' && Number.isFinite(n))
const isCount = (n: unknown, from: number, to: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= from && n <= to
/** Metres of open ground between two parts. */
const between = (a: Area, b: Area) => Math.hypot(Math.max(0, a.x[0] - b.x[1], b.x[0] - a.x[1]), Math.max(0, a.y[0] - b.y[1], b.y[0] - a.y[1]))

/** What is wrong with a building, in one plain sentence, or null. It trusts nothing, so it can check what a browser sent. */
export function checkBuilding(building: Building): string | null {
  const b = building as Partial<Building> | null
  if (!b || typeof b !== 'object' || !Array.isArray(b.wings)) return 'This is not a building.'
  if (!isCount(b.floors, 1, MOST_FLOORS)) return `A building has 1 to ${MOST_FLOORS} floors.`
  if (!b.wings.length) return 'The building has no parts yet.'
  if (b.wings.length > 40) return 'A building can have at most 40 parts.'
  const seen = new Set<string>()
  let rooms = 0
  for (const w of b.wings as Wing[]) {
    if (!w || typeof w !== 'object' || typeof w.kind !== 'string' || !Object.hasOwn(WHAT, w.kind)) return 'One part of the building is not complete.'
    if (typeof w.id !== 'string' || !/^[\w-]{1,40}$/.test(w.id)) return 'One part of the building has no proper name of its own. It can have letters, digits and dashes, at most 40 of them.'
    // Every object already knows these words. A list of wings by their names would find something that is no wing.
    if (w.id === 'prototype' || w.id in Object.prototype) return `No part of a building can be called "${w.id}". Computers use that word themselves.`
    if (seen.has(w.id)) return `Two parts are both called "${w.id}".`
    seen.add(w.id)
    if (w.kind === 'shared' && w.label !== undefined && (typeof w.label !== 'string' || w.label.length > 60)) return `The name of the shared part "${w.id}" has to be text, with at most 60 letters.`
    const name = nameOf(w)
    if (!isSpan(w.x) || !isSpan(w.y)) return `${upper(name)} has no position.`
    const [wide, deep] = [w.x[1] - w.x[0], w.y[1] - w.y[0]]
    if (Math.max(...w.x.map(Math.abs), ...w.y.map(Math.abs)) > 1000) return `${upper(name)} is more than 1,000 metres away.`
    if (wide < 2 || deep < 2) return `${upper(name)} is too small. Each side needs at least 2 metres.`
    if (w.kind === 'canopy') continue
    if (!isCount(w.floors, 1, b.floors)) return `${upper(name)} needs 1 to ${b.floors} floors, like the building.`
    if (w.ridge !== 'x' && w.ridge !== 'y') return `${upper(name)} has no direction.`
    const long = sidesOf(w)
    if (w.kind === 'shared') {
      if (typeof w.rise !== 'number' || !(w.rise >= 0 && w.rise <= 4)) return `The roof of ${name} can be 0 to 4 floors high.`
      if (!WINDOWS.includes(w.windows)) return `${upper(name)} can have windows in rows, tall windows or none.`
      if (w.glassEnd !== undefined && !SIDES.includes(w.glassEnd)) return `The glass end of ${name} can be north, south, east or west.`
      if (w.water !== undefined && typeof w.water !== 'boolean') return `${upper(name)} either has a pool or not.`
      if (w.water && Math.min(wide, deep) < 6) return `${upper(name)} is too small for a pool. Each side needs at least 6 metres.`
      if (w.dormers !== undefined) {
        const { side, count } = w.dormers ?? {}
        if (!isCount(count, 0, 40)) return `The roof of ${name} can have at most 40 dormers.`
        if (!long.includes(side)) return `Dormers on ${name} can only be on its ${long.join(' and ')} side.`
        const most = Math.floor((w.ridge === 'x' ? wide : deep) / 3)
        if (count > most) return `The roof of ${name} has space for ${most === 1 ? 'one dormer' : `${most} dormers`}.`
      }
      continue
    }
    if (w.roof !== undefined && !ROOFS.includes(w.roof)) return `The roof of ${name} can be pitched or flat.`
    if (!w.sides || typeof w.sides !== 'object') return `${upper(name)} has no rooms.`
    let here = 0
    for (const [side, n] of Object.entries(w.sides)) {
      if (!isCount(n, 0, 200)) return `The number of rooms in ${name} is not right.`
      if (n && !long.includes(side as Side)) return `Rooms in ${name} can only be on its ${long.join(' and ')} side.`
      here += n
    }
    if (!here) return `${upper(name)} has no rooms.`
    rooms += here * w.floors
    for (const side of long) {
      if (!w.sides[side]) continue
      const a = roomArea(w, side, 0)
      const [ax, ay] = [a.x[1] - a.x[0], a.y[1] - a.y[0]]
      const [width, depth] = w.ridge === 'x' ? [ax, ay] : [ay, ax]
      if (width < 1.8) return `The rooms in ${name} are too narrow. Make it longer or give it fewer rooms.`
      if (depth < 2.5) return `The rooms in ${name} are not deep enough. Make it wider.`
    }
  }
  if (!rooms) return 'The building has no rooms yet.'
  if (rooms > 2000) return 'A building can have at most 2,000 rooms.'
  const highest = Math.max(...b.wings.map(w => (w.kind === 'canopy' ? 0 : w.floors)))
  if (highest < b.floors) return `The building has ${b.floors} floors, but its highest part has only ${highest}.`
  for (let i = 0; i < b.wings.length; i++) for (let j = i + 1; j < b.wings.length; j++) if (overlap(b.wings[i]!, b.wings[j]!)) return `${upper(nameOf(b.wings[i]!))} and ${nameOf(b.wings[j]!)} overlap.`
  // All that can be reached from the first part in steps of at most 100 metres is one hotel.
  const far = new Set(b.wings.slice(1))
  const near = [b.wings[0]!]
  for (const w of near)
    for (const o of far)
      if (between(w, o) <= 100) {
        near.push(o)
        far.delete(o)
      }
  const [alone] = far
  if (alone) return `${upper(nameOf(near.length > 1 || far.size < 2 ? alone : near[0]!))} is more than 100 metres away from the rest of the hotel.`
  return null
}

// ---- a building for a hotel that registers

export type Form = 'straight' | 'corner' | 'u' | 'courtyard' | 'tower'
export type SharedPart = 'reception' | 'restaurant' | 'pool' | 'hall'
export const FORMS: readonly Form[] = ['straight', 'corner', 'u', 'courtyard', 'tower']
export const SHARED_PARTS: readonly SharedPart[] = ['reception', 'restaurant', 'pool', 'hall']
export interface BuildingAnswers {
  form: Form
  /** 1 to 30. */
  floors: number
  /** 1 to 60. */
  roomsPerFloor: number
  roof: Roof
  shared: readonly SharedPart[]
}

/** Corridor length for one room, and how deep a wing is with rooms on both sides or on one. */
const ROOM = 4.4
const DOUBLE = 20.4
const SINGLE = 11.4
const LABEL: Record<SharedPart, string> = { reception: 'Reception', restaurant: 'Restaurant', pool: 'Pool', hall: 'Event hall' }
const whole = (n: unknown, from: number, to: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(to, Math.max(from, Math.round(n))) : from)
const cm = (n: number) => Math.round(n * 100) / 100

/** Walls where something may be added, best one first. The part grows away from `at` in direction `dir`, and stays between lo and hi. */
interface Dock {
  axis: 'x' | 'y'
  at: number
  dir: 1 | -1
  wall: [number, number]
  /** Which end of the wall the part leans towards: -1 south or west, 1 north or east. */
  lean?: -1 | 0 | 1
}

class Plan {
  wings: Wing[] = []
  docks: Dock[] = []
  constructor(
    readonly floors: number,
    readonly roof: Roof,
  ) {}
  get pitched() {
    return this.roof === 'pitched'
  }

  /** A wing with rooms. count is spread over both sides, or put on the one that is named. */
  rooms(id: string, ridge: 'x' | 'y', x: [number, number], y: [number, number], count: number, only?: Side) {
    const [first, second] = ridge === 'x' ? (['south', 'north'] as const) : (['west', 'east'] as const)
    const sides: RoomWing['sides'] = only ? { [only]: count } : { [first]: Math.ceil(count / 2), [second]: Math.floor(count / 2) }
    for (const s of [first, second]) if (!sides[s]) delete sides[s]
    this.wings.push({ id, kind: 'rooms', x, y, floors: this.floors, ridge, sides, ...(this.pitched ? {} : { roof: 'flat' as const }) })
  }
  /** Stairs, corners and other plain parts between the wings. */
  plain(id: string, x: [number, number], y: [number, number], ridge: 'x' | 'y', floors = this.floors, more: Partial<SharedWing> = {}) {
    const span = ridge === 'x' ? y[1] - y[0] : x[1] - x[0]
    this.wings.push({ id, kind: 'shared', x, y, floors, ridge, rise: this.pitched ? slope(span, this.floors, 0.56) : 0, windows: 'rows', ...more })
  }

  free(a: Area) {
    if (this.wings.some(w => overlap(a, w, 0.005))) return false
    // Nobody wants to look at a wall: 7 metres in front of the windows stay clear.
    return !this.wings.some(w => w.kind === 'rooms' && sidesOf(w).some(s => (w.sides[s] ?? 0) > 0 && overlap(a, ahead(w, s), 0.005)))
  }
  /** Puts a part of width w (along the wall) and depth d on the first wall where it fits. */
  attach(width: number, depth: number, docks: readonly Dock[]): { area: Area; dock: Dock } | null {
    const d = cm(depth)
    for (const dock of docks) {
      const [lo, hi] = dock.wall
      // Nearly as wide as the wall looks like a mistake, exactly as wide looks planned.
      const w = cm(Math.abs(hi - lo - width) < 1.6 ? hi - lo : width)
      const mid = (lo + hi) / 2
      const slack = (hi - lo - w) / 2
      const places = dock.lean ? [mid + dock.lean * slack, mid + dock.lean * (slack - Math.sign(slack) * Math.min(4, Math.abs(slack))), mid - dock.lean * slack, mid] : [mid, mid - slack, mid + slack]
      for (const c of places) {
        const start = cm(c - w / 2)
        const along: [number, number] = [start, cm(start + w)]
        const out: [number, number] = dock.dir > 0 ? [cm(dock.at), cm(dock.at + d)] : [cm(dock.at - d), cm(dock.at)]
        const area: Area = dock.axis === 'x' ? { x: out, y: along } : { x: along, y: out }
        // It has to share a real piece of wall, not only a corner.
        if (Math.min(along[1], hi) - Math.max(along[0], lo) < Math.min(4, (hi - lo) * 0.6)) continue
        if (this.free(area)) return { area, dock }
      }
    }
    return null
  }
}
/** Roof height in floors for a wing this wide. */
const slope = (span: number, floors: number, steep: number) => Math.round(((span / 2) * steep * 100) / floorHeight(floors)) / 100
function ahead(w: RoomWing, side: Side): Area {
  if (side === 'south') return { x: w.x, y: [w.y[0] - 7, w.y[0]] }
  if (side === 'north') return { x: w.x, y: [w.y[1], w.y[1] + 7] }
  return side === 'west' ? { x: [w.x[0] - 7, w.x[0]], y: w.y } : { x: [w.x[1], w.x[1] + 7], y: w.y }
}
const dock = (axis: 'x' | 'y', at: number, dir: 1 | -1, wall: [number, number], lean: -1 | 0 | 1 = 0): Dock => ({ axis, at, dir, wall, lean })

/** A believable hotel for any answers, also strange ones: 1 to 30 floors, 1 to 60 rooms on each. */
export function buildingFrom(answers: BuildingAnswers): Building {
  const floors = whole(answers.floors, 1, MOST_FLOORS)
  const n = whole(answers.roomsPerFloor, 1, 60)
  const form = FORMS.includes(answers.form) ? answers.form : 'straight'
  const roof: Roof = answers.roof === 'flat' ? 'flat' : 'pitched'
  const wanted = Array.isArray(answers.shared) ? SHARED_PARTS.filter(s => answers.shared.includes(s)) : []
  const plan = new Plan(floors, roof)
  FORM[form](plan, n)
  const court = plan.wings.length && (form === 'courtyard' || form === 'u') ? courtOf(plan) : null
  for (const part of wanted) share(plan, part, n * floors, court)
  return { floors, wings: centred(plan.wings) }
}

/** Buildings must not look like needles: this much base for the height. */
const steady = (floors: number) => (floors * floorHeight(floors)) / 6.5

function long(plan: Plan, n: number) {
  const base = steady(plan.floors)
  const single = n === 1 || (n <= 4 && plan.floors <= 3)
  const count = single ? n : Math.ceil(n / 2)
  const deep = single ? cm(Math.min(DOUBLE, Math.max(SINGLE, base))) : DOUBLE
  // One room alone gets a little more width. A very tall building gets stairs and lifts beside its rooms.
  const length = cm(Math.max(count * ROOM, Math.min(base, count * 5.8), n === 1 ? 5.6 : 0))
  const core = length < base - 2 ? cm(Math.max(4.5, base - length)) : 0
  plan.rooms('main', 'x', [0, length], [0, deep], n, single ? 'south' : undefined)
  if (core) plan.plain('stairs', [length, cm(length + core)], [0, deep], 'x')
  plan.docks.push(dock('x', 0, -1, [0, deep], -1), dock('x', length + core, 1, [0, deep], -1))
  if (single) plan.docks.push(dock('y', deep, 1, [0, length]))
}

/** Splits rooms over wings of a ring or an angle. */
const lengthFor = (count: number, single: boolean, least: number) => cm(Math.max(least, (single ? count : Math.ceil(count / 2)) * ROOM))

const FORM: Record<Form, (plan: Plan, n: number) => void> = {
  straight: long,

  // Open towards the viewer: one wing across the back, one coming forward on the right.
  corner(plan, n) {
    if (n < 2) {
      long(plan, n)
      const main = plan.wings[0]!
      const [x1, y1] = [Math.max(...plan.wings.map(w => w.x[1])), main.y[1]]
      plan.plain('east', [x1, cm(x1 + 8.8)], [cm(y1 - SINGLE - 9), y1], 'y', 1)
      plan.docks = [dock('x', main.x[0], -1, main.y, -1), dock('y', y1 - SINGLE - 9, -1, [x1, x1 + 8.8]), dock('x', x1 + 8.8, 1, [y1 - SINGLE - 9, y1])]
      return
    }
    const back = Math.min(n - 1, Math.ceil(n * 0.58))
    const side = n - back
    const single = n <= 7 && plan.floors <= 4
    const t = single ? SINGLE : DOUBLE
    const a = lengthFor(back, single, 5.6)
    const b = lengthFor(side, single, 5.6)
    plan.rooms('main', 'x', [0, a], [0, t], back, single ? 'south' : undefined)
    plan.plain('corner', [a, cm(a + t)], [0, t], 'x')
    plan.rooms('east', 'y', [a, cm(a + t)], [-b, 0], side, single ? 'west' : undefined)
    plan.docks.push(dock('x', 0, -1, [0, t], -1), dock('y', -b, -1, [a, cm(a + t)], 1), dock('x', cm(a + t), 1, [0, t], 1), dock('y', t, 1, [a, cm(a + t)], 1))
  },

  // A court that opens towards the viewer.
  u(plan, n) {
    if (n < 10) {
      const single = n <= 5 && plan.floors <= 4
      const t = single ? SINGLE : DOUBLE
      const length = cm(Math.max(lengthFor(n, single, 8.8), steady(plan.floors) - 18))
      const tall = plan.floors > 4 ? 2 : 1
      plan.rooms('main', 'x', [0, length], [0, t], n, single ? 'south' : undefined)
      plan.plain('west', [-9.6, 0], [-10, t], 'y', tall)
      plan.plain('east', [length, cm(length + 9.6)], [-10, t], 'y', tall)
      plan.docks.push(dock('x', -9.6, -1, [-10, t], -1), dock('x', cm(length + 9.6), 1, [-10, t], -1), dock('y', -10, -1, [-9.6, 0], -1), dock('y', -10, -1, [length, cm(length + 9.6)], 1))
      return
    }
    const arm = Math.max(3, Math.round(n * 0.3))
    const back = n - 2 * arm
    const single = back <= 7
    const t = single ? SINGLE : DOUBLE
    const a = lengthFor(back, single, 16)
    const b = lengthFor(arm, false, 8.8)
    plan.rooms('main', 'x', [0, a], [0, t], back, single ? 'south' : undefined)
    plan.plain('corner-west', [-DOUBLE, 0], [0, t], 'y')
    plan.plain('corner', [a, cm(a + DOUBLE)], [0, t], 'y')
    plan.rooms('west', 'y', [-DOUBLE, 0], [-b, 0], arm)
    plan.rooms('east', 'y', [a, cm(a + DOUBLE)], [-b, 0], arm)
    plan.docks.push(dock('y', -b, -1, [-DOUBLE, 0], -1), dock('y', -b, -1, [a, cm(a + DOUBLE)], 1), dock('x', cm(a + DOUBLE), 1, [0, t], 1), dock('x', -DOUBLE, -1, [0, t], 1), dock('y', t, 1, [a, cm(a + DOUBLE)]), dock('y', t, 1, [-DOUBLE, 0]))
  },

  // Four wings around a garden. Rooms that are alone on their side look towards the viewer.
  courtyard(plan, n) {
    const share = [0, 1, 2, 3].map(i => Math.floor((n + 3 - i) / 4)) as [number, number, number, number]
    const [north, south, east, west] = share
    const single = n <= 20
    const t = single ? SINGLE : DOUBLE
    const least = plan.floors > 8 ? 17.6 : 13.2
    const a = Math.max(lengthFor(north, single, least), lengthFor(south, single, least))
    const b = Math.max(lengthFor(east, single, least), lengthFor(west, single, least))
    const [x0, x1, y0, y1] = [-t, cm(a + t), -t, cm(b + t)]
    // A wing that gets no room is a plain, low one. The garden stays closed and the rooms behind it stay visible.
    const wing = (id: string, ridge: 'x' | 'y', x: [number, number], y: [number, number], count: number, view: Side) => (count ? plan.rooms(id, ridge, x, y, count, single ? view : undefined) : plan.plain(id, x, y, ridge, 1))
    wing('main', 'x', [0, a], [b, y1], north, 'south')
    wing('south', 'x', [0, a], [y0, 0], south, 'south')
    wing('east', 'y', [a, x1], [0, b], east, 'west')
    wing('west', 'y', [x0, 0], [0, b], west, 'west')
    plan.plain('corner', [a, x1], [b, y1], 'x')
    plan.plain('corner-west', [x0, 0], [b, y1], 'x')
    plan.plain('corner-south', [a, x1], [y0, 0], 'x', south || east ? plan.floors : 1)
    plan.plain('corner-front', [x0, 0], [y0, 0], 'x', south || west ? plan.floors : 1)
    plan.docks.push(dock('x', x0, -1, [y0, 0], -1), dock('x', x1, 1, [y0, 0], -1), dock('x', x1, 1, [b, y1], 1), dock('x', x0, -1, [b, y1], 1), dock('y', y1, 1, [a, x1], 1), dock('y', y0, -1, [x0, 0], -1))
  },

  // Rooms around lifts and stairs. Few rooms: on two sides. Many: on all four.
  tower(plan, n) {
    if (n < 18) return long(plan, n)
    const deep = Math.floor((n - 10) / 4)
    const wide = n - 2 * deep
    const [south, north] = [Math.ceil(wide / 2), Math.floor(wide / 2)]
    const a = cm(south * ROOM)
    const b = cm(deep * ROOM)
    const t = SINGLE
    plan.rooms('main', 'x', [0, a], [0, t], south, 'south')
    plan.rooms('west', 'y', [0, t], [t, cm(t + b)], deep, 'west')
    plan.rooms('east', 'y', [cm(a - t), a], [t, cm(t + b)], deep, 'east')
    plan.rooms('north', 'x', [0, a], [cm(t + b), cm(t + b + t)], north, 'north')
    plan.plain('stairs', [t, cm(a - t)], [t, cm(t + b)], b > a - 2 * t ? 'y' : 'x', plan.floors, { windows: 'none' })
    plan.docks.push(dock('x', 0, -1, [0, t], -1), dock('x', a, 1, [0, t], -1), dock('x', a, 1, [cm(t + b), cm(t + b + t)], 1), dock('x', 0, -1, [cm(t + b), cm(t + b + t)], 1))
  },
}

/** The free space inside a court, or null if there is none worth using. */
function courtOf(plan: Plan): Area | null {
  const at = (id: string) => plan.wings.find(w => w.id === id)
  const [main, west, east, south] = [at('main'), at('west'), at('east'), at('south')]
  if (!main || !west || !east) return null
  return { x: [west.x[1], east.x[0]], y: [south ? south.y[1] : Math.min(west.y[0], east.y[0]), main.y[0]] }
}

const SIZE: Record<SharedPart, { least: number; each: number; most: number; ratio: number }> = {
  reception: { least: 130, each: 1.5, most: 560, ratio: 1.45 },
  restaurant: { least: 120, each: 1.6, most: 520, ratio: 1.3 },
  hall: { least: 190, each: 1.9, most: 820, ratio: 1.35 },
  pool: { least: 180, each: 1, most: 440, ratio: 1.25 },
}
function share(plan: Plan, part: SharedPart, rooms: number, court: Area | null) {
  const s = SIZE[part]
  const size = Math.min(s.most, s.least + s.each * rooms)
  const d = Math.sqrt(size / s.ratio)
  const w = d * s.ratio
  const low = part === 'pool' || part === 'restaurant'
  const floors = plan.floors === 1 ? 1 : low ? 1 : Math.min(2, plan.floors)
  const look = { label: LABEL[part], windows: part === 'reception' || part === 'pool' ? ('rows' as const) : ('tall' as const), ...(part === 'pool' ? { water: true } : {}) }
  if (part === 'pool' && court) {
    const [cw, cd] = [court.x[1] - court.x[0], court.y[1] - court.y[0]]
    const [pw, pd] = [Math.min(cw - 15, 26), Math.min(cd - 15, 18)]
    if (pw >= 10 && pd >= 8) {
      const [mx, my] = [(court.x[0] + court.x[1]) / 2, (court.y[0] + court.y[1]) / 2]
      const area: Area = { x: [cm(mx - pw / 2), cm(mx + pw / 2)], y: [cm(my - pd / 2), cm(my + pd / 2)] }
      if (plan.free(area)) return plan.plain(part, area.x, area.y, pw >= pd ? 'x' : 'y', 1, { ...look, rise: plan.pitched ? slope(Math.min(pw, pd), plan.floors, 0.46) : 0 })
    }
  }
  // Smaller and smaller until it fits, so that it is never left out.
  for (const k of [1, 0.85, 0.7, 0.55]) {
    const spot = plan.attach(w * k, d * k, plan.docks) ?? plan.attach(d * k, w * k, plan.docks)
    if (!spot) continue
    const { area, dock: used } = spot
    const [aw, ad] = [area.x[1] - area.x[0], area.y[1] - area.y[0]]
    const ridge = aw > ad ? 'x' : 'y'
    const outer: Side = used.axis === 'x' ? (used.dir < 0 ? 'west' : 'east') : used.dir < 0 ? 'south' : 'north'
    const dormers = part === 'reception' && plan.pitched && floors === 2 && ridge === 'y' && ad >= 15 ? { dormers: { side: 'west' as Side, count: Math.min(5, Math.floor(ad / 5)) } } : {}
    plan.plain(part, area.x, area.y, ridge, floors, { ...look, rise: plan.pitched ? slope(Math.min(aw, ad), plan.floors, part === 'reception' ? 0.58 : 0.5) : 0, ...dormers })
    // The next part may stand in front of this one, or beyond it.
    plan.docks = plan.docks.filter(x => x !== used)
    plan.docks.push(dock('y', area.y[0], -1, area.x, used.axis === 'x' ? (used.dir < 0 ? 1 : -1) : 0), used.axis === 'x' ? dock('x', used.dir < 0 ? area.x[0] : area.x[1], used.dir, area.y) : dock('x', area.x[0], -1, area.y), dock('y', area.y[1], 1, area.x), dock('x', area.x[1], 1, area.y))
    if (part === 'reception') entrance(plan, area, outer)
    return
  }
}

function entrance(plan: Plan, a: Area, outer: Side) {
  for (const side of new Set<Side>(['south', outer, 'west', 'east', 'north'])) {
    const across = side === 'south' || side === 'north'
    const [lo, hi] = across ? a.x : a.y
    const w = Math.min(8, (hi - lo) * 0.62)
    const mid = (lo + hi) / 2
    const along: [number, number] = [cm(mid - w / 2), cm(mid + w / 2)]
    const out: [number, number] = side === 'south' ? [cm(a.y[0] - 6), a.y[0]] : side === 'north' ? [a.y[1], cm(a.y[1] + 6)] : side === 'west' ? [cm(a.x[0] - 6), a.x[0]] : [a.x[1], cm(a.x[1] + 6)]
    const area: Area = across ? { x: along, y: out } : { x: out, y: along }
    if (!plan.free(area)) continue
    plan.wings.push({ id: 'entrance', kind: 'canopy', ...area })
    plan.docks = plan.docks.filter(d => !(d.axis === (across ? 'y' : 'x') && d.at === (side === 'south' ? a.y[0] : side === 'north' ? a.y[1] : side === 'west' ? a.x[0] : a.x[1])))
    return
  }
}

/** The middle of the building is 0, 0. */
function centred(wings: Wing[]): Wing[] {
  const mid = (k: 'x' | 'y') => cm((Math.min(...wings.map(w => w[k][0])) + Math.max(...wings.map(w => w[k][1]))) / 2)
  const [mx, my] = [mid('x'), mid('y')]
  const move = (s: [number, number], m: number): [number, number] => [cm(s[0] - m), cm(s[1] - m)]
  return wings.map(w => ({ ...w, x: move(w.x, mx), y: move(w.y, my) }))
}
