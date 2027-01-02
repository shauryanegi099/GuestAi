// A hotel in Cloudbeds that does not exist, answering as their documentation says they answer. Whoever has no key at hand can try with it how a hotel comes over, and the tests use it too. No question about it ever leaves this server.
import 'server-only'
import { iso, type Day } from '@/core/days'

interface TheirRoom { roomID: string; roomName: string; roomTypeID: string; roomTypeName: string; propertyID: string; maxGuests: number }
export interface TheirHotel {
  name: string
  today: Day
  types: { id: string; name: string; rate: number }[]
  rooms: TheirRoom[]
  reservations: Record<string, unknown>[]
  /** So many rows they give at a time, at most. */
  most: number
}
/** Always the same numbers for the same seed. */
const dice = (seed: number) => () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648)
const FIRST = ['Ann', 'Bo', 'Carla', 'Dilip', 'Elena', 'Finn', 'Grace', 'Hugo', 'Ines', 'Jun', 'Kofi', 'Lena', 'Marek', 'Nadia', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sven', 'Tara']
const LAST = ['Lee', 'Ek', 'Ruiz', 'Patel', 'Novak', 'Berg', 'Owusu', 'Sato', 'Moreau', 'Kaya', 'Silva', 'Brandt', 'Diaz', 'Hall', 'Ito', 'Jansen']
const two = (n: number) => (Math.round(n * 100) / 100)

/** floors with rooms 101 to 1xx and so on. Everybody has a room of their own for their nights, as in a real hotel. */
export function pretendHotel(today: Day, { name = 'Pine Lake Inn', floors = 2, each = 10, bookings = 200, seed = 7, most = 100 } = {}): TheirHotel {
  const roll = dice(seed)
  const pick = <T>(all: readonly T[]) => all[Math.floor(roll() * all.length)]!
  const types = [{ id: '901', name: 'King Room', rate: 98 }, { id: '902', name: 'Two Queens', rate: 112.5 }, { id: '903', name: 'Corner King (Lake View)', rate: 134 }]
  const rooms = Array.from({ length: floors * each }, (_, i): TheirRoom => {
    const [floor, n] = [Math.floor(i / each) + 1, (i % each) + 1]
    const t = types[n === each ? 2 : n % 2]!
    return { roomID: `${floor}${String(n).padStart(2, '0')}-9`, roomName: `${floor}${String(n).padStart(2, '0')}`, roomTypeID: t.id, roomTypeName: t.name, propertyID: '1', maxGuests: 2 }
  })
  /** The first free night of each room. They fill up one after the other, two thirds before today and one third after it. */
  const begin = today - Math.round((bookings / rooms.length) * 3.6 * 0.66)
  const free = new Map(rooms.map(r => [r.roomID, begin + Math.floor(roll() * 5)]))
  const reservations = Array.from({ length: bookings }, (_, i) => {
    const id = String(8_837_000_000 + i * 37)
    const many = i % 17 === 3 ? 2 : 1
    const mine = [...rooms].sort((a, b) => free.get(a.roomID)! - free.get(b.roomID)!).slice(0, many)
    const from = Math.max(...mine.map(r => free.get(r.roomID)!)) + (roll() < 0.4 ? Math.floor(roll() * 3) : 0)
    const nights = 1 + Math.floor(roll() * 5)
    const to = from + nights
    const over = to <= today
    const status = i % 23 === 5 ? 'canceled' : i % 41 === 7 ? 'no_show' : over ? 'checked_out' : from <= today ? 'checked_in' : i % 19 === 4 ? 'not_confirmed' : 'confirmed'
    const none = status === 'canceled' || status === 'no_show'
    if (!none) for (const r of mine) free.set(r.roomID, to)
    const [first, last] = [pick(FIRST), pick(LAST)]
    const guest = { guestID: `g${i}`, guestFirstName: first, guestLastName: last, guestName: `${first} ${last}`, guestEmail: i % 9 === 0 ? '' : `${first}.${last}@example.com`.toLowerCase(), guestPhone: i % 4 === 0 ? `+1 906 555 ${String(1000 + (i % 9000))}` : '', guestCellPhone: '', isMainGuest: true, isAnonymized: false }
    // Somebody who comes later has no room yet, sometimes.
    const bare = !over && from > today && i % 6 === 1
    const lines = mine.map((r, k) => {
      const rate = types.find(t => t.id === r.roomTypeID)!.rate
      const rates = Object.fromEntries(Array.from({ length: nights }, (_, n) => [iso(from + n), two(rate + ((from + n) % 7 > 4 ? 20 : 0))]))
      return {
        reservationRoomID: `${id}9${k}`, subReservationID: k ? `${id}-${k + 1}` : id, roomTypeID: r.roomTypeID, roomTypeName: r.roomTypeName, roomID: bare ? null : r.roomID, roomName: bare ? null : r.roomName,
        roomCheckIn: iso(from), roomCheckOut: iso(to), adults: String(1 + (i % 2)), children: String(i % 5 === 0 ? 1 : 0), roomStatus: none ? 'cancelled' : status === 'checked_in' ? 'in_house' : over ? 'checked_out' : 'not_checked_in', detailedRoomRates: rates, guestID: guest.guestID, guestName: k ? 'Sam Other' : guest.guestName,
      }
    })
    const subTotal = two(lines.reduce((n, r) => n + Object.values(r.detailedRoomRates).reduce((a, b) => a + b, 0), 0))
    const [taxesFees, additionalItems] = [two(subTotal * 0.1), i % 8 === 0 ? 12 : 0]
    const grandTotal = none ? 0 : two(subTotal + taxesFees + additionalItems)
    const paid = none ? 0 : over ? (i % 31 === 0 ? 0 : grandTotal) : i % 3 === 0 ? 50 : 0
    return {
      reservationID: id, propertyID: '1', guestID: guest.guestID, guestName: guest.guestName, status, isDeleted: false, dateCreatedUTC: `${iso(Math.min(from, today) - 2 - (i % 40))} 14:${String(i % 60).padStart(2, '0')}:00`, dateCancelledUTC: status === 'canceled' && i % 2 ? `${iso(Math.min(from, today) - 1)} 09:30:00` : null,
      reservationCheckIn: `${iso(from)} 00:00:00`, reservationCheckOut: `${iso(to)} 00:00:00`, estimatedArrivalTime: i % 7 === 0 ? '21:30' : null, total: grandTotal, balance: two(grandTotal - paid),
      sourceName: pick(['Booking.com (Hotel Collect Booking)', 'Expedia (Channel Collect Booking)', 'Website/Booking Engine', 'Walk-In', 'Phone']), thirdPartyIdentifier: i % 3 === 0 ? `BK${i}` : '', propertyCurrency: 'USD',
      balanceDetailed: { subTotal, additionalItems, taxesFees, grandTotal, paid }, guestList: { [guest.guestID]: guest }, rooms: lines,
    }
  })
  return { name, today, types, rooms, reservations, most }
}

/** Their usual envelope around one page of a list. most: they give no more than this at a time, whatever was asked for. */
const paged = (all: readonly unknown[], q: URLSearchParams, usual = 20, most = 100) => {
  const [page, size] = [Number(q.get('pageNumber') ?? 1), Math.min(most, Number(q.get('pageSize') ?? usual))]
  const data = all.slice((page - 1) * size, page * size)
  return { success: true, data, count: data.length, total: all.length }
}
export interface Answer {
  status: number
  body: unknown
}
const good = (body: unknown): Answer => ({ status: 200, body })
/** They understand the question and do not take it. */
export const refusal = (message: string): Answer => ({ status: 200, body: { success: false, message } })
/** It never gets as far as their program: what the door says to a key that it does not know, or that is not for this. */
export const atTheDoor = (status: 401 | 403): Answer => ({ status, body: { type: 'unknown', status, detail: status === 401 ? '401 UNAUTHORIZED' : '403 FORBIDDEN' } })

const PAGES = ['pageNumber', 'pageSize']
/** What their documentation names for each question. Whatever else is asked is a mistake of ours, and here it is one that somebody notices. */
const KNOWS: Record<string, readonly string[]> = {
  getHotelDetails: ['propertyID'],
  getRoomTypes: ['propertyIDs', 'roomTypeIDs', 'startDate', 'endDate', 'adults', 'children', 'ages', 'detailedRates', 'includeArchived', 'sort', ...PAGES],
  getRooms: ['propertyIDs', 'startDate', 'endDate', 'includeRoomRelations', ...PAGES],
  getReservationsWithRateDetails: ['resultsFrom', 'resultsTo', 'reservationCheckOutFrom', 'reservationCheckOutTo', 'includeDeleted', 'excludeStatuses', 'includeGuestsDetails', ...PAGES],
  getReservationNotes: ['reservationID'],
  getRoomBlocks: ['startDate', 'endDate', ...PAGES],
  getRatePlans: ['propertyIDs', 'roomTypeID', 'rateIDs', 'startDate', 'endDate', 'adults', 'children', 'ages', 'detailedRates', 'includePromoCode', 'includeSharedRooms', 'promoCode'],
  getHousekeepingStatus: PAGES,
  getTaxesAndFees: ['propertyID', 'includeDeleted', 'includeExpired', 'includeCustomItemTaxes', 'availableFor', 'sourceId', 'isRootSource', 'isHotelCollectBooking', 'productId', 'addonId'],
  getItems: ['propertyID', 'itemCategoryID'],
}
const tax = (more: object) => ({ type: 'tax', name: '', code: '', kind: null, amount: null, amountAdult: null, amountChild: null, amountRateBased: null, amountType: 'percentage', availableFor: ['rate'], feesCharged: [], taxesCharged: [], inclusiveOrExclusive: 'exclusive', exclusiveBase: 'gross', isDeleted: false, childId: null, expiredAt: null, roomTypes: null, dateRanges: null, lengthOfStaySettings: [], ...more })
/** The last one is only charged in summer, which a bill here does not know. */
const TAXES = [
  tax({ taxID: '61', name: 'State tax', amount: '6.0000', availableFor: ['rate', 'product'] }),
  tax({ taxID: '62', name: 'City assessment', amount: 4 }),
  tax({ taxID: '63', name: 'Beach fee', type: 'fee', feeID: '63', amountType: 'fixed', amount: '3.00', dateRanges: [{ range: '--06-01/--08-31', amount: '3.00' }] }),
]
const stateTax = (price: number) => ({ taxes: [{ taxName: 'State tax', taxValue: two(price * 0.06) }], totalTaxes: two(price * 0.06), fees: [], totalFees: 0, priceWithoutFeesAndTaxes: price, grandTotal: two(price * 1.06) })
const ITEMS = [
  { itemID: '81', itemType: 'mealplan', name: 'Breakfast', categoryName: 'Food', price: 12, stockInventory: false, ...stateTax(12) },
  { itemID: '82', itemType: 'service', name: 'Parking', categoryName: '', price: 8.5, stockInventory: false },
  { itemID: '83', itemType: 'service', name: 'Pet fee', categoryName: '', price: 20, stockInventory: false },
  { itemID: '84', itemType: 'service', name: 'Late checkout', categoryName: '', price: 0, stockInventory: false },
]
/** So many nights from today on have a price. In between the hotel is closed for a few weeks and has none. */
export const [PRICED, SHUT] = [250, [60, 97] as const]
/** They are as strict as the documentation of the real ones. small: a key that may read neither prices nor closed rooms. */
export function answerOf(h: TheirHotel, name: string, q: URLSearchParams, small: boolean): Answer {
  const day = (k: string) => Math.round(Date.parse(q.get(k) ?? '') / 86_400_000)
  const has = (...all: string[]) => all.every(k => q.get(k))
  const odd = [...q.keys()].find(k => !KNOWS[name]?.includes(k))
  if (odd) return refusal(`Unknown parameter ${odd}`)
  const period = ['startDate', 'endDate'].filter(k => q.has(k))
  if (period.some(k => Number.isNaN(day(k))) || (period.length === 2 && day('endDate') <= day('startDate'))) return refusal('Invalid dates')
  switch (name) {
    case 'getHotelDetails':
      return good({ success: true, data: { propertyID: '1', propertyName: h.name, propertyCurrency: { currencyCode: 'USD', currencySymbol: '$' }, propertyAddress: { propertyCity: 'Marquette' }, propertyPolicy: { propertyCheckInTime: '16:00:00', propertyCheckOutTime: '11:00:00' } } })
    case 'getRoomTypes': {
      // A price needs all four of them, and one alone is a question that nobody can answer.
      const rates = ['startDate', 'endDate', 'adults', 'children'].filter(k => q.has(k)).length
      if (rates && rates < 4) return refusal('Invalid rate parameters')
      return good(paged(h.types.map(t => ({ roomTypeID: t.id, propertyID: '1', roomTypeName: t.name, roomTypeNameShort: t.name.slice(0, 3), maxGuests: 2, adultsIncluded: 2, roomRate: rates ? t.rate : null, roomTypeUnits: 1, archivedAt: null })), q, 20, h.most))
    }
    case 'getRooms': {
      const p = paged(h.rooms, q, 20, h.most)
      return good({ ...p, data: [...new Set(p.data.map(r => (r as TheirRoom).propertyID))].map(propertyID => ({ propertyID, rooms: p.data.filter(r => (r as TheirRoom).propertyID === propertyID) })) })
    }
    case 'getReservationsWithRateDetails': {
      if (Number(q.get('pageSize') ?? 0) > 100) return refusal('The pageSize may not be more than 100')
      const bare = q.get('includeGuestsDetails') !== 'true'
      return good(paged(h.reservations.filter(r => (d => d >= (q.get('reservationCheckOutFrom') ?? '') && d <= (q.get('reservationCheckOutTo') ?? '9'))(String(r['reservationCheckOut']).slice(0, 10))).map(r => (bare ? { ...r, guestList: null } : r)), q, 100, h.most))
    }
    case 'getReservationNotes':
      if (!has('reservationID')) return refusal('The reservationID is missing')
      return good({ success: true, data: Number(q.get('reservationID')) % 2 ? [{ reservationNoteID: '1', userName: 'Kim', dateCreated: '2026-12-01 10:00:00', reservationNote: 'Would like a quiet room.' }] : [] })
    case 'getRoomBlocks': {
      if (small) return atTheDoor(403)
      if (!has('startDate', 'endDate') || day('endDate') - day('startDate') > 35) return refusal('The period may not be longer than 35 days')
      const [from, to] = [h.today + 300, h.today + 303]
      return good({ success: true, data: { propertyID: '1', roomBlocks: day('startDate') < to && day('endDate') >= from ? [{ roomBlockID: '5', roomBlockReason: 'New carpet', startDate: iso(from), endDate: iso(to), roomBlockType: 'out_of_service', rooms: [{ roomID: h.rooms[0]!.roomID, roomTypeID: '901' }] }] : [] } })
    }
    case 'getRatePlans': {
      if (small) return atTheDoor(403)
      if (!has('startDate', 'endDate')) return refusal('Invalid rate parameters')
      const costs = (d: Day) => d >= h.today && d < h.today + PRICED && !(d >= h.today + SHUT[0] && d < h.today + SHUT[1])
      const nights = Array.from({ length: day('endDate') - day('startDate') }, (_, i) => day('startDate') + i)
      if (!nights.some(costs)) return refusal('No rate found. Please verify roomTypeID or choose fewer number of guests.')
      const plan = (t: TheirHotel['types'][number], more: object, price: (d: Day) => number) => ({
        rateID: t.id, propertyID: '1', roomTypeID: t.id, ratePlanID: null, ratePlanNamePublic: null, promoCode: null, isDerived: false, ...more,
        ...(q.get('detailedRates') === 'true' && { roomRateDetailed: nights.map(d => ({ date: iso(d), rateBase: null, totalRate: costs(d) ? price(d) : 0, roomsAvailable: costs(d) ? 3 : 0, minLos: d % 30 === 0 ? 2 : 1 })) }),
      })
      return good({
        success: true,
        data: h.types.flatMap(t => [
          plan(t, { rateID: `${t.id}1`, ratePlanID: '71', ratePlanNamePublic: 'Breakfast included', isDerived: true }, () => t.rate * 2),
          ...(q.get('includePromoCode') === 'false' ? [] : [plan(t, { rateID: `${t.id}2`, promoCode: 'FRIENDS' }, () => t.rate / 2)]),
          plan(t, {}, d => t.rate + (d % 7 > 4 ? 20 : 0)),
        ]),
      })
    }
    case 'getHousekeepingStatus':
      if (Number(q.get('pageSize') ?? 0) > 5000) return refusal('The pageSize may not be more than 5000')
      return good(paged(h.rooms.map((r, i) => ({ ...r, roomCondition: i === 1 ? 'dirty' : 'clean', doNotDisturb: false })), q, 100, Math.max(h.most, 100)))
    case 'getTaxesAndFees':
      return small ? atTheDoor(403) : good({ success: true, data: TAXES, total: TAXES.length })
    case 'getItems':
      return small ? atTheDoor(403) : good({ success: true, data: ITEMS })
    default:
      return { status: 404, body: { type: 'unknown', status: 404, detail: '404 NOT_FOUND' } }
  }
}

/** It is a little behind everywhere on earth. Otherwise somebody would already be in the house who only arrives tomorrow. */
const BEHIND = 10 * 3_600_000
let made: TheirHotel | null = null
/** What Cloudbeds would answer to this question. The same hotel for everybody, all day long. */
export function practice(name: string, params: Record<string, string>): Response {
  const today = Math.floor((Date.now() - BEHIND) / 86_400_000)
  if (made?.today !== today) made = pretendHotel(today, { name: 'The Practice Inn' })
  const { status, body } = answerOf(made, name, new URLSearchParams(params), false)
  return Response.json(body, { status })
}
