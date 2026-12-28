// A plan, said as a sentence that the reader reads as exactly this plan. Whoever presses a choice says this sentence.
import { fullDay, sayTime, type Day, type Minutes } from '@/core/days'
import type { ArgsOf, JobName, Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import type { Id } from '@/core/types'
import { list, people } from '@/core/words'
import type { Draft } from '../types'

/** How the things of a hotel are called in such a sentence. */
class Names {
  /** Somebody or something was not found, so the sentence would mean nothing. */
  lost = false
  constructor(readonly l: Look) {}
  /** The number of a booking is never misunderstood, whatever the guest is called. */
  guest(id: Id) {
    const b = this.l.booking(id)
    this.lost ||= !b
    return `booking ${b?.ref}`
  }
  room(id: Id) {
    const r = this.l.room(id)
    this.lost ||= !r
    return r?.number ?? ''
  }
  /** A day that is over needs its year. Without one it would be the next day of that name. */
  day(d: Day) {
    return d < this.l.today ? fullDay(d) : this.l.day(d)
  }
}
const HOW = { card: 'by card', cash: 'in cash', bank: 'by bank transfer', other: 'by voucher' }
const fee = (l: Look, cents: number | undefined) => (cents === undefined ? '' : cents ? ` with a fee of ${l.money(cents)}` : ' without a fee')

/** A booking that is still to be made, in words. */
export function booking(l: Look, x: Partial<Draft> & { source?: string | null; eta?: Minutes | null }): string {
  const n = new Names(l)
  const parts = [
    `Book ${x.type ? l.type(x.type).name : x.room ? '' : 'room'}${x.room ? ` room ${n.room(x.room)}` : ''} for ${x.name}`,
    x.from != null && x.to != null ? `${n.day(x.from)} to ${n.day(x.to)}` : '',
    x.people ? people(x.people) : '',
    x.email,
    x.phone,
    x.eta != null ? `arriving at ${sayTime(x.eta)}` : '',
    !x.source || x.source === 'Phone' ? '' : x.source === 'Walk-in' ? 'walk-in' : `via ${x.source}`,
    x.note ? `note: ${x.note}` : '',
  ]
  return parts.filter(Boolean).join(', ')
}

/** null: there is no plain way to say it. */
type Say = { [N in JobName]?: (a: ArgsOf<N>, n: Names) => string | null }
const SAY: Say = {
  checkIn: (a, n) => `check in ${n.guest(a.booking)}`,
  notHere: (a, n) => `take back the check-in of ${n.guest(a.booking)}`,
  checkOut: (a, n) => (a.owes === undefined ? `check out ${n.guest(a.booking)}${a.unused === 'off' ? ' without the unused nights' : ''}` : null),
  moveGuest: (a, n) => `move ${n.guest(a.booking)} to ${n.room(a.room)}${a.price === 'new' ? ' at the new price' : ''}`,
  swapRooms: (a, n) => `swap ${n.guest(a.a)} with ${n.guest(a.b)}`,
  newBooking: (a, { l }) => {
    // The second booking of a plan is for the guest of the first one, and has the same name.
    const known = a.guest ? (l.booking(a.guest) ?? l.h.by('bookings', 'guest', a.guest)[0]) : undefined
    return booking(l, { ...a, name: known ? `booking ${known.ref}` : a.name })
  },
  changeDates: (a, n) => {
    const now = a.from === undefined || a.from === n.l.booking(a.booking)?.from
    return `${now ? `${n.guest(a.booking)} stays until ${n.day(a.to)}` : `change the dates of ${n.guest(a.booking)} to ${n.day(a.from!)} until ${n.day(a.to)}`}${a.room ? ` in ${n.room(a.room)}` : ''}${a.unused === 'keep' ? ' and the bill stays the same' : ''}`
  },
  cancel: (a, n) => `cancel ${n.guest(a.booking)}${fee(n.l, a.fee)}`,
  noShow: (a, n) => `${n.guest(a.booking)} did not come${fee(n.l, a.fee)}`,
  bringBack: (a, n) => `bring back ${n.guest(a.booking)}${a.room ? ` in ${n.room(a.room)}` : a.room === null ? ' without a room' : ''}${a.from === undefined ? '' : ` from ${n.day(a.from)}`}`,
  waits: (a, n) => `${n.guest(a.booking)} is ${a.on ? 'here and waits' : 'not waiting'}`,
  editBooking: ({ booking, people: many, ...more }, n) => (many !== undefined && Object.values(more).every(x => x === undefined) ? `change ${n.guest(booking)} to ${people(many)}` : null),
  pay: (a, n) => `${n.guest(a.booking)} paid ${n.l.money(a.cents)} ${HOW[a.how ?? 'card']}`,
  clean: (a, n) => (a.to === 'cleaning' ? `start cleaning ${n.room(a.room)}` : `mark ${n.room(a.room)} as ${a.to}`),
  cleaner: (a, n) => (a.staff ? `give ${n.room(a.room)} to cleaner ${n.l.h.get('staff', a.staff)?.name}` : `take ${n.room(a.room)} off the list`),
  cleanFirst: (a, n) => `clean ${n.room(a.room)} first`,
  dnd: (a, n) => `turn ${a.on ? 'on' : 'off'} do not disturb for ${n.room(a.room)}`,
  block: (a, n) => `close ${n.room(a.room)} ${a.from > n.l.today ? `from ${n.day(a.from)} ` : ''}until ${n.day(a.to)} because ${a.why}`,
  openOn: (a, n) => `keep ${n.room(a.room)} closed until ${n.day(a.to)}`,
  unblock: (a, n) => `open ${n.room(a.room)} again${a.clean ? ', it is clean' : ''}`,
  setRoom: (a, n) => (a.type !== undefined && a.number === undefined ? `change room ${n.room(a.room)} to ${n.l.type(a.type).name}` : null),
  dropRoom: (a, n) => `remove room ${n.room(a.room)}`,
}
/** "check in booking 1, booking 2 and booking 3" */
const SEVERAL = /^(check in|check out|cancel) (booking \d+)$/
/** More parts than this are not read as one sentence. */
const MOST = 8

/** The words for a plan, or null when there are none. */
export function phrase(l: Look, steps: readonly Step[]): string | null {
  const parts: { verb: string; what: string[]; text: string }[] = []
  for (const s of steps) {
    const n = new Names(l)
    const text = (SAY[s.job] as ((a: unknown, n: Names) => string | null) | undefined)?.(s.args, n)
    if (!text || n.lost) return null
    const [, verb = '', what = ''] = SEVERAL.exec(text) ?? []
    const last = parts.at(-1)
    if (verb && last?.verb === verb) last.what.push(what)
    else parts.push({ verb, what: [what], text })
  }
  return parts.length && parts.length <= MOST ? parts.map(p => (p.verb ? `${p.verb} ${list(p.what)}` : p.text)).join(' and ') : null
}
