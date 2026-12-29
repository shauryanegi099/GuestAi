// One order for many bookings or rooms at once: "check out everybody, cancel who arrives this week, close all rooms". Claude says who is meant, and the program makes the steps, one for each of them.
import { z } from 'zod'
import { iso, type Day } from '@/core/days'
import { jobOf, type JobName, type Step } from '@/core/jobs'
import { leaving } from '@/core/jobs/guests'
import { isOpen, Look } from '@/core/look'
import { run } from '@/core/run'
import type { Actor, Booking, Id, Room } from '@/core/types'
import { readPercent } from '@/core/read'
import { count, natural, sameName } from '@/core/words'
import { firstName } from '../button'
import type { Reply, Row } from '../types'
import { bookingBy, dayBy, roomBy, toStep, typeBy, Unclear, WEIGHTY } from './steps'

/** As many steps as one order can hold on the server, see src/app/api/act. */
const MOST = 2000
/** What it says when there is nothing to do for this one: the room is dirty already, for example. */
const NOTHING = 'That would change nothing.'

const WHO = {
  in_house: (l: Look) => l.h.by('bookings', 'status', 'in'),
  leaving_today: (l: Look) => l.leaving(),
  arriving: (l: Look, from: Day, to: Day) => l.h.by('bookings', 'status', 'booked').filter(b => b.from >= from && b.from < to),
  missed: (l: Look) => l.missed(),
  no_room: (l: Look) => l.unplaced(),
  here: (l: Look, from: Day, to: Day) => l.h.all('bookings').filter(b => isOpen(b) && b.from < to && b.to > from),
  cancelled: (l: Look, from: Day, to: Day) => l.h.by('bookings', 'status', 'cancelled').filter(b => b.from >= from && b.from < to),
  owing: (l: Look) => [...l.h.by('bookings', 'status', 'in'), ...l.unsettled().map(u => u.booking)].filter(b => l.bill(b).due > 0),
  owed: (l: Look) => [...l.h.by('bookings', 'status', 'in'), ...l.unsettled().map(u => u.booking)].filter(b => l.bill(b).due < 0),
} satisfies Record<string, (l: Look, from: Day, to: Day) => readonly Booking[]>
type Who = keyof typeof WHO
/** These need to know which days. */
const DAYS: ReadonlySet<string> = new Set<Who>(['arriving', 'here', 'cancelled'])

const zPart = z.object({
  job: z.string().describe('A job from propose that is about one booking or one room, such as checkOut, cancel, moveGuest, changeDates, note, message, pay, refund, discount, block, unblock, clean, setRoom or dropRoom'),
  args: z.record(z.string(), z.unknown()).default({}).describe('The details of the job as in propose, the same for all of them, without booking and without room. cents can also be "all" for pay (what each of them owes) and for refund (what the hotel owes each of them), or a share of each bill like "10%" for discount and charge. In the text of a message {name} becomes the first name of each guest'),
  bookings: z.enum(Object.keys(WHO) as [Who, ...Who[]]).optional().describe('Whose bookings. in_house: everybody who stays now. arriving: everybody who arrives on a day from from until before to. missed: should have arrived on an earlier day and did not. no_room: has no room yet. here: everybody with a night from from until before to, also who has not arrived yet. cancelled: cancelled bookings that would have arrived on these days. owing: stays or has left, and still has to pay. owed: gets money back from the hotel, also because of an earlier part'),
  these: z.array(z.string()).max(400).optional().describe('Instead of bookings: booking numbers, when it is about some that you have looked up'),
  from: z.string().optional().describe('arriving, here and cancelled: the first day, YYYY-MM-DD'), to: z.string().optional().describe('The day after the last one, YYYY-MM-DD'),
  rooms: z.array(z.string()).max(MOST).optional().describe('Which rooms: ["all"], or their numbers'),
  type: z.string().optional().describe('Only this room type'), floor: z.number().int().optional().describe('Only rooms on this floor'), source: z.string().optional().describe('Only bookings that came through this, like Booking.com'),
  except: z.array(z.string()).max(400).optional().describe('Booking numbers or room numbers that are left alone'),
  into: z.object({
    floor: z.number().int().optional(), not_floor: z.number().int().optional(), rooms: z.array(z.string()).max(400).optional().describe('Only these rooms'), type: z.string().optional().describe('Name of a room type. Usually everybody keeps theirs'),
  }).optional().describe('Only for moveGuest, instead of room: the program picks a free room for each of them. {} means any that fits'),
  shift: z.object({ from: z.number().int().min(-400).max(400).optional(), to: z.number().int().min(-400).max(400).optional() }).optional().describe('Only for changeDates, instead of from and to: how many days later each of them arrives and leaves. to: 1 is one more night, from and to: 7 is everything a week later'),
})
export const zMany = z.object({
  parts: z.array(zPart).min(1).max(12).describe('In the order they happen'),
  anyway: z.boolean().optional().describe('true: do it for the others although it does not work for some. Only after you were told who they are, and when that still fits what the person wants'),
  say: z.string().max(600).optional().describe('One short sentence with what the person cannot see in the sums, which the program writes by itself. Usually left out'),
})
type Part = z.output<typeof zPart>
type Item = { booking: Booking } | { room: Room }

const only = (l: Look, p: Part, room: Room | null, typeId: string) => (p.type === undefined || typeId === typeBy(l, p.type).id) && (p.floor === undefined || room?.floor === p.floor)
function itemsOf(l: Look, p: Part): Item[] {
  if ([p.bookings, p.these, p.rooms].filter(Boolean).length !== 1) throw new Unclear('Give one of bookings, these and rooms.')
  if (p.rooms) {
    const all = p.rooms.some(r => r.trim().toLowerCase() === 'all')
    const not = new Set(p.except?.map(r => roomBy(l, r).id))
    return (all ? [...l.rooms] : [...new Set(p.rooms.map(r => roomBy(l, r)))]).filter(r => !not.has(r.id) && only(l, p, r, r.typeId)).map(room => ({ room }))
  }
  const not = new Set(p.except?.map(b => bookingBy(l, b).id))
  const who = p.bookings
  const days = !!who && DAYS.has(who)
  if (days && (p.from === undefined || p.to === undefined)) throw new Unclear(`${who} needs from and to.`)
  const [from, to] = days ? [dayBy(l, p.from!), dayBy(l, p.to!)] : [0, 0]
  if (days && from >= to) throw new Unclear('to is the day after the last one, so it has to be after from.')
  const all = who ? WHO[who](l, from, to) : p.these!.map(b => bookingBy(l, b))
  return [...new Set(all)].filter(b => !not.has(b.id) && (p.source === undefined || sameName(b.source, p.source)) && only(l, p, l.roomOf(b) ?? null, b.typeId)).sort((a, b) => a.from - b.from || a.ref - b.ref).map(booking => ({ booking }))
}
/** Where a room is closed already, it stays as it is. Only the days between are closed. */
function openDays(l: Look, room: Room, from: Day, to: Day): [Day, Day][] {
  const out: [Day, Day][] = []
  let at = from
  for (const s of l.h.by('stays', 'room', room.id).filter(s => s.bookingId === null && s.from < s.to && s.from < to && s.to > from).sort((a, b) => a.from - b.from)) {
    if (s.from > at) out.push([at, s.from])
    at = Math.max(at, s.to)
  }
  return at < to ? [...out, [at, to]] : out
}

/** The rooms somebody could move to, the best one first. */
function roomsFor(l: Look, b: Booking, into: NonNullable<Part['into']>): Room[] {
  const only = into.rooms && new Set(into.rooms.map(r => roomBy(l, r).id))
  const own = l.roomOf(b)?.id
  const [from, to] = [b.status === 'in' ? Math.max(b.from, l.today) : b.from, b.to]
  const types = into.type !== undefined ? [typeBy(l, into.type).id] : only ? l.types.filter(t => t.sleeps >= b.people).map(t => t.id) : [b.typeId]
  const fits = (r: Room) => r.id !== own && (!only || only.has(r.id)) && (into.floor === undefined || r.floor === into.floor) && r.floor !== into.not_floor
  // Rooms that are promised to somebody else come last. The job says whether they can be had.
  const [good, rest] = [types.flatMap(t => l.roomsToPick(t, from, to)).filter(fits), types.flatMap(t => l.freeRooms(t, from, to)).filter(fits)]
  const [ready, was] = [(r: Room) => Number(b.status === 'in' && !l.isReady(r)), l.roomOf(b)?.typeId]
  const best = [...good].sort((x, y) => Number(x.typeId !== was) - Number(y.typeId !== was) || ready(x) - ready(y))
  return [...new Set([...best, ...rest.sort((x, y) => natural(x.number, y.number))])].slice(0, 12)
}
/** "all", or "10%" of the bill. null: nothing for this guest. */
function centsFor(l: Look, b: Booking, job: string, said: string): number | null | undefined {
  const { due, charged } = l.bill(b)
  if (said === 'all') {
    if (job === 'pay') return due > 0 ? due : null
    if (job === 'refund') return due < 0 ? -due : null
    throw new Unclear('cents can only be "all" for pay and refund.')
  }
  if (!said.endsWith('%')) return undefined
  if (job !== 'discount' && job !== 'charge') throw new Unclear('A share of the bill is only for discount and charge.')
  const p = readPercent(said.slice(0, -1), 100)
  if (!p.ok) throw new Unclear(p.error)
  return Math.round((charged * p.value) / 100) || null
}
/** The details for this one of them, as somebody would write them down for it alone. */
function argsFor(l: Look, p: Part, item: Item): { args: Record<string, unknown>; cents?: number } | null {
  if ('room' in item) return { args: { ...p.args, room: item.room.number } }
  const b = item.booking
  const args: Record<string, unknown> = { ...p.args, booking: `#${b.ref}` }
  if (p.shift) Object.assign(args, { ...(p.shift.from !== undefined && { from: iso(b.from + p.shift.from) }), to: iso(b.to + (p.shift.to ?? 0)) })
  if (p.job === 'message' && typeof args['text'] === 'string') args['text'] = args['text'].replaceAll('{name}', firstName(l.name(b)))
  const cents = typeof args['cents'] === 'string' ? centsFor(l, b, p.job, args['cents'].trim()) : undefined
  return cents === null ? null : cents === undefined ? { args } : { args: { ...args, cents: '1' }, cents }
}

/** What a part does to all of them together. The program adds it up, so the sums are right. */
interface Sum {
  job: JobName
  n: Set<string>
  off: number
  unpaid: number
  owing: number
  back: number
  /** Rooms that are closed on all these days already. */
  already: number
  /** What was paid, given back, taken off or added. */
  cents: number
}
function inWords(l: Look, s: Sum): string {
  const n = s.n.size
  switch (s.job) {
    case 'checkOut': return `This checks out ${count(n, 'guest')}${s.off ? ` and takes ${l.money(s.off)} off ${n === 1 ? 'the bill' : 'their bills'}` : ''}.${s.owing ? ` ${s.owing === 1 ? 'One of them leaves' : `${s.owing} of them leave`} without paying, ${l.money(s.unpaid)}${s.owing === 1 ? '' : ' together'}.` : ''}`
    case 'cancel': return `It cancels ${count(n, 'booking')}.`
    case 'block': return `It closes ${count(n, 'room')}.${s.already ? ` ${s.already} ${s.already === 1 ? 'is' : 'are'} closed already.` : ''}`
    case 'moveGuest': return `It gives ${count(n, 'guest')} a room.`
    case 'message': return `It sends ${count(n, 'message')}.`
    case 'pay': return `It records ${l.money(s.cents)} from ${count(n, 'guest')}.`
    case 'refund': return `It gives ${l.money(s.cents)} back to ${count(n, 'guest')}.`
    case 'discount': return `It takes ${l.money(s.cents)} off ${count(n, 'bill')}.`
    case 'charge': return `It adds ${l.money(s.cents)} to ${count(n, 'bill')}.`
    default: return `${jobOf(s.job)!.name}: ${n}.`
  }
}

export function planMany(look: Look, by: Actor, a: z.output<typeof zMany>, until: number): Reply {
  let l = look
  const steps: Step[] = []
  const rows: Row[] = []
  const owe: string[] = []
  const sums: Sum[] = []
  const attempt = (s: Step) => run(l.h, [s], { now: look.now, by, seed: `many${steps.length}`, via: 'ai', until })
  for (const [i, p] of a.parts.entries()) {
    const sum: Sum = { job: p.job as JobName, n: new Set(), off: 0, unpaid: 0, owing: 0, back: 0, already: 0, cents: 0 }
    try {
      if (WEIGHTY.has(p.job) || p.job === 'seeId') throw new Unclear(`${p.job} cannot be done for many at once. Use propose.`)
      if (p.into && p.job !== 'moveGuest') throw new Unclear('into is only for moveGuest.')
      if (p.shift && p.job !== 'changeDates') throw new Unclear('shift is only for changeDates.')
      const items = itemsOf(l, p)
      for (const item of items) {
        const id = 'room' in item ? item.room.id : item.booking.id
        const mine = argsFor(l, p, item)
        if (!mine) continue
        const leave = (why: string) => rows.push('room' in item ? { text: `Room ${item.room.number}`, sub: why } : { text: `${l.name(item.booking)} #${item.booking.ref}`, sub: why, booking: item.booking.id })
        if (p.into && 'booking' in item) {
          const from = l.roomOf(item.booking)
          if (from && !p.into.rooms && p.into.type === undefined && (p.into.floor === undefined || from.floor === p.into.floor) && from.floor !== p.into.not_floor) continue
        }
        const rooms: (Id | null)[] = p.into && 'booking' in item ? roomsFor(l, item.booking, p.into).map(r => r.id) : [null]
        if (!rooms.length) {
          leave(`No such room is free for all of their nights.${p.into?.type === undefined && !p.into?.rooms ? ' Name a type in into if another one is all right.' : ''}`)
          continue
        }
        const first = toStep(l, by.role, { job: p.job, args: p.into ? { ...mine.args, room: l.room(rooms[0])!.number } : mine.args })
        if (mine.cents !== undefined) Object.assign(first.args, { cents: mine.cents })
        let all = [first]
        const before = 'booking' in item ? l.bill(item.booking).due : 0
        if (first.job === 'checkOut' && 'booking' in item && item.booking.status === 'in') {
          const { owes, ...args } = first.args
          const { due, off } = leaving(l, item.booking, args.unused ?? 'keep')
          // The reason is for those who still have to pay. The others have nothing to explain.
          all = [{ job: 'checkOut', args: due > 0 && owes !== undefined ? { ...args, owes } : args }]
          if (due > 0 && owes === undefined) {
            owe.push(`#${item.booking.ref} ${l.name(item.booking)}: ${l.money(due)}`)
            continue
          }
          sum.off += off
          if (due > 0) [sum.unpaid, sum.owing] = [sum.unpaid + due, sum.owing + 1]
        }
        if (first.job === 'block' && 'room' in item) {
          const { from, to } = first.args
          if (from < to) all = openDays(l, item.room, from, to).map(([from, to]) => ({ job: 'block', args: { ...first.args, from, to } }))
          if (!all.length) sum.already++
        }
        for (const s of all) {
          if (steps.length >= MOST) throw new Unclear(`That is more than ${MOST} steps. Do it in two parts.`)
          if (Date.now() > until) throw new Unclear('That is too much at once. Do it in smaller parts.')
          // The first room that works without anything odd, or else the first that works.
          let [is, o] = [s, attempt(s)]
          if (p.into) {
            for (const room of rooms.slice(1)) {
              if (o.ok && !o.done.some(d => d.unusual)) break
              const other = { job: 'moveGuest', args: { ...(s.args as object), room } } as Step
              const x = attempt(other)
              if (x.ok && (!o.ok || !x.done.some(d => d.unusual))) [is, o] = [other, x]
            }
          }
          if (o.ok) {
            steps.push(is)
            if ('cents' in is.args && typeof is.args.cents === 'number') sum.cents += is.args.cents
            sum.n.add(id)
            l = Look.at(o.state, look.now)
          } else if (o.error !== NOTHING) leave(o.error)
        }
        if ('booking' in item && sum.n.has(id)) {
          const now = l.booking(id)
          const due = now ? l.bill(now).due : 0
          if (due < 0 && (sum.job === 'checkOut' || sum.job === 'cancel' || sum.job === 'noShow' || sum.job === 'changeDates')) sum.back += Math.max(0, -due - Math.max(0, -before))
        }
      }
    } catch (e) {
      throw e instanceof Unclear ? new Unclear(`Part ${i + 1}: ${e.message}`) : e
    }
    if (sum.n.size) sums.push(sum)
  }
  const few = (all: readonly string[]) => [...all.slice(0, 40), ...(all.length > 40 ? [`and ${all.length - 40} more`] : [])].join('\n')
  if (owe.length) throw new Unclear(`${count(owe.length, 'guest')} still would have to pay when they leave:\n${few(owe)}\nIf the person has said why they may leave without paying, or it is clear from what they said, call this again with owes in args. It is used only for those who still have to pay. Otherwise ask the person once what should happen with these bills.`)
  if (rows.length && !a.anyway) throw new Unclear(`It works for ${steps.length} of them. It does not work for these:\n${few(rows.map(r => `${r.text}: ${r.sub}`))}\nAdd a part that comes before and solves it, if that is what the person wants. Otherwise use except, or call this again with anyway: true.`)
  if (!steps.length) throw new Unclear(rows.length ? `It works for nobody:\n${few(rows.map(r => `${r.text}: ${r.sub}`))}` : 'There is nobody and nothing to do this for.')
  // What a later part gives back is not owed any more.
  const back = sums.reduce((n, s) => n + s.back - (s.job === 'refund' ? s.cents : 0), 0)
  const refunds = back > 0 ? `The hotel then owes guests ${l.money(back)}.` : ''
  return { say: [...sums.map(s => inWords(l, s)), refunds, a.say?.trim()].filter(Boolean).join(' '), steps, unsure: true, ...(rows.length && { rows }) }
}
