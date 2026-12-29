// The list of jobs as Claude sees it. Claude writes "207", "2026-12-27" and "112.50", as people do. Here that becomes the ids, days and cents the jobs work with. Nothing is guessed: what does not fit is refused with a sentence that says why.
import { z } from 'zod'
import { fromIso, iso, weekday, type Day } from '@/core/days'
import { JOBS, jobOf, type JobName, type Step } from '@/core/jobs'
import { taxesNow } from '@/core/jobs/costs'
import { FACTS } from '@/core/jobs/hotel'
import type { Look } from '@/core/look'
import { unitOf } from '@/core/money'
import { readMoney, readPercent, readRate } from '@/core/read'
import { taxText } from '@/core/tax'
import type { Id, Role } from '@/core/types'
import { list, sameName, searchKey } from '@/core/words'
import { buildingWith, FORMS, MOST_FLOORS, MOST_ON_FLOOR, numbersIn, roomsWith, SHARED_PARTS } from '../house'

/** Claude named something that is not there or cannot be read. The message goes back to Claude. */
export class Unclear extends Error {}

type Json = Record<string, unknown>
type Kind = 'booking' | 'guest' | 'room' | 'type' | 'staff' | 'tax' | 'extra' | 'day' | 'money' | 'rate' | 'time'
/** What a detail of a job is, by its name. Details with a fixed list of words, such as clean.to, are left alone. */
const KIND: Record<string, Kind> = {
  booking: 'booking', a: 'booking', b: 'booking', guest: 'guest', room: 'room', type: 'type', staff: 'staff', tax: 'tax', extra: 'extra', from: 'day', to: 'day', until: 'day',
  cents: 'money', fee: 'money', price: 'money', amount: 'rate', eta: 'time', leaveBy: 'time', checkInFrom: 'time', checkOutBy: 'time', cleanFrom: 'time', cleanUntil: 'time',
}
const HOW: Record<Kind, string> = {
  booking: 'Booking number', guest: 'Number of a booking of this guest',
  room: 'Room number', type: 'Name of the room type', staff: 'Name of the colleague',
  tax: 'Name of the tax or fee, as this hotel calls it', extra: 'Name of the extra, as this hotel calls it',
  day: 'YYYY-MM-DD', money: 'Amount in the currency of the hotel, like 112.50', time: 'HH:MM, 24 hours',
  rate: 'With per percent the percentage, like 8.875. Otherwise an amount in the currency of the hotel, like 3.50',
}
/** A fee is money when a booking is cancelled, and yes or no when it is about a tax. */
const kindOf = (name: JobName, key: string, p: Json): Kind | undefined => {
  const { main } = partsOf(p)
  return SPECIAL[name] || main['enum'] || main['type'] === 'boolean' ? undefined : KIND[key]
}

/** Details that Claude passes on as it got them. */
const IDS: Record<string, string> = { thread: 'Id of the conversation, from messages or booking', notice: 'Id of the report, from rooms or cleaning', line: 'Id of the line on the bill, from booking' }

// ---- reading what Claude wrote
const NUMBER = /^#?(\d{1,9})$/
const link = (text: string) => /^step ?([1-9]\d?)$/i.exec(text)?.[1]
export function bookingBy(l: Look, text: string) {
  const ref = Number(NUMBER.exec(text.trim())?.[1])
  const b = l.h.all('bookings').find(b => b.ref === ref)
  if (!b) throw new Unclear(`There is no booking ${text}. Find the guest first.`)
  return b
}
export function roomBy(l: Look, text: string) {
  const r = l.roomNumbered(text.replace(/^(room|#) ?/i, ''))
  if (!r) throw new Unclear(`There is no room ${text}.`)
  return r
}
export function typeBy(l: Look, text: string) {
  const t = l.types.find(t => searchKey(t.name) === searchKey(text))
  if (!t) throw new Unclear(`There is no room type "${text}". There is ${list(l.types.map(t => t.name))}.`)
  return t
}
function staffBy(l: Look, text: string) {
  const team = l.h.all('staff').filter(s => s.active)
  const q = searchKey(text)
  const hits = team.filter(s => searchKey(s.name) === q)
  const [s, other] = hits.length ? hits : team.filter(s => searchKey(s.name).split(' ').includes(q))
  if (!s || other) throw new Unclear(other ? `More than one colleague is called ${text}.` : `Nobody called ${text} works here.`)
  return s
}
/** One that was changed for later nights is there twice. Then the newer one is meant. */
function taxBy(l: Look, text: string) {
  const t = taxesNow(l).findLast(t => sameName(t.name, text) || searchKey(taxText(t, l.hotel.currency)) === searchKey(text))
  if (!t) throw new Unclear(`There is no tax or fee "${text}". ${taxesNow(l).length ? `There is ${list([...new Set(taxesNow(l).map(t => t.name))])}.` : 'None is set up.'}`)
  return t
}
function extraBy(l: Look, text: string) {
  const x = l.hotel.extras.find(x => sameName(x.name, text))
  if (!x) throw new Unclear(`"${text}" is not on the list of extras. ${l.hotel.extras.length ? `There is ${list(l.hotel.extras.map(x => x.name))}.` : 'The list is empty.'}`)
  return x
}
function rateBy(text: string) {
  const p = readRate(text)
  if (!p.ok) throw new Unclear(p.error)
  return p.value
}
export function dayBy(l: Look, text: string): Day {
  const d = fromIso(text.trim())
  if (d === null) throw new Unclear(`${text} is not a date. Write it like ${iso(l.today)}.`)
  return d
}
function moneyBy(l: Look, text: string, min: number) {
  const m = readMoney(text, l.hotel.currency, { min })
  if (!m.ok) throw new Unclear(m.error)
  return m.value
}
function timeBy(text: string) {
  const [, h, m] = /^(\d{1,2}):(\d\d)$/.exec(text.trim()) ?? []
  const minutes = Number(h) * 60 + Number(m)
  if (!(minutes < 1440 && Number(m) < 60)) throw new Unclear(`${text} is not a time. Write it like 14:30.`)
  return minutes
}
/** When somebody arrives. Half past midnight belongs to the evening before. */
export const etaBy = (l: Look, text: string) => (t => (t < l.hotel.dayStarts ? t + 1440 : t))(timeBy(text))
function valueOf(l: Look, key: string, kind: Kind, value: unknown, all: Json = {}): unknown {
  if (typeof value === 'number') value = String(value)
  if (typeof value !== 'string') throw new Unclear(`${key}: ${HOW[kind]}.`)
  const made = kind === 'booking' || kind === 'guest' ? link(value) : undefined
  if (made) return `#${made}`
  switch (kind) {
    case 'booking': return bookingBy(l, value).id
    case 'guest': return bookingBy(l, value).guestId
    case 'room': return roomBy(l, value).id
    case 'type': return typeBy(l, value).id
    case 'staff': return staffBy(l, value).id
    case 'tax': return taxBy(l, value).id
    case 'extra': return extraBy(l, value).id
    case 'rate': return all['per'] === 'percent' ? rateBy(value) : moneyBy(l, value, 1)
    case 'day': return dayBy(l, value)
    case 'money': return moneyBy(l, value, key === 'fee' ? 0 : 1)
    case 'time': return key === 'eta' ? etaBy(l, value) : timeBy(value)
  }
}

// ---- many nights at once: Claude says which ones, not each of them
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const nights = {
  types: z.array(z.string()).min(1).describe('Names of the room types, or ["all"]'),
  from: z.string().describe('The first night, YYYY-MM-DD'),
  until: z.string().describe('The last night, YYYY-MM-DD'),
  only: z.array(z.enum(WEEK)).optional().describe('Only these nights of the week. fri is the night from Friday to Saturday.'),
}
function nightsBy(l: Look, a: { types: string[]; from: string; until: string; only?: string[] | undefined }) {
  const types = a.types.some(t => searchKey(t) === 'all') && !l.types.some(t => searchKey(t.name) === 'all') ? [...l.types] : a.types.map(t => typeBy(l, t))
  const [from, until] = [dayBy(l, a.from), dayBy(l, a.until)]
  if (until < from) throw new Unclear('until is before from.')
  if (until - from > 800) throw new Unclear('That is too many nights.')
  const days = Array.from({ length: until - from + 1 }, (_, i) => from + i).filter(d => !a.only?.length || a.only.includes(WEEK[weekday(d)]!))
  if (!days.length) throw new Unclear('None of those nights is on that day of the week.')
  return { types: types.map(t => t.id), days }
}
function priceBy(l: Look, now: number, change: string): number {
  const [, sign, rest, percent] = /^([+-])\s*([\d.,]+)\s*(%?)$/.exec(change.trim()) ?? []
  if (!sign || !rest) throw new Unclear('change is like "+10%", "-15%" or "+20.00".')
  const unit = unitOf(l.hotel.currency)
  if (!percent) return now + (sign === '-' ? -1 : 1) * moneyBy(l, rest, 1)
  const p = readPercent(rest, 1000)
  if (!p.ok) throw new Unclear(p.error)
  return Math.round((now * (100 + (sign === '-' ? -p.value : p.value))) / 100 / unit) * unit
}
/** The type of new rooms: the one that was named, or the only one there is. */
function newType(l: Look, text: string | undefined): Id {
  if (text !== undefined) return typeBy(l, text).id
  if (l.types.length === 1) return l.types[0]!.id
  throw new Unclear(`type is missing: what the new rooms are. There is ${list(l.types.map(t => t.name))}.`)
}
const stepOr = (s: Step | string): Step => {
  if (typeof s === 'string') throw new Unclear(s)
  return s
}
/** What a description turns out to be, when that can be another job. */
class Whole {
  constructor(readonly step: Step) {}
}
/** A job that is described to Claude in another way than the program uses it. */
const special = <S extends z.ZodType>(help: string, args: S, turn: (l: Look, a: z.output<S>) => unknown) => ({ help, args, turn: turn as (l: Look, a: unknown) => unknown })
const SPECIAL: Partial<Record<JobName, ReturnType<typeof special>>> = {
  setPrice: special(
    'Sets the price of nights. Give either price or change. price null: back to the usual price of the room type. Bookings that exist keep their price.',
    z.object({ ...nights, price: z.string().nullable().optional().describe('The new price for each night, like 112.50'), change: z.string().optional().describe('"+10%", "-15%" or "+20.00", counted from the price each night has now') }),
    (l, a) => {
      const { types, days } = nightsBy(l, a)
      if ((a.price === undefined) === (a.change === undefined)) throw new Unclear('Give either price or change.')
      const fixed = typeof a.price === 'string' ? moneyBy(l, a.price, 1) : null
      return { cells: types.flatMap(type => days.map(day => ({ type, day, cents: a.change === undefined ? fixed : priceBy(l, l.price(type, day), a.change) }))) }
    },
  ),
  minStay: special(
    'Guests who arrive on these nights must stay at least this many nights. 1 means no limit.',
    z.object({ ...nights, nights: z.number().int() }),
    (l, a) => ({ ...nightsBy(l, a), nights: a.nights }),
  ),
  agree: special(
    jobOf('agree')!.help.replace('cents:', 'price:'),
    z.object({ booking: z.string().describe(HOW.booking), price: z.string().describe('The new price of each of these nights, like 90.00. 0 for a free night'), nights: z.array(z.string()).nullable().optional().describe('Which nights, YYYY-MM-DD. null: all of them') }),
    (l, a) => ({ booking: valueOf(l, 'booking', 'booking', a.booking), cents: moneyBy(l, a.price, 0), ...(a.nights !== undefined && { nights: a.nights && a.nights.map(d => dayBy(l, d)) }) }),
  ),
  addRooms: special(
    'Adds rooms by their numbers. The program finds their places. If the building has no place for them, it gets longer or higher.',
    z.object({ numbers: z.array(z.string()).min(1).max(400).describe('Room numbers, or stretches of them like "401-420"'), type: z.string().optional().describe('Name of the room type of all of them. Use one step for each type') }),
    (l, a) => {
      const numbers = numbersIn(a.numbers)
      if (typeof numbers === 'string') throw new Unclear(numbers)
      return new Whole(stepOr(roomsWith(l, numbers, newType(l, a.type))))
    },
  ),
  setBuilding: special(
    'Changes the size or the shape of the building in the 3D model. Give only what changes. Rooms that have a place in the new building keep number, type and guests. To add rooms with certain numbers use addRooms.',
    z.object({
      floors: z.number().int().min(1).max(MOST_FLOORS).optional().describe('How many floors with rooms'), rooms_per_floor: z.number().int().min(1).max(MOST_ON_FLOOR).optional().describe('On the fullest floor'),
      shape: z.enum(FORMS as unknown as [string, ...string[]]).optional().describe('Replaces a building that was drawn for this hotel'), roof: z.enum(['pitched', 'flat']).optional(),
      parts: z.array(z.string()).optional().describe(`What else is in it, all of them: ${SHARED_PARTS.join(', ')}`), numbers: z.enum(['sides', 'order']).optional().describe('Gives all rooms new numbers. sides: odd on one side, even on the other. order: round the floor'),
      type: z.string().optional().describe('Name of the room type of new rooms'),
    }),
    (l, { type, parts, shape, ...a }) => {
      const strange = parts?.find(p => !(SHARED_PARTS as readonly string[]).includes(p))
      if (strange) throw new Unclear(`parts can be ${list([...SHARED_PARTS])}.`)
      const usual = [...l.types].sort((x, y) => l.rooms.filter(r => r.typeId === y.id).length - l.rooms.filter(r => r.typeId === x.id).length)[0]
      return new Whole(stepOr(buildingWith(l, { ...a, parts: parts as (typeof SHARED_PARTS)[number][] | undefined, shape: shape as (typeof FORMS)[number] | undefined }, type === undefined ? (usual?.id ?? '') : typeBy(l, type).id)))
    },
  ),
}

// ---- the list
/** Who may do what, what is gone for good, and the building itself. A person must have read every word of these, so they never stand far down in a long plan. */
export const WEIGHTY: ReadonlySet<string> = new Set<JobName>(['setStaff', 'forget', 'setBuilding'])
/** What somebody with this role can ask Claude to do. */
export const jobsFor = (role: Role): JobName[] => (Object.keys(JOBS) as JobName[]).filter(name => {
  const j = jobOf(name)!
  return j.who.includes(role) && !j.personOnly
})
/** What this person may not do, in the words of the program. */
export const jobsOfOthers = (role: Role) => (Object.keys(JOBS) as JobName[]).flatMap(name => (jobOf(name)!.who.includes(role) || name === 'newDay' ? [] : [jobOf(name)!.name]))
/** What only a person can do, in the words of the program. */
export const personJobs = (role: Role) => (Object.keys(JOBS) as JobName[]).flatMap(name => {
  const j = jobOf(name)!
  return j.who.includes(role) && j.personOnly && name !== 'newDay' ? [j.name] : []
})

const known = new Map<JobName, { properties: Record<string, Json>; required: string[] }>()
function schemaOf(name: JobName) {
  let s = known.get(name)
  if (!s) {
    const { properties = {}, required = [] } = z.toJSONSchema(SPECIAL[name]?.args ?? jobOf(name)!.args, { io: 'input', unrepresentable: 'any' }) as { properties?: Record<string, Json>; required?: string[] }
    known.set(name, (s = { properties, required }))
  }
  return s
}
const partsOf = (p: Json) => {
  const all = (p['anyOf'] as Json[] | undefined) ?? [p]
  return { main: all.find(x => x['type'] !== 'null') ?? {}, empty: all.some(x => x['type'] === 'null') }
}
/** One detail of a job, for Claude: short, and in the words above. */
function detail(name: JobName, key: string, p: Json): Json {
  const { main, empty } = partsOf(p)
  const kind = kindOf(name, key, p)
  const says = [kind ? HOW[kind] : !SPECIAL[name] && Object.hasOwn(IDS, key) ? IDS[key] : key === 'facts' ? `Only the ones that change, by these names: ${Object.keys(FACTS).join(', ')}. An empty text removes one.` : ((p['description'] ?? main['description']) as string | undefined), p['default'] !== undefined && p['default'] !== '' && p['default'] !== null ? `Usually ${JSON.stringify(p['default'])}.` : ''].filter(Boolean).join(' ')
  const type = kind ? 'string' : main['type']
  return {
    ...(main['enum'] ? { enum: empty ? [...(main['enum'] as unknown[]), null] : main['enum'] } : { type: empty ? [type, 'null'] : type }),
    ...(main['items'] ? { items: { ...(main['items'] as Json) } } : {}),
    ...(type === 'object' ? { additionalProperties: { type: 'string' } } : {}),
    ...(says && { description: says }),
  }
}
/** The steps somebody with this role can plan, as the shape Claude fills in. */
export const stepShapes = (role: Role): Json[] => jobsFor(role).map(name => {
  const { properties, required } = schemaOf(name)
  return {
    type: 'object', description: `${jobOf(name)!.name}. ${SPECIAL[name]?.help ?? jobOf(name)!.help}`,
    properties: { job: { const: name }, args: { type: 'object', properties: Object.fromEntries(Object.entries(properties).map(([k, p]) => [k, detail(name, k, p)])), required, additionalProperties: false } },
    required: ['job', 'args'], additionalProperties: false,
  }
})

/** Turns one step Claude wrote into a real one. The job itself checks the rest. */
export function toStep(l: Look, role: Role, raw: { job: string; args: Json }): Step {
  const name = raw.job as JobName
  if (!jobsFor(role).includes(name)) throw new Unclear(`${raw.job} is not something you can plan here.`)
  const { properties, required } = schemaOf(name)
  const strange = Object.keys(raw.args).find(k => !Object.hasOwn(properties, k))
  if (strange) throw new Unclear(`${name} has no detail "${strange}". It has ${list(Object.keys(properties))}.`)
  const missing = required.find(k => raw.args[k] === undefined)
  if (missing) throw new Unclear(`${name} needs ${missing}.`)
  const other = SPECIAL[name]
  if (other) {
    // 90 is as good as "90".
    const a = other.args.safeParse(Object.fromEntries(Object.entries(raw.args).map(([k, v]) => [k, typeof v === 'number' && partsOf(properties[k]!).main['type'] === 'string' ? String(v) : v])))
    if (!a.success) throw new Unclear(`${name}: ${a.error.issues[0]!.path.join('.')} is not right. ${a.error.issues[0]!.message}`)
    const made = other.turn(l, a.data)
    return made instanceof Whole ? made.step : ({ job: name, args: made } as Step)
  }
  const args = Object.entries(raw.args).map(([key, value]) => {
    const kind = kindOf(name, key, properties[key]!)
    if (kind === 'guest' && name !== 'newBooking' && typeof value === 'string' && link(value)) throw new Unclear('Give the details of a new guest in newBooking itself.')
    return [key, value === null || value === undefined || !kind ? value : valueOf(l, key, kind, value, raw.args)] as const
  })
  return { job: name, args: Object.fromEntries(args) } as Step
}
/** Everything these steps are about, to show it. */
export function touched(l: Look, steps: readonly Step[]): { bookings: Id[]; rooms: Id[] } {
  const all = steps.flatMap(s => Object.entries(s.args as Json))
  const ids = (keys: string[]) => [...new Set(all.flatMap(([k, v]) => (keys.includes(k) && typeof v === 'string' ? [v] : [])))]
  return { bookings: ids(['booking', 'a', 'b']).filter(id => l.booking(id)), rooms: ids(['room']).filter(id => l.room(id)) }
}
