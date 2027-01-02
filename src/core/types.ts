// Everything a hotel is made of. Each interface is one table in memory and one collection in MongoDB.
import type { Building, Side } from './building'
import type { Day, Minutes } from './days'
import type { Cents } from './money'

export type Id = string
export type Role = 'manager' | 'desk' | 'cleaner'
export type Clean = 'dirty' | 'cleaning' | 'clean' | 'checked'
export type RoomState = 'occupied' | 'available' | 'service' | 'closed'
export type BookingStatus = 'booked' | 'in' | 'out' | 'cancelled' | 'noshow'
export type LineKind = 'extra' | 'fee' | 'discount' | 'payment' | 'refund'
export type Rule = 'do' | 'ask' | 'never'
/** inside: somebody is in a room that should be empty. empty: nobody seems to live in a room that should be taken. */
export type NoticeKind = 'broken' | 'inside' | 'empty' | 'other'

/** What comes with every price for somebody else, such as a sales tax, or a fee of the hotel that every stay has. */
export interface Tax {
  id: Id
  name: string
  /** percent: of the price. night, person: for every night, and for every person and night. stay: once. */
  per: 'percent' | 'night' | 'person' | 'stay'
  /** Thousandths of a percent, so 8875 is 8.875%. Everything else is money. */
  amount: number
  /** It is in the price already. Otherwise it comes on top. */
  included: boolean
  /** The hotel keeps it. Taxes are charged on it too, and it stays when somebody pays no taxes. */
  fee: boolean
  rooms: boolean
  extras: boolean
  /** Only the first so many nights of a stay. null: all of them. */
  most: number | null
  /** Nights from <= night < until. null: it has no end yet. Nights that are over keep the taxes of their time. */
  from: Day
  until: Day | null
}
/** Something the hotel sells besides rooms. */
export interface Extra {
  id: Id
  name: string
  price: Cents
  /** both: for every person and night. */
  per: 'once' | 'night' | 'person' | 'both'
  /** Taxes on extras are charged on it. */
  taxed: boolean
  /** Guests can choose it when they book by themselves. */
  online: boolean
}
/** What stands on a bill and on the page where guests book. */
export interface Contact {
  address: string
  phone: string
  email: string
  /** The number of the hotel at the tax office. */
  taxNumber: string
}

export interface Hotel {
  id: Id
  name: string
  timezone: string
  currency: string
  checkInFrom: Minutes
  checkOutBy: Minutes
  /** Rooms are cleaned between these two times. At any other hour nobody can say when a room is ready. */
  cleanFrom: Minutes
  cleanUntil: Minutes
  /** The hotel day changes at this time, not at midnight. */
  dayStarts: Minutes
  building: Building
  /** Only the rules a manager changed. The rest are in the jobs. */
  rules: Record<string, Rule>
  /** What Guest AI may tell guests, such as when breakfast is. */
  facts: Record<string, string>
  taxes: readonly Tax[]
  extras: readonly Extra[]
  contact: Partial<Contact>
  /** The last hotel day that was opened. */
  openDay: Day
  /** Every how many days a room is cleaned while its guest stays. 0: only when somebody asks for it. */
  serviceEvery: number
  /** A clean room is given to a guest only after somebody else has looked at it. */
  secondLook: boolean
  /** Milliseconds between the demo's clock and the real one. 0 for a real hotel. */
  clockShift: number
  demo: boolean
  nextRef: number
}

export interface RoomType {
  id: Id
  name: string
  beds: string
  sleeps: number
  price: Cents
  cleanMinutes: Minutes
  position: number
}

export interface Room {
  id: Id
  number: string
  floor: number
  typeId: Id
  /** The types it had before, the oldest first, each until a day. Nights that are over stay with the type of their time. */
  earlier?: { typeId: Id; until: Day }[] | null
  wing: string
  side: Side
  slot: number
  clean: Clean
  /** When the cleaning began, if it is going on. */
  cleanSince: number | null
  /** Who said that it is clean. Where a second look is wanted, a cleaner cannot give it to their own work. */
  cleanedBy: Id | null
  cleanerId: Id | null
  /** Its place on the list of the cleaner. Below zero: somebody chose it to come first. */
  cleanOrder: number
  dnd: boolean
  /** The hotel day on which do not disturb was turned on. */
  dndSince: Day | null
  /** The first night for which it could be rented out. */
  since: Day
  /** The room is no longer rented out. Its history stays. */
  retired: boolean
  /** The first night without it, if it is retired. */
  until: Day | null
}

export interface Staff {
  id: Id
  name: string
  role: Role
  email: string
  active: boolean
  /** They went home on this hotel day. On the next one they are here again. */
  awayOn: Day | null
}

export interface Guest {
  id: Id
  name: string
  email: string
  phone: string
  /** Where they live, a state of the US or a country, see places.ts: "US-ME", "CA". Empty: nobody has said. */
  home: string
  /** Their personal details were removed for good. */
  forgotten: boolean
}

export interface Booking {
  id: Id
  /** The number people say on the phone. */
  ref: number
  guestId: Id
  status: BookingStatus
  typeId: Id
  from: Day
  to: Day
  people: number
  eta: Minutes | null
  source: string
  /** The agreed price of every night, starting with the night of `from`. Nights at the end that were given up are still in here. */
  prices: Cents[]
  idSeen: boolean
  madeAt: number
  inAt: number | null
  outAt: number | null
  /** When it was cancelled, or somebody wrote down that they did not come. */
  endedAt: number | null
  /** The day they were booked until, when they left on another one. A check-out by mistake is put right with it. */
  bookedTo: Day | null
  /** They left early, and the nights after that are not on the bill. */
  letOff: boolean
  /** They are at the hotel and cannot go into their room yet, since then. */
  waitingSince: number | null
  /** An agreed time for leaving, where it is not the usual one. */
  leaveBy: Minutes | null
  /** The number it has in the program or on the site that it came from, with the name of that in front: "Cloudbeds 8837261512". */
  outside: string | null
  /** Rooms that one party has booked together: the booking of whoever booked them. That one points to itself. */
  leadId: Id | null
  /** So many nights, from the first one, have their taxes on the bill already, because another program has worked them out. */
  taxedNights: number
  /** Why this guest pays no taxes. Empty for everybody else. */
  taxFree: string
}

/** One room for some nights: from <= night < to. For a booking, or closed for a reason. */
export interface Stay {
  id: Id
  roomId: Id
  bookingId: Id | null
  from: Day
  to: Day
  reason: string
}

/**
 * One entry on a bill. Above zero is owed by the guest, below zero is money received.
 * A fee is what the program asks, or lets go, because a booking ended without a stay. All fees disappear if the booking comes back. What a person wrote on the bill stays there.
 * Nothing is ever removed. A line is taken back by another one, and that one can be taken back too: then the first one counts again.
 */
export interface Line {
  id: Id
  bookingId: Id
  kind: LineKind
  text: string
  cents: Cents
  at: number
  by: string
  /** The line that this one takes back. */
  voids: Id | null
  /** The refund that made the bill smaller by this much. The two are only taken back together. */
  of: Id | null
  /** Taxes on extras are charged on it, those of the day it was written. */
  taxed: boolean
}

export interface Note {
  id: Id
  bookingId: Id
  text: string
  at: number
  by: string
}

/** Something somebody saw in a room, for the front desk. */
export interface Notice {
  id: Id
  roomId: Id
  kind: NoticeKind
  text: string
  at: number
  by: string
  done: boolean
}

export interface Enquiry {
  people: number
  from: Day
  to: Day
}

export interface Thread {
  id: Id
  guestId: Id | null
  name: string
  via: string
  open: boolean
  enquiry: Enquiry | null
  at: number
  /** The personal details in it were removed for good. */
  forgotten: boolean
}

export interface Message {
  id: Id
  threadId: Id
  from: 'guest' | 'hotel'
  text: string
  at: number
  by: string
}

/** Price and shortest stay for one room type on one night, where they differ from normal. */
export interface Rate {
  id: Id
  typeId: Id
  day: Day
  price: Cents | null
  minStay: number | null
}

export interface Tables {
  hotel: Hotel
  types: RoomType
  rooms: Room
  staff: Staff
  guests: Guest
  bookings: Booking
  stays: Stay
  lines: Line
  notes: Note
  notices: Notice
  threads: Thread
  messages: Message
  rates: Rate
}
export type Table = keyof Tables
export const TABLES = ['hotel', 'types', 'rooms', 'staff', 'guests', 'bookings', 'stays', 'lines', 'notes', 'notices', 'threads', 'messages', 'rates'] as const satisfies readonly Table[]
/** Rows here are never changed or removed. A mistake is answered by another row. */
export const APPEND_ONLY: ReadonlySet<Table> = new Set<Table>(['lines', 'messages'])

export type HotelData = { [T in Table]: Tables[T][] }

/** One row before and after. was null: new. now null: removed. currency: what the hotel counted in then, for a row with a price. */
export type Change = { [T in Table]: { t: T; id: Id; was: Tables[T] | null; now: Tables[T] | null; currency?: string } }[Table]

export interface Actor {
  id: Id
  name: string
  role: Role
}

/** One entry in the permanent record. */
export interface Entry {
  id: Id
  version: number
  at: number
  by: string
  via: 'hand' | 'ai' | 'clock'
  /** What the person said, when Guest AI did it. */
  asked: string
  lines: string[]
  jobs: string[]
  /** yes: can be undone. final: cannot, for example because a message was sent. undone: already was. undo: this entry undid another. */
  undo: 'yes' | 'final' | 'undone' | 'undo'
  /** The entry that this one took back. */
  undoes: Id | null
  /** Whose name that is. */
  byId?: Id | null
  /** The bookings, guests, conversations and rooms that it touched, the first ones when they are very many. */
  about?: Id[]
}

/** What a newer change has touched, so that an older one cannot be taken back. */
export interface Blocked {
  t: Table
  id: Id
  /** Only this of it. */
  key?: string
  /** It is about this booking. */
  booking?: Id
}

/** What every open screen hears when something was saved: one step from version - 1 to version. */
export interface Saved {
  version: number
  entries: Entry[]
  changes: Change[]
  /** Rows from long ago that this change needed. Screens that do not have them yet add them first. */
  more?: Change[]
}

export const CLEAN: Record<Clean, string> = { dirty: 'Needs cleaning', cleaning: 'Being cleaned', clean: 'Clean', checked: 'Clean and checked' }
export const STATUS: Record<BookingStatus, string> = { booked: 'Booked', in: 'Staying', out: 'Left', cancelled: 'Cancelled', noshow: 'Did not come' }
export const STATE: Record<RoomState, string> = { occupied: 'Occupied', available: 'Available', service: 'Being prepared', closed: 'Closed' }
export const ROLE: Record<Role, string> = { manager: 'Manager', desk: 'Front desk', cleaner: 'Housekeeping' }
/** What Guest AI does with a job under this rule, in the words that every page and the record use. */
export const RULE: Record<Rule, string> = { do: 'Does it, with undo', ask: 'Shows it and waits for yes', never: 'Never' }
export const SOURCES = ['Phone', 'Walk-in', 'Email', 'Hotel website', 'Booking.com', 'Expedia', 'Airbnb', 'Agoda', 'Travel agent'] as const
/** How far ahead rooms can be sold, in nights. */
export const HORIZON = 730
