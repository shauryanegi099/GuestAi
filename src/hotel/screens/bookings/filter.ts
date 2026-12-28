// What somebody wants to see in the list, and how it stands in the address. Pure.
import { fromIso, iso, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import { SOURCES, STATUS, type BookingStatus } from '@/core/types'
import { natural } from '@/core/words'
import type { Params } from '../../place'

/** The first and the last day, both count. */
export interface Dates {
  from: Day
  to: Day
}
export type Time = 'next' | 'past' | 'all' | Dates
export const TIMES = { next: 'From today on', past: 'Past', all: 'All dates' } as const
export type Status = 'unplaced' | BookingStatus
export const STATES: Record<Status, string> = { unplaced: 'No room yet', booked: STATUS.booked, in: STATUS.in, out: STATUS.out, cancelled: STATUS.cancelled, noshow: STATUS.noshow }

export const COLUMNS = ['guest', 'room', 'arrives', 'leaves', 'status', 'source', 'total', 'pay'] as const
export type Column = (typeof COLUMNS)[number]
export interface Sort {
  by: Column
  down: boolean
}
export interface Filter {
  time: Time
  status: Status | null
  source: string | null
  /** Only those who still have to pay. */
  pay: boolean
  sort: Sort
}

const isOne = <T extends object>(o: T, x: string | undefined): x is Extract<keyof T, string> => x !== undefined && Object.hasOwn(o, x)
/** By arrival. What is over begins with the newest. */
export const usual = (time: Time): Sort => ({ by: 'arrives', down: time === 'past' })
export const isUsual = ({ time, sort }: Filter) => sort.by === 'arrives' && sort.down === usual(time).down

export function readFilter(p: Readonly<Record<string, string>>): Filter {
  const [from, to] = [fromIso(p.from ?? ''), fromIso(p.to ?? '')]
  const time: Time = from !== null && to !== null && from <= to ? { from, to } : p.time === 'past' || p.time === 'all' ? p.time : 'next'
  const down = !!p.sort?.startsWith('-')
  const by = COLUMNS.find(c => c === (down ? p.sort!.slice(1) : p.sort))
  return { time, status: isOne(STATES, p.status) ? p.status : null, source: p.source || null, pay: p.pay === '1', sort: by ? { by, down } : usual(time) }
}
/** What stands in the address. The usual is left out. */
export function toParams(f: Filter): Params {
  const days = typeof f.time === 'object' ? f.time : null
  return {
    time: days || f.time === 'next' ? null : (f.time as string),
    from: days && iso(days.from),
    to: days && iso(days.to),
    status: f.status,
    source: f.source,
    pay: f.pay || null,
    sort: isUsual(f) ? null : `${f.sort.down ? '-' : ''}${f.sort.by}`,
  }
}

/** Nobody who is still to come has left already. */
const NEVER: Record<'next' | 'past', readonly Status[]> = { next: ['out', 'noshow'], past: ['unplaced', 'booked', 'in'] }
const never = (time: Time, status: Status | null) => (time === 'next' || time === 'past') && status !== null && NEVER[time].includes(status)
/** Another time. A status that cannot be there is given up, and an order that nobody has chosen follows. */
export const withTime = (f: Filter, time: Time): Filter => ({ ...f, time, status: never(time, f.status) ? null : f.status, sort: isUsual(f) ? usual(time) : f.sort })
/** Another status. The time follows, because the last word counts. */
export function withStatus(f: Filter, status: Status | null): Filter {
  const next = { ...f, status }
  return never(f.time, status) ? withTime(next, f.time === 'next' ? 'past' : 'next') : next
}
/** Pressing the name of a column. Amounts begin with the largest one, and a second press turns the list over. */
export function withColumn(f: Filter, by: Column): Filter {
  const first = by === 'arrives' ? usual(f.time).down : by === 'total' || by === 'pay'
  return { ...f, sort: { by, down: f.sort.by === by ? !f.sort.down : first } }
}

/** Where bookings came from, the well-known ones first. */
export function sourcesOf(l: Look, chosen: string | null): string[] {
  const used = new Set(chosen ? [chosen] : [])
  for (const b of l.h.all('bookings')) used.add(b.source)
  const known = SOURCES.filter(s => used.delete(s))
  return [...known, ...[...used].filter(Boolean).sort(natural)]
}
