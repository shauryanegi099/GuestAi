// How the rooms get from the building to the board. The building is taken apart from below: the rooms of a floor get lower, slide out over their neighbours, spread to their columns, glide
// forward and stand. When a floor has left, the ones above it sink by one storey. The first row lands farthest in front, so nothing ever flies over a room that has landed.
// Everything is worked out from one number, how far the whole movement is. So it runs backwards the same way.
import type { Board, Slot } from './plan'
import { clamp, ease, glide, mix } from './spring'

/** Height of a tray, on which its rooms stand. */
export const TOP = 0.34
/** Shares of the whole movement: when the building is gone, when the first room leaves, and how much time stays at the end for those that had to wait. */
export const GONE = 0.115
const [FIRST, SPARE] = [0.05, 0.05]
/** Parts of a flight: up, aside to its column, ahead to its row. Rooms that stood behind each other are almost in their columns before they move ahead, so that they come to lie side by side without touching. The others move ahead at once. */
const UP = 0.27
const TURNS = { aside: [0.16, 0.65, 0.43], ahead: [0.18, 0.78, 0.18] } as const
export type Turn = keyof typeof TURNS
/** When a room that does not fly begins to come out of its tray, as a share of its time. */
const RISES = 0.45
/** Free height between a room that flies and the ones that stand below it. */
const AIR = 0.2
/** Rooms whose ways would cross fly above each other: this far from one lane to the next. */
const LANE = 1.75
/** Looks at each flight while it is planned; how far two rooms stay apart, side by side and one above the other, metres; and how many ways are tried for one building. */
const [LOOKS, BESIDE, ABOVE, EFFORT] = [48, 0.35, -0.12, 9000]
/** What a room can do to get out of the way of others, the least first: how many looks it waits, its lane, and whether it turns the other way. */
const CHOICES = [0, 1, 2].flatMap(lane => [0, 2, 4, 6, 8, 11, 14, 18].flatMap(wait => [false, true].map(other => ({ wait, lane, other })))).sort((a, b) => a.wait + a.lane * 9 + (a.other ? 3 : 0) - (b.wait + b.lane * 9 + (b.other ? 3 : 0)))

/** A room as a box: the middle of its floor, its size, and the way it looks. */
export interface Stand {
  x: number
  y: number
  z: number
  wide: number
  high: number
  deep: number
  turn: number
}
/** Does the window of this room look along z? Then its width lies along x. */
const lengthwise = (turn: number) => Math.round(turn / (Math.PI / 2)) % 2 === 0
/** Half of its size along x and along z. */
export const halves = (s: Stand): [number, number] => (lengthwise(s.turn) ? [s.wide / 2, s.deep / 2] : [s.deep / 2, s.wide / 2])

/** What one room does: when it leaves, on which lane, and which way it takes. */
export interface Way {
  level: number
  from: Stand
  to: Stand
  start: number
  turn: Turn
  lane: number
  /** Nothing else was free: it dissolves where it stands, and comes out of its tray. */
  dives: boolean
}
/** What a floor does for the rooms that leave: when the first of them leaves and the last one lands, when they get lower, when all of them are out, for how many lanes the floors above make room, and when its tray comes out of the ground. */
interface Storey {
  first: number
  last: number
  low: [number, number]
  out: number
  lanes: number
  tray: [number, number]
}
/** The rooms of the building and where they go. */
export interface Rows {
  board: Board
  rooms: readonly { id: string; slot: Slot }[]
  /** Metres from one floor to the next. */
  step: number
}

/** How far a room is on the parts of its way. t: 0 to 1. */
function parts(turn: Turn, t: number): [up: number, aside: number, ahead: number] {
  const [a, b, c] = TURNS[turn]
  return [ease(0, UP, t), glide((t - a) / (b - a)), glide((t - c) / (1 - c))]
}

/** Where a room is at every look of its flight. first: number of its first look. */
interface Track {
  first: number
  /** Looks that see it above a room that has landed. */
  over: number
  x: Float32Array
  z: Float32Array
  hx: Float32Array
  hz: Float32Array
  y: Float32Array
}

/** The plan for all rooms of a building. */
export class Deal {
  readonly ways = new Map<string, Way>()
  readonly storeys = new Map<number, Storey>()
  /** Share of the whole movement that one room needs. */
  readonly flight: number
  /** The front of the building. Behind it nothing comes down. */
  readonly edge: number
  private effort = 0

  /** The rows of the board, lowest floor first, and in each floor the one in front first. */
  private readonly lines: { level: number; z: number; ways: Way[] }[]
  /** Rows and rooms that are planned already. */
  private line = 0
  private gone = 0
  /** Flights that have been planned: those that may still be in the air, and the places where all of them have landed. */
  private known: Track[] = []
  /** The row that is being planned. */
  private doing: Generator<undefined, void> | null = null
  private readonly landed: Stand[] = []

  constructor(private readonly rows: Rows) {
    const { board, rooms } = rows
    const { wide, high, deep } = board
    const lines = new Map<string, { level: number; z: number; ways: Way[] }>()
    let edge = -Infinity
    rooms.forEach(({ id, slot: s }, i) => {
      const spot = board.spots[i]!
      const across = lengthwise(s.turn)
      const way: Way = {
        level: s.level,
        from: { x: s.x, y: s.y, z: s.z, wide: s.wide, high, deep: s.deep, turn: s.turn },
        to: { x: spot.x, y: TOP, z: spot.z, wide: across ? wide : deep, high, deep: across ? deep : wide, turn: s.turn },
        start: 0,
        turn: across ? 'ahead' : 'aside',
        lane: 0,
        dives: false,
      }
      edge = Math.max(edge, s.z + halves(way.from)[1])
      this.ways.set(id, way)
      const key = `${s.level}/${spot.z.toFixed(2)}`
      const line = lines.get(key)
      if (line) line.ways.push(way)
      else lines.set(key, { level: s.level, z: spot.z, ways: [way] })
    })
    this.edge = edge
    this.lines = [...lines.values()].sort((a, b) => a.level - b.level || b.z - a.z)
    // About a quarter of the rooms is in the air. In a small house a little more, or it would look hasty.
    this.flight = clamp(0.8 / Math.max(1, lines.size), 0.2, 0.42)
  }

  /** Goes on planning for about so many milliseconds. */
  work(ms = Infinity) {
    const start = performance.now()
    while (!this.ready && performance.now() - start < ms) {
      this.doing ??= this.plan(this.line)
      if (!this.doing.next().done) continue
      this.doing = null
      this.line++
    }
  }

  get ready() {
    return this.line === this.lines.length
  }

  /** Finds a way for every room of a row, one room at a time, so that it can stop after each of them and go on later. */
  private *plan(k: number): Generator<undefined, void> {
    const { lines, rows, landed, flight: F } = this
    const line = lines[k]!
    const high = rows.board.high
    const all = rows.rooms.length
    const span = 1 - FIRST - F - SPARE
    const grid = F / LOOKS
    const [begin, share] = [FIRST + (span * this.gone) / all, (span * line.ways.length) / all]
    this.gone += line.ways.length
    // A row leaves within a part of its time, so that it is seen as a row. Where there are only one or two, their rooms leave evenly.
    const wave = lines.length < 3 ? 1 : 0.5
    const each = k === lines.length - 1 ? share / Math.max(1, line.ways.length - 1) : (wave * share) / line.ways.length
    if (lines[k - 1]?.level !== line.level) this.storeys.set(line.level, { first: begin, last: 1, low: [Math.max(0, begin - 0.1), begin], out: 1, lanes: 0, tray: [Math.max(GONE, begin + 0.2 * F), begin + 0.65 * F] })
    const start = Math.round(begin / grid)
    const latest = Math.floor((1 - F) / grid)
    const drops = Float32Array.from({ length: Math.max(0, latest - start) + LOOKS + 24 }, (_, i) => this.drop(line.level, (start + i) * grid))
    const known = (this.known = this.known.filter(o => o.first + LOOKS > start))
    const memory = new Map<Way, Partial<Record<Turn, ReturnType<Deal['path']> & { over: number }>>>()
    const pathOf = (w: Way, turn: Turn) => {
      let paths = memory.get(w)
      if (!paths) memory.set(w, (paths = {}))
      return (paths[turn] ??= ((p): ReturnType<Deal['path']> & { over: number } => ({ ...p, over: above(p, landed) }))(this.path(w, turn)))
    }
    const track = (w: Way, first: number, turn: Turn, lane: number): Track => {
      const { up, down, ...rest } = pathOf(w, turn)
      const y = new Float32Array(LOOKS + 1)
      for (let i = 0; i <= LOOKS; i++) y[i] = mix(w.from.y + drops[first - start + i]! + (high + AIR + lane * LANE) * up[i]!, TOP, down[i]!)
      return { first, y, ...rest }
    }
    type Try = { cost: number; list: { way: Way; cost: number; track: Track; turn: Turn; lane: number }[] }
    /** most: whoever costs as much as that is not wanted anyway. */
    const costOf = (t: Track, more: Try['list'], most: number) => {
      this.effort++
      let cost = t.over
      for (let i = more.length - 1; i >= 0 && cost < most; i--) cost += touching(t, more[i]!.track, high)
      for (let i = known.length - 1; i >= 0 && cost < most; i--) cost += touching(t, known[i]!, high)
      return cost
    }
    /** free: a room that would touch another one waits a moment, turns the other way or flies on a higher lane, whatever is least. */
    const attempt = function* (this: Deal, ways: Way[], each: number, free: boolean): Generator<undefined, Try> {
      const out: Try = { cost: 0, list: [] }
      for (const [i, way] of ways.entries()) {
        let best: Try['list'][0] | null = null
        for (const { wait, lane, other } of free ? CHOICES : CHOICES.slice(0, 1)) {
          const first = Math.min(Math.round((begin + i * each) / grid) + wait, latest)
          const turn = other ? (way.turn === 'aside' ? 'ahead' : 'aside') : way.turn
          const t = track(way, first, turn, lane)
          const cost = costOf(t, out.list, best?.cost ?? Infinity)
          if (!best || cost < best.cost) best = { way, cost, track: t, turn, lane }
          if (cost === 0 || this.effort > EFFORT) break
        }
        out.cost += best!.cost
        // One that finds no way does not fly at all, and is in nobody's way.
        if (free && best!.cost > 0) best!.track.first = -1e6
        out.list.push(best!)
        yield
      }
      return out
    }.bind(this)
    // The rooms of a row leave from the left, from the right, those with the longest way aside first, or those in front first; all of them at once is safest, and least alive. The first way on which nothing touches is taken.
    const ways = [...line.ways].sort((a, b) => a.to.x - b.to.x)
    const front = (side: number) => [...ways].sort((a, b) => b.from.z - a.from.z || side * (a.to.x - b.to.x))
    const far = [...ways].sort((a, b) => Math.abs(b.to.x - b.from.x) - Math.abs(a.to.x - a.from.x))
    const orders: [Way[], number][] = [[ways, each], [[...ways].reverse(), each], [far, each], [front(1), each], [front(-1), each], [ways, 0]]
    const tries: { list: [Way[], number]; cost: number }[] = []
    let best: Try | null = null
    for (const o of orders) {
      const t = yield* attempt(...o, false)
      if (t.cost === 0) {
        best = t
        break
      }
      tries.push({ list: o, cost: t.cost })
    }
    if (!best)
      for (const { list } of tries.sort((a, b) => a.cost - b.cost).slice(0, 3)) {
        const t = yield* attempt(...list, true)
        if (!best || t.cost < best.cost) best = t
        if (best.cost === 0 || this.effort > EFFORT) break
      }
    const storey = this.storeys.get(line.level)!
    let [end, out] = [0, 0]
    for (const { way, cost, turn, lane, track } of best!.list) {
      way.dives = cost > 0
      way.turn = turn
      way.lane = lane
      landed.push(way.to)
      let clear = RISES
      if (way.dives) {
        // It comes out of its tray when nobody flies over that place any more.
        let free = start
        const [hx, hz] = halves(way.to)
        for (const o of known) for (let i = LOOKS; i > 0; i--) if (o.hx[i]! + hx > Math.abs(o.x[i]! - way.to.x) && o.hz[i]! + hz > Math.abs(o.z[i]! - way.to.z)) {
          free = Math.max(free, o.first + i - LOOKS * RISES)
          break
        }
        way.start = Math.min(free, latest) * grid
      } else {
        way.start = track.first * grid
        storey.lanes = Math.max(storey.lanes, lane)
        known.push(track)
        clear = track.z.findIndex((z, i) => z - track.hz[i]! > this.edge) / LOOKS
      }
      end = Math.max(end, way.start)
      out = Math.max(out, way.start + clear * F)
    }
    storey.out = out
    storey.last = end + F
  }

  /** The ground plan of a flight, how far it has risen, and how far it has come down. */
  private path(w: Way, turn: Turn) {
    const n = LOOKS + 1
    const out = { x: new Float32Array(n), z: new Float32Array(n), hx: new Float32Array(n), hz: new Float32Array(n), up: new Float32Array(n), down: new Float32Array(n) }
    const [[ax, az], [bx, bz]] = [halves(w.from), halves(w.to)]
    for (let i = 0; i < n; i++) {
      const [up, aside, ahead] = parts(turn, i / LOOKS)
      out.x[i] = mix(w.from.x, w.to.x, aside)
      out.z[i] = mix(w.from.z, w.to.z, ahead)
      out.hx[i] = mix(ax, bx, aside)
      out.hz[i] = mix(az, bz, ahead)
      out.up[i] = up
      out.down[i] = this.down(out.z[i]! - out.hz[i]!, w.to.z - bz)
    }
    return out
  }
  /** How far a room has come down, when its back is here and will be there in the end. */
  private down(back: number, last: number) {
    return ease(0, 1, (back - this.edge) / Math.max(0.5, last - this.edge))
  }

  /** How far a room is on its way, 0 to 1. */
  share(way: Way, at: number) {
    return clamp((at - way.start) / this.flight)
  }
  /** Where a room is. place: where it stands in the building now. hidden: nobody can see that place. seen: how much of the room is to be seen where it is. */
  stand(way: Way, place: Stand, at: number, hidden: boolean): { stand: Stand; seen: number } {
    const t = this.share(way, at)
    const { to } = way
    const s = this.storeys.get(way.level)!
    const from: Stand = { ...place, y: place.y + this.drop(way.level, at), high: mix(place.high, to.high, ease(s.low[0], s.low[1], at)) }
    if (t <= 0) return { stand: from, seen: 1 }
    if (t >= 1) return { stand: to, seen: 1 }
    if (hidden || way.dives) {
      // Out of its tray. If it was seen before, it first dissolves where it stood.
      if (t > RISES || hidden) return { stand: { ...to, y: to.y - (to.high + 0.5) * (1 - ease(RISES, 1, t)) }, seen: ease(RISES, RISES + 0.05, t) }
      return { stand: from, seen: 1 - ease(0, RISES - 0.03, t) }
    }
    const [up, aside, ahead] = parts(way.turn, t)
    const across = lengthwise(from.turn)
    // What lies along x changes on the way aside, what lies along z on the way ahead.
    const [wide, deep] = across ? [aside, ahead] : [ahead, aside]
    const out: Stand = { x: mix(from.x, to.x, aside), y: 0, z: mix(from.z, to.z, ahead), wide: mix(from.wide, to.wide, wide), high: from.high, deep: mix(from.deep, to.deep, deep), turn: Math.round(from.turn / (Math.PI / 2)) * (Math.PI / 2) }
    out.y = mix(from.y + (to.high + AIR + way.lane * LANE) * up, to.y, this.down(out.z - halves(out)[1], to.z - halves(to)[1]))
    return { stand: out, seen: 1 }
  }

  /** How much higher or lower a floor stands than in the building: it sinks when those below it have left, and rises a little when they need more lanes. */
  drop(level: number, at: number): number {
    const F = this.flight
    let d = 0
    for (const [j, s] of this.storeys) {
      if (j >= level) continue
      d -= this.rows.step * ease(s.out - 0.08 * F, s.out + 0.6 * F, at)
      if (s.lanes) d += s.lanes * LANE * ease(s.low[0], s.low[1] + 0.1 * F, at) * (1 - ease(s.out, s.out + 0.5 * F, at))
    }
    return d
  }
}

/** How many looks see one of these rooms inside the other while both are in the air, or above it when it has landed. high: height of a room. */
function touching(one: Track, other: Track, high: number) {
  // a leaves first, b so many looks later.
  const [a, b] = one.first <= other.first ? [one, other] : [other, one]
  const later = b.first - a.first
  const apart = high + ABOVE
  let looks = 0
  for (let p = later, q = 0; p < LOOKS; p++, q++) {
    const x = a.x[p]! - b.x[q]!
    const wide = a.hx[p]! + b.hx[q]! + BESIDE
    if (x >= wide || -x >= wide) continue
    const z = a.z[p]! - b.z[q]!
    const deep = a.hz[p]! + b.hz[q]! + BESIDE
    if (z >= deep || -z >= deep) continue
    const y = a.y[p]! - b.y[q]!
    if (y < apart && -y < apart) looks++
  }
  // The first one has landed, the other one is still in the air.
  const [ax, az, wide, deep] = [a.x[LOOKS]!, a.z[LOOKS]!, a.hx[LOOKS]! + BESIDE, a.hz[LOOKS]! + BESIDE]
  for (let q = Math.max(0, LOOKS - later); q < LOOKS; q++) if (Math.abs(ax - b.x[q]!) < wide + b.hx[q]! && Math.abs(az - b.z[q]!) < deep + b.hz[q]!) looks++
  return looks
}
/** How many looks see a flight above rooms that have landed. */
function above(a: { x: Float32Array; z: Float32Array; hx: Float32Array; hz: Float32Array }, landed: readonly Stand[]) {
  let looks = 0
  // On the first part of its way it is still behind the front of the building.
  for (let i = LOOKS >> 2; i <= LOOKS; i++)
    for (const s of landed) {
      const [x, z] = halves(s)
      if (a.hz[i]! + z + BESIDE > Math.abs(a.z[i]! - s.z) && a.hx[i]! + x + BESIDE > Math.abs(a.x[i]! - s.x)) {
        looks++
        break
      }
    }
  return looks
}
