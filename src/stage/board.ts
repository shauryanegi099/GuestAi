// The board as it lies there at this moment: trays, rooms and their sizes. While the space on the screen changes its shape, the rooms slide all together. When they have to be laid in other rows,
// everything sinks into the ground and comes up again in its new order, so that no room ever slides through another one.
import { Deal, TOP, type Rows, type Stand } from './deal'
import type { Board } from './plan'
import { clamp, ease, mix, Spring, Springs } from './spring'

const PACE = 5.2
/** How quickly everything sinks into the ground, and how quickly it comes back. */
const [SINK, RISE] = [17, 8.5]
/** How far a tray lies under the ground before it comes out. */
const UNDER = 0.36

export class LiveBoard {
  /** x0 z0 x1 z1 of the tray of every floor, once all its rooms are there. */
  readonly trays = new Map<number, Springs>()
  /** x and z of every room. */
  readonly spots = new Map<string, Springs>()
  /** Size of a room: wide, high, deep. */
  private readonly size = new Springs([1, 1, 1])
  /** 1: everything lies there. 0: it is under the ground. */
  readonly up = new Spring(1)
  /** What lies there, and what has to be laid as soon as nothing of it is in the way. */
  private rows: Rows | null = null
  private next: Rows | null = null
  private plan: Deal | null = null
  /** Floors whose rooms come out of their trays, because their place in the building cannot be seen. That is decided while none of them is on its way. */
  private readonly hidden = new Map<number, boolean>()
  /** Another board lies there than before. */
  changed = false
  /** Everything has just been laid anew under the ground, where nobody sees it. */
  swapped = false

  get board(): Board | null {
    return this.rows?.board ?? null
  }
  /** Everything goes under the ground, because it has to be laid in another way. */
  get sinks() {
    return !!this.next && this.up.to === 0
  }

  /** at: how far the rooms are on their way to the board. instant: nobody sees the board now, or nothing may move. */
  lay(rows: Rows, at: number, instant: boolean) {
    const same = (a: Rows | null) => !!a && a.board.form === rows.board.form && a.rooms.length === rows.rooms.length && a.rooms.every((r, i) => r.id === rows.rooms[i]!.id && r.slot.level === rows.rooms[i]!.slot.level)
    if (instant || !this.rows || at <= 0) this.put(rows, true)
    else if (at < 1) this.next = rows
    else if (same(this.rows)) {
      this.put(rows, false)
      this.up.to = 1
    } else {
      this.next = rows
      this.up.to = 0
    }
  }
  private put(rows: Rows, jump: boolean) {
    const set = <K>(map: Map<K, Springs>, key: K, to: readonly number[]) => {
      const live = map.get(key)
      if (live) live.to.set(to)
      else map.set(key, new Springs(to))
    }
    if (jump) for (const map of [this.trays, this.spots]) map.clear()
    this.rows = rows
    this.next = null
    this.plan = null
    this.changed = true
    const { board, rooms } = rows
    for (const [floor, tray] of board.trays) set(this.trays, floor, tray)
    board.spots.forEach((s, i) => set(this.spots, rooms[i]!.id, [s.x, s.z]))
    this.size.to.set([board.wide, board.high, board.deep])
    if (jump) this.size.jump()
  }

  /** The plan for the way to this board. It is made in small pieces while nothing else is going on, or at once when it is needed. */
  deal(ms = Infinity): Deal {
    this.plan ??= new Deal(this.rows!)
    this.plan.work(ms)
    return this.plan
  }
  /** Works on the plan for so many milliseconds. Returns whether there is more to do. */
  prepare(ms: number) {
    return !!this.rows && !this.next && this.rows.rooms.length > 0 && !this.deal(ms).ready
  }

  /** Where a room is between its place in the building and its place on the board. seen: how much of it can be seen in the building. Returns where it is, how far on its way (0 in the building, 1 on the board), and how much of it is seen. */
  place(id: string, place: Stand, at: number, seen = 1): [Stand, number, number] {
    const spot = this.spots.get(id)?.at
    if (at <= 0) return [place, 0, seen]
    // A room that has no place on the board yet, because another hotel has just been loaded, is not seen until it has one.
    if (!spot) return [place, 1, 0]
    const [wide, high, deep] = this.size.at as unknown as [number, number, number]
    const quarter = Math.round(place.turn / (Math.PI / 2))
    const across = quarter % 2 === 0
    // Under the ground, when the board is laid anew.
    const under = (high + 0.5) * (1 - ease(0.22, 1, this.up.at))
    const there: Stand = { x: spot[0]!, y: TOP - under, z: spot[1]!, wide: across ? wide : deep, high, deep: across ? deep : wide, turn: (quarter * Math.PI) / 2 }
    if (at >= 1) return [there, 1, 1]
    const deal = this.deal()
    const way = deal.ways.get(id)
    if (!way) return [place, 0, seen]
    const storey = deal.storeys.get(way.level)!
    if (at <= storey.first || at >= storey.last || !this.hidden.has(way.level)) this.hidden.set(way.level, seen < 0.5)
    const t = deal.share(way, at)
    if (t >= 1) return [there, 1, 1]
    const { stand, seen: part } = deal.stand(way, place, at, this.hidden.get(way.level)!)
    // A room that comes out of its tray is always seen, one that flies becomes so on its way.
    return [stand, t, (t > 0 && part < 1) || this.hidden.get(way.level) ? (t > 0.3 ? part : part * seen) : mix(seen, 1, ease(0.3, 0.7, t))]
  }

  /** The tray of a floor: x0 z0 x1 z1 and how far it lies under its place, or null as long as there is nothing of it. */
  tray(floor: number, at: number): [number, number, number, number, number] | null {
    const tray = this.trays.get(floor)?.at
    if (!tray || at <= 0) return null
    const storey = at < 1 ? this.deal().storeys.get(floor) : null
    const out = (storey ? ease(...storey.tray, at) : 1) * ease(0, 0.4, this.up.at)
    return out < 1e-3 ? null : [tray[0]!, tray[1]!, tray[2]!, tray[3]!, UNDER * (1 - clamp(out))]
  }

  /** at: how far the rooms are on their way to the board. Returns whether something on the board moves. */
  step(dt: number, at: number): boolean {
    let moving = this.size.step(dt, PACE, 1e-3)
    for (const map of [this.trays, this.spots]) for (const s of map.values()) if (s.step(dt, PACE, 1e-3)) moving = true
    if (this.next && at <= 0) this.put(this.next, true)
    // Rooms that have just arrived on a board that is not the right one any more.
    if (this.next && at >= 1) this.up.to = 0
    if (this.up.step(dt, this.up.to ? RISE : SINK, 2e-3)) moving = true
    if (this.next && at >= 1 && this.up.at < 0.02) {
      this.put(this.next, true)
      this.up.to = 1
      this.swapped = moving = true
    }
    return moving || (!!this.next && at >= 1)
  }

  jump() {
    if (this.next) this.put(this.next, true)
    this.size.jump()
    for (const map of [this.trays, this.spots]) for (const s of map.values()) s.jump()
    this.up.jump(1)
  }
}
