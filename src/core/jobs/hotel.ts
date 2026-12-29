import { z } from 'zod'
import { placesOf, type Building } from '../building'
import { isTimezone, longDay, sayTime, zoneName } from '../days'
import { isLive, isOpen, momentAt, sameTaxes, type Look } from '../look'
import { isCurrency, money, mostOf, unitOf, type Cents } from '../money'
import { readBuilding } from '../plan'
import { readEmail, readName, readPhone, readRoomNumber, readText, roomsByNumber, tidy, tidyLines, type Read } from '../read'
import { ROLE, RULE, type Booking, type Change, type Contact, type Hotel, type Id, type Role, type Room, type Staff, type Tax } from '../types'
import { count, list, sameName, numbersText } from '../words'
import { andTakes, giveOut, job, joins, MANAGER, retyped, same, sentences, shareOut, tooMuch, zCents, zId, zText, type Job } from './kit'

/** What Guest AI may tell guests. The questions are fixed, the hotel writes the answers. */
export const FACTS: Record<string, string> = {
  breakfast: 'When and where is breakfast?',
  door: 'When does the front door lock, and how do late guests get in?',
  parking: 'Where can guests park, and what does it cost?',
  wifi: 'How do guests get on the wifi?',
  pets: 'Are pets allowed?',
  luggage: 'Can guests leave luggage before check-in or after check-out?',
  way: 'How do guests get to the hotel?',
}
const zMinutes = z.number().int().min(0, 'Choose a time of the day.').max(1439, 'Choose a time of the day.')
const zPlace = z.object({ wing: zId, floor: z.number().int().min(0).max(200), side: z.enum(['north', 'south', 'east', 'west']), slot: z.number().int().min(0).max(500) })
/** The number of the first booking of a new hotel. */
export const FIRST_REF = 1001
const zNewRoom = zPlace.extend({ number: zText, type: zId })
type NewRoom = z.output<typeof zNewRoom>
const zNewRooms = z.array(zNewRoom).max(2000, 'A hotel can have at most 2,000 rooms.')
export const placeKey = (p: { wing: string; floor: number; side: string; slot: number }) => `${p.wing}/${p.floor}/${p.side}/${p.slot}`
/** What is wrong with a list of rooms for a building, in one sentence. */
export function roomsError(rooms: readonly NewRoom[], building: Building, knows: (type: string) => boolean): string {
  const places = new Set(placesOf(building).map(placeKey))
  const numbers = roomsByNumber()
  const used = new Set<string>()
  for (const r of rooms) {
    const said = tidy(r.number.slice(0, 200))
    const read = readRoomNumber(r.number)
    if (!read.ok) return !said ? `A room on floor ${r.floor} has no number.` : rooms.length === 1 ? read.error : `"${said.slice(0, 30)}" is no room number. ${read.error}`
    const n = read.value
    const twin = numbers.get(n)
    if (twin) return sameNumber(twin.number, n) ? `Two rooms have the number ${n}.` : `The numbers ${twin.number} and ${n} look the same. Give one of the rooms another one.`
    if (!places.has(placeKey(r))) return `There is no place for ${n} in the building.`
    if (used.has(placeKey(r))) return `Two rooms are at the place of ${n}.`
    if (!knows(r.type)) return `Choose a room type for ${n}.`
    numbers.add({ number: n })
    used.add(placeKey(r))
  }
  return ''
}
const zBuilding = z.custom<Building>().transform((b, x) => {
  const r = readBuilding(b)
  if (r.ok) return r.value
  x.addIssue({ code: 'custom', message: r.error })
  return z.NEVER
})
/** Why a room cannot be taken out of the hotel yet. */
function inUse(l: Look, r: Room): string {
  const inside = l.guestIn(r.id)
  if (inside) return `${l.person(inside)} is staying in ${r.number}.`
  const next = l.ahead(r.id)
  const guests = next.flatMap(s => l.booking(s.bookingId) ?? [])
  if (guests.length) return `${r.number} has ${count(guests.length, 'booking')} ahead: ${list([...guests.slice(0, 3).map(b => `${l.person(b)} from ${l.day(b.from)}`), ...(guests.length > 3 ? [`${guests.length - 3} more`] : [])])}. Move ${guests.length === 1 ? 'it' : 'them'} first.`
  return next.length ? `${r.number} is closed for works. Open it first.` : ''
}
/** The first booking for more people than its room will sleep, when these rooms become others. */
function tooSmall(l: Look, rooms: readonly (readonly [Room, type: Id])[]): [Booking, Room] | null {
  for (const [r, type] of rooms) {
    if (type === r.typeId) continue
    const b = l.h.by('stays', 'room', r.id).map(s => (s.from < s.to && s.to > l.today ? l.booking(s.bookingId) : null)).find(b => b && b.people > l.type(type).sleeps)
    if (b) return [b, r]
  }
  return null
}
const retired = (l: Look, r: Room) => ({ retired: true, until: l.today, ...(r.clean === 'cleaning' && { clean: 'dirty' as const }), cleanerId: null, cleanOrder: 0, cleanSince: null, cleanedBy: null, dnd: false, dndSince: null })
const freshRoom = (l: Look, id: string, { number, type, ...place }: NewRoom): Room => ({ id, number: ok(readRoomNumber(number)), typeId: type, ...place, clean: 'clean', cleanSince: null, cleanedBy: null, cleanerId: null, cleanOrder: 0, dnd: false, dndSince: null, since: l.today, retired: false, until: null, earlier: null })
const ok = (r: Read<string>) => (r.ok ? r.value : '')

export const hotelName = (text: string) => readName(text, 'The hotel name', 80, { digits: true })

/** Everything guests may be told, once these answers are in. An empty answer removes the question. */
const factsWith = (l: Look, facts: Record<string, string>) => Object.fromEntries(Object.keys(FACTS).map(k => [k, tidyLines(facts[k] ?? l.hotel.facts[k] ?? '')] as const).filter(([, v]) => v))
const sameFacts = (l: Look, facts: Record<string, string>) => JSON.stringify(factsWith(l, facts)) === JSON.stringify(factsWith(l, {}))

/** How to reach the hotel, as it stands on a bill. */
export const CONTACT: { [K in keyof Contact]: { what: string; read(text: string): Read<string> } } = {
  address: { what: 'the address', read: t => readText(t.split('\n').map(tidy).filter(Boolean).join('\n'), 300, 'The address') },
  phone: { what: 'the phone number', read: t => readPhone(t) },
  email: { what: 'the email address', read: t => readEmail(t) },
  taxNumber: { what: 'the tax number', read: t => readText(tidy(t), 40, 'The tax number') },
}
/** An empty one takes it away. */
const contactWith = (h: Hotel, more: { [K in keyof Contact]?: string | undefined }): Partial<Contact> =>
  Object.fromEntries((Object.keys(CONTACT) as (keyof Contact)[]).flatMap(k => (t => (t ? [[k, t]] : []))(more[k] === undefined ? h.contact[k] : ok(CONTACT[k].read(more[k])))))

/** Why the currency has to stay, or empty. Bookings from more than two months ago are not in memory, but the counter has moved if there ever was one. In a hotel that is younger than that they were all taken back. */
const booked = (l: Look) =>
  l.h.all('bookings').length ? 'The currency cannot change once there are bookings.'
  : l.hotel.nextRef !== FIRST_REF && l.h.all('rooms').some(r => r.since < l.today - 60) ? 'This hotel had bookings before, so its currency has to stay. Set up a new hotel for another currency.'
  : ''
/** A price in another currency. The number that people see stays: $98.00 becomes ¥98. */
const asIn = (to: string, from: string, cents: Cents): Cents => Math.max(1, Math.round((cents / unitOf(from)) * unitOf(to)))
/** The currency before this change, if it is about that. */
const oldCurrency = (c: Change) => (c.t === 'hotel' && c.was && c.now && c.was.currency !== c.now.currency ? c.was.currency : '')
/** Changes from the record, with their prices in the currency of today. Whoever takes back the new currency itself gets the old prices as they were. */
export const inCurrency = (changes: readonly Change[], to: string): readonly Change[] =>
  changes.some(oldCurrency) ? changes : changes.map(c => {
    const from = c.currency ?? to
    if (from === to || (c.t !== 'types' && c.t !== 'rates')) return c
    const then = <R extends { price: Cents | null }>(r: R | null) => r && { ...r, price: r.price === null ? null : asIn(to, from, r.price) }
    return { ...c, currency: to, was: then(c.was), now: then(c.now) } as Change
  })
/** What costs something: every type, and the nights with a price of their own. */
const priced = (l: Look) => [...l.types, ...l.h.all('rates').flatMap(r => (r.price === null ? [] : [{ id: r.id, name: l.type(r.typeId).name, price: r.price }]))]
/** Extras, and the taxes that are a sum of money. */
const sums = (h: Hotel) => [...h.extras.map(x => ({ id: h.id, name: x.name, price: x.price })), ...h.taxes.flatMap(t => (t.per === 'percent' ? [] : [{ id: h.id, name: t.name, price: t.amount }]))]
/** Why the taxes cannot be these, or empty. Nights that are over keep theirs, and nobody who has left gets another bill. */
function taxesError(is: Look, changes: readonly Change[]): string {
  const c = changes.find(x => x.t === 'hotel' && x.was && x.now && !sameTaxes(x.was.taxes, x.now.taxes))
  if (c?.t !== 'hotel' || !c.was || !c.now) return ''
  const before = (all: readonly Tax[]) => all.flatMap(t => (t.from < is.today ? [{ ...t, name: '', until: t.until !== null && t.until < is.today ? t.until : null }] : []))
  if (!same(before(c.was.taxes), before(c.now.taxes))) return 'That tax was charged for nights that are over. Change it from tonight on instead.'
  for (const id of new Set(is.h.all('lines').flatMap(x => (x.taxed && x.at > is.now - 172_800_000 ? [x.bookingId] : [])))) {
    const b = is.booking(id)
    if (b && !isOpen(b) && is.bill(b).charged !== is.bill(b, c.was.taxes).charged) return `That would change the bill of ${is.person(b)}, who is not here any more. Let it count from ${is.day(is.today + 1)} on.`
  }
  return ''
}
const HOURS = 'Cleaning has to end after it begins.'
const ONE_ROOM = 'A hotel needs at least one room.'
/** Nights that are over stay with the type they were sold as. */
const inPast = (l: Look, type: Id) => l.h.all('rooms').some(r => r.earlier?.some(e => e.typeId === type))
const staysAs = (name: string) => `${name} appears in past bookings, so it has to stay.`
/** What has to be true of the hotel itself after every change, also when one was taken back. */
export function hotelError(is: Look, changes: readonly Change[]): string {
  const h = is.hotel
  if (h.cleanFrom >= h.cleanUntil) return HOURS
  if (!is.rooms.length && changes.some(c => c.t === 'rooms')) return ONE_ROOM
  const taxes = taxesError(is, changes)
  if (taxes) return taxes
  const gone = changes.flatMap(c => (c.t === 'types' && c.was && !c.now && inPast(is, c.id) ? [c.was.name] : []))[0]
  if (gone) return staysAs(gone)
  const done = new Set(changes.map(c => c.id))
  // A price from before another currency keeps its number, and that can be more than anybody may enter now.
  const dear = changes.some(c => c.t === 'types' || c.t === 'rates') && priced(is).find(p => done.has(p.id) && p.price > mostOf(h.currency))
  if (dear) return `${dear.name} would cost ${is.money(dear.price)}, and the most is ${is.money(mostOf(h.currency))}.`
  const other = changes.map(oldCurrency).find(Boolean)
  if (other) {
    const why = booked(is)
    if (why) return why
    // Every price has to change with it. One that somebody set in the meantime would become another number.
    const left = unitOf(other) === unitOf(h.currency) ? undefined : priced(is).find(p => !done.has(p.id))
    if (left) return `${left.name} got a price in ${other} since then. Change the currency in the hotel details instead.`
  }
  if (!changes.some(c => (c.t === 'hotel' ? !same(c.was?.building, c.now?.building) : c.t === 'rooms' && !!c.now && !c.now.retired && (!c.was || c.was.retired || placeKey(c.was) !== placeKey(c.now))))) return ''
  const places = new Set(placesOf(h.building).map(placeKey))
  const lost = is.rooms.find(r => !places.has(placeKey(r)))
  return lost ? `Room ${lost.number} would have no place in the building.` : ''
}

const [SLEEPS, TAKES] = ['A room sleeps 1 to 20 people.', 'Cleaning takes between 5 minutes and 8 hours.']
const typeFields = { name: zText, beds: zText, sleeps: z.number().int(SLEEPS), price: zCents, cleanMinutes: z.number().int(TAKES) }
type TypeFields = { name?: string; beds?: string; sleeps?: number; price?: number; cleanMinutes?: number }
export const typeName = (text: string) => readName(text, 'The name of the room type', 40, { numbers: true })
export const bedsOf = (text: string) => readText(tidy(text), 60, 'The description of the beds')
/** What will be stored of what was typed. The sentences say exactly that. */
const typeAs = <A extends TypeFields>(a: A) => ({ ...a, ...(a.name !== undefined && { name: ok(typeName(a.name)) }), ...(a.beds !== undefined && { beds: ok(bedsOf(a.beds)) }) })
const typeError = (l: Look, a: TypeFields, own?: string) => {
  if (a.name !== undefined) {
    const n = typeName(a.name)
    if (!n.ok) return n.error
    if (l.types.some(t => t.id !== own && sameName(t.name, n.value))) return `There is already a room type called ${n.value}.`
  }
  if (a.beds !== undefined) {
    const b = bedsOf(a.beds)
    if (!b.ok) return b.error
  }
  if (a.sleeps !== undefined && (a.sleeps < 1 || a.sleeps > 20)) return SLEEPS
  if (a.price !== undefined && a.price < unitOf(l.hotel.currency)) return `A price must be at least ${l.money(unitOf(l.hotel.currency))}.`
  const much = tooMuch(l, a.price ?? 0)
  if (much) return much
  return a.cleanMinutes !== undefined && (a.cleanMinutes < 5 || a.cleanMinutes > 480) ? TAKES : ''
}
const sameNumber = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const numberError = (number: string, others: { get(number: string): { number: string } | undefined }) => {
  const n = readRoomNumber(number)
  if (!n.ok) return n.error
  const twin = others.get(n.value)
  return !twin ? '' : sameNumber(twin.number, n.value) ? `There is already a room ${n.value}.` : `There is a room ${twin.number} already, and this looks the same.`
}
/** The number as it will be written, for a sentence. */
const numbered = (text: string) => ok(readRoomNumber(text)) || tidy(text)

/** What a new list of rooms does to the old one. A room with the same number stays the same room, with its bookings and its past. */
function rebuilt(l: Look, rooms: readonly NewRoom[]) {
  const old = roomsByNumber(l.rooms)
  const gone = new Set(l.rooms)
  const moved: [Room, NewRoom][] = []
  const added: NewRoom[] = []
  for (const r of rooms) {
    const was = old.get(numbered(r.number))
    if (!was || !gone.delete(was)) added.push(r)
    else if (placeKey(was) !== placeKey(r) || was.typeId !== r.type || was.number !== numbered(r.number)) moved.push([was, r])
  }
  return { gone: [...gone], moved, added }
}

/** Somebody on the team as they will be stored. An address that only differs in capitals is the same one. */
const staffAs = (s: Staff, a: { name?: string | undefined; role?: Role | undefined; email?: string | undefined; active?: boolean | undefined }) => {
  const email = a.email === undefined ? s.email : ok(readEmail(a.email))
  return { name: a.name === undefined ? s.name : ok(readName(a.name)), role: a.role ?? s.role, email: email.toLowerCase() === s.email.toLowerCase() ? s.email : email, active: a.active ?? s.active }
}
const cleans = (s: { role: Role; active: boolean }) => s.active && s.role === 'cleaner'

/** Browsers still send old names of time zones. */
const named = <T extends { timezone?: string | undefined }>(a: T): T => (a.timezone === undefined ? a : { ...a, timezone: zoneName(a.timezone) })

/** ", Corner king", where new rooms can be of several types. */
const typesOf = (l: Look, rooms: readonly { type: Id }[]) => (l.types.length > 1 ? `, ${list([...new Set(rooms.map(r => l.type(r.type).name))])}` : '')

export const hotelJobs = {
  setHotel: job({
    name: 'Change hotel details', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'what to change',
    help: 'Changes the name, the check-in and check-out times, between which hours rooms are cleaned (cleanFrom, cleanUntil), how often rooms are cleaned during a stay (serviceEvery: every so many days, 0 for only when asked), whether a clean room needs a second look before a guest gets it (secondLook), the facts that guests may be told, or the address, phone, email and tax number that stand on a bill (contact).',
    args: z.object({ name: zText.optional(), checkInFrom: zMinutes.optional(), checkOutBy: zMinutes.optional(), cleanFrom: zMinutes.optional(), cleanUntil: zMinutes.optional(), timezone: zText.optional(), currency: zText.optional(), serviceEvery: z.number().int().optional(), secondLook: z.boolean().optional(), facts: z.record(zText, zText).optional(), contact: z.object({ address: zText, phone: zText, email: zText, taxNumber: zText }).partial().optional() }),
    check(l, a) {
      const h = l.hotel
      if (a.name !== undefined) {
        const n = hotelName(a.name)
        if (!n.ok) return n.error
      }
      if (a.serviceEvery !== undefined && (a.serviceEvery < 0 || a.serviceEvery > 14)) return 'Rooms are cleaned every 1 to 14 days, or only when somebody asks.'
      if ((a.cleanFrom ?? h.cleanFrom) >= (a.cleanUntil ?? h.cleanUntil)) return HOURS
      if (a.timezone !== undefined && !isTimezone(a.timezone)) return 'Choose a time zone from the list.'
      if (a.currency !== undefined && a.currency !== h.currency) {
        const to = a.currency
        if (!isCurrency(to)) return 'Choose a currency from the list.'
        const why = booked(l)
        if (why) return why
        const dear = [...priced(l), ...sums(h)].find(p => asIn(to, h.currency, p.price) > mostOf(to))
        if (dear) return `${dear.name} costs ${l.money(dear.price)}, and the most in the new currency is ${money(mostOf(to), to)}. Change the price first.`
      }
      for (const [k, v] of Object.entries(a.facts ?? {})) {
        if (!Object.hasOwn(FACTS, k)) return 'I do not know that question.'
        const r = readText(v, 300, `The answer to "${FACTS[k]}"`)
        if (!r.ok && tidyLines(v)) return r.error
      }
      for (const [k, v] of Object.entries(a.contact ?? {}) as [keyof Contact, string][]) {
        const r = CONTACT[k].read(v)
        if (!r.ok && tidyLines(v)) return r.error
      }
      const { name, facts, contact, ...rest } = named(a)
      return (name === undefined || ok(hotelName(name)) === h.name) && (!facts || sameFacts(l, facts)) && (!contact || same(contactWith(h, contact), h.contact)) && Object.entries(rest).every(([k, v]) => v === undefined || v === h[k as keyof typeof h]) ? 'Nothing changed.' : ''
    },
    unusual(l, a) {
      const h = { ...l.hotel, ...(Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as typeof a) }
      const { today } = momentAt(h, l.now)
      const [out, missing] = today === l.today ? [0, 0] : [l.h.by('bookings', 'status', 'in').filter(b => b.to <= today).length, l.h.by('bookings', 'status', 'booked').filter(b => b.from < today).length]
      const then = [out ? `${count(out, 'guest is', 'guests are')} due out` : '', missing ? `${count(missing, 'guest has', 'guests have')} not come` : ''].filter(Boolean)
      const [type] = l.types
      return sentences(
        today === l.today ? '' : `The hotel day would be ${l.day(today)} instead of ${l.day(l.today)}${then.length ? `: ${list(then)}` : ''}.`,
        h.currency !== l.hotel.currency && type ? `Every price keeps its number: ${type.name} costs ${money(asIn(h.currency, l.hotel.currency, type.price), h.currency)} then, not ${l.money(type.price)}.` : '',
        h.checkOutBy > h.checkInFrom && (h.checkOutBy !== l.hotel.checkOutBy || h.checkInFrom !== l.hotel.checkInFrom) ? 'New guests could arrive before the old ones have left.' : '',
      )
    },
    say(l, raw) {
      const [h, a] = [l.hotel, named(raw)]
      const parts = [
        a.name !== undefined && ok(hotelName(a.name)) !== h.name ? `the name to ${ok(hotelName(a.name))}` : '',
        a.checkInFrom !== undefined && a.checkInFrom !== h.checkInFrom ? `check-in to ${sayTime(a.checkInFrom)}` : '',
        a.checkOutBy !== undefined && a.checkOutBy !== h.checkOutBy ? `check-out to ${sayTime(a.checkOutBy)}` : '',
        (a.cleanFrom ?? h.cleanFrom) !== h.cleanFrom || (a.cleanUntil ?? h.cleanUntil) !== h.cleanUntil ? `the hours for cleaning to ${sayTime(a.cleanFrom ?? h.cleanFrom)} until ${sayTime(a.cleanUntil ?? h.cleanUntil)}` : '',
        a.timezone !== undefined && a.timezone !== h.timezone ? `the time zone to ${a.timezone.split('/').pop()!.replace(/_/g, ' ')}` : '',
        a.currency !== undefined && a.currency !== h.currency ? `the currency to ${a.currency}` : '',
        a.serviceEvery !== undefined && a.serviceEvery !== h.serviceEvery ? `cleaning during a stay to ${a.serviceEvery === 0 ? 'only when somebody asks' : a.serviceEvery === 1 ? 'every day' : `every ${a.serviceEvery} days`}` : '',
        a.secondLook !== undefined && a.secondLook !== h.secondLook ? `the second look at clean rooms to ${a.secondLook ? 'on' : 'off'}` : '',
        a.facts && !sameFacts(l, a.facts) ? 'what guests are told' : '',
        ...(a.contact ? (Object.keys(CONTACT) as (keyof Contact)[]).map(k => ((contactWith(h, a.contact!)[k] ?? '') === (h.contact[k] ?? '') ? '' : CONTACT[k].what)) : []),
      ].filter(Boolean)
      return [`Change ${list(parts)}`, `Changed ${list(parts)}`]
    },
    run(w, a, l) {
      const { name, facts, contact, ...rest } = named(a)
      const [from, to] = [l.hotel.currency, a.currency ?? l.hotel.currency]
      w.set('hotel', l.hotel.id, { ...rest, ...(name !== undefined && { name: ok(hotelName(name)) }), ...(facts && { facts: factsWith(l, facts) }), ...(contact && { contact: contactWith(l.hotel, contact) }) })
      if (from === to) return
      for (const t of l.types) w.set('types', t.id, { price: asIn(to, from, t.price) })
      for (const r of l.h.all('rates')) if (r.price !== null) w.set('rates', r.id, { price: asIn(to, from, r.price) })
      const { taxes, extras } = l.hotel
      if (taxes.length || extras.length) w.set('hotel', l.hotel.id, { taxes: taxes.map(t => (t.per === 'percent' ? t : { ...t, amount: asIn(to, from, t.amount) })), extras: extras.map(x => ({ ...x, price: asIn(to, from, x.price) })) })
    },
  }),

  setRule: job({
    name: 'Change what Guest AI may do', group: 'Hotel', rule: 'never', locked: true, personOnly: true, who: MANAGER, needs: 'a manager',
    help: 'Only a manager can change what Guest AI may do.',
    args: z.object({ job: z.string().max(40), rule: z.enum(['do', 'ask', 'never']) }),
    check(l, a) {
      const j = lookUp(a.job)
      if (!j) return 'I do not know that job.'
      if (j.personOnly) return 'Only a person can ever do that.'
      if (j.locked && a.rule === 'do') return `"${j.name}" always waits for a person. It can only be made stricter.`
      return (l.hotel.rules[a.job] ?? j.rule) === a.rule ? 'That is already the rule.' : ''
    },
    say(_l, a) {
      const t = `"${lookUp(a.job)!.name}" to "${RULE[a.rule]}"`
      return [`Set ${t}`, `Set ${t}`]
    },
    run(w, a, l) {
      const rules = { ...l.hotel.rules }
      if (lookUp(a.job)!.rule === a.rule) delete rules[a.job]
      else rules[a.job] = a.rule
      w.set('hotel', l.hotel.id, { rules })
    },
  }),

  addType: job({
    name: 'Add a room type', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'a name, the beds, how many it sleeps and the price',
    help: 'Adds a kind of room, such as King or Two queens.',
    args: z.object(typeFields),
    check: (l, a) => typeError(l, a),
    say(l, a) {
      const t = `room type ${typeAs(a).name}, sleeps ${a.sleeps}, ${l.money(a.price)} a night`
      return [`Add ${t}`, `Added ${t}`]
    },
    run(w, a, l) {
      const id = w.id()
      w.add('types', { id, ...typeAs(a), position: Math.max(0, ...l.types.map(t => t.position)) + 1 })
      return id
    },
  }),

  setType: job({
    name: 'Change a room type', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'a room type and what changes',
    help: 'Changes the name, beds, how many it sleeps, the normal price or the cleaning time. Bookings keep their price.',
    args: z.object({ type: zId, ...z.object(typeFields).partial().shape }),
    check(l, { type, ...a }) {
      const t = l.h.get('types', type)
      if (!t) return 'I cannot find that room type.'
      return typeError(l, a, t.id) || (Object.entries(typeAs(a)).every(([k, v]) => v === undefined || v === t[k as keyof typeof t]) ? 'Nothing changed.' : '')
    },
    unusual(l, a) {
      const t = l.type(a.type)
      if (a.sleeps !== undefined && a.sleeps < t.sleeps) {
        const n = l.h.all('bookings').filter(b => b.typeId === t.id && isLive(b) && b.status !== 'out' && b.people > a.sleeps!).length
        if (n) return `${count(n, 'booking')} of this type ${n === 1 ? 'is' : 'are'} for more people.`
      }
      return a.price !== undefined && (a.price > 3 * t.price || a.price * 3 < t.price) ? `${l.money(a.price, true)} is far from the price until now, ${l.money(t.price, true)}.` : ''
    },
    say(l, raw) {
      const [t, a] = [l.type(raw.type), typeAs(raw)]
      const parts = [
        a.name !== undefined && a.name !== t.name ? `name ${a.name}` : '', a.beds !== undefined && a.beds !== t.beds ? `beds "${a.beds}"` : '',
        a.sleeps !== undefined && a.sleeps !== t.sleeps ? `sleeps ${a.sleeps}` : '', a.price !== undefined && a.price !== t.price ? `${l.money(a.price)} a night` : '',
        a.cleanMinutes !== undefined && a.cleanMinutes !== t.cleanMinutes ? `${a.cleanMinutes} minutes to clean` : '',
      ].filter(Boolean)
      return [`Change ${t.name}: ${parts.join(', ')}`, `Changed ${t.name}: ${parts.join(', ')}`]
    },
    run(w, { type, ...a }) {
      w.set('types', type, typeAs(a))
    },
  }),

  dropType: job({
    name: 'Remove a room type', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'a room type nobody uses',
    help: 'Only possible when no room and no booking has this type.',
    args: z.object({ type: zId }),
    check(l, a) {
      const t = l.h.get('types', a.type)
      if (!t) return 'I cannot find that room type.'
      const n = l.h.by('rooms', 'type', t.id).filter(r => !r.retired).length
      if (n) return `${count(n, 'room')} still ${n === 1 ? 'has' : 'have'} this type. Give ${n === 1 ? 'it' : 'them'} another one first.`
      return l.h.by('rooms', 'type', t.id).length || l.h.all('bookings').some(b => b.typeId === t.id) || inPast(l, t.id) ? staysAs(t.name) : ''
    },
    say(l, a) {
      const n = l.type(a.type).name
      return [`Remove room type ${n}`, `Removed room type ${n}`]
    },
    run(w, a, l) {
      for (const r of l.h.by('rates', 'type', a.type)) w.drop('rates', r.id)
      w.drop('types', a.type)
    },
  }),

  addRooms: job({
    name: 'Add rooms', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'numbers, types and places in the building',
    help: 'Adds rooms at free places in the building.',
    args: z.object({ rooms: zNewRooms.min(1, 'Choose at least one room.') }),
    check(l, a) {
      const e = roomsError(a.rooms, l.hotel.building, t => !!l.h.get('types', t))
      if (e) return e
      const [taken, there] = [new Set(l.rooms.map(placeKey)), roomsByNumber(l.rooms)]
      for (const r of a.rooms) {
        const twin = numberError(r.number, there)
        if (twin) return twin
        if (taken.has(placeKey(r))) return `There is already a room where ${numbered(r.number)} should go.`
      }
      return l.rooms.length + a.rooms.length > 2000 ? 'A hotel can have at most 2,000 rooms.' : ''
    },
    say(l, a) {
      const t = `${a.rooms.length === 1 ? 'room' : 'rooms'} ${numbersText(a.rooms.map(r => numbered(r.number)))}${typesOf(l, a.rooms)}`
      return [`Add ${t}`, `Added ${t}`]
    },
    run(w, a, l) {
      for (const r of a.rooms) w.add('rooms', freshRoom(l, w.id(), r))
    },
  }),

  setRoom: job({
    name: 'Change a room', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'a room and its new number or type',
    help: 'Changes the number or the type of a room.',
    args: z.object({ room: zId, number: zText.optional(), type: zId.optional() }),
    check(l, a) {
      const r = l.room(a.room)
      if (!r || r.retired) return 'I cannot find that room.'
      if (a.type !== undefined && !l.h.get('types', a.type)) return 'Choose a room type.'
      return (a.number === undefined ? '' : numberError(a.number, roomsByNumber(l.rooms.filter(x => x.id !== r.id)))) || ((a.number === undefined || numbered(a.number) === r.number) && (a.type ?? r.typeId) === r.typeId ? 'Nothing changed.' : '')
    },
    unusual(l, a) {
      const [b] = (a.type && tooSmall(l, [[l.room(a.room)!, a.type]])) || []
      return b ? `${l.who(b)} has this room for ${b.people} people.` : ''
    },
    say(l, a) {
      const r = l.room(a.room)!
      const parts = [a.number !== undefined && numbered(a.number) !== r.number ? `number ${numbered(a.number)}` : '', a.type && a.type !== r.typeId ? `type ${l.type(a.type).name}` : ''].filter(Boolean)
      return [`Change room ${r.number}: ${parts.join(', ')}`, `Changed room ${r.number}: ${parts.join(', ')}`]
    },
    run(w, a, l) {
      w.set('rooms', a.room, { ...(a.number !== undefined && { number: numbered(a.number) }), ...(a.type !== undefined && retyped(l, l.room(a.room)!, a.type)) })
    },
  }),

  dropRoom: job({
    name: 'Remove a room', group: 'Hotel', rule: 'ask', who: MANAGER, needs: 'a room nobody has booked',
    help: 'Takes a room out of the hotel for good. Its past stays in the reports.',
    args: z.object({ room: zId }),
    check(l, a) {
      const r = l.room(a.room)
      if (!r || r.retired) return 'I cannot find that room.'
      const e = inUse(l, r)
      if (e) return e
      return l.rooms.length === 1 ? ONE_ROOM : ''
    },
    say(l, a) {
      const n = l.room(a.room)!.number
      return [`Remove room ${n}`, `Removed room ${n}`]
    },
    run(w, a, l) {
      w.set('rooms', a.room, retired(l, l.room(a.room)!))
    },
  }),

  setBuilding: job({
    name: 'Change the building', group: 'Hotel', rule: 'ask', locked: true, who: MANAGER, needs: 'a manager and the new building',
    help: 'Changes the shape or the size of the building, and with it its rooms.',
    args: z.object({ building: zBuilding, rooms: zNewRooms.min(1, ONE_ROOM) }),
    check(l, a) {
      const e = roomsError(a.rooms, a.building, t => !!l.h.get('types', t))
      if (e) return e
      const { gone, moved, added } = rebuilt(l, a.rooms)
      for (const r of gone) {
        const why = inUse(l, r)
        if (why) return `The new building has no room ${r.number}. ${why}`
      }
      return !gone.length && !moved.length && !added.length && same(a.building, l.hotel.building) ? 'Nothing changed.' : ''
    },
    unusual(l, a) {
      const [b, r] = tooSmall(l, rebuilt(l, a.rooms).moved.map(([r, now]) => [r, now.type])) ?? []
      return b && r ? `${l.who(b)} has room ${r.number} for ${b.people} people.` : ''
    },
    say(l, a) {
      const { gone, moved, added } = rebuilt(l, a.rooms)
      const others = l.types.flatMap(t => {
        const rooms = moved.filter(([r, now]) => now.type === t.id && r.typeId !== t.id).map(([r]) => r.number)
        return rooms.length ? [`${rooms.length > 6 ? `${rooms.length} rooms` : `${rooms.length === 1 ? 'room' : 'rooms'} ${list(rooms)}`} ${rooms.length === 1 ? 'becomes' : 'become'} ${t.name}`] : []
      })
      const parts = [count(a.building.floors, 'floor'), count(a.rooms.length, 'room'), added.length ? `${added.length} new (${numbersText(added.map(r => numbered(r.number)))}${typesOf(l, added)})` : '', gone.length ? `${gone.length} removed (${numbersText(gone.map(r => r.number))})` : '', ...others].filter(Boolean)
      return [`Change the building: ${parts.join(', ')}`, `Changed the building: ${parts.join(', ')}`]
    },
    run(w, a, l) {
      const { gone, moved, added } = rebuilt(l, a.rooms)
      w.set('hotel', l.hotel.id, { building: a.building })
      for (const r of gone) w.set('rooms', r.id, retired(l, r))
      for (const [r, { number, type, ...place }] of moved) w.set('rooms', r.id, { number: numbered(number), ...place, ...retyped(l, r, type) })
      for (const r of added) w.add('rooms', freshRoom(l, w.id(), r))
    },
  }),

  addStaff: job({
    name: 'Add a colleague', group: 'Hotel', rule: 'ask', locked: true, who: MANAGER, needs: 'a name and what they do',
    help: 'Adds somebody to the team. They can sign in after a manager has given them a link from the settings. role: manager, desk (front desk) or cleaner (housekeeping).',
    args: z.object({ name: zText, role: z.enum(['manager', 'desk', 'cleaner']), email: zText.default('') }),
    check(l, a) {
      const n = readName(a.name)
      if (!n.ok) return n.error
      const e = readEmail(a.email)
      if (!e.ok) return e.error
      const twin = l.h.all('staff').find(s => s.active && (sameName(s.name, n.value) || (e.value && s.email.toLowerCase() === e.value.toLowerCase())))
      return twin ? (sameName(twin.name, n.value) ? `Somebody called ${twin.name} is already on the team. Add a last name or initial.` : `${twin.name} already uses that email address.`) : ''
    },
    say(l, a) {
      const t = `${ok(readName(a.name))} as ${ROLE[a.role].toLowerCase()}${a.role === 'cleaner' ? andTakes(l, null) : ''}`
      return [`Add ${t}`, `Added ${t}`]
    },
    run(w, a, l) {
      const id = w.id()
      w.add('staff', { id, name: ok(readName(a.name)), role: a.role, email: ok(readEmail(a.email)), active: true, awayOn: null })
      if (a.role === 'cleaner') joins(w, l, id)
      return id
    },
  }),

  setStaff: job({
    name: 'Change a colleague', group: 'Hotel', rule: 'ask', locked: true, who: MANAGER, needs: 'a person and what changes',
    help: 'Changes the name, the email address or the work of a colleague. active false: they no longer work here.',
    args: z.object({ staff: zId, name: zText.optional(), role: z.enum(['manager', 'desk', 'cleaner']).optional(), email: zText.optional(), active: z.boolean().optional() }),
    check(l, a) {
      const s = l.h.get('staff', a.staff)
      if (!s) return 'I cannot find that person.'
      for (const r of [a.name === undefined ? null : readName(a.name), a.email === undefined ? null : readEmail(a.email)]) if (r && !r.ok) return r.error
      const next = staffAs(s, a)
      const twin = next.active && l.h.all('staff').find(o => o.id !== s.id && o.active && (sameName(o.name, next.name) || (next.email && o.email.toLowerCase() === next.email.toLowerCase())))
      if (twin) return sameName(twin.name, next.name) ? `Somebody called ${twin.name} is already on the team. Add a last name or initial.` : `${twin.name} already uses that email address.`
      const manages = (x: { role: Role; active: boolean }) => x.active && x.role === 'manager'
      if (manages(s) && !manages(next) && l.h.all('staff').filter(manages).length === 1) return `${s.name} is the only manager. Make somebody else a manager first.`
      return next.name === s.name && next.role === s.role && next.email === s.email && next.active === s.active ? 'Nothing changed.' : ''
    },
    say(l, a) {
      const s = l.h.get('staff', a.staff)!
      if (a.active === false && s.active) return [`Remove ${s.name} from the team`, `Removed ${s.name} from the team`]
      const next = staffAs(s, a)
      const parts = [next.active && !s.active ? 'back on the team' : '', next.name !== s.name ? `name ${next.name}` : '', next.role !== s.role ? ROLE[next.role].toLowerCase() : '', next.email !== s.email ? (next.email ? 'new email address' : 'no email address') : ''].filter(Boolean)
      const t = `${s.name}: ${parts.join(', ')}${cleans(next) && !cleans(s) ? andTakes(l, s.id) : ''}`
      return [`Change ${t}`, `Changed ${t}`]
    },
    run(w, { staff, ...a }, l) {
      const s = l.h.get('staff', staff)!
      const next = staffAs(s, a)
      w.set('staff', staff, next)
      if (!cleans(next)) shareOut(w, l, staff)
      else if (!cleans(s)) joins(w, l, staff)
    },
  }),

  newDay: job({
    name: 'Start a new hotel day', group: 'Hotel', rule: 'never', personOnly: true, final: 'A new day cannot be taken back.', who: MANAGER, needs: 'the clock',
    help: 'Happens by itself every morning.',
    args: z.object({}),
    check: l => (l.hotel.openDay === l.today ? 'This day has already started.' : ''),
    say: l => (l.hotel.openDay > l.today ? [`Go back to ${longDay(l.today)}`, `Went back to ${longDay(l.today)}`] : [`Start ${longDay(l.today)}`, `Started ${longDay(l.today)}`]),
    run(w, _a, l) {
      const before = l.hotel.openDay
      w.set('hotel', l.hotel.id, { openDay: l.today })
      // The time zone was wrong, or a clock was. Nothing is done twice, but the next morning has to start like every other.
      if (before > l.today) return
      for (const room of l.rooms) {
        const b = l.guestIn(room.id)
        const works = !b && !l.closedOn(room.id) && l.h.by('stays', 'room', room.id).some(s => s.bookingId === null && s.from < s.to && s.to > before && s.to <= l.today)
        const dirty = works || (!!b && b.to > l.today && l.serviceDue(b)) || room.clean === 'dirty' || room.clean === 'cleaning'
        w.set('rooms', room.id, { clean: dirty ? 'dirty' : room.clean, cleanSince: null, cleanedBy: dirty ? null : room.cleanedBy, cleanerId: null, cleanOrder: 0 })
      }
      giveOut(w)
    },
  }),
}

// Filled by the list of all jobs, which imports this file.
let lookUp: (name: string) => Job | undefined = () => undefined
export const connect = (find: typeof lookUp) => {
  lookUp = find
}
