// What Cloudbeds answers, in our words. Written after their documentation, https://developers.cloudbeds.com/reference. Numbers come as text in some places, and lists as an object with the ids as its keys, so nothing is taken for granted.
import { fromIso, iso, type Day, type Minutes } from '@/core/days'
import { unitOf, type Cents } from '@/core/money'
import type { Moved, MovedRoom } from '@/core/moved'

type Raw = Record<string, unknown>
const isRaw = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
export const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v : isRaw(v) ? Object.values(v) : []).filter(isRaw)
const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
/** Names can come as they stand in the source of a web page: "King &amp; Sofa", "O&#039;Lee". */
const signs = (t: string) => t.replace(/&(?:#(\d{2,4})|(amp|lt|gt|quot|apos|nbsp));/gi, (_, n?: string, name?: string) => (name ? SIGNS[name.toLowerCase()]! : String.fromCharCode(Math.max(32, Number(n)))))
const text = (v: unknown): string => (typeof v === 'string' ? signs(v).trim() : typeof v === 'number' ? String(v) : '')
const number = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replaceAll(',', '')) : NaN
  return Number.isFinite(n) ? n : null
}
const first = (...all: unknown[]) => all.map(text).find(Boolean) ?? ''
const isTrue = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true'
const dayIn = (v: unknown): Day | null => fromIso(text(v).slice(0, 10))
const minutesIn = (v: unknown): Minutes | null => (m => (m && Number(m[1]) < 24 ? Number(m[1]) * 60 + Number(m[2]) : null))(/(?:^|\s)(\d{1,2}):(\d{2})/.exec(text(v)))
/** "2026-12-28 14:03:00", which is in UTC. */
const momentIn = (v: unknown): number | null => (d => (d === null ? null : d * 86_400_000 + (minutesIn(v) ?? 0) * 60_000))(dayIn(v))
/** In the smallest coins. */
const cents = (v: unknown, code: string): Cents | null => (n => (n === null ? null : Math.round(n * unitOf(code))))(number(v))

/** An account can have several hotels. Only what belongs to this one counts, and what does not say where it belongs. */
const mine = (all: Raw[], hotel: string) => all.filter(r => !hotel || !text(r['propertyID']) || text(r['propertyID']) === hotel)
/** Whether this was the last page. They can give fewer rows than somebody has asked for, and their total can count something else, such as hotels instead of rooms. */
export const isLast = (got: number, asked: number, seen: number, total: number | null) => !got || (got < asked && (total === null || seen >= total))

/** A hotel as it stands in Cloudbeds. */
export interface Theirs {
  /** Its number there. */
  id: string
  name: string
  currency: string
  checkInFrom: Minutes | null
  checkOutBy: Minutes | null
  types: { id: string; name: string; cents: Cents | null; people: number | null }[]
  rooms: { id: string; name: string; type: string }[]
  /** Why there are no rooms in it, when they were not told. */
  gap?: string
}
export function hotelFrom(details: unknown, types: unknown, rooms: unknown): Theirs {
  const d = isRaw(details) ? details : {}
  const [money, rules] = [d['propertyCurrency'], d['propertyPolicy']].map(x => (isRaw(x) ? x : {})) as [Raw, Raw]
  const currency = first(money['currencyCode'], d['propertyCurrency']).toUpperCase().slice(0, 3) || 'USD'
  const id = text(d['propertyID'])
  const kinds = mine(rows(types), id)
    .filter(stands)
    .flatMap((t): Theirs['types'] => (name => (name ? [{ id: text(t['roomTypeID']), name, cents: cents(t['roomRate'], currency) || null, people: number(t['maxGuests']) }] : []))(first(t['roomTypeName'], t['roomTypeNameShort'])))
  const doors = mine(rows(rooms), id)
    .flatMap(p => ('rooms' in p ? rows(p['rooms']) : [p]))
    .filter(r => stands(r) && !isTrue(r['isVirtual']) && text(r['roomName']))
  // A kind can be missing in the list of them, or the list itself. The rooms know their own.
  for (const r of doors) {
    const [type, name] = [text(r['roomTypeID']), first(r['roomTypeName'], r['roomTypeNameShort'])]
    if (name && !kinds.some(k => (type && k.id === type) || k.name === name)) kinds.push({ id: type, name, cents: null, people: number(r['maxGuests']) })
  }
  return {
    id,
    name: text(d['propertyName']),
    currency,
    checkInFrom: minutesIn(rules['propertyCheckInTime']),
    checkOutBy: minutesIn(rules['propertyCheckOutTime']),
    types: kinds,
    rooms: doors.map(r => ({ id: text(r['roomID']), name: text(r['roomName']), type: kinds.find(k => k.id && k.id === text(r['roomTypeID']))?.name ?? first(r['roomTypeName'], r['roomTypeNameShort']) })),
  }
}
const stands = (r: Raw) => !first(r['archivedAt'])

const STATUS: Record<string, MovedRoom['status']> = { cancelled: 'cancelled', canceled: 'cancelled', in_house: 'in', checked_in: 'in', checked_out: 'out', not_checked_in: 'booked', no_show: 'noshow' }
/** What a room is worth that nobody has chosen yet. */
const NO_ROOM = /^(?:n\/?a|none|null|unassigned|not assigned|-+)$/i
/** The price of every night, by its date. */
const nightly = (v: unknown): Raw => (Array.isArray(v) ? Object.fromEntries(rows(v).map(r => [text(r['date']).slice(0, 10), r['rate'] ?? r['totalRate'] ?? r['roomRate']])) : isRaw(v) ? v : {})
const nameOf = (g: Raw) => [g['guestFirstName'], g['guestLastName']].map(text).filter(Boolean).join(' ') || text(g['guestName'])

/** null: there is no room or no night in it, so nothing could be shown in a calendar. hotel: whatever belongs to another one is not meant either. */
export function bookingFrom(raw: unknown, hotel = ''): Moved | null {
  if (!isRaw(raw) || isTrue(raw['isDeleted']) || !mine([raw], hotel).length) return null
  const id = text(raw['reservationID'])
  const currency = first(raw['propertyCurrency']).toUpperCase() || 'USD'
  const guests = rows(raw['guestList'])
  const main = guests.find(g => isTrue(g['isMainGuest'])) ?? guests.find(g => text(g['guestID']) === text(raw['guestID'])) ?? {}
  const name = nameOf(main) || text(raw['guestName'])
  const whole = STATUS[text(raw['status'])]
  const used = new Set<string>()
  const theirs = rows(raw['rooms'])
  const rooms = theirs.flatMap((r, i): MovedRoom[] => {
    const [from, to] = [dayIn(r['roomCheckIn']) ?? dayIn(raw['reservationCheckIn']), dayIn(r['roomCheckOut']) ?? dayIn(raw['reservationCheckOut'])]
    if (from === null || to === null || to <= from) return []
    // The prices of the whole booking are those of its only room.
    const rates = { ...(theirs.length === 1 && nightly(raw['detailedRates'])), ...nightly(r['detailedRoomRates']) }
    const prices: Cents[] = []
    for (let day = from; day < to && prices.length < 3700; day++) prices.push(Math.max(0, cents(rates[iso(day)], currency) ?? prices.at(-1) ?? 0))
    let own = first(r['subReservationID'], r['reservationRoomID']) || `${id}-${i + 1}`
    if (used.has(own)) own = `${own}/${i + 1}`
    used.add(own)
    const sleeps = text(r['guestName'])
    return [
      {
        id: own.slice(0, 60), type: text(r['roomTypeName']).slice(0, 200), room: NO_ROOM.test(text(r['roomName'])) ? null : text(r['roomName']).slice(0, 200) || null, from, to,
        // A booking that is cancelled as a whole has no other rooms.
        status: whole === 'cancelled' || whole === 'noshow' ? whole : (STATUS[text(r['roomStatus'])] ?? whole ?? 'booked'),
        people: Math.max(0, Math.round((number(r['adults']) ?? 0) + (number(r['children']) ?? 0))), prices, guest: sleeps === name ? '' : sleeps,
      },
    ]
  })
  if (!id || !rooms.length) return null
  const money = isRaw(raw['balanceDetailed']) ? raw['balanceDetailed'] : {}
  const total = cents(money['grandTotal'], currency) ?? cents(raw['total'], currency) ?? 0
  const paid = cents(money['paid'], currency) ?? total - (cents(raw['balance'], currency) ?? total)
  const eta = minutesIn(raw['estimatedArrivalTime'])
  const [source, other] = [first(raw['sourceName'], isRaw(raw['source']) && raw['source']['name']), text(raw['thirdPartyIdentifier'])]
  return {
    id: id.slice(0, 60), name, email: text(main['guestEmail']), phone: first(main['guestCellPhone'], main['guestPhone']), source,
    made: Math.max(0, momentIn(first(raw['dateCreatedUTC'], raw['dateCreated'])) ?? rooms[0]!.from * 86_400_000),
    ended: momentIn(first(raw['dateCancelledUTC'], raw['dateCancelled'])),
    // Somebody who comes at one in the morning belongs to the evening before.
    eta: eta === null ? null : eta < 240 ? eta + 1440 : eta,
    rooms, total: Math.max(0, total), paid: Math.max(0, paid),
    notes: [...(other ? [`Number at ${source || 'the travel site'}: ${other}`] : []), ...(text(raw['status']) === 'not_confirmed' ? ['Not confirmed yet in Cloudbeds.'] : [])],
  }
}
export const notesFrom = (raw: unknown): string[] => rows(raw).flatMap(n => (t => (t ? [t.slice(0, 5000)] : []))(text(n['reservationNote'])))

/** A room that is closed. room: its id over there. */
export interface Closed {
  room: string
  from: Day
  to: Day
  why: string
}
export const closedFrom = (raw: unknown): Closed[] =>
  rows(isRaw(raw) ? raw['roomBlocks'] : raw).flatMap(b => {
    const [from, to] = [dayIn(b['startDate']), dayIn(b['endDate'])]
    return from === null ? [] : rows(b['rooms']).flatMap(r => (id => (id ? [{ room: id, from, to: Math.max(from + 1, to ?? 0), why: text(b['roomBlockReason']).slice(0, 500) }] : []))(text(r['roomID'])))
  })
/** What one night costs, and how long somebody has to stay at least. type: its id over there. */
export interface Rated {
  type: string
  day: Day
  cents: Cents
  least: number
}
/** Their ordinary price of every night. Special offers have a name of their own, or follow another price. */
export function ratesFrom(raw: unknown, currency: string): Rated[] {
  const plain = new Map<string, Raw>()
  const rank = (r: Raw) => (text(r['promoCode']) ? 4 : 0) + (isTrue(r['isDerived']) ? 2 : 0) + (first(r['ratePlanNamePublic'], r['ratePlanID']) ? 1 : 0)
  for (const r of rows(raw)) {
    const type = text(r['roomTypeID'])
    const there = plain.get(type)
    if (type && (!there || rank(r) < rank(there))) plain.set(type, r)
  }
  return [...plain].flatMap(([type, r]) =>
    rows(r['roomRateDetailed']).flatMap(d => {
      const [day, price] = [dayIn(d['date']), cents(d['rateBase'], currency) ?? cents(d['rate'], currency) ?? cents(d['totalRate'], currency)]
      return day === null || !price || price < 0 ? [] : [{ type, day, cents: price, least: Math.min(365, Math.max(1, Math.round(number(d['minLos']) ?? 1))) }]
    }),
  )
}
/** What a night usually costs in each type: the price that most of the nights have. */
export function usualPrices(rates: readonly Rated[]): Map<string, Cents> {
  const nights = new Map<string, Map<Cents, number>>()
  for (const r of rates) (all => (all.set(r.cents, (all.get(r.cents) ?? 0) + 1), nights.set(r.type, all)))(nights.get(r.type) ?? new Map<Cents, number>())
  return new Map(
    [...nights].map(([type, all]) => {
      const most = Math.max(...all.values())
      // Where every night costs something else, it is the one in the middle.
      const often = [...all].filter(([, n]) => n === most).map(([cents]) => cents).sort((a, b) => a - b)
      return [type, often[(often.length - 1) >> 1]!]
    }),
  )
}
/** The names of the rooms that wait for somebody to clean them. */
export const dirtyFrom = (raw: unknown, hotel = ''): string[] => mine(rows(raw), hotel).filter(r => text(r['roomCondition']) === 'dirty').map(r => text(r['roomName'])).filter(Boolean)
