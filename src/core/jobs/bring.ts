// Bookings from the program that a hotel had before. They come as they were: the same number, the same prices, the same balance.
import { z } from 'zod'
import { epochAt, type Day } from '../days'
import type { Look } from '../look'
import { bookingsIn, outsideOf, sourceOf, statusOf, zMoved, type Moved, type MovedRoom } from '../moved'
import { isHome } from '../places'
import { hideCards, readEmail, readName, readPhone, readReason, tidy, tidyLines } from '../read'
import { HORIZON, type BookingStatus, type Id, type Line } from '../types'
import { count, nameKey } from '../words'
import { job, MANAGER, zText, type Work } from './kit'

const NOBODY = 'Guest without a name'
/** Whatever stands there. Other programs take names that nobody could type here, and the booking has to come all the same. */
function nameFrom(text: string): string {
  const good = readName(text)
  if (good.ok) return good.value
  const rest = readName(tidy(hideCards(text)).replace(/\(card number left out\)|\S+@\S+|[<>{}\\\ufffd]|\d(?:[\s()+/-]*\d){6,}/gu, ' ').slice(0, 78))
  return rest.ok ? rest.value : NOBODY
}
/** A note in pieces that fit. */
function notesFrom(all: readonly string[]): string[] {
  return all.flatMap(text => {
    const said = tidyLines(hideCards(text))
    const parts: string[] = []
    for (let rest = said; rest && parts.length < 4; ) {
      const gap = Math.max(rest.lastIndexOf(' ', 480), rest.lastIndexOf('\n', 480))
      const cut = rest.length <= 480 ? rest.length : gap > 240 ? gap : 480
      parts.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    return parts.filter(Boolean)
  })
}
const isOver = (s: BookingStatus) => s === 'cancelled' || s === 'noshow'
const programOf = (text: string) => (r => (r.ok ? r.value : ''))(readReason(text, 30))
const isHere = (l: Look, program: string, m: Moved) => l.h.by('bookings', 'outside', outsideOf(program, m.id)).length > 0
const freshOf = (l: Look, a: { from: string; bookings: readonly Moved[] }) => a.bookings.filter(m => !isHere(l, programOf(a.from), m))

/** Why a booking cannot come, or empty. */
function wrongWith(l: Look, m: Moved): string {
  for (const r of m.rooms) {
    if (!l.h.get('types', r.type)) return `${nameFrom(m.name)} has a room type that is not here.`
    const room = r.room === null ? null : l.h.get('rooms', r.room)
    if (room === undefined) return `${nameFrom(m.name)} has a room that is not here.`
    if (r.to <= r.from) return `${nameFrom(m.name)} has a booking without a night.`
    if (r.to > l.today + HORIZON) return `${nameFrom(m.name)} stays until ${l.day(r.to)}. Rooms are sold up to ${l.day(l.today + HORIZON)}.`
  }
  return ''
}

/** What the booking is today. Other programs keep a stay open that nobody has closed. */
function statusNow(l: Look, rows: readonly MovedRoom[], from: Day, to: Day): BookingStatus {
  const s = statusOf(rows)
  if (s === 'in') return from > l.today ? 'booked' : to < l.today ? 'out' : 'in'
  if (s === 'booked') return to <= l.today ? 'out' : 'booked'
  return s
}
/** Their rooms, one after the other, only for nights that count: somebody who still comes needs all of them from now on, or none. */
function roomsFor(l: Look, rows: readonly MovedRoom[], status: BookingStatus, from: Day, to: Day): { room: Id; from: Day; to: Day }[] {
  if (isOver(status)) return []
  const start = status === 'booked' ? Math.max(from, l.today) : from
  const all = rows.flatMap(r => (r.room === null ? [] : [{ room: r.room, from: Math.max(r.from, start), to: Math.min(r.to, to) }])).filter(s => s.from < s.to)
  if (status === 'out') return all
  // Whoever is in the house keeps the room they are in when nobody has chosen the next one.
  if (status === 'in' && all.length) all[all.length - 1]!.to = to
  const whole = all.length > 0 && all[0]!.from <= start && all.at(-1)!.to === to && all.every((s, i) => !i || s.from === all[i - 1]!.to)
  return whole ? all : status === 'in' ? all.slice(-1) : []
}

export const bringJobs = {
  bring: job({
    name: 'Bring bookings over', group: 'Hotel', rule: 'never', personOnly: true, final: 'Bookings that were brought over stay. Cancel the ones you do not want.', who: MANAGER, needs: 'a manager, and the bookings of the program the hotel had before',
    help: 'Only a manager can bring bookings over from another program, such as Cloudbeds.',
    args: z.object({
      /** The name of the other program. */
      from: zText,
      /** What is still open on the bill of a stay that is over does not come along. */
      settle: z.boolean().default(false),
      bookings: z.array(zMoved).min(1, 'There are no bookings in it.').max(400, 'That is too much at once. Do it in smaller parts.'),
    }),
    check(l, a) {
      if (!programOf(a.from)) return 'Say which program the bookings come from.'
      const fresh = freshOf(l, a)
      if (!fresh.length) return a.bookings.length > 1 ? 'They are all here already.' : 'It is here already.'
      if (new Set(fresh.map(m => m.id)).size < fresh.length) return 'One of the bookings is in it twice.'
      return fresh.map(m => wrongWith(l, m)).find(Boolean) ?? ''
    },
    say(l, a) {
      const t = `${count(freshOf(l, a).length, 'booking')} over from ${programOf(a.from)}`
      return [`Bring ${t}`, `Brought ${t}`]
    },
    run(w, a, l) {
      const program = programOf(a.from)
      const at = (day: Day, minutes: number) => epochAt(l.hotel.timezone, day, minutes) - l.hotel.clockShift
      /** Money from before counts for the day it belongs to, and never for today. */
      const before = at(l.today, 0) - 60_000
      let ref = l.hotel.nextRef
      /** The first night that somebody slept in each room, as far as it is known now. */
      const slept = new Map<Id, Day>()
      // Whoever booked first has the lower number, as if they had booked here.
      for (const m of freshOf(l, a).sort((x, y) => x.made - y.made)) {
        const main = guestFor(w, m.name, m.email, m.phone, m.home)
        const parts = bookingsIn(m).map(rows => {
          const [from, last] = [rows[0]!.from, rows.at(-1)!.to]
          const prices = rows.flatMap(r => Array.from({ length: r.to - r.from }, (_, i) => r.prices[i] ?? r.prices.at(-1) ?? 0))
          return { rows, from, last, prices, status: statusNow(l, rows, from, last), id: w.id() }
        })
        const lead = parts.find(p => !isOver(p.status)) ?? parts[0]!
        for (const p of parts) {
          const { rows, from, last, prices, status, id } = p
          // They left before the day they were booked until.
          const to = status === 'out' ? Math.max(from, Math.min(last, l.today)) : last
          const other = rows.find(r => r.guest)?.guest
          const [came, left] = [status === 'in' || status === 'out', status === 'out']
          w.add('bookings', {
            id, ref: ref++, guestId: other && p !== lead ? guestFor(w, other, '', '') : main, status, typeId: rows.at(-1)!.type, from, to,
            people: Math.min(99, Math.max(1, ...rows.map(r => r.people))), eta: m.eta, source: sourceOf(m.source), prices, idSeen: came,
            madeAt: Math.min(m.made, w.now), inAt: came ? Math.min(at(from, m.eta ?? l.hotel.checkInFrom), w.now) : null, outAt: left ? Math.min(at(to, l.hotel.checkOutBy), w.now) : null, endedAt: isOver(status) && m.ended !== null ? Math.min(m.ended, w.now) : null,
            bookedTo: left && to < last ? last : null, letOff: false, waitingSince: null, leaveBy: null,
            outside: outsideOf(program, p === lead ? m.id : rows[0]!.id !== m.id && rows[0]!.id.startsWith(m.id) ? rows[0]!.id : `${m.id}/${parts.indexOf(p) + 1}`), leadId: parts.length > 1 ? lead.id : null, taxedNights: prices.length, taxFree: '',
          })
          for (const s of roomsFor(l, rows, status, from, to)) {
            w.add('stays', { id: w.id(), roomId: s.room, bookingId: id, from: s.from, to: s.to, reason: '' })
            slept.set(s.room, Math.min(slept.get(s.room) ?? s.from, s.from))
          }
        }

        // Together their bills say what the one bill said over there. Whatever is still open stands on the bill of whoever booked.
        const line = (id: Id, kind: Line['kind'], text: string, cents: number, when: number) => {
          if (cents) w.add('lines', { id: w.id(), bookingId: id, kind, text, cents, at: when, by: program, voids: null, of: null, taxed: false })
        }
        const day = Math.min(before, Math.max(0, lead.status === 'out' ? at(lead.last, l.hotel.checkOutBy) : m.made))
        const live = !isOver(lead.status)
        // A booking that was cancelled costs what was paid for it and not given back.
        const charged = live ? m.total : Math.min(m.total, m.paid)
        const costs = parts.map(p => (live ? p.prices.reduce((x, y) => x + y, 0) : 0))
        const first = parts.indexOf(lead)
        const more = charged - costs.reduce((x, y) => x + y, 0)
        if (more > 0) line(lead.id, live ? 'extra' : 'fee', live ? 'Extras and taxes' : 'Cancellation', more, day - 1000)
        costs[first]! += Math.max(0, more)
        let less = Math.max(0, -more)
        for (const i of [first, ...parts.keys()]) {
          const off = Math.min(less, costs[i]!)
          line(parts[i]!.id, 'discount', 'Discount', -off, day - 1000)
          costs[i]! -= off
          less -= off
        }
        let paid = m.paid
        const over = !parts.some(p => p.status === 'booked' || p.status === 'in')
        for (const i of [...parts.keys()].sort((x, y) => Number(x === first) - Number(y === first))) {
          const own = i === first ? paid : Math.min(paid, costs[i]!)
          line(parts[i]!.id, 'payment', `Paid before, in ${program}`, -own, day)
          paid -= own
          const due = costs[i]! - own
          if (a.settle && over) line(parts[i]!.id, due > 0 ? 'discount' : live ? 'extra' : 'fee', `Settled in ${program}`, -due, day + 1000)
        }
        for (const text of notesFrom([...m.notes, ...unread(m)])) w.add('notes', { id: w.id(), bookingId: lead.id, text, at: Math.min(m.made, w.now), by: program })
      }
      w.set('hotel', l.hotel.id, { nextRef: ref })
      stoodBefore(w, l, slept)
    },
  }),
}

/** The bookings of a year come over, not more. */
const YEAR = 365
/** The house is older than its first day here. Without this the calendar and the reports would not go back to the nights that came over. */
function stoodBefore(w: Work, l: Look, slept: ReadonlyMap<Id, Day>) {
  const rooms = l.h.all('rooms')
  const first = rooms.reduce((day, r) => Math.min(day, r.since), l.today)
  const back = (day: Day) => Math.max(l.today - YEAR, day)
  const start = back(Math.min(...slept.values(), first))
  for (const r of rooms) {
    // A room that was built later stood empty until somebody slept in it.
    const since = Math.min(r.since, r.since === first ? start : back(slept.get(r.id) ?? r.since))
    if (since < r.since) w.set('rooms', r.id, { since })
  }
}

/** Contacts that cannot be read are not lost. They stand in a note. */
const unread = (m: Moved) => [
  ...(m.email.trim() && !readEmail(m.email).ok ? [`Email: ${m.email}`] : []),
  ...(m.phone.trim() && !readPhone(m.phone).ok ? [`Phone: ${m.phone}`] : []),
]
const digits = (phone: string) => phone.replace(/\D/g, '').slice(-9)
/** The same name with the same address or number is the same person, also in an older booking. A name alone says nothing. */
function guestFor(w: Work, name: string, email: string, phone: string, place = ''): Id {
  const home = isHome(place) ? place : ''
  const [n, e, p] = [nameFrom(name), readEmail(email), readPhone(phone)]
  const [mail, number] = [e.ok ? e.value : '', p.ok ? p.value : '']
  const old = (mail || number) && w.state.by('guests', 'name', nameKey(n)).find(g => !g.forgotten && ((mail && g.email.toLowerCase() === mail.toLowerCase()) || (number && g.phone && digits(g.phone) === digits(number))))
  if (old) {
    const more = { ...(!old.email && mail && { email: mail }), ...(!old.phone && number && { phone: number }), ...(!old.home && home && { home }) }
    if (Object.keys(more).length) w.set('guests', old.id, more)
    return old.id
  }
  const id = w.id()
  w.add('guests', { id, name: n, email: mail, phone: number, home, forgotten: false })
  return id
}
