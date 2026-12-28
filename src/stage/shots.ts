// The named pictures. Each one is worked out for the building and for the shape of the space it has on the screen.
import { axesOf, frame, padOf, type Pad } from './camera'
import { levelY, PLINTH, SLAB, type Board, type Plan, type Slot } from './plan'
import { clamp, mix } from './spring'
import type { Pose, Rect, Shot } from './types'

export interface Known {
  plan: Plan
  rooms: { id: string; slot: Slot }[]
  board: Board
}

/** Height of a floor above its place in the closed building, when the floors are lifted apart. The roof is one more floor. */
export const liftOf = (plan: Plan, level: number, lift: number) => {
  const k = Math.max(0, level - 1)
  if (k === 0 || lift <= 0) return 0
  // The top starts, the others follow.
  const n = Math.max(1, plan.floors)
  const late = 0.32 * (1 - k / n)
  const t = clamp((lift * 1.32 - late) / 1)
  return k * plan.gap * (t * t * (3 - 2 * t))
}

/** Corner points of the building, lifted or not. */
export function outline(plan: Plan, lift: number, only?: 'rooms'): number[] {
  const out: number[] = []
  const wings = new Map<string, { box: number[]; top: number }>()
  for (const b of plan.boxes) {
    if (only && b.shared) continue
    const dy = liftOf(plan, b.level, lift)
    const w = wings.get(b.wing)
    if (!w) wings.set(b.wing, { box: [...b.box], top: b.box[4]! + dy })
    else {
      for (const i of [0, 2]) w.box[i] = Math.min(w.box[i]!, b.box[i]!)
      for (const i of [3, 5]) w.box[i] = Math.max(w.box[i]!, b.box[i]!)
      w.top = Math.max(w.top, b.box[4]! + dy)
    }
  }
  for (const { box, top } of wings.values()) for (let c = 0; c < 8; c++) out.push(box[c & 1 ? 3 : 0]!, c & 2 ? top : 0, box[c & 4 ? 5 : 2]!)
  for (const r of plan.roofs) {
    if (r.dormer || (only && r.shared)) continue
    const [x0, z0, x1, z1, y, rise] = r.box as [number, number, number, number, number, number]
    const dy = liftOf(plan, plan.floors + 1, lift) * (r.level > plan.floors ? 1 : 0) + (r.level > plan.floors ? 0 : liftOf(plan, r.level, lift))
    for (const x of [x0, x1]) for (const z of [z0, z1]) out.push(x, y + dy, z)
    if (r.ridge === 'x') out.push(x0, y + dy + rise, (z0 + z1) / 2, x1, y + dy + rise, (z0 + z1) / 2)
    else out.push((x0 + x1) / 2, y + dy + rise, z0, (x0 + x1) / 2, y + dy + rise, z1)
  }
  return out
}
function boxPoints(out: number[], s: Slot, y: number, high: number) {
  const [c, n] = [Math.abs(Math.cos(s.turn)), Math.abs(Math.sin(s.turn))]
  const [hx, hz] = [(s.wide * c + s.deep * n) / 2, (s.wide * n + s.deep * c) / 2]
  for (let k = 0; k < 8; k++) out.push(s.x + (k & 1 ? hx : -hx), y + (k & 2 ? high : 0), s.z + (k & 4 ? hz : -hz))
}

/** A room and the ones right beside it. */
export function besides(rooms: Known['rooms'], id: string): Known['rooms'] {
  const one = rooms.find(r => r.id === id)?.slot
  return one ? rooms.filter(({ slot: s }) => s.level === one.level && Math.hypot(s.x - one.x, s.z - one.z) < Math.max(one.wide, one.deep) * 0.98) : []
}

type Camera = Pick<Pose, 'target' | 'azimuth' | 'elevation' | 'distance' | 'fov'>
/** Of a few directions the one that shows the subject largest. A direction that is less liked has to be clearly better. */
function best(points: number[], choices: [azimuth: number, elevation: number, liking: number][], fov: number, aspect: number, pad: Pad): Camera {
  let out: Camera | null = null
  let score = -1
  for (const [azimuth, elevation, liking] of choices) {
    const f = frame(points, azimuth, elevation, fov, aspect, pad)
    const s = liking / f.distance
    if (s > score) {
      score = s
      out = { target: f.target, azimuth, elevation, distance: f.distance, fov }
    }
  }
  return out!
}

/**
 * How much of what is seen of the room wings from this direction is a side with windows. A tower has as much of both, and
 * from its blank end it is a column of plain colour: there the windows have to fill two thirds of the picture.
 */
function windowShare(plan: Plan, azimuth: number) {
  let [windows, all] = [0, 0]
  for (const w of plan.building.wings) {
    if (w.kind !== 'rooms') continue
    const south = (w.x[1] - w.x[0]) * Math.abs(Math.cos(azimuth))
    const west = (w.y[1] - w.y[0]) * Math.abs(Math.sin(azimuth))
    all += w.floors * (south + west)
    if (w.ridge === 'x' ? w.sides.south : w.sides.west) windows += w.floors * (w.ridge === 'x' ? south : west)
  }
  return all ? windows / all : 1
}
/** 1 where the room wings are much higher than wide. */
const columnOf = (plan: Plan) => clamp((Math.max(0, ...plan.building.wings.map(w => (w.kind === 'rooms' ? levelY(plan, w.floors + 1) / Math.max(w.x[1] - w.x[0], w.y[1] - w.y[0]) : 0))) - 0.9) / 0.5)

/** Which of the rooms whose windows look towards the camera can be seen from there, and not only the building in front of them. A share, 0 to 1. */
export function windowsSeen(plan: Plan, rooms: Known['rooms'], c: Camera): number {
  const { back } = axesOf(c.azimuth, c.elevation)
  const eye = c.target.map((v, k) => v + back[k]! * c.distance)
  // Every part of the building as one block. Under a pitched roof half of its height counts, glass does not.
  const blocks = new Map<string, number[]>()
  for (const { wing, box } of plan.boxes) {
    const b = blocks.get(wing) ?? [Infinity, 0, Infinity, -Infinity, 0, -Infinity]
    blocks.set(wing, [Math.min(b[0]!, box[0]!), 0, Math.min(b[2]!, box[2]!), Math.max(b[3]!, box[3]!), Math.max(b[4]!, box[4]!), Math.max(b[5]!, box[5]!)])
  }
  for (const { wing, box, glass, dormer } of plan.roofs) if (!glass && !dormer) blocks.get(wing)![4]! += box[5]! / 2
  let [seen, all] = [0, 0]
  for (const { slot: s } of rooms) {
    const [x, y, z] = [s.x + Math.sin(s.turn) * (s.deep / 2 + 0.5), levelY(plan, s.level) + plan.step * 0.6, s.z + Math.cos(s.turn) * (s.deep / 2 + 0.5)]
    const way = [eye[0]! - x, eye[1]! - y, eye[2]! - z]
    if ((way[0]! * Math.sin(s.turn) + way[2]! * Math.cos(s.turn)) / Math.hypot(...way) < 0.15) continue
    all++
    const hidden = [...blocks.values()].some(b => {
      // Its own part of the building stands behind it.
      if (s.x > b[0]! && s.x < b[3]! && s.z > b[2]! && s.z < b[5]!) return false
      let [from, to] = [0, 1]
      for (const k of [0, 1, 2]) {
        const [a, e] = [(b[k]! - [x, y, z][k]!) / way[k]!, (b[k + 3]! - [x, y, z][k]!) / way[k]!]
        from = Math.max(from, Math.min(a, e))
        to = Math.min(to, Math.max(a, e))
      }
      return from < to
    })
    if (!hidden) seen++
  }
  return all ? seen / all : 1
}

/** Where a picture has height to spare, the camera climbs until the subject would get smaller: seen from higher up, less of it is hidden. */
function climb(points: number[], azimuth: number, from: number, to: number, fov: number, aspect: number, pad: Pad): number {
  const most = frame(points, azimuth, from, fov, aspect, pad).distance * 1.005
  const fits = (e: number) => frame(points, azimuth, e, fov, aspect, pad).distance <= most
  if (fits(to)) return to
  let [a, b] = [from, to]
  for (let i = 0; i < 7; i++) {
    const m = (a + b) / 2
    if (fits(m)) a = m
    else b = m
  }
  return a
}

/** The row of windows of which most can be seen, and the camera in front of it. */
function faceOf(plan: Plan, rooms: Known['rooms'], aspect: number, pad: Pad): Camera {
  const rows = new Map<string, Known['rooms']>()
  for (const r of rooms) {
    const { x, z, turn } = r.slot
    const key = `${turn.toFixed(1)} ${Math.round(x * Math.sin(turn) + z * Math.cos(turn))}`
    rows.set(key, [...(rows.get(key) ?? []), r])
  }
  let out: Camera | null = null
  let most = -1
  for (const row of rows.values()) {
    const { turn } = row[0]!.slot
    const points: number[] = []
    for (const { slot } of row) boxPoints(points, slot, levelY(plan, slot.level) + SLAB, plan.step - SLAB)
    // Turned a little, so that it has depth, and to the side where south stays in front.
    const [azimuth, elevation, fov] = [turn + (turn > 0 ? 0.3 : -0.3), 0.36, 16]
    const f = frame(points, azimuth, elevation, fov, aspect, pad)
    const camera = { target: f.target, azimuth, elevation, distance: f.distance, fov }
    const seen = row.length * windowsSeen(plan, row, camera) * (Math.cos(turn) > 0.5 ? 1.4 : Math.cos(turn) > -0.5 ? 1.2 : 1)
    if (seen > most) [most, out] = [seen, camera]
  }
  return out!
}

const NORTH = 0
const WEST = -Math.PI / 2
/** How steeply the camera looks down on the board, and its angle of view. */
const [DOWN, NARROW] = [1.12, 13]

export function poseFor(shot: Shot, known: Known, rect: Rect): Pose {
  const { plan, rooms, board } = known
  const aspect = clamp(rect.width / Math.max(1, rect.height), 0.2, 6)
  const small = Math.min(rect.width, rect.height)
  const calm = { lift: 0, open: 0, floor: null, board: 0 }
  // How much taller than wide the picture is: 0 landscape, 1 phone.
  const tall = clamp((1.15 - aspect) / 0.55)
  const [w, d] = [plan.ground[2] - plan.ground[0], plan.ground[3] - plan.ground[1]]
  const tower = clamp((plan.high / Math.max(w, d) - 0.6) / 0.9)
  const column = columnOf(plan)
  /** Directions that show a tower from its blank end are only taken when there is nothing better. */
  const clear = (list: [azimuth: number, elevation: number, liking: number][]) => list.map(([a, e, k]): [number, number, number] => [a, e, k * mix(1, clamp((windowShare(plan, a) - 0.3) / 0.36, 0.1, 1), column)])
  const side = small < 260 ? 0.02 : 0.045

  if (shot.kind === 'floor' || shot.kind === 'room') {
    const chosen = shot.kind === 'room' ? rooms.find(r => r.id === shot.id) : undefined
    if (shot.kind === 'floor' || chosen) {
      const level = chosen ? chosen.slot.level : clamp(Math.round((shot as { floor: number }).floor) || 1, 1, plan.floors)
      const here = rooms.filter(r => r.slot.level === level)
      const y = levelY(plan, level) + SLAB
      const high = plan.step - SLAB
      if (chosen) {
        const s = chosen.slot
        // Seen from its window side, turned a little, so that its depth can be seen as well. It stands in the middle and has room around it: to be lifted, and for its white neighbours.
        const points: number[] = []
        boxPoints(points, s, y, high * 0.9)
        // The camera prefers to come from the south, so that north is never lost.
        const lean = s.turn === 0 ? -0.5 : s.turn === Math.PI ? 0.5 : s.turn > 0 ? -0.42 : 0.42
        const azimuth = s.turn + lean
        const f = frame(points, azimuth, 0.62, 24, aspect, { ...padOf(mix(0.25, 0.17, tall), mix(0.16, 0.25, tall)), top: mix(0.2, 0.27, tall) })
        return { target: f.target, azimuth, elevation: 0.62, distance: f.distance, fov: 24, lift: 0, open: 1, floor: level, board: 0 }
      }
      const points: number[] = []
      for (const r of here) boxPoints(points, r.slot, y, high * 0.86)
      if (!points.length) points.push(...outline(plan, 0))
      // From above. Steeper when the rows run away from the viewer, so that no room hides the next one.
      const pad = padOf(side + 0.012, side + 0.02)
      const c = best(
        points,
        [
          [NORTH - 0.07, climb(points, NORTH - 0.07, 1.02, 1.24, 12, aspect, pad), 1.1],
          [WEST, 1.27, 1],
        ],
        12,
        aspect,
        pad,
      )
      return { ...c, lift: 0, open: 1, floor: level, board: 0 }
    }
  }
  if (shot.kind === 'board') {
    const [x0, z0, x1, z1] = board.area
    // A hotel with one or two rooms does not fill the whole page with a number.
    const [beside, behind] = [Math.max(0, board.wide * 3.6 - (x1 - x0)) / 2, Math.max(0, board.deep * 2.4 - (z1 - z0)) / 2]
    const points: number[] = []
    for (const x of [x0 - beside, x1 + beside]) for (const z of [z0 - behind, z1 + behind]) for (const y of [0, board.high + 0.3]) points.push(x, y, z)
    const f = frame(points, 0, DOWN, NARROW, aspect, padOf(side * 0.7, side * 0.9))
    return { target: f.target, azimuth: 0, elevation: DOWN, distance: f.distance, fov: NARROW, lift: 0, open: 1, floor: null, board: 1 }
  }
  if (shot.kind === 'floors') {
    // On a tall picture the building is seen along its length, and only from higher up is a room not hidden by the part in front of it.
    const up = 0.36 * tall * (1 - tower)
    const c = best(
      outline(plan, 1),
      clear([
        [-0.34, mix(0.42, 0.24, tower) + up, 1.12],
        [-0.72, mix(0.46, 0.26, tower) + up, 1],
        [-1.06, mix(0.5, 0.28, tower) + up, 0.98],
      ]),
      22,
      aspect,
      padOf(side + 0.01, side + 0.02),
    )
    return { ...c, lift: 1, open: 0, floor: null, board: 0 }
  }
  if (shot.kind === 'front' && rooms.length) return { ...faceOf(plan, rooms, aspect, padOf(side, side + 0.05)), ...calm }
  if (shot.kind === 'arrival') {
    // Low above the ground, where one arrives, with the lit rooms in view: at least a third of the windows on this side.
    const points = outline(plan, 0)
    // On a wide page there is room for a few trees on both sides.
    const beside = side + mix(0.055, 0, tall)
    const pad = { left: beside, right: beside, top: mix(0.12, 0.07, tower), bottom: 0.12 }
    const low = (e: number) => e + 0.015 * tall
    const choices = clear([
      [-0.72, low(0.1), 1.12],
      [-0.9, low(0.09), 1],
      [-0.52, low(0.1), 1],
      [-1.14, low(0.08), 0.72],
      [-0.34, low(0.1), 0.9],
    ])
    const seen = choices.map(([azimuth, elevation, liking]): [number, number, number] => {
      const f = frame(points, azimuth, elevation, 21, aspect, pad)
      return [azimuth, elevation, liking * mix(0.25, 1, clamp(windowsSeen(plan, rooms, { target: f.target, azimuth, elevation, distance: f.distance, fov: 21 }) / 0.34))]
    })
    return { ...best(points, seen, 21, aspect, pad), ...calm }
  }
  // building and mini, and the front of a hotel without rooms
  const mini = shot.kind === 'mini'
  const c = best(
    outline(plan, 0),
    clear([
      [-0.34, mix(0.5, 0.3, tower) + 0.04 * tall, 1.12],
      [-0.62, mix(0.52, 0.3, tower) + 0.05 * tall, 1.0],
      [-0.92, mix(0.55, 0.32, tower) + 0.05 * tall, 0.98],
      [-1.14, mix(0.58, 0.34, tower) + 0.05 * tall, 0.97],
    ]),
    mini ? 18 : 22,
    aspect,
    mini ? padOf(0.05, 0.07) : padOf(side + 0.005, side + 0.03),
  )
  return { ...c, ...calm }
}
export { PLINTH }
