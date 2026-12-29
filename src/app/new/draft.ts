// A hotel that is being set up: what somebody has answered so far, and what follows from it. Pure, so that every answer can be tried without a browser.
import { buildingFrom, numberOf, placesOf, roomArea, roomy, type Building, type NumberScheme, type Place } from '@/core/building'
import type { Minutes } from '@/core/days'
import { knownBy, knownHotel } from '@/core/known'
import { bedsOf, hotelName, placeKey, typeName } from '@/core/jobs/hotel'
import { isCurrency, money } from '@/core/money'
import { readCount, readEmail, readMoney, readName, readPassword, readRoomNumber, roomsByNumber, type Read } from '@/core/read'
import { newHotel, type Setup } from '@/core/setup'
import type { Id } from '@/core/types'
import { an, count, list as listed, natural, sameName } from '@/core/words'
import type { Findable, Finds } from '@/hotel/building/asked'
import type { List } from '@/hotel/building/list'
import { answersOf, buildingOf, MOST_ON_FLOOR, type Answers } from '@/hotel/building/plan'
import type { Theirs } from '@/move/cloudbeds'
import { kindsFrom, numberFrom } from '@/move/fit'
import { currencyAt } from './guess'

/** The seven questions, in one word each. The name comes first, because the building of a registered hotel is there as soon as somebody has said it. */
export const STEPS = ['Name', 'Shape', 'Size', 'Parts', 'Numbers', 'Kinds', 'Keep'] as const
export const [NAME, SHAPE, SIZE, PARTS, NUMBERS, KINDS, KEEP] = [1, 2, 3, 4, 5, 6, 7] as const

/** One kind of room, as it is typed. null: nobody has touched it, so it is as usual for a room with this name. */
export interface Kind {
  id: Id
  name: string
  price: string
  sleeps: string | null
  beds: string | null
  minutes: string | null
  /** What it is called in the program they had before. Their bookings use that name, whatever somebody types here. */
  there?: string
}
/** What is different at one place of the building. */
export interface Own {
  /** Typed by hand. */
  number?: string
  /** From the list that somebody has pasted. It counts while answers.numbers is null. */
  listed?: string
  kind?: Id
  /** This is not a guest room. */
  out?: true
}
export interface Draft {
  answers: Answers
  /** The building in one sentence, and the list of rooms, as somebody has written them. */
  said: string
  pasted: string
  /** By place, so that nothing gets lost when the building changes its shape and changes back. */
  own: Readonly<Record<string, Own>>
  kinds: readonly Kind[]
  name: string
  /** The registered hotel that it is. Its own building is there while the shape is "own". */
  known: string | null
  /** It was filled in from the program they had before. */
  there?: boolean
  timezone: string
  currency: string
  /** null: what stands in the field is no time. */
  checkInFrom: Minutes | null
  checkOutBy: Minutes | null
}
/** They stand in the browser only while the page is open. */
export interface Who {
  owner: string
  email: string
  password: string
}

const FIRST: NumberScheme = { style: 'sides', lowest: 1 }
export const kindOf = (id: Id, name = ''): Kind => ({ id, name, price: '', sleeps: null, beds: null, minutes: null })
export const newDraft = (timezone: string): Draft => ({
  answers: { form: 'straight', floors: 3, perFloor: 14, roof: 'pitched', shared: ['reception'], numbers: FIRST },
  said: '',
  pasted: '',
  own: {},
  kinds: [kindOf('k1', 'Standard')],
  name: '',
  known: null,
  timezone,
  currency: currencyAt(timezone),
  checkInFrom: 900,
  checkOutBy: 720,
})

/** The name, and with it the building of a registered hotel. here: the time zone of this computer, for a hotel that nobody knows. */
export function named(d: Draft, name: string, here: string): Draft {
  const k = knownHotel(name)
  if ((k?.id ?? null) === d.known) return { ...d, name }
  const { answers, ...start } = newDraft(here)
  if (k) return { ...d, name, known: k.id, answers: { ...answersOf(k.building, []), numbers: d.answers.numbers ?? FIRST }, own: {}, said: '', pasted: '', timezone: k.timezone, currency: k.currency }
  // It was another hotel after all. Whoever had chosen a shape for it keeps that.
  const was = knownBy(d.known)
  return { ...d, name, known: null, ...(d.answers.form === 'own' && { answers, own: {}, said: '', pasted: '' }), ...(was?.timezone === d.timezone && { timezone: start.timezone, currency: start.currency }) }
}
/** The questions that this hotel needs. What else is in a building that was drawn for them is there already. */
export const stepsOf = (d: Pick<Draft, 'answers'>): number[] => STEPS.map((_, i) => i + 1).filter(step => step !== PARTS || d.answers.form !== 'own')

// ---- the building and its rooms
export interface DraftRoom extends Place, Findable {
  /** The number that this place has by itself. */
  usual: string
}
export interface Drawn extends Finds<DraftRoom> {
  building: Building
  /** The places that are no guest rooms. */
  out: DraftRoom[]
}
export function drawn({ answers, own, kinds, known: id }: Pick<Draft, 'answers' | 'own' | 'kinds' | 'known'>): Drawn {
  const theirs = answers.form === 'own' ? knownBy(id)?.building : null
  const building = theirs ? buildingOf(answers, theirs) : buildingFrom({ form: answers.form === 'own' ? 'straight' : answers.form, floors: answers.floors, roomsPerFloor: answers.perFloor, roof: answers.roof, shared: answers.shared })
  const known = new Set(kinds.map(k => k.id))
  const [rooms, out]: [DraftRoom[], DraftRoom[]] = [[], []]
  for (const p of placesOf(building)) {
    const { wing, floor, side, slot } = p
    const id = placeKey(p)
    const o = own[id]
    const usual = (answers.numbers ? undefined : o?.listed) ?? numberOf(p, answers.numbers ?? FIRST)
    ;(o?.out ? out : rooms).push({ id, wing, floor, side, slot, usual, number: o?.number ?? usual, typeId: o?.kind && known.has(o.kind) ? o.kind : (kinds[0]?.id ?? '') })
  }
  const byNumber = roomsByNumber(rooms)
  return { building, rooms, out, types: kinds, roomNumbered: n => byNumber.get(n) ?? null }
}
/** As they lie on the board: floor by floor, in the order of the numbers that their places have by themselves. */
export const inOrder = (rooms: readonly DraftRoom[]): DraftRoom[] => [...rooms].sort((a, b) => a.floor - b.floor || natural(a.usual, b.usual))
/** Four rooms whose numbers follow each other, as an example for whoever writes some. */
export function inARow(rooms: readonly DraftRoom[]): string[] {
  const all = inOrder(rooms).map(r => r.number)
  const at = all.findIndex((first, i) => [0, 1, 2, 3].every(k => /^\d+$/.test(all[i + k] ?? '') && Number(all[i + k]) === Number(first) + k))
  return at < 0 ? [] : all.slice(at, at + 4)
}
/** The room whose light falls onto the question: in the middle of the height, and as far to the right as the hotel is seen, so that no light lies over the house itself. */
export function lampOf({ building: drawn, rooms }: Drawn): Id | null {
  const building = roomy(drawn)
  const middle = Math.ceil(building.floors / 2)
  const there = rooms.filter(r => r.floor === middle)
  const wings = new Map(building.wings.map(w => [w.id, w]))
  // It is seen from the left, so what is in front is also more to the right.
  const right = (r: DraftRoom) => (w => (w?.kind === 'rooms' ? (a => a.x[1] * 0.88 - a.y[0] * 0.48)(roomArea(w, r.side, r.slot)) : 0))(wings.get(r.wing))
  return (there.length ? there : rooms).reduce<DraftRoom | null>((a, b) => (a && right(a) >= right(b) ? a : b), null)?.id ?? null
}

const change = (d: Draft, ids: readonly Id[], how: (own: Own) => Own): Draft => {
  const own = { ...d.own }
  for (const id of ids) {
    const next = Object.fromEntries(Object.entries(how(own[id] ?? {})).filter(([, value]) => value !== undefined)) as Own
    if (Object.keys(next).length) own[id] = next
    else delete own[id]
  }
  return { ...d, own }
}
export const leftOut = (d: Draft, ids: readonly Id[]) => change(d, ids, o => ({ ...o, out: true }))
export const broughtBack = (d: Draft, ids: readonly Id[]) => change(d, ids, ({ out: _, ...o }) => o)
/** What nobody has given to another kind belongs to the first one. */
export const given = (d: Draft, ids: readonly Id[], kind: Id) => change(d, ids, ({ kind: _, ...o }) => (kind === d.kinds[0]?.id ? o : { ...o, kind }))
/** An empty number is the one that the place has by itself. */
export function numbered(d: Draft, room: DraftRoom, text: string): Read<Draft> {
  const r = text.trim() ? readRoomNumber(text) : { ok: true as const, value: room.usual }
  return r.ok ? { ok: true, value: change(d, [room.id], ({ number: _, ...o }) => (r.value === room.usual ? o : { ...o, number: r.value })) } : r
}
/** Only so many rooms: the last ones on the highest floors do not exist. */
export function only(d: Draft, rooms: number): Draft {
  const all = placesOf(drawn(d).building)
  return leftOut(d, all.slice(rooms).map(placeKey))
}

// ---- kinds of rooms
type Usual = readonly [words: RegExp, beds: string, sleeps: number, minutes: number]
const USUAL: readonly Usual[] = [
  [/single/i, 'One single bed', 1, 25],
  [/twin/i, 'Two single beds', 2, 30],
  [/(two|2|double) queens?|queen queen/i, 'Two queen beds', 4, 35],
  [/(two|2|double) doubles?/i, 'Two double beds', 4, 35],
  [/triple/i, 'Three single beds', 3, 35],
  [/family|quad/i, 'One double and two single beds', 4, 45],
  [/suite|apartment|studio|villa/i, 'One king bed', 2, 45],
  [/king/i, 'One king bed', 2, 30],
  [/queen/i, 'One queen bed', 2, 30],
  [/dorm/i, 'Six bunk beds', 6, 45],
]
const PLAIN: Usual = [/./, 'One double bed', 2, 30]
export function usualFor(name: string) {
  const [, beds, sleeps, minutes] = USUAL.find(([words]) => words.test(name)) ?? PLAIN
  return { beds, sleeps: String(sleeps), minutes: String(minutes) }
}
/** The kind with everything filled in that nobody has touched. */
export const full = (k: Kind) => (u => ({ ...k, sleeps: k.sleeps ?? u.sleeps, beds: k.beds ?? u.beds, minutes: k.minutes ?? u.minutes }))(usualFor(k.name))
export const people = (text: string) => readCount(text, 1, 20, 'People')
export const minutes = (text: string) => readCount(text, 5, 480, 'Minutes')

export const withKind = (d: Draft, name = ''): Draft & { made: Id } => {
  const made = `k${Math.max(0, ...d.kinds.map(k => Number(k.id.slice(1)) || 0)) + 1}`
  return { ...d, kinds: [...d.kinds, kindOf(made, name)], made }
}
export const kindSet = (d: Draft, id: Id, to: Partial<Omit<Kind, 'id'>>): Draft => ({ ...d, kinds: d.kinds.map(k => (k.id === id ? { ...k, ...to } : k)) })
/** Its rooms go to the first kind that is left. */
export const withoutKind = (d: Draft, id: Id): Draft => ({ ...d, kinds: d.kinds.filter(k => k.id !== id) })

/** "12 rooms, $98 a night" */
export function kindText(k: Kind, rooms: number, currency: string): string {
  const price = readMoney(k.price, currency)
  return `${rooms ? count(rooms, 'room') : 'No rooms yet'}, ${price.ok ? `${money(price.value, currency, true)} a night` : 'no price yet'}`
}

// ---- a pasted list
/** The floor that a number names: 1 in "114", 12 in "1204", 2 in "B207". */
const floorIn = (number: string): number | null => (d => (d ? Math.floor(Number(d) / 100) : null))(/^\p{L}{0,3}[ -]?(\d{3,4})\p{L}?$/u.exec(number)?.[1])
/** The building grows until every room of the list has a place. Whatever was different before is forgotten, because the list says it all. */
export function withList(d: Draft, list: List): Read<Draft> {
  if (!list.rooms.length) return { ok: false, error: 'There is no room number in it yet.' }
  const floors = new Map<number, List['rooms']>()
  const without: List['rooms'] = []
  for (const r of list.rooms) {
    const f = floorIn(r.number)
    if (f === null) without.push(r)
    else floors.set(f, [...(floors.get(f) ?? []), r])
  }
  let groups = [...floors].sort(([a], [b]) => a - b).map(([, rooms]) => rooms)
  if (!groups.length) {
    const many = Math.min(d.answers.floors, without.length)
    const each = Math.ceil(without.length / many)
    groups = Array.from({ length: many }, (_, i) => without.slice(i * each, (i + 1) * each))
  } else if (without.length) groups[groups.length - 1] = [...groups.at(-1)!, ...without]
  groups = groups.filter(g => g.length).map(g => [...g].sort((a, b) => natural(a.number, b.number)))
  const perFloor = Math.max(...groups.map(g => g.length))
  const fits = readCount(String(groups.length), 1, 30, 'Floors')
  if (!fits.ok) return { ok: false, error: `The numbers name ${groups.length} floors, and a building here has at most 30.` }
  if (perFloor > MOST_ON_FLOOR) return { ok: false, error: `The numbers name ${perFloor} rooms on one floor, and at most ${MOST_ON_FLOOR} fit there.` }

  let kinds: Kind[] = []
  let next = Math.max(0, ...d.kinds.map(k => Number(k.id.slice(1)) || 0))
  if (list.rooms.some(r => r.kind === null)) kinds = d.kinds.slice(0, 1)
  for (const k of list.kinds) {
    const there = [...kinds, ...d.kinds].find(o => sameName(o.name, k.name)) ?? kindOf(`k${++next}`, k.name)
    if (!kinds.includes(there)) kinds.push(there)
    if (k.price && readMoney(k.price, d.currency).ok) kinds = kinds.map(o => (o.id === there.id ? { ...o, price: k.price } : o))
  }

  const answers: Answers = { ...d.answers, floors: groups.length, perFloor, numbers: null }
  const places = placesOf(drawn({ answers, own: {}, kinds, known: d.known }).building)
  // Where the usual way gives a place exactly the number that is in the list, the room is there. The others take the places that are left, in the order of their numbers.
  const lowest = [...floors.keys()].some(f => f === 0) ? 0 : 1
  const placed = (['sides', 'order'] as const).map(style => {
    const at = new Map<string, List['rooms'][number]>()
    let hits = 0
    groups.forEach((rooms, i) => {
      const here = places.filter(p => p.floor === i + 1)
      const wanted = new Map(rooms.map(r => [r.number, r]))
      for (const p of here) {
        const r = wanted.get(numberOf(p, { style, lowest }))
        if (!r) continue
        at.set(placeKey(p), r)
        wanted.delete(r.number)
        hits++
      }
      const free = here.filter(p => !at.has(placeKey(p)))
      ;[...wanted.values()].forEach((r, k) => at.set(placeKey(free[k]!), r))
    })
    return { at, hits, style }
  })
  const best = placed.reduce((a, b) => (b.hits > a.hits ? b : a))
  const idOf = (name: string | null) => (name === null ? undefined : kinds.find(k => sameName(k.name, name))?.id)
  const own: Record<string, Own> = {}
  for (const p of places) {
    const r = best.at.get(placeKey(p))
    const kind = r && idOf(r.kind)
    own[placeKey(p)] = r ? { listed: r.number, ...(kind && kind !== kinds[0]?.id && { kind }) } : { out: true }
  }
  // When every number is the usual one of its place, the list is only one of the two ways.
  const usual = best.hits === list.rooms.length
  if (usual) for (const [key, o] of Object.entries(own)) (({ listed: _, ...rest }) => (Object.keys(rest).length ? (own[key] = rest) : delete own[key]))(o)
  return { ok: true, value: { ...d, answers: { ...answers, numbers: usual ? { style: best.style, lowest } : null }, own, kinds } }
}

/** The hotel as it stands in the program they have now: its name, its hours, its rooms and what they cost. says: what was filled in, and what was not. */
export function fromThere(d: Draft, t: Theirs, here: string): { draft: Draft; says: string } {
  const next = named(d, t.name.slice(0, 60) || d.name, here)
  const currency = isCurrency(t.currency) ? t.currency : next.currency
  const base: Draft = { ...next, there: true, currency, checkInFrom: t.checkInFrom ?? next.checkInFrom, checkOutBy: t.checkOutBy ?? next.checkOutBy }
  const names = kindsFrom(t.types.map(k => k.name))
  const numbers = roomsByNumber<{ number: string }>()
  const left: string[] = []
  const rooms = t.rooms.flatMap(r => {
    const number = numberFrom(r.name)
    if (!number || numbers.get(number)) {
      left.push(r.name.slice(0, 40))
      return []
    }
    numbers.add({ number })
    return [{ number, kind: names.get(r.type) ?? null }]
  })
  // A kind without rooms is one that they do not use any more.
  const used = [...names].flatMap(([there, name]) => (rooms.some(r => r.kind === name) ? [{ ...t.types.find(k => k.name === there)!, there, name }] : []))
  const kinds = used.map(k => ({ name: k.name, price: k.cents ? money(k.cents, currency, true) : '' }))
  // Their program does not say in which time zone they are. The one of this computer is right unless the money is from somewhere else.
  const zone = currencyAt(base.timezone) === currency ? '' : ' Only the time zone is a guess, so choose above where the hotel is.'
  const only = (why: string) => ({ draft: base, says: `The name and the hours are filled in, but not the rooms. ${why}${zone}` })
  if (!rooms.length) return only(t.gap ?? 'There are none in it.')
  // Its kinds are the only ones, and nothing that was typed before is left between them.
  const r = withList({ ...base, kinds: [kindOf('k1', kinds[0]?.name ?? 'Standard')] }, { rooms, kinds, unclear: [] })
  if (!r.ok) return only(r.error)
  const free = used.filter(k => !k.cents).map(k => k.name)
  const prices = free.length ? ` There was no price for ${free.length > 3 ? `${free.length} of them` : listed(free)}, so you type ${free.length === 1 ? 'it' : 'them'} in yourself.` : ''
  const without = left.length ? ` ${listed(left.length > 4 ? [...left.slice(0, 3), `${left.length - 3} more`] : left)} ${left.length === 1 ? 'has no number of its own and is' : 'have no numbers of their own and are'} not in it.` : ''
  const says = `${base.name || 'Your hotel'} is filled in: ${count(rooms.length, 'room')} of ${count(r.value.kinds.length, 'kind')}.${without}${prices}${zone} Look at it in the next steps. The bookings follow when you keep the hotel.`
  const kindsNow = r.value.kinds.map(k => {
    const over = used.find(u => u.name === k.name)
    return over ? { ...k, there: over.there, ...(over.people && over.people > 0 && over.people <= 20 && { sleeps: String(over.people) }) } : k
  })
  return { draft: { ...r.value, kinds: kindsNow }, says }
}

/** The numbers are counted again, and whatever the list has left out is there again. */
export const withoutList = (d: Draft): Draft => ({ ...d, answers: { ...d.answers, numbers: d.answers.numbers ?? FIRST }, own: {}, pasted: '' })

// ---- what is still missing
export interface Wrong {
  step: number
  field: string
  error: string
  /** Which kind of room, counted from 0. */
  at?: number
  /** These rooms are meant. */
  rooms?: Id[]
  /** Somebody signs in with this email address already. */
  taken?: boolean
}
type Field = keyof Setup | 'password'
/** Where the server's sentence belongs. */
export const STEP_OF: Record<Field, number> = { building: SIZE, rooms: NUMBERS, types: KINDS, currency: KINDS, name: NAME, timezone: NAME, checkInFrom: NAME, checkOutBy: NAME, owner: KEEP, email: KEEP, password: KEEP }

function wrongNumbers({ rooms }: Drawn): Omit<Wrong, 'step' | 'field'> | null {
  if (!rooms.length) return { error: 'A hotel needs at least one room.' }
  const seen = roomsByNumber<DraftRoom>()
  for (const r of rooms) {
    const twin = seen.get(r.number)
    if (twin) return { error: twin.number === r.number ? `Two rooms have the number ${r.number}.` : `The numbers ${twin.number} and ${r.number} look the same. Give one of the rooms another one.`, rooms: [twin.id, r.id] }
    seen.add(r)
  }
  return null
}
const said = <T>(r: Read<T>) => (r.ok ? '' : r.error)
/** What is wrong with one kind, field by field. */
export function wrongKind(d: Draft, k: Kind): Partial<Record<keyof Kind, string>> {
  const f = full(k)
  const name = typeName(k.name)
  const twin = name.ok && d.kinds.find(o => o.id !== k.id && sameName(o.name, name.value))
  return {
    name: twin ? `There are two kinds called ${twin.name}.` : said(name),
    price: k.price.trim() ? said(readMoney(k.price, d.currency)) : `What does ${name.ok ? name.value : 'it'} cost for one night?`,
    sleeps: said(people(f.sleeps)),
    beds: said(bedsOf(f.beds)),
    minutes: said(minutes(f.minutes)),
  }
}
function wrongKinds(d: Draft, { rooms }: Drawn): Omit<Wrong, 'step'> | null {
  for (const [at, k] of d.kinds.entries()) {
    const [field, error] = Object.entries(wrongKind(d, k)).find(([, error]) => error) ?? []
    if (field && error) return { field, error, at }
    if (!rooms.some(r => r.typeId === k.id)) return { field: 'rooms', error: `No room is ${an(k.name)} yet. Press the ones that are, or remove this kind.`, at }
  }
  return null
}
/** The first thing that is wrong with this step. */
export function wrongAt(d: Draft, plan: Drawn, step: number, who?: Who): Wrong | null {
  const at = (w: Omit<Wrong, 'step'> | null): Wrong | null => w && { step, ...w }
  if (step === NUMBERS) return at((w => w && { field: 'which', ...w })(wrongNumbers(plan)))
  if (step === KINDS) return at(wrongKinds(d, plan))
  if (step === NAME) {
    const name = hotelName(d.name)
    if (!name.ok) return at({ field: 'name', error: name.error })
    if (d.checkInFrom === null) return at({ field: 'checkInFrom', error: 'When can guests arrive?' })
    if (d.checkOutBy === null) return at({ field: 'checkOutBy', error: 'By when do guests leave?' })
  }
  if (step === KEEP && who) {
    const [owner, email] = [readName(who.owner, 'Your name'), readEmail(who.email, { needed: true })]
    if (!owner.ok) return at({ field: 'owner', error: owner.error })
    if (!email.ok) return at({ field: 'email', error: email.error })
    const password = readPassword(who.password, [d.name, who.owner, email.value])
    if (!password.ok) return at({ field: 'password', error: who.password ? password.error : 'Choose a password.' })
  }
  return null
}

/** Everything for the server. The first answer that it would refuse is found here already. */
export function setupOf(d: Draft, plan: Drawn, who: Who, now: number): { ok: true; setup: Setup } | { ok: false; wrong: Wrong } {
  for (const step of [NAME, NUMBERS, KINDS, KEEP]) {
    const wrong = wrongAt(d, plan, step, who)
    if (wrong) return { ok: false, wrong }
  }
  const value = <T>(r: Read<T>) => (r as { value: T }).value
  const setup: Setup = {
    name: d.name,
    timezone: d.timezone,
    currency: d.currency,
    checkInFrom: d.checkInFrom!,
    checkOutBy: d.checkOutBy!,
    building: plan.building,
    types: d.kinds.map(full).map(k => ({ name: k.name, beds: k.beds, sleeps: value(people(k.sleeps)), price: value(readMoney(k.price, d.currency)), cleanMinutes: value(minutes(k.minutes)) })),
    rooms: plan.rooms.map(({ number, typeId, wing, floor, side, slot }) => ({ number, type: d.kinds.findIndex(k => k.id === typeId), wing, floor, side, slot })),
    owner: who.owner,
    email: who.email,
  }
  const made = newHotel('h', setup, now)
  return made.ok ? { ok: true, setup } : { ok: false, wrong: { step: STEP_OF[made.field], field: made.field, error: made.error, ...(made.at !== undefined && { at: made.at }) } }
}

/** "3 floors, 42 rooms" */
export const sizeText = ({ building, rooms }: Drawn) => `${count(building.floors, 'floor')}, ${count(rooms.length, 'room')}`
