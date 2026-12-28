// One table in memory. A fork shares everything with its parent and only keeps what is different, so trying something out costs almost nothing, however large the hotel is.
import type { Id } from './types'

type Row = { id: Id }
export type Keys<R> = Record<string, (row: R) => Id | null>
type Order<R> = (a: R, b: R) => number

/** With more changes than this on top, the next fork puts everything together anew. */
const MOST = 256
const NONE: readonly never[] = []

/** Where this row belongs in a list that is in order. */
function placeOf<R>(list: readonly R[], row: R, order: Order<R>, from = 0): number {
  let [a, b] = [from, list.length]
  while (a < b) {
    const middle = (a + b) >> 1
    if (order(list[middle]!, row) < 0) a = middle + 1
    else b = middle
  }
  return a
}

/** The rows that many shelves stand on. They never change, so what was sorted or grouped once is known to all of these shelves. */
class Ground<R extends Row> {
  private groups = new Map<string, Map<Id, readonly R[]>>()
  private list: readonly R[] | null = null

  constructor(
    readonly rows: ReadonlyMap<Id, R>,
    readonly keys: Keys<R>,
    readonly order: Order<R>,
  ) {}

  all(): readonly R[] {
    return (this.list ??= [...this.rows.values()].sort(this.order))
  }
  by(name: string, key: Id): readonly R[] {
    let g = this.groups.get(name)
    if (!g) this.groups.set(name, (g = this.group(name)))
    return g.get(key) ?? NONE
  }
  private group(name: string) {
    const keyOf = this.keys[name]
    if (!keyOf) throw new Error(`No grouping called ${name}`)
    const made = new Map<Id, R[]>()
    for (const r of this.all()) {
      const k = keyOf(r)
      if (k === null) continue
      const l = made.get(k)
      if (l) l.push(r)
      else made.set(k, [r])
    }
    return made
  }
}

export class Shelf<R extends Row> {
  /** The rows that are new or different. null: it is gone. */
  private over = new Map<Id, R | null>()
  /** Every group that one of them is in, or was in. */
  private touched = new Map<string, Map<Id, readonly R[]>>()
  private list: readonly R[] | null = null
  private mine = true

  private constructor(private ground: Ground<R>) {}

  static of<R extends Row>(rows: Iterable<R>, keys: Keys<R>, order: Order<R>) {
    return new Shelf<R>(new Ground(new Map([...rows].map(r => [r.id, r])), keys, order))
  }

  get(id: Id | null | undefined): R | undefined {
    if (id == null) return undefined
    const own = this.over.size ? this.over.get(id) : undefined
    return own === undefined ? this.ground.rows.get(id) : (own ?? undefined)
  }

  all(): readonly R[] {
    return this.over.size ? (this.list ??= this.together()) : this.ground.all()
  }
  private together(): R[] {
    const { order } = this.ground
    const rest = this.ground.all().filter(r => !this.over.has(r.id))
    const all: R[] = []
    let from = 0
    for (const r of [...this.over.values()].filter(r => r !== null).sort(order)) {
      for (const at = placeOf(rest, r, order, from); from < at; from++) all.push(rest[from]!)
      all.push(r)
    }
    for (; from < rest.length; from++) all.push(rest[from]!)
    return all
  }

  /** Rows that share a key, for example every stay in one room, in order. */
  by(name: string, key: Id | null | undefined): readonly R[] {
    if (key == null) return NONE
    return (this.over.size ? this.touched.get(name)?.get(key) : undefined) ?? this.ground.by(name, key)
  }

  fork(): Shelf<R> {
    if (this.over.size > MOST) {
      // The rows stay the same. Only what they stand on is new.
      this.ground = new Ground(new Map(this.all().map(r => [r.id, r])), this.ground.keys, this.ground.order)
      this.over = new Map()
      this.touched = new Map()
      this.list = null
    }
    this.mine = false // from now on both sides copy before they change anything
    const s = new Shelf<R>(this.ground)
    s.over = this.over
    s.touched = this.touched
    s.list = this.list
    s.mine = false
    return s
  }

  /** Only on a fork nobody else holds. */
  put(id: Id, row: R | null) {
    if (!this.mine) {
      this.over = new Map(this.over)
      this.touched = new Map([...this.touched].map(([n, g]) => [n, new Map(g)]))
      this.mine = true
    }
    const { keys, order } = this.ground
    const old = this.get(id)
    this.over.set(id, row)
    this.list = null
    for (const [name, keyOf] of Object.entries(keys)) {
      const was = old ? keyOf(old) : null
      const now = row ? keyOf(row) : null
      if (was !== null) this.touch(name, was, this.by(name, was).filter(r => r.id !== id))
      if (now !== null && row) {
        const list = this.by(name, now)
        const at = placeOf(list, row, order)
        this.touch(name, now, [...list.slice(0, at), row, ...list.slice(at)])
      }
    }
  }
  private touch(name: string, key: Id, rows: readonly R[]) {
    const g = this.touched.get(name)
    if (g) g.set(key, rows)
    else this.touched.set(name, new Map([[key, rows]]))
  }
}
