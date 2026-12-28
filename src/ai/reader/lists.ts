// The cleaning lists as they would be. Nothing in the hotel changes while the best way to share the rooms is looked for.
import { step, type Step } from '@/core/jobs'
import type { CleaningJob, Look } from '@/core/look'
import type { Id, Room, Staff } from '@/core/types'
import { wantedAt } from './about-rooms'

/** No more rooms than this change their list at once. The page shows every one of them, and all can be taken back together. */
export const MOST_ROOMS = 200

export class Lists {
  private readonly rooms: Map<Id, readonly Room[]>
  private readonly plans = new Map<Id, CleaningJob[]>()
  private readonly moved = new Map<Id, Id>()
  /** Rooms that are in time now, and when their guest wants to go in. */
  private readonly due: ReadonlyMap<Id, number>
  constructor(
    private readonly l: Look,
    readonly who: readonly Staff[],
  ) {
    this.rooms = new Map(who.map(s => [s.id, l.order(s.id)]))
    this.due = new Map(l.arriving().filter(b => !l.lateFor(b)).flatMap(b => (l.theirs(b) ? [[l.theirs(b)!.id, Math.max(l.time, wantedAt(l, b))] as const] : [])))
  }
  private plan(staff: Id): CleaningJob[] {
    const plan = this.plans.get(staff) ?? this.l.planFor(this.rooms.get(staff)!)
    this.plans.set(staff, plan)
    return plan
  }
  /** When somebody is done with everything. */
  end(staff: Id): number {
    return this.last(this.plan(staff))
  }
  private last(plan: readonly CleaningJob[]) {
    return plan.at(-1)?.to ?? Math.max(this.l.time, this.l.hotel.cleanFrom)
  }
  private planWith(staff: Id, room: Room) {
    return this.l.planFor([...this.rooms.get(staff)!, room])
  }
  /** Everybody, whoever is done first at the beginning. */
  byEnd(): Staff[] {
    return this.who.map(s => ({ s, end: this.end(s.id) })).sort((a, b) => a.end - b.end).map(x => x.s)
  }
  give(room: Room, to: Id) {
    const from = this.who.find(s => this.rooms.get(s.id)!.some(r => r.id === room.id))?.id
    if (from) this.rooms.set(from, this.rooms.get(from)!.filter(r => r.id !== room.id))
    // At the end of the new list, as it will be there.
    this.rooms.set(to, [...this.rooms.get(to)!, { ...room, cleanerId: to, cleanOrder: Math.max(0, ...this.rooms.get(to)!.map(r => r.cleanOrder)) + 1 }])
    this.moved.set(room.id, to)
    for (const id of [from, to]) if (id) this.plans.delete(id)
  }
  /** The longest list gives rooms to the shortest, as long as everybody is home earlier for it. */
  even() {
    for (let i = 0; i < MOST_ROOMS; i++) {
      const all = this.byEnd()
      const [early, late] = [all[0]!.id, all.at(-1)!.id]
      const end = this.end(late)
      const better = [...this.plan(late)].reverse().find(({ room }) => room.clean === 'dirty' && this.last(this.planWith(early, room)) < end && this.last(this.l.planFor(this.rooms.get(late)!.filter(r => r.id !== room.id))) < end)
      if (!better) return
      this.give(better.room, early)
    }
  }
  /** What nobody will get to today. */
  over(): CleaningJob[] {
    return this.who.flatMap(s => this.plan(s.id).filter(j => j.over && j.room.clean === 'dirty')).sort((a, b) => a.from - b.from)
  }
  /** Rooms that somebody does not get to today go to a colleague who does, unless a guest who comes would have to wait because of it. */
  relieve() {
    const { l } = this
    const day = l.hotel.cleanUntil - Math.max(l.time, l.hotel.cleanFrom)
    const inTime = (plan: readonly CleaningJob[]) => this.last(plan) <= l.hotel.cleanUntil && plan.every(j => j.to <= (this.due.get(j.room.id) ?? Infinity))
    const work = new Map(this.who.map(s => [s.id, this.rooms.get(s.id)!.reduce((n, r) => n + l.takes(r), 0)]))
    for (const { room } of this.over()) {
      const takes = l.takes(room)
      // When enough is taken off a list, the rest of it fits into the day.
      if (!this.plan(room.cleanerId!).find(j => j.room.id === room.id)!.over) continue
      const s = this.byEnd().find(s => s.id !== room.cleanerId && work.get(s.id)! + takes <= day && inTime(this.planWith(s.id, room)))
      if (!s) continue
      this.give(room, s.id)
      work.set(s.id, work.get(s.id)! + takes)
    }
  }
  get steps(): Step[] {
    return [...this.moved].filter(([room, staff]) => this.l.room(room)!.cleanerId !== staff).map(([room, staff]) => step('cleaner', { room, staff }))
  }
}
