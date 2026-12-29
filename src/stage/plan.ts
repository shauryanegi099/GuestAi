// From a building to the pieces of its model. Plain numbers, no three.js. Metres, x east, y up, z south, 0 0 0 in the middle of the ground.
import { floorHeight, roomArea, roomy, sidesOf, type Building, type Place, type RoomWing, type SharedWing, type Side, type Wing } from '../core/building'
import { clamp } from './spring'

export const PLINTH = 0.45
export const SLAB = 0.42
/** Free air between the glass of a room and the floor above. */
const AIR = 0.43
const LIP = 0.26

/** What a box is made of. */
export const Make = { plaster: 0, plinth: 1, champagne: 2, water: 3 } as const
export type Make = (typeof Make)[keyof typeof Make]
export const Panes = { none: 0, rows: 1, tall: 2, end: 3 } as const

export interface BoxPart {
  key: string
  wing: string
  /** The floor it moves with. 0 stays on the ground. A roof belongs to the floor above it. */
  level: number
  shared: boolean
  roof: boolean
  make: Make
  /** x0 y0 z0 x1 y1 z1 */
  box: number[]
  round: number
  /** Kind of window, and how many along x and along z. */
  panes: [kind: number, x: number, z: number]
  /** For an opening at one end: 1 south, 2 north, 3 east, 4 west. */
  only: number
  /** Floors of rooms turn into the trays of the board. */
  tray: number
  /** Posts, plates, dormers and water dissolve when their part of the building has to go. Walls sink. */
  light: boolean
}
export interface RoofPart {
  key: string
  wing: string
  level: number
  shared: boolean
  glass: boolean
  dormer: boolean
  /** The small houses on it: on which slope they stand, how many, the middle of the first one and the way to the next along the ridge, half their width, and how far from the ridge their front stands, and where the eaves and the ridge of their roofs run into it. */
  dormers?: { side: -1 | 1; count: number; first: number; apart: number; half: number; face: number; eave: number; back: number }
  ridge: 'x' | 'z'
  /** x0 z0 x1 z1 at the eaves, then the height of the eaves and of the ridge above them. */
  box: number[]
  /** Of a glass roof: where along the ridge its first rafter is, and how far apart they are on its north or west side and on its south or east side. There is one above every wall between two rooms. */
  rafters: [first: number, north: number, south: number]
}
export interface Plan {
  building: Building
  floors: number
  /** From one floor to the next. */
  step: number
  boxes: BoxPart[]
  roofs: RoofPart[]
  /** Height of the closed building. */
  high: number
  /** Outline on the ground: x0 z0 x1 z1. */
  ground: [number, number, number, number]
  /** Extra air for every floor when they are lifted apart. */
  gap: number
}
export interface Slot {
  level: number
  /** Middle of the room's floor. */
  x: number
  y: number
  z: number
  wide: number
  high: number
  deep: number
  /** The way its window looks: 0 south, a quarter turn is east. */
  turn: number
}

const TURN: Record<Side, number> = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 }
const touching = (a: number, b: number) => Math.abs(a - b) < 0.06

interface Flat {
  w: Wing
  x0: number
  x1: number
  z0: number
  z1: number
  floors: number
  rise: number
  ridge: 'x' | 'z'
}

export const levelY = (plan: { step: number }, level: number) => (level < 1 ? 0 : PLINTH + (level - 1) * plan.step)
/** A pitched glass roof is a little flatter than one with tiles. */
const glassRise = (w: RoomWing) => (w.roof === 'flat' ? 0 : ((w.ridge === 'x' ? w.y[1] - w.y[0] : w.x[1] - w.x[0]) / 2) * 0.45)
const paneCount = (length: number, every: number) => Math.max(1, Math.round((length - 0.6) / every))

export function middleOf(b: Building): [number, number] {
  const mid = (k: 'x' | 'y') => (Math.min(...b.wings.map(w => w[k][0])) + Math.max(...b.wings.map(w => w[k][1]))) / 2
  return [mid('x'), mid('y')]
}

/**
 * Whether the second building is the first one with something changed: a floor more, a longer wing, another roof, a pool.
 * Then it grows out of the first one. Another hotel or another form is put up anew.
 */
export function sameHouse(a: Building, b: Building): boolean {
  const wings = (x: Building) => x.wings.filter((w): w is RoomWing => w.kind === 'rooms')
  const [old, now] = [wings(a), wings(b)]
  const long = (w: RoomWing) => (w.ridge === 'x' ? w.x[1] - w.x[0] : w.y[1] - w.y[0])
  return (
    old.length === now.length &&
    Math.abs(a.floors - b.floors) <= 3 &&
    old.every(w => {
      const o = now.find(v => v.id === w.id)
      if (!o || o.ridge !== w.ridge) return false
      const grows = long(o) / long(w)
      return sidesOf(w).every(s => !w.sides[s] === !o.sides[s]) && grows > 0.5 && grows < 2
    })
  )
}

/** What is wrong with a plan, or null. A single number that is none would spoil every picture after it. */
export function faultOf(plan: Plan): string | null {
  if (!plan.building.wings.length) return 'it has no parts.'
  if (!Number.isInteger(plan.floors) || plan.floors < 1) return `it has ${plan.floors} floors.`
  for (const p of [...plan.boxes, ...plan.roofs]) if (!p.box.every(Number.isFinite)) return `the place of ${p.wing} is not a number.`
  for (const { key, box } of plan.boxes) if (!(box[3]! > box[0]! && box[4]! > box[1]! && box[5]! > box[2]!)) return `${key} has no size.`
  return null
}

export function planOf(given: Building): Plan {
  const building = roomy(given)
  const [mx, my] = middleOf(building)
  const step = floorHeight(building.floors)
  const flats: Flat[] = building.wings.map(w => ({
    w,
    x0: w.x[0] - mx,
    x1: w.x[1] - mx,
    z0: my - w.y[1],
    z1: my - w.y[0],
    floors: w.kind === 'canopy' ? 0 : w.floors,
    rise: w.kind === 'canopy' ? 0 : w.kind === 'rooms' ? glassRise(w) : w.rise * step,
    ridge: w.kind === 'canopy' || w.ridge === 'x' ? 'x' : 'z',
  }))
  const boxes: BoxPart[] = []
  const roofs: RoofPart[] = []
  const plan: Plan = {
    building,
    floors: building.floors,
    step,
    boxes,
    roofs,
    high: 0,
    ground: [Math.min(...flats.map(f => f.x0)), Math.min(...flats.map(f => f.z0)), Math.max(...flats.map(f => f.x1)), Math.max(...flats.map(f => f.z1))],
    gap: Math.max(1.9, 8.6 * Math.pow(2 / Math.max(2, building.floors), 0.72)),
  }
  const add = (p: Partial<BoxPart> & Pick<BoxPart, 'key' | 'wing' | 'level' | 'box'>) => boxes.push({ shared: true, roof: false, make: Make.plaster, round: 0.09, panes: [0, 0, 0], only: 0, tray: 0, light: false, ...p })

  flats.forEach((f, i) => {
    const { w, x0, x1, z0, z1 } = f
    // Pieces that meet at the same height or in one line differ by a few millimetres, so that they never flicker.
    const hair = i * 0.004
    const lip = LIP + hair
    if (w.kind === 'canopy') return canopy(f, flats, add)
    const shared = w.kind === 'shared'
    const near = (level: number, kind?: Wing['kind']) => flats.filter(o => o !== f && o.floors >= level && (!kind || o.w.kind === kind))
    const side = (level: number, kind?: Wing['kind']) => {
      const l = near(level, kind)
      const alongX = (o: Flat) => Math.min(x1, o.x1) - Math.max(x0, o.x0) > 0.5
      const alongZ = (o: Flat) => Math.min(z1, o.z1) - Math.max(z0, o.z0) > 0.5
      return { x0: l.find(o => touching(o.x1, x0) && alongZ(o)), x1: l.find(o => touching(o.x0, x1) && alongZ(o)), z0: l.find(o => touching(o.z1, z0) && alongX(o)), z1: l.find(o => touching(o.z0, z1) && alongX(o)) }
    }
    const out = 1.5 + hair
    add({ key: `${w.id}/plinth`, wing: w.id, level: 0, shared, make: Make.plinth, box: [x0 - out, 0, z0 - out, x1 + out, PLINTH - hair, z1 + out], round: 0.14 })
    for (let k = 1; k <= f.floors; k++) {
      const y = levelY(plan, k) - hair
      add({ key: `${w.id}/${k}/slab`, wing: w.id, level: k, shared, box: [x0 - lip, y, z0 - lip, x1 + lip, y + SLAB, z1 + lip], tray: shared ? 0 : k })
      if (w.kind !== 'shared') continue
      // Walls stand back a little, but run into the next part where two of them touch.
      const n = side(k, 'shared')
      const inset = (o: Flat | undefined) => (o ? -0.4 : 0.28 + hair)
      const box = [x0 + inset(n.x0), y + SLAB, z0 + inset(n.z0), x1 - inset(n.x1), y + step + 0.02, z1 - inset(n.z1)]
      add({ key: `${w.id}/${k}/walls`, wing: w.id, level: k, box, round: 0.06, ...windows(w, k, box, plan.floors) })
    }
    const top = levelY(plan, f.floors + 1) - hair
    if (w.kind === 'shared' && w.water) add({ key: `${w.id}/water`, wing: w.id, level: f.floors, make: Make.water, light: true, box: [x0 + 1.9, top, z0 + 1.9, x1 - 1.9, top + 0.05, z1 - 1.9], round: 0.02 })
    // The roof. Where it meets a higher one with a crossing ridge, the two form a valley: the ridge runs on into the other slope, the eaves end where the other eaves are.
    const n = side(f.floors)
    const alongX = f.ridge === 'x'
    const glass = w.kind === 'rooms' || !!w.water
    // Above rooms a flat roof is a pane inside a white edge.
    const flat = w.kind === 'rooms' && f.rise < 0.05
    const over = flat ? -0.3 : 0.72
    const end = (o: Flat | undefined): [far: number, valley: number] => {
      if (!o) return [over, 0]
      if (o.floors !== f.floors) return [0, 0]
      // Glass never runs on over a solid roof. It ends in front of its eaves.
      if (glass && !(o.w.kind === 'rooms' || (o.w.kind === 'shared' && o.w.water))) return [-0.06, 0]
      const spans = alongX ? o.z0 < z0 + 0.1 && o.z1 > z1 - 0.1 : o.x0 < x0 + 0.1 && o.x1 > x1 - 0.1
      if (spans && o.ridge !== f.ridge && o.rise > 0.3 && f.rise > 0.3 && f.rise <= o.rise) {
        const valley = (f.rise / o.rise) * ((o.ridge === 'x' ? o.z1 - o.z0 : o.x1 - o.x0) / 2 + over)
        return [valley - over + 0.12, valley]
      }
      return [o.w.kind === 'shared' ? 0.3 : 0, 0]
    }
    const eave = (o: Flat | undefined) => (o ? 0.02 : over)
    const [from, to] = alongX ? [end(n.x0), end(n.x1)] : [end(n.z0), end(n.z1)]
    const box = alongX ? [x0 - from[0], z0 - eave(n.z0), x1 + to[0], z1 + eave(n.z1), top, f.rise, from[1], to[1]] : [x0 - eave(n.x0), z0 - from[0], x1 + eave(n.x1), z1 + to[0], top, f.rise, from[1], to[1]]
    const long = alongX ? x1 - x0 : z1 - z0
    const rooms = w.kind === 'rooms' ? (alongX ? [w.sides.north, w.sides.south] : [w.sides.west, w.sides.east]) : []
    // One rafter between two rooms. Above a pool only a few, so that the water is what one sees.
    const [north, south] = [rooms[0] || rooms[1], rooms[1] || rooms[0]].map(count => long / (count || clamp(Math.round(long / 6), 2, 4))) as [number, number]
    roofs.push({ key: `${w.id}/roof-${f.ridge}`, wing: w.id, level: f.floors + 1, shared, glass, dormer: false, ridge: f.ridge, box, rafters: [from[0], north, south] })
    if (flat) edges(f, near(f.floors), top, lip, add)
    plan.high = Math.max(plan.high, top + f.rise)
    if (w.kind === 'shared' && w.dormers && f.rise > 2.4) dormers(w, f, top, boxes, roofs, add)
  })
  return plan
}

function windows(w: SharedWing, level: number, box: number[], floors: number): Pick<BoxPart, 'panes' | 'only'> {
  const [lx, lz] = [box[3]! - box[0]!, box[5]! - box[2]!]
  if (w.glassEnd) return { panes: [Panes.end, 1, 1], only: { south: 1, north: 2, east: 3, west: 4 }[w.glassEnd] }
  if (w.windows === 'none') return { panes: [Panes.none, 0, 0], only: 0 }
  if (w.windows === 'tall') return { panes: [Panes.tall, paneCount(lx, 4), paneCount(lz, 4)], only: 0 }
  const every = floors > 6 ? 3.4 : 3.9
  return { panes: [Panes.rows, paneCount(lx, every), paneCount(lz, every)], only: 0 }
}

type Add = (p: Partial<BoxPart> & Pick<BoxPart, 'key' | 'wing' | 'level' | 'box'>) => void
/** The white upper edge of a part with a flat glass roof, as thick as its floors. Where another part of the same height joins, there is none. */
function edges(f: Flat, others: Flat[], top: number, lip: number, add: Add) {
  const wide = 0.95
  const same = others.filter(o => o.floors === f.floors)
  const { x0, x1, z0, z1 } = f
  const [north, south] = [same.filter(o => touching(o.z1, z0)), same.filter(o => touching(o.z0, z1))]
  const [west, east] = [same.filter(o => touching(o.x1, x0)), same.filter(o => touching(o.x0, x1))]
  /** Does another part stand at this end of a side? Then the edge ends at its wall. Otherwise it goes round the corner and meets the next one. */
  const at = (list: Flat[], v: number, along: 'x' | 'z') => list.some(o => (along === 'x' ? o.x0 < v + 0.3 && o.x1 > v - 0.3 : o.z0 < v + 0.3 && o.z1 > v - 0.3))
  /** What is left of a side when the parts that touch it are taken away. */
  const free = (from: number, to: number, taken: [number, number][]) => {
    const out: [number, number][] = []
    let at = from
    for (const [a, b] of taken.sort((p, q) => p[0] - q[0])) {
      if (a > at + 0.3) out.push([at, a])
      at = Math.max(at, b)
    }
    if (to > at + 0.3) out.push([at, to])
    return out
  }
  const put = (side: string, i: number, box: number[]) => add({ key: `${f.w.id}/edge-${side}${i}`, wing: f.w.id, level: f.floors + 1, shared: false, roof: true, light: true, box })
  for (const [side, z, dir, l] of [['north', z0, 1, north], ['south', z1, -1, south]] as const)
    free(x0 - (at(west, z, 'z') ? 0 : lip), x1 + (at(east, z, 'z') ? 0 : lip), l.map(o => [o.x0, o.x1])).forEach(([a, b], i) => put(side, i, [a, top, dir > 0 ? z - lip : z - wide, b, top + SLAB, dir > 0 ? z + wide : z + lip]))
  for (const [side, x, dir, l] of [['west', x0, 1, west], ['east', x1, -1, east]] as const)
    free(z0 + (at(north, x, 'x') ? 0 : wide), z1 - (at(south, x, 'x') ? 0 : wide), l.map(o => [o.z0, o.z1])).forEach(([a, b], i) => put(side, i, [dir > 0 ? x - lip : x - wide, top, a, dir > 0 ? x + wide : x + lip, top + SLAB, b]))
}
function canopy(f: Flat, flats: Flat[], add: Add) {
  const id = f.w.id
  const touch = flats.find(o => o !== f && (touching(o.x1, f.x0) || touching(o.x0, f.x1) || touching(o.z1, f.z0) || touching(o.z0, f.z1)) && Math.min(o.x1, f.x1) - Math.max(o.x0, f.x0) > -0.1 && Math.min(o.z1, f.z1) - Math.max(o.z0, f.z0) > -0.1)
  const box = [f.x0, 3.5, f.z0, f.x1, 3.86, f.z1]
  add({ key: `${id}/plate`, wing: id, level: 1, make: Make.champagne, light: true, box, round: 0.09 })
  const free = (x: number, z: number) => !touch || Math.max(touch.x0 - x, x - touch.x1, touch.z0 - z, z - touch.z1) > 1.7
  let i = 0
  for (const x of [f.x0 + 0.5, f.x1 - 0.5]) for (const z of [f.z0 + 0.5, f.z1 - 0.5]) if (free(x, z)) add({ key: `${id}/post${i++}`, wing: id, level: 1, light: true, box: [x - 0.17, 0, z - 0.17, x + 0.17, 3.52, z + 0.17], round: 0.05 })
}

function dormers(w: SharedWing, f: Flat, top: number, boxes: BoxPart[], roofs: RoofPart[], add: Add) {
  const { side, count } = w.dormers!
  const alongZ = f.ridge === 'z'
  if (alongZ !== (side === 'west' || side === 'east') || !count) return
  const [half, length] = alongZ ? [(f.x1 - f.x0) / 2, f.z1 - f.z0] : [(f.z1 - f.z0) / 2, f.x1 - f.x0]
  const [mid, start] = alongZ ? [(f.x0 + f.x1) / 2, f.z0] : [(f.z0 + f.z1) / 2, f.x0]
  const dir = side === 'west' || side === 'north' ? -1 : 1
  const scale = clamp(f.rise / 7.4, 0.55, 1.1)
  const wide = 2.3 * scale
  const wall = 2 * scale
  const small = 0.95 * scale
  const face = half * 0.76
  const slope = (c: number) => f.rise * (1 - c / half)
  const low = slope(face)
  const back = Math.max(0.2, half * (1 - (low + wall + small) / f.rise)) - 0.2
  for (let i = 0; i < count; i++) {
    const c = start + ((i + 0.5) / count) * length
    const [a, b] = dir < 0 ? [mid - face, mid - back] : [mid + back, mid + face]
    const at = (p: number, q: number, y0: number, y1: number) => (alongZ ? [a, y0, p, b, y1, q] : [p, y0, a, q, y1, b])
    add({ key: `${w.id}/dormer${i}`, wing: w.id, level: f.floors + 1, roof: true, light: true, box: at(c - wide / 2, c + wide / 2, top + low - 0.25, top + low + wall), round: 0.05, panes: [Panes.end, 1, 1], only: { south: 1, north: 2, east: 3, west: 4 }[side] })
    const o = 0.22
    const [p, q] = dir < 0 ? [a - 0.3, b] : [a, b + 0.3]
    roofs.push({ key: `${w.id}/dormer${i}/roof`, wing: w.id, level: f.floors + 1, shared: true, glass: false, dormer: true, ridge: alongZ ? 'x' : 'z', box: alongZ ? [p, c - wide / 2 - o, q, c + wide / 2 + o, top + low + wall, small, 0, 0] : [c - wide / 2 - o, p, c + wide / 2 + o, q, top + low + wall, small, 0, 0], rafters: [0, 1, 1] })
  }
  const main = roofs.find(r => r.wing === w.id && !r.dormer)
  if (main) main.dormers = { side: dir, count, first: start + (0.5 / count) * length, apart: length / count, half: wide / 2, face, eave: half * (1 - (low + wall) / f.rise), back }
}

/** Where a room stands in the closed building, or null if the building has no such place. */
export function slotOf(plan: Plan, place: Place): Slot | null {
  const w = plan.building.wings.find((x): x is RoomWing => x.kind === 'rooms' && x.id === place.wing)
  if (!w || !Number.isInteger(place.floor) || !Number.isInteger(place.slot)) return null
  if (place.floor < 1 || place.floor > w.floors || !sidesOf(w).includes(place.side) || place.slot < 0 || place.slot >= (w.sides[place.side] ?? 0)) return null
  const [mx, my] = middleOf(plan.building)
  const a = roomArea(w, place.side, place.slot)
  const [wide, deep] = w.ridge === 'x' ? [a.x[1] - a.x[0], a.y[1] - a.y[0]] : [a.y[1] - a.y[0], a.x[1] - a.x[0]]
  return {
    level: place.floor,
    x: (a.x[0] + a.x[1]) / 2 - mx,
    y: levelY(plan, place.floor) + SLAB,
    z: my - (a.y[0] + a.y[1]) / 2,
    wide,
    high: plan.step - SLAB - AIR,
    deep,
    turn: TURN[place.side],
  }
}

// ---- the board

export interface Board {
  /** Size of a room on the board. */
  wide: number
  deep: number
  high: number
  /** One tray for each floor: x0 z0 x1 z1. */
  trays: Map<number, [number, number, number, number]>
  spots: { x: number; z: number }[]
  /** Everything: x0 z0 x1 z1. */
  area: [number, number, number, number]
  /** How the rooms are laid: rooms in a row, stacks of floors beside each other, and floors in a stack. Two boards of the same form differ only in their measures. */
  form: string
}
/** From one room to the next, across. */
const ACROSS = 4.75
/** Free tray between two rows. The rooms are low and stand apart, so that none hides the front of the next one. */
const ROWS = 1
/** Height of a room on the board. */
const LOW = 1.6
/** What a tray has around its rooms, and behind them: there the rooms hide a part of it, so that all four sides look equally wide. */
const [RIM, BACK] = [0.75, 1.75]
/** From the building to the board that lies in front of it. */
const AHEAD = 3
/** The numbers on the rooms. Height of a digit and width of a letter in em, and what stays free around a number when rooms are very small on the screen, both sides together, in metres. */
export const PRINT = { digit: 0.72, letter: 0.645, free: 0.44 }
/** What a viewer does not see of the floor of an empty room, behind its front and beside its walls: a number has to fit there as well. */
const HIDDEN = { deep: 0.92, wide: 0.3 }
/** From this height of a digit on, in pixels, the rooms may be as large as possible. Below it, the numbers. */
const COMFORT = 11
/** Where the board of a building begins: in front of its rooms, so that those that still stand are never in the way of those that land. What else stands there is gone by then. */
export const frontOf = (plan: Plan) => {
  const rooms = plan.building.wings.filter(w => w.kind === 'rooms')
  return rooms.length ? middleOf(plan.building)[1] - Math.min(...rooms.map(w => w.y[0])) + AHEAD : plan.ground[3] + AHEAD
}
/**
 * Rooms in rows, highest floor at the back, as large as possible in this shape. When their numbers would become small, the numbers decide: rooms may then be deeper and a little narrower.
 * levels: the floor of every room, in the order they are shown. front: where the board begins. high: height of the space in pixels. letters: how long the longest number is.
 * A high building in a wide space is written like a newspaper: when one column of floors is full, the next one starts beside it.
 */
export function boardOf(levels: readonly number[], aspect: number, front = 0, high = Infinity, letters = 3): Board {
  const floors = [...new Set(levels)].sort((a, b) => b - a)
  const counts = floors.map(f => levels.reduce((n, l) => n + (l === f ? 1 : 0), 0))
  const most = Math.max(1, ...counts)
  const [between, aside] = floors.length > 12 ? [1, 2] : [1.9, 2.6]
  // Seen from above at an angle, depth looks shorter.
  const flat = 0.9
  /** Height of a digit in metres on rooms that follow each other at this distance, and the distance from which on the width decides. */
  const wide = ((ACROSS - 0.62 - HIDDEN.wide - PRINT.free) / (letters * PRINT.letter)) * PRINT.digit
  const lost = ROWS + HIDDEN.deep + PRINT.free
  const digit = (down: number) => Math.max(0.05, Math.min(wide, down - lost))
  let best = { columns: most, stacks: 1, each: Math.max(1, floors.length), down: 4.4, scale: 0 }
  for (let stacks = 1; stacks <= Math.min(5, Math.max(1, floors.length)); stacks++) {
    const each = Math.ceil(floors.length / stacks)
    // The last stack must not be nearly empty.
    if (stacks > 1 && floors.length - each * (stacks - 1) < each / 2) continue
    for (let columns = 1; columns <= most; columns++) {
      const width = stacks * (columns * ACROSS + 2 * RIM) + (stacks - 1) * aside
      let rows = 0
      for (let s = 0; s < stacks; s++) rows = Math.max(rows, counts.slice(s * each, (s + 1) * each).reduce((n, c) => n + Math.ceil(c / columns), 0))
      const rest = each * (RIM + BACK - ROWS) + (each - 1) * between
      const fills = clamp((width / aspect / flat - rest) / Math.max(1, rows), 3.1, 7.4)
      for (let down = fills; ; down = Math.min(down + 0.1, lost + wide)) {
        const size = Math.min(aspect / width, 1 / ((rows * down + rest) * flat))
        // Whole floors in one row and one stack are easier to read, so they are preferred when it is close.
        const scale = size * (columns === most ? 1.06 : 1) * (stacks === 1 ? 1.12 : 1) * Math.min(1, (size * high * digit(down) * flat) / COMFORT)
        if (scale > best.scale) best = { columns, stacks, each, down, scale }
        if (down >= lost + wide - 1e-6) break
      }
    }
  }
  const { columns, stacks, each, down } = best
  const trays: Board['trays'] = new Map()
  const block = columns * ACROSS + 2 * RIM
  const width = stacks * block + (stacks - 1) * aside
  const start = new Map<number, [number, number]>()
  let total = 0
  for (let s = 0; s < stacks; s++) {
    const x = -width / 2 + s * (block + aside)
    let z = 0
    floors.slice(s * each, (s + 1) * each).forEach((f, i) => {
      const count = counts[s * each + i]!
      const deep = Math.ceil(count / columns) * down + RIM + BACK - ROWS
      trays.set(f, [x, z, x + Math.min(columns, count) * ACROSS + 2 * RIM, z + deep])
      start.set(f, [x + RIM, z + BACK - ROWS / 2])
      total = Math.max(total, z + deep)
      z += deep + between
    })
  }
  for (const t of trays.values()) {
    t[1] += front
    t[3] += front
  }
  const seen = new Map<number, number>()
  const spots = levels.map(f => {
    const i = seen.get(f) ?? 0
    seen.set(f, i + 1)
    const [x, z] = start.get(f)!
    return { x: x + ((i % columns) + 0.5) * ACROSS, z: z + front + (Math.floor(i / columns) + 0.5) * down }
  })
  return { wide: ACROSS - 0.62, deep: down - ROWS, high: LOW, trays, spots, area: [-width / 2, front, width / 2, front + total], form: `${columns}/${stacks}/${each}` }
}
