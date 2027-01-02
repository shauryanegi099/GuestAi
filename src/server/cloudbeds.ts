// Asks Cloudbeds in the name of somebody who has a key for their own hotel there. The key comes with every question and goes nowhere else: it is not stored, not written into a log and never in an answer.
// Only the hotel itself and its bookings have to be there. Whatever else they refuse is missing afterwards, and stops nothing.
import 'server-only'
import { iso, type Day } from '@/core/days'
import type { Moved } from '@/core/moved'
import { bookingFrom, closedFrom, dirtyFrom, hotelFrom, isLast, itemsFrom, notesFrom, ratesFrom, rows, taxesFrom, usualPrices, type Closed, type Item, type Levies, type Rated, type Theirs } from '@/move/cloudbeds'
import { noKey } from '@/move/key'
import { PRACTICE } from '@/move/practice'
import { practice } from './practice'

/** Another address is only for tests. */
const WHERE = () => process.env.CLOUDBEDS_API || 'https://api.cloudbeds.com/api/v1.3'
const SLOW = 40_000
/** They allow ten questions a second. The pretend one of the tests does not mind. */
const GAP = 130
const wait = (ms: number, key: string) => new Promise(done => setTimeout(done, process.env.CLOUDBEDS_API || key === PRACTICE ? ms / 100 : ms))

/** key: nobody there knows it. denied: it is good, but not for this. refused: they do not take the question in these words. away: they cannot answer right now. */
export type Why = 'key' | 'denied' | 'refused' | 'away'
export type No = { ok: false; error: string; why: Why }
export type Got<T> = { ok: true; value: T } | No
const no = (why: Why, error: string): No => ({ ok: false, error, why })
const WRONG = 'Cloudbeds does not know this key. Copy it again, the whole of it, or make a new one there.'
const mayNot = (what: string) => no('denied', `This key may not read ${what}. Make a new one in Cloudbeds and tick everything that begins with "read".`)

type Params = Readonly<Record<string, string>>
interface Page {
  data: unknown
  total: number | null
}
/** Their program and the door in front of it say in different places what is wrong. */
const wordsIn = (said: Record<string, unknown> | null): string =>
  ([said?.['message'], said?.['detail'], said?.['error'], said?.['title']].find(x => typeof x === 'string' && x.trim()) as string | undefined ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
/** For whoever looks after this server: which question got no answer, and why. What was asked is there by name only, and the key never. */
const note = (key: string, name: string, params: Params, status: number | string, words: string) => console.warn(`Cloudbeds, ${name}(${Object.keys(params).join(', ')}): ${status} ${words.replaceAll(key, '***')}`.trim())

/** One question. Something that they cannot answer right now is asked again a little later. */
async function ask(key: string, name: string, params: Params, tries = 4): Promise<Got<Page>> {
  const why = noKey(key)
  if (why) return no('key', why)
  let r: Response
  let said: Record<string, unknown> | null
  try {
    // The key must not travel on to another address.
    r = key === PRACTICE ? practice(name, params) : await fetch(`${WHERE()}/${name}?${new URLSearchParams(params).toString()}`, { headers: { 'x-api-key': key, accept: 'application/json' }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(SLOW) })
    said = (await r.json().catch(() => null)) as Record<string, unknown> | null
  } catch (e) {
    // Whoever was silent for so long will be silent again.
    if (tries < 3 || (e instanceof Error && e.name === 'TimeoutError')) {
      note(key, name, params, 'no answer', e instanceof Error ? e.name : '')
      return no('away', 'Cloudbeds does not answer right now. Try again in a few minutes.')
    }
    await wait(1000, key)
    return ask(key, name, params, tries - 2)
  }
  if ((r.status === 429 || r.status >= 500) && tries > 1) {
    await wait(Math.min(10_000, Math.max(1000, Number(r.headers.get('retry-after')) * 1000 || 0) * (5 - tries)), key)
    return ask(key, name, params, tries - 1)
  }
  if (r.ok && said?.['success'] === true) return { ok: true, value: { data: said['data'], total: typeof said['total'] === 'number' ? said['total'] : null } }
  const words = wordsIn(said)
  const reason = whyNot(r.status, words)
  // Where there is nothing, they call it a mistake.
  if (reason === 'none') return { ok: true, value: { data: null, total: 0 } }
  note(key, name, params, r.status, words)
  return reason === 'denied' ? mayNot('that') : no(reason, reason === 'key' ? WRONG : reason === 'refused' ? `Cloudbeds says: "${words}"` : 'Cloudbeds could not answer. Try again in a few minutes.')
}
/** none: "No rate found". */
function whyNot(status: number, words: string): Why | 'none' {
  if (status === 401) return 'key'
  if (status === 403 || /scope|permission|not (allowed|authori[sz]ed)|access denied|forbidden/i.test(words)) return 'denied'
  if (/api key|token|credential|unauthori[sz]ed/i.test(words)) return 'key'
  if (status === 429 || status >= 500 || !words) return 'away'
  return /^no\b[^.]*\bfound\b/i.test(words) ? 'none' : 'refused'
}
/** With a key that has opened the hotel already. When they do not know it now, it is not good for this. ways: the same question in other words, until they take one. */
async function more(key: string, name: string, ...ways: readonly [Params, ...Params[]]): Promise<Got<Page>> {
  let r: Got<Page> = no('refused', '')
  for (const params of ways) {
    r = await ask(key, name, params)
    if (r.ok || r.why !== 'refused') break
  }
  return !r.ok && r.why === 'key' ? mayNot('that') : r
}
/** Everything there is, one page after the other. */
async function all(key: string, name: string, params: Params, size: number, count: (data: unknown) => number): Promise<Got<unknown[]>> {
  const out: unknown[] = []
  let [long, before] = [size, '']
  for (let page = 1, seen = 0; page <= 200; page++) {
    const at = { ...params, ...(long && { pageSize: String(long) }), ...((long || page > 1) && { pageNumber: String(page) }) }
    let r = await more(key, name, at)
    if (!r.ok && r.why === 'refused' && page === 1) {
      // Perhaps such a page is too long for them. In the plainest words of all, they choose how long it is.
      long = 0
      r = await more(key, name, params)
    }
    if (!r.ok) return r
    const text = JSON.stringify(r.value.data ?? null)
    // Whoever gets the same page twice has seen everything.
    if (text === before) break
    before = text
    out.push(r.value.data)
    const n = count(r.value.data)
    if (isLast(n, long || 20, (seen += n), r.value.total)) break
    await wait(GAP, key)
  }
  return { ok: true, value: out }
}

// ---- answers that nobody here understands
/** The names of the fields and what kind of thing stands in them, never what stands there. */
const fieldsOf = (v: unknown, deep = 3): string =>
  Array.isArray(v) ? `[${v.length && deep ? fieldsOf(v[0], deep - 1) : ''}]`
  : v && typeof v === 'object' ? `{${deep ? Object.entries(v).slice(0, 60).map(([k, x]) => `${/^[a-z_]+\d?$/i.test(k) ? k : '…'}: ${fieldsOf(x, deep - 1)}`).join(', ') : ''}}`
  : v === null ? 'null'
  : typeof v
/** There was something in it, and nothing came of it. Then they write it in another way than their documentation says, and this line tells how. */
const odd = (name: string, there: readonly unknown[], understood: number) => {
  if (there.length && !understood) console.warn(`Cloudbeds, ${name}: nobody here understands any of these ${there.length}. One of them looks like this: ${fieldsOf(there[0]).slice(0, 2500)}`)
}

/** A price is not worth a long wait for whoever is setting up their hotel. It can be typed as well. */
async function soon<T>(work: Promise<T>): Promise<T | null> {
  let clock: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>(done => (clock = setTimeout(() => done(null), 12_000)))
  return Promise.race([work, late]).finally(() => clearTimeout(clock))
}
/** The hotel itself, its room types and its rooms. from: with what a night costs from this day on. */
export async function theirHotel(key: string, from: Day | null = null): Promise<Got<Theirs>> {
  const details = await ask(key, 'getHotelDetails', {})
  if (!details.ok) return details.why === 'denied' ? mayNot('the hotel') : details
  if (!hotelFrom(details.value.data, [], []).name) odd('getHotelDetails', [details.value.data], 0)
  // From here on nothing can stop it any more. A price needs days and guests, and they refuse the whole list when something about that does not suit them, so the list is asked for without.
  const { currency } = hotelFrom(details.value.data, [], [])
  const inRooms = (data: unknown) => rows(data).reduce((n, p) => n + ('rooms' in p ? rows(p['rooms']).length : 1), 0)
  const [types, rooms, rates] = await Promise.all([
    all(key, 'getRoomTypes', {}, 20, d => rows(d).length),
    all(key, 'getRooms', {}, 100, inRooms),
    from === null ? null : soon(theirRates(key, from, currency)),
  ])
  const flat = (r: Got<unknown[]>) => (r.ok ? r.value.flatMap(rows) : [])
  const hotel = hotelFrom(details.value.data, flat(types), flat(rooms))
  odd('getRoomTypes', flat(types), hotel.types.length)
  odd('getRooms', flat(rooms), hotel.rooms.length)
  if (!rooms.ok) hotel.gap = rooms.why === 'denied' ? mayNot('the rooms').error : rooms.error
  if (from === null) return { ok: true, value: hotel }
  const usual = usualPrices(rates?.ok ? rates.value : [])
  for (const t of hotel.types) t.cents = usual.get(t.id) ?? t.cents
  if (hotel.types.some(t => !t.cents)) {
    // Their other way to say what a room costs, for one night only.
    const some = await soon(more(key, 'getRoomTypes', { startDate: iso(from), endDate: iso(from + 1), adults: '1', children: '0', pageNumber: '1', pageSize: '100' }))
    const night = hotelFrom(details.value.data, some?.ok ? some.value.data : [], []).types
    for (const t of hotel.types) t.cents ||= night.find(n => n.id === t.id)?.cents ?? null
  }
  return { ok: true, value: hotel }
}

export interface Hundred {
  bookings: Moved[]
  /** So many stood on this page, also those that nobody can show in a calendar. */
  read: number
  total: number | null
  /** Two pages with the same mark are the same page. */
  mark: string
  /** Why nobody was told how to reach the guests. null: it is all there. */
  bare: Why | null
}
/** A hundred bookings that end between these days. bare: without how to reach the guests. */
export async function theirBookings(key: string, o: { hotel: string; from: Day; to: Day; page: number; bare: boolean }): Promise<Got<Hundred>> {
  const some = { reservationCheckOutFrom: iso(o.from), reservationCheckOutTo: iso(o.to), pageNumber: String(o.page), pageSize: '100' }
  const whole = o.bare ? null : await more(key, 'getReservationsWithRateDetails', { ...some, includeGuestsDetails: 'true' })
  const r = !whole || (!whole.ok && whole.why !== 'away') ? await more(key, 'getReservationsWithRateDetails', some) : whole
  if (!r.ok) return r.why === 'denied' ? mayNot('the bookings') : r
  const raw = rows(r.value.data)
  const bookings = raw.flatMap(b => bookingFrom(b, o.hotel) ?? [])
  odd('getReservationsWithRateDetails', raw, bookings.length)
  return { ok: true, value: { bookings, read: raw.length, total: r.value.total, mark: [raw[0], raw.at(-1)].map(b => String(b?.['reservationID'] ?? '')).join(' '), bare: whole && !whole.ok ? whole.why : null } }
}
export async function theirNotes(key: string, ids: readonly string[]): Promise<Got<Record<string, string[]>>> {
  const out: Record<string, string[]> = {}
  let last: No | null = null
  // Four at once, and then a moment for the others who ask there with the same key.
  for (let i = 0; i < ids.length; i += 4) {
    const some = ids.slice(i, i + 4)
    const [got] = await Promise.all([Promise.all(some.map(id => more(key, 'getReservationNotes', { reservationID: id }))), wait(4 * GAP, key)])
    for (const [k, r] of got.entries()) {
      if (r.ok) out[some[k]!] = notesFrom(r.value.data)
      else if (r.why === 'denied') return r
      else last = r
    }
    // When they take none of them, the others will fare no better.
    if (last && !Object.keys(out).length) return last
  }
  return { ok: true, value: out }
}
/** For 34 nights: they give at most 35 days at a time. */
export const CLOSED = 34
export async function theirClosed(key: string, from: Day): Promise<Got<Closed[]>> {
  const r = await all(key, 'getRoomBlocks', { startDate: iso(from), endDate: iso(from + CLOSED) }, 100, d => rows((d as Record<string, unknown> | null)?.['roomBlocks']).length)
  return r.ok ? { ok: true, value: r.value.flatMap(closedFrom) } : r
}
/** For 31 nights. */
export const RATED = 31
export async function theirRates(key: string, from: Day, currency: string): Promise<Got<Rated[]>> {
  const nights = (from: Day) => ({ startDate: iso(from), endDate: iso(from + RATED), detailedRates: 'true' })
  // Where they want to know for how many guests, it is one. And where it is already tomorrow, today is over.
  const r = await more(key, 'getRatePlans', nights(from), { ...nights(from), adults: '1', children: '0' }, nights(from + 1))
  if (!r.ok) return r
  const plans = rows(r.value.data)
  odd('getRatePlans', plans, plans.filter(p => rows(p['roomRateDetailed']).length).length)
  return { ok: true, value: ratesFrom(plans, currency) }
}
export async function theirCleaning(key: string, hotel: string): Promise<Got<string[]>> {
  const r = await all(key, 'getHousekeepingStatus', {}, 1000, d => rows(d).length)
  if (!r.ok) return r
  const raw = r.value.flatMap(rows)
  odd('getHousekeepingStatus', raw, raw.filter(x => x['roomCondition']).length)
  return { ok: true, value: dirtyFrom(raw, hotel) }
}
/** An account can have several hotels. Where they do not take the question for one of them, it is the one of the key. */
const ofHotel = (key: string, name: string, hotel: string) => (hotel ? more(key, name, { propertyID: hotel }, {}) : more(key, name, {}))
/** types: the ids of all room types there. A tax can be for some of them only. */
export async function theirTaxes(key: string, o: { hotel: string; currency: string; types: readonly string[]; today: Day }): Promise<Got<Levies>> {
  const r = await ofHotel(key, 'getTaxesAndFees', o.hotel)
  if (!r.ok) return r
  odd('getTaxesAndFees', rows(r.value.data), rows(r.value.data).filter(t => t['name'] && t['amountType']).length)
  return { ok: true, value: taxesFrom(r.value.data, o.currency, o.types, o.today) }
}
export async function theirItems(key: string, o: { hotel: string; currency: string }): Promise<Got<Item[]>> {
  const r = await ofHotel(key, 'getItems', o.hotel)
  if (!r.ok) return r
  odd('getItems', rows(r.value.data), rows(r.value.data).filter(x => x['name']).length)
  return { ok: true, value: itemsFrom(r.value.data, o.currency) }
}
