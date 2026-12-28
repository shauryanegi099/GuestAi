// What the public page shows. Nothing in it is written by hand but three sentences that somebody could say: Guest AI reads them, and the jobs of the hotel run on the demo hotel, here on the server. The browser gets only what came out.
import 'server-only'
import { prepared, understand } from '@/ai/reader'
import { buttonFor } from '@/ai/button'
import type { Building } from '@/core/building'
import { demoHotel } from '@/core/demo'
import { longDay, partsOf, weekdayName } from '@/core/days'
import type { Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { HotelState } from '@/core/state'
import type { Actor, Id } from '@/core/types'
import type { StageRoom } from '@/stage/types'
import { pack } from './fill'

/** A plan and what becomes of it. */
export interface Plan {
  button: string
  /** What will be done, and the same sentences afterwards. */
  lines: { now: string; past: string }[]
  /** Somebody goes from one room to another. */
  move: { from: Id; to: Id } | null
  /** The rooms afterwards. */
  after: string
}
export interface Saying {
  sentence: string
  /** Guest AI answers with words, or with a plan. */
  say: string
  rows: { text: string; sub: string }[]
  plan: Plan | null
  /** The rooms it is about, the first one gives the light. */
  only: Id[]
  /** The rooms while the answer is read, if it is about another night. */
  shows: string | null
}
export interface Card {
  title: string
  why: string
  room: Id | null
  plan: Plan
}
export interface Night {
  /** "Tonight", "Friday 1 January" */
  name: string
  weekday: string
  date: number
  sold: number
  fill: string
}
export interface Story {
  hotel: string
  building: Building
  rooms: StageRoom[]
  fill: string
  arriving: number
  leaving: number
  /** Whom the first light is about. */
  lit: { room: Id; title: string } | null
  sayings: Saying[]
  nights: Night[]
  cards: Card[]
}

export const SENTENCES = ['109 ac broken for two nights', 'Ben Achter paid cash and is leaving', 'How full are we next week?']
const NIGHTS = 14
const CARDS = 3
const LENA: Actor = { id: 'lena', name: 'Lena Ortiz', role: 'manager' }

const fillOf = (l: Look, day?: number) => pack(l.rooms.map(r => (day === undefined ? l.stateOf(r) : l.stateOn(r, day))))
/** The rooms that were given to somebody, or taken from them, by these steps. */
function roomsIn(before: Look, after: Look, steps: readonly Step[]): Id[] {
  const found = new Set<Id>()
  for (const { args } of steps) {
    const a = args as { booking?: unknown; room?: unknown }
    if (typeof a.booking === 'string') {
      const b = before.booking(a.booking)
      const id = b && before.roomOf(b)?.id
      if (id) found.add(id)
    }
    if (typeof a.room === 'string') found.add(a.room)
  }
  // Somebody who has just been booked.
  for (const r of after.rooms) if (after.stateOf(r) !== before.stateOf(before.room(r.id)!)) found.add(r.id)
  return [...found]
}

/** Runs the steps on the demo hotel. Null: the hotel refuses them. */
function planOf(look: Look, steps: readonly Step[], now: number, seed: string, button?: string): { plan: Plan; rooms: Id[]; next: HotelState } | null {
  const o = run(look.h, steps, { now, by: LENA, seed, via: 'ai' })
  if (!o.ok) return null
  const then = Look.at(o.state, now)
  const moves = steps.flatMap(s => {
    if (s.job !== 'moveGuest') return []
    const b = look.booking(s.args.booking)
    const from = b && look.roomOf(b)?.id
    return from ? [{ from, to: s.args.room }] : []
  })
  const plan = { button: button ?? buttonFor(look, steps), lines: o.done.map(d => ({ now: d.now, past: d.past })), move: moves.length === 1 ? moves[0]! : null, after: fillOf(then) }
  return { plan, rooms: roomsIn(look, then, steps), next: o.state }
}

function sayingOf(look: Look, sentence: string, now: number, i: number): Saying | null {
  const r = understand(sentence, { look, by: LENA, context: { screen: 'today' }, entries: [] })
  if (r.lost || r.draft || (!r.steps && !r.say)) return null
  const p = r.steps && planOf(look, r.steps, now, `say${i}`)
  if (r.steps && !p) return null
  // An answer about nights shows the fullest of them.
  const { from, to } = r.show ?? {}
  const nights = !r.steps && from !== undefined && to !== undefined ? Array.from({ length: Math.min(to - from, 31) }, (_, n) => from + n) : []
  const fullest = nights.length ? nights.reduce((a, b) => (look.night(b).sold > look.night(a).sold ? b : a)) : null
  // With a plan, the sentences of the jobs say it all.
  return { sentence, say: p ? '' : r.say, rows: (r.rows ?? []).slice(0, 3).map(({ text, sub }) => ({ text, sub })), plan: p ? p.plan : null, only: p ? p.rooms : [], shows: fullest === null ? null : fillOf(look, fullest) }
}

export function tell(now: number): Story {
  const look = Look.at(HotelState.from(demoHotel('public', now), 1), now)
  const waiting = prepared(look, LENA)
  const roomOf = (c: (typeof waiting)[number]): Id | null => {
    const b = c.show.booking ? look.booking(c.show.booking) : null
    return (b && look.roomOf(b)?.id) ?? c.show.rooms?.[0] ?? null
  }
  const [first, ...others] = waiting
  const lamp = first ? roomOf(first) : null
  // One after the other, as somebody would press them. Each one starts where the one before has ended.
  let h = look.h
  const cards: Card[] = []
  for (const c of others) {
    if (cards.length === CARDS) break
    const p = c.steps && planOf(Look.at(h, now), c.steps, now, `card${cards.length}`, c.button)
    if (!p || p.plan.lines.length > 2) continue
    h = p.next
    cards.push({ title: c.title, why: c.why, room: roomOf(c), plan: p.plan })
  }
  return {
    hotel: look.hotel.name,
    building: look.hotel.building,
    rooms: look.rooms.map(({ id, number, floor, wing, side, slot }) => ({ id, number, floor, wing, side, slot })),
    fill: fillOf(look),
    arriving: look.arriving().length,
    leaving: look.leaving().length,
    lit: first && lamp ? { room: lamp, title: first.title } : null,
    sayings: SENTENCES.flatMap((s, i) => sayingOf(look, s, now, i) ?? []),
    nights: Array.from({ length: NIGHTS }, (_, i): Night => {
      const day = look.today + i
      return { name: i ? longDay(day, look.today) : 'Tonight', weekday: weekdayName(day, true), date: partsOf(day).date, sold: look.night(day).sold, fill: i ? fillOf(look, day) : fillOf(look) }
    }),
    cards,
  }
}

const HOUR = 3_600_000
let told: { hour: number; story: Story } | null = null
/** It takes a quarter of a second, and is the same for everybody. A new one every hour, because the demo hotel always lives today. */
export function story(now = Date.now()): Story {
  const hour = Math.floor(now / HOUR)
  if (told?.hour !== hour) told = { hour, story: tell(now) }
  return told.story
}
