// A whole hotel moves over: from the answers of Cloudbeds through our own addresses into the database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as fresh } from '@/app/api/new/route'
import { POST as demo } from '@/app/api/demo/route'
import { POST as known } from '@/app/api/move/known/route'
import { POST as look } from '@/app/api/move/look/route'
import { POST as read } from '@/app/api/move/read/route'
import { POST as rest } from '@/app/api/move/rest/route'
import { POST as take } from '@/app/api/move/take/route'
import { buildingFrom, placesOf } from '@/core/building'
import { clockIn, fromIso, iso } from '@/core/days'
import { step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import type { Actor } from '@/core/types'
import { bookingFrom, type Theirs } from '@/move/cloudbeds'
import { answerOf, atTheDoor, PRICED, refusal, SHUT, type Answer } from '@/server/practice'
import { fitter } from '@/move/fit'
import { freshIn, Mover, type Ask } from '@/move/mover'
import { PRACTICE } from '@/move/practice'
import { raw, snapshot } from '@/server/db'
import { act, readHotel } from '@/server/hotel'
import { loadOlder } from '@/server/rows'
import { inspect } from '../core/kit'
import { KEY, openCloudbeds, SMALL_KEY, theirHotel } from '../cloudbeds'
import { kept, ownDatabase } from './database'
import { PASS, setup, Visitor, type Door } from './visitor'

ownDatabase()
const DOORS: Record<string, Door> = { '/api/move/known': known, '/api/move/look': look, '/api/move/read': read, '/api/move/take': take, '/api/move/rest': rest }
const askAs = (v: Visitor): Ask => async (path, body) => {
  const { status: _, ...said } = await v.post<object>(DOORS[path]!, body)
  return said
}
let theirs: ReturnType<typeof theirHotel>
let close: () => Promise<void>
const was = process.env.CLOUDBEDS_API
beforeAll(async () => {
  // The day of a hotel in New York. Until four in the morning it is still the one before.
  const { day, minutes } = clockIn('America/New_York', Date.now())
  theirs = theirHotel(minutes < 240 ? day - 1 : day, { bookings: 600 })
  const c = await openCloudbeds(theirs, 0, { tired: 9 })
  process.env.CLOUDBEDS_API = c.url
  close = c.close
})
afterAll(async () => {
  await close()
  if (was === undefined) delete process.env.CLOUDBEDS_API
  else process.env.CLOUDBEDS_API = was
})
/** A hotel with the rooms that stand in Cloudbeds. */
async function ours({ without = 0, called = {} as Record<string, string> } = {}) {
  const building = buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: 10, roof: 'pitched', shared: [] })
  const places = placesOf(building)
  const v = new Visitor()
  const a = await v.post<{ ok: boolean; error?: string }>(fresh, {
    password: PASS,
    setup: setup({
      name: 'Pine Lake Inn', timezone: 'America/New_York', currency: 'USD', building,
      types: theirs.types.map(t => ({ name: called[t.name] ?? t.name, beds: 'One bed', sleeps: 2, price: Math.round(t.rate * 100), cleanMinutes: 30 })),
      rooms: theirs.rooms.slice(0, theirs.rooms.length - without).map((r, i) => ({ number: r.roomName, type: theirs.types.findIndex(t => t.id === r.roomTypeID), wing: places[i]!.wing, floor: places[i]!.floor, side: places[i]!.side, slot: places[i]!.slot })),
    }),
  })
  if (!a.ok) throw new Error(a.error)
  const me = (await v.me())!
  const by: Actor = { id: me.id, name: me.name, role: 'manager' }
  /** Everything, also from long ago. */
  const all = async () => {
    const h = (await readHotel(me.hotelId))!
    const ids = (await kept('bookings', me.hotelId)).map(b => b.id)
    return Look.at(h.with((await snapshot(db => loadOlder(db, me.hotelId, ids))).filter(c => !h.get(c.t, c.id))), Date.now())
  }
  return { v, me, by, all, mover: new Mover(askAs(v), 0) }
}

describe('the key', () => {
  it('opens the hotel for somebody who sets it up here', async () => {
    const v = new Visitor()
    expect(await v.post(look, { key: 'short' })).toMatchObject({ ok: false, error: 'This is not a whole key. It is one long word without blanks.' })
    // A client secret, or a client ID.
    expect(await v.post(look, { key: 'q8Zt4LwPx2Rk7VnB5mYc' })).toMatchObject({ ok: false, error: expect.stringMatching(/^This is not the key itself, which always begins with cbat_\. .*client secret.*press Create in the column API Key\.$/) })
    expect(await v.post(look, { key: 'cbat_wrong-key-0123456789' })).toMatchObject({ ok: false, error: 'Cloudbeds does not know this key. Copy it again, the whole of it, or make a new one there.' })
    const { hotel } = await v.post<{ hotel: Theirs }>(look, { key: KEY })
    expect(hotel).toMatchObject({ id: '1', name: 'Pine Lake Inn', currency: 'USD', checkInFrom: 960, checkOutBy: 660 })
    expect(hotel.types).toEqual([{ id: '901', name: 'King Room', cents: 98_00, people: 2 }, { id: '902', name: 'Two Queens', cents: 112_50, people: 2 }, { id: '903', name: 'Corner King (Lake View)', cents: 134_00, people: 2 }])
    expect(hotel.rooms).toHaveLength(20)
    expect(hotel.rooms[0]).toEqual({ id: '101-9', name: '101', type: 'Two Queens' })
  })
  it('cannot be tried without end', async () => {
    const v = new Visitor()
    for (let i = 0; i < 30; i++) await v.post(look, { key: 'cbat_wrong-key-0123456789' })
    expect(await v.post(look, { key: KEY })).toMatchObject({ ok: false, error: 'That was tried too often from here. Please try again in an hour.' })
  })
  it('is of no use to anybody but a manager of a real hotel', async () => {
    const body = { what: 'dirty', key: KEY, hotel: '1' }
    expect((await new Visitor().post(read, body)).status).toBe(401)
    const guest = new Visitor()
    guest.inDemo = true
    await guest.post(demo, {}, '/api/demo')
    expect(await guest.post(read, body)).toMatchObject({ ok: false, error: 'A demo hotel cannot bring anything over.' })
    expect(await guest.post(take, { seed: 'a'.repeat(12), from: 'Cloudbeds', settle: false, bookings: [bookingFrom(theirs.reservations[0])] })).toMatchObject({ ok: false, error: 'A demo hotel cannot bring anything over.' })
  })
  it('is never written down', async () => {
    const all = await raw('news').db.collections()
    expect(all.length).toBeGreaterThan(20)
    for (const c of all) expect(JSON.stringify(await c.find().toArray()), c.collectionName).not.toContain(KEY)
  })
})

/** In how many ways somebody can say no. */
const NO: Record<string, Answer> = {
  'refused politely': refusal('Invalid rate parameters'),
  'refused as a bad question': { status: 400, body: { type: 'unknown', status: 400, detail: 'roomIDs is not valid' } },
  'not found': { status: 404, body: { success: false, message: 'Unknown method' } },
  'unknown at the door': atTheDoor(401),
  'not for this key': atTheDoor(403),
  'without the scope': refusal('Your key does not have the scope read:rate'),
  'broken': { status: 500, body: null },
  'in no words at all': { status: 200, body: 'maintenance' },
  'empty': refusal('No data found'),
}
describe('whatever they refuse', () => {
  beforeEach(() => void (theirs.says = {}))
  afterAll(() => void (theirs.says = {}))
  /** Everything that somebody can live without. */
  const EXTRAS = ['getRoomTypes', 'getRooms', 'getRatePlans', 'getReservationNotes', 'getRoomBlocks', 'getHousekeepingStatus', 'getTaxesAndFees', 'getItems']

  it('the hotel opens for the set-up as long as they know the key', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const opened = async (says: typeof theirs.says) => {
      theirs.says = says
      const a = await new Visitor().post<{ ok: boolean; error?: string; hotel: Theirs }>(look, { key: KEY })
      expect(a, JSON.stringify(Object.keys(says))).toMatchObject({ ok: true, hotel: { name: 'Pine Lake Inn' } })
      return a.hotel
    }
    for (const [how, answer] of Object.entries(NO)) {
      const no = () => answer
      // Without the list of kinds the rooms say their own, and the prices are known from elsewhere.
      const kinds = await opened({ getRoomTypes: no })
      expect([kinds.types.map(t => `${t.name} ${t.cents}`).sort(), kinds.rooms.length], how).toEqual([['Corner King (Lake View) 13400', 'King Room 9800', 'Two Queens 11250'], 20])
      // Without their plans there is another question about prices, which wants to know all four things.
      expect((await opened({ getRatePlans: no })).types.map(t => t.cents), how).toEqual([98_00, 112_50, 134_00])
      expect((await opened({ getRatePlans: no, getRoomTypes: q => (q.has('startDate') ? answer : null) })).types.map(t => [t.name, t.cents]), how).toEqual([['King Room', null], ['Two Queens', null], ['Corner King (Lake View)', null]])
      const bare = await opened({ getRooms: no })
      expect([bare.rooms, bare.types.length, how === 'empty' || !!bare.gap], how).toEqual([[], 3, true])
      expect(await opened({ getRoomTypes: no, getRooms: no, getRatePlans: no }), how).toMatchObject({ rooms: [], types: [] })
    }
    // Only when the hotel itself stays closed there is nothing to go on with.
    for (const [how, answer] of Object.entries(NO)) {
      if (how === 'empty') continue
      theirs.says = { getHotelDetails: () => answer }
      expect(await new Visitor().post(look, { key: KEY }), how).toMatchObject({ ok: false, error: expect.stringMatching(/^(This key may not read the hotel|Cloudbeds )/) })
    }
    quiet.mockRestore()
  })
  it('the bookings come over all the same, and somebody is told what is missing', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    for (const [how, answer] of Object.entries(NO)) {
      theirs.says = Object.fromEntries(EXTRAS.map(name => [name, () => answer]))
      theirs.asked.length = 0
      expect(await mover.read(KEY, l.today, 'USD', l), how).toBe(true)
      const bag = mover.state.getState().bag!
      expect(bag.bookings, how).toHaveLength(600)
      const all = ['notes', 'closed rooms', 'prices', 'taxes', 'extras', 'which rooms are clean']
      const denied = ['unknown at the door', 'not for this key', 'without the scope'].includes(how)
      expect([bag.missing, bag.failed], how).toEqual(denied ? [all, []] : how === 'empty' ? [[], []] : [[], all])
      // Nobody asks a hundred times for something that does not come. A server that is only tired is asked four times each.
      if (how !== 'empty') expect(theirs.asked.filter(n => EXTRAS.includes(n)).length, how).toBeLessThan(70)
    }
    // One bad month in between ends nothing.
    let months = 0
    theirs.says = { getRatePlans: q => (q.get('startDate')! < iso(l.today + 31 * 5) && q.get('startDate')! >= iso(l.today + 31 * 4) && ++months ? refusal('Invalid rate parameters') : null) }
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    const { rates, failed, missing } = mover.state.getState().bag!
    expect([months > 0, failed, missing, new Set(rates.map(r => r.day)).size]).toEqual([true, ['prices'], [], PRICED - (SHUT[1] - SHUT[0]) - 31])
    quiet.mockRestore()
  })
  it('a period that is too long is read in shorter ones', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const nights = (q: URLSearchParams) => fromIso(q.get('reservationCheckOutTo')!)! - fromIso(q.get('reservationCheckOutFrom')!)!
    for (const [most, answer] of [[400, NO['refused politely']!], [100, NO['refused as a bad question']!], [30, refusal('Date range is too long')], [100, NO['broken']!]] as const) {
      // Each in a hotel of its own, because nobody may ask our server without end.
      const { mover, me } = await ours()
      const l = Look.at((await readHotel(me.hotelId))!, Date.now())
      theirs.says = { getReservationsWithRateDetails: q => (nights(q) > most ? answer : null) }
      expect(await mover.read(KEY, l.today, 'USD', l), String(most)).toBe(true)
      expect(mover.state.getState().bag, String(most)).toMatchObject({ bookings: { length: 600 }, failed: [], missing: [] })
    }
    // When nothing helps, it says so and does not turn in circles.
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    for (const [answer, says] of [[NO['refused politely']!, 'Cloudbeds says: "Invalid rate parameters"'], [NO['not for this key']!, 'This key may not read the bookings. Make a new one in Cloudbeds and tick everything that begins with "read".'], [NO['broken']!, 'Cloudbeds could not answer. Try again in a few minutes.']] as const) {
      theirs.says = { getReservationsWithRateDetails: () => answer }
      theirs.asked.length = 0
      expect(await mover.read(KEY, l.today, 'USD', l)).toBe(false)
      expect(mover.state.getState().stage).toEqual({ is: 'start', error: says })
      expect(theirs.asked.length).toBeLessThan(30)
    }
    quiet.mockRestore()
  })
  it('a page or a month that never comes costs only itself', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ends = (r: Record<string, unknown>) => fromIso(String(r['reservationCheckOut']).slice(0, 10))!
    const between = (from: number, to: number) => theirs.reservations.filter(r => ends(r) >= from && ends(r) <= to).length
    const asked = (q: URLSearchParams) => ['reservationCheckOutFrom', 'reservationCheckOutTo'].map(k => fromIso(q.get(k)!)!) as [number, number]
    // Something there is broken for good, and every answer with it in it.
    for (const answer of [NO['broken']!, NO['refused politely']!]) {
      const { mover, me } = await ours()
      const l = Look.at((await readHotel(me.hotelId))!, Date.now())
      const [bad, gone] = [l.today - 40, [] as [number, number][]]
      theirs.says = { getReservationsWithRateDetails: q => (([from, to]) => (from <= bad && to >= bad ? (gone.push([from, to]), answer) : null))(asked(q)) }
      expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
      const [from, to] = gone.at(-1)!
      expect([to - from + 1, between(from, to) > 0]).toEqual([31, true])
      expect(mover.state.getState().bag).toMatchObject({ bookings: { length: 600 - between(from, to) }, failed: ['some bookings'], missing: [] })
    }
    // They do not go back or ahead so far, nor so deep into one list.
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    theirs.says = { getReservationsWithRateDetails: q => (([from, to]) => (from < l.today - 200 || to > l.today + 500 ? refusal('Invalid date range') : null))(asked(q)) }
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    const { bookings, failed } = mover.state.getState().bag!
    expect([failed, bookings.length <= between(l.today - 200, l.today + 500), bookings.length >= between(l.today - 169, l.today + 469)]).toEqual([['some bookings'], true, true])
    theirs.says = { getReservationsWithRateDetails: q => (Number(q.get('pageNumber')) > 3 ? refusal('Invalid pageNumber') : null) }
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    expect(mover.state.getState().bag).toMatchObject({ bookings: { length: 600 }, failed: [] })
    quiet.mockRestore()
  })
  it('short pages, the same page twice and a total that counts something else lose nobody', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    const v = new Visitor()
    theirs.most = 7
    expect((await v.post<{ hotel: Theirs }>(look, { key: KEY })).hotel.rooms).toHaveLength(20)
    theirs.most = 60
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    expect(mover.state.getState().bag!.bookings).toHaveLength(600)
    // One hotel in it, and so they count one.
    const many = theirHotel(theirs.today, { floors: 3, each: 100, bookings: 1 })
    theirs.says = { getRooms: q => (a => ({ ...a, body: { ...(a.body as object), total: 1 } }))(answerOf(many, 'getRooms', q, false)) }
    expect((await v.post<{ hotel: Theirs }>(look, { key: KEY })).hotel.rooms).toHaveLength(300)
    // Somebody there does not listen to the number of the page.
    theirs.says = { getRooms: () => answerOf(many, 'getRooms', new URLSearchParams({ pageSize: '100' }), false) }
    theirs.asked.length = 0
    expect((await v.post<{ hotel: Theirs }>(look, { key: KEY })).hotel.rooms).toHaveLength(100)
    expect(theirs.asked.filter(n => n === 'getRooms').length).toBeLessThan(5)
    // And somebody does not take so long a page.
    theirs.most = 100
    theirs.says = { getRooms: q => (Number(q.get('pageSize') ?? 0) > 50 ? refusal('Invalid pageSize') : null), getHousekeepingStatus: q => (q.has('pageSize') ? refusal('Invalid pageSize') : null) }
    expect((await v.post<{ hotel: Theirs }>(look, { key: KEY })).hotel.rooms).toHaveLength(20)
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    expect(mover.state.getState().bag).toMatchObject({ dirty: ['102'], failed: [], missing: [] })
    quiet.mockRestore()
  })
  it('without the contact details everybody comes by name', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    for (const [answer, lost] of [[NO['not for this key']!, { missing: ['contact details'], failed: [] }], [NO['refused politely']!, { missing: [], failed: ['contact details'] }]] as const) {
      theirs.says = { getReservationsWithRateDetails: q => (q.has('includeGuestsDetails') ? answer : null) }
      expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
      const bag = mover.state.getState().bag!
      expect(bag).toMatchObject(lost)
      expect([bag.bookings.length, bag.bookings.every(b => b.name && !b.email)]).toEqual([600, true])
    }
    quiet.mockRestore()
  })
  it('of two hotels in one account only the one of the key comes', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    const before = { rooms: theirs.rooms, reservations: theirs.reservations }
    theirs.rooms = [...theirs.rooms, ...theirs.rooms.map(r => ({ ...r, propertyID: '2', roomID: `2-${r.roomID}` }))]
    theirs.reservations = [...theirs.reservations, ...theirs.reservations.slice(0, 50).map(r => ({ ...r, propertyID: '2', reservationID: `2${r['reservationID'] as string}` }))]
    expect((await new Visitor().post<{ hotel: Theirs }>(look, { key: KEY })).hotel.rooms).toHaveLength(20)
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    expect(mover.state.getState().bag).toMatchObject({ bookings: { length: 600 }, dirty: ['102'] })
    Object.assign(theirs, before)
    quiet.mockRestore()
  })
  it('the log of the server tells which question it was, and neither the key nor anything about a guest', async () => {
    const lines: string[] = []
    const heard = vi.spyOn(console, 'warn').mockImplementation((...all: unknown[]) => void lines.push(all.join(' ')))
    const { mover, me } = await ours()
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    theirs.says = {
      getRatePlans: () => refusal(`Invalid rate parameters for ${KEY}`),
      // In another form than they have written down.
      getRooms: () => ({ status: 200, body: { success: true, data: [{ propertyID: '1', units: [{ label: 'Room 101', 'Ann Lee': 1 }] }] } }),
      getReservationsWithRateDetails: () => ({ status: 200, body: { success: true, data: theirs.reservations.slice(0, 5).map(({ rooms: _, ...r }) => r), total: 5 } }),
    }
    expect(await mover.read(KEY, l.today, 'USD', l)).toBe(true)
    heard.mockRestore()
    const text = lines.join('\n')
    expect(text).toContain('Cloudbeds, getRatePlans(startDate, endDate, detailedRates): 200 Invalid rate parameters for ***')
    expect(text).toContain('Cloudbeds, getRooms: nobody here understands any of these 1.')
    expect(text).toMatch(/Cloudbeds, getReservationsWithRateDetails: nobody here understands any of these 5\. One of them looks like this: \{reservationID: string, propertyID: string, guestID: string/)
    expect(text).not.toContain(KEY)
    for (const r of theirs.reservations.slice(0, 5)) for (const secret of [r['guestName'], r['reservationID']] as string[]) expect(text).not.toContain(secret)
    expect(text).not.toMatch(/Ann Lee|Room 101|@example|\+1 906|\d{4}-\d\d-\d\d/)
  })
})

describe('the whole hotel', () => {
  it('comes over with every balance as it was, and a second time only what is new', async () => {
    const { mover, all, me, by } = await ours()
    const here = Look.at((await readHotel(me.hotelId))!, Date.now())
    const { today } = here
    expect(await mover.read(KEY, today, 'USD', here)).toBe(true)
    const bag = mover.state.getState().bag!
    expect(bag.bookings).toHaveLength(600)
    expect([bag.missing, bag.failed]).toEqual([[], []])
    // Not one night gets lost between two months, and a month without a price does not end the ones after it.
    expect(new Set(bag.rates.map(r => r.day)).size).toBe(PRICED - (SHUT[1] - SHUT[0]))
    expect(bag.rates).toHaveLength(3 * (PRICED - (SHUT[1] - SHUT[0])))
    expect(await mover.take(here)).toBe(true)
    const { result, stage } = mover.state.getState()
    expect(stage).toEqual({ is: 'done', error: null })
    expect({ ...result, nights: 0 }).toEqual({ brought: 600, known: 0, left: [], differs: [], closed: 1, nights: 0, taxes: 2, extras: 3, behind: [{ name: 'Beach fee', why: 'It is only charged on some days of the year, or changes with them.' }] })
    expect(result.nights).toBe(PRICED - (SHUT[1] - SHUT[0]))

    const l = await all()
    expect(inspect(l.h)).toBe('')
    for (const raw of theirs.reservations) {
      const b = l.h.by('bookings', 'outside', `Cloudbeds ${raw['reservationID'] as string}`)[0]!
      const party = b.leadId ? l.h.by('bookings', 'lead', b.leadId) : [b]
      expect(party.reduce((n, x) => n + l.bill(x).due, 0), b.outside!).toBe(Math.round((raw['balance'] as number) * 100))
      expect(l.name(b)).toBe(raw['guestName'])
      expect(b.status).toBe({ canceled: 'cancelled', no_show: 'noshow', checked_out: 'out', checked_in: 'in', confirmed: 'booked', not_confirmed: 'booked' }[raw['status'] as string])
      const rooms = raw['rooms'] as { roomName: string | null }[]
      if (b.status !== 'cancelled' && b.status !== 'noshow') expect(party.map(x => l.roomOf(x)?.number ?? null)).toEqual(rooms.map(r => r.roomName))
    }
    // Taxes count from tonight on, for whoever books now. Those that came over keep their sum, as counted above.
    expect(l.hotel.taxes.map(t => [t.name, t.per, t.amount, t.rooms, t.extras, t.from])).toEqual([['State tax', 'percent', 6000, true, true, today], ['City assessment', 'percent', 4000, true, false, today]])
    expect(l.hotel.extras.map(x => [x.name, x.price, x.per, x.taxed, x.online])).toEqual([['Breakfast', 12_00, 'once', true, false], ['Parking', 8_50, 'once', false, false], ['Pet fee', 20_00, 'once', false, false]])
    // The prices of the coming nights, a closed room, and the one that waits for somebody to clean it.
    const king = l.types.find(t => t.name === 'King Room')!
    expect([0, 1, 2, 3, 4, 5, 6].map(i => l.price(king.id, today + i)).sort((a, b) => a - b)).toEqual([98_00, 98_00, 98_00, 98_00, 98_00, 118_00, 118_00])
    expect(l.h.all('stays').find(s => !s.bookingId)).toMatchObject({ from: today + 300, to: today + 303, reason: 'New carpet' })
    expect(l.rooms.find(r => r.number === '102')!.clean).toBe('dirty')
    // In the record it is one line, and whoever does not want the prices takes them back with one press.
    const line = (await kept('log', me.hotelId)).filter(e => e.lines[0]!.startsWith('Took over')).map(({ lines, undo }) => ({ lines, undo }))
    expect(line).toEqual([{ lines: [expect.stringMatching(/^Took over from Cloudbeds: 2 taxes, 3 extras, 1 closed room, the prices of \d+ nights and 1 room to clean$/)], undo: 'yes' }])
    // Guests who came more than once are one person.
    expect(l.h.all('guests').length).toBeLessThan(600)

    // Meanwhile somebody cancels over there, somebody else changes their dates, and a new one comes.
    const [gone, later] = theirs.reservations.filter(r => r['status'] === 'confirmed') as [Record<string, unknown>, Record<string, unknown>]
    const before = structuredClone(theirs.reservations)
    gone['status'] = 'canceled'
    for (const r of later['rooms'] as Record<string, unknown>[]) r['roomCheckOut'] = later['reservationCheckOut'] = '2027-11-30'
    theirs.reservations.push({ ...structuredClone(before[0]!), reservationID: '999', rooms: (before[0]!['rooms'] as object[]).map(r => ({ ...r, subReservationID: '999', roomName: null, roomID: null })) })
    // And somebody has changed a price here. A second time the prices stay behind, unless a person wants them.
    const steps = [step('setPrice', { cells: [{ type: king.id, day: today + 9, cents: 143_00 }] })]
    const o = run(l.h, steps, { now: Date.now(), by, seed: 'priceoftoday', via: 'hand' })
    if (!o.ok) throw new Error(o.error)
    expect(await act(me.hotelId, by, { seed: 'priceoftoday', expect: sentences(o.done), via: 'hand', steps })).toMatchObject({ ok: true })
    expect(await mover.again(today, 'USD', l)).toBe(true)
    // Also those from long ago, which are not in the memory of the browser.
    expect([mover.state.getState().bag!.known.size, freshIn(mover.state.getState().bag!).map(m => m.id), mover.state.getState().rest]).toEqual([600, ['999'], false])
    expect(await mover.take(l)).toBe(true)
    const again = mover.state.getState().result
    expect([again.brought, again.known, again.left, again.nights, again.taxes, again.extras, again.behind]).toEqual([1, 600, [], 0, 0, 0, []])
    expect((await all()).price(king.id, today + 9)).toBe(143_00)
    expect(again.differs.map(d => d.what).sort()).toEqual(['cancelled', expect.stringMatching(/^now .+ to 30 Nov/)])
    expect(inspect((await all()).h)).toBe('')
    theirs.reservations = before
  })

  it('knows a type that is called otherwise here, on the first day because somebody has said it and later from the bookings themselves', async () => {
    const [king, corner] = ['King Room', 'Corner King (Lake View)']
    const { mover, v, me } = await ours({ called: { [king]: 'Garden side', [corner]: 'Water side' } })
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    const idOf = (name: string) => l.types.find(t => t.name === name)!.id
    const said = { [king]: idOf('Garden side'), [corner]: idOf('Water side') }
    expect(await mover.read(KEY, l.today, 'USD', l, said)).toBe(true)
    expect(await mover.take(l)).toBe(true)
    expect(mover.state.getState().result).toMatchObject({ brought: 600, left: [], nights: PRICED - (SHUT[1] - SHUT[0]) })
    // Another day, in another browser. A new one has come that waits for a room of that type.
    const before = theirs.reservations
    const one = structuredClone(before.find(r => r['status'] === 'confirmed' && (r['rooms'] as object[]).length === 1)!)
    theirs.reservations = [...before, { ...one, reservationID: '998', rooms: (one['rooms'] as object[]).map(r => ({ ...r, subReservationID: '998', roomTypeName: corner, roomName: null, roomID: null })) }]
    const later = new Mover(askAs(v), 0)
    expect(await later.read(KEY, l.today, 'USD', l)).toBe(true)
    expect(later.state.getState().said).toEqual(said)
    expect(await later.take(l)).toBe(true)
    expect(later.state.getState().result).toMatchObject({ brought: 1, known: 600, left: [], differs: [] })
    expect((await kept('bookings', me.hotelId)).filter(b => b.outside === 'Cloudbeds 998').map(b => b.typeId)).toEqual([said[corner]])
    theirs.reservations = before
  })
  it('comes over as far as it fits: some rooms are not here, others are taken', async () => {
    const { mover, all, me, by } = await ours({ without: 3 })
    const l = Look.at((await readHotel(me.hotelId))!, Date.now())
    // Somebody was booked here by hand into a room that is taken over there.
    const theirsNext = theirs.reservations.map(r => bookingFrom(r)).find(m => m && m.rooms.length === 1 && m.rooms[0]!.status === 'booked' && m.rooms[0]!.room && l.rooms.some(r => r.number === m.rooms[0]!.room))!
    const r = theirsNext.rooms[0]!
    const mine = l.rooms.find(x => x.number === r.room)!
    const steps = [step('newBooking', { name: 'Kim Own', type: mine.typeId, room: mine.id, from: r.from, to: r.to, people: 1 })]
    const o = run(l.h, steps, { now: Date.now(), by, seed: 'abcdefghijkl', via: 'hand' })
    if (!o.ok) throw new Error(o.error)
    expect(await act(me.hotelId, by, { seed: 'abcdefghijkl', expect: sentences(o.done), via: 'hand', steps })).toMatchObject({ ok: true })

    await mover.read(SMALL_KEY, l.today, 'USD', l)
    expect(mover.state.getState().bag).toMatchObject({ missing: ['closed rooms', 'prices', 'taxes', 'extras'], failed: [] })
    await mover.take(l)
    const { result } = mover.state.getState()
    const after = await all()
    expect(inspect(after.h)).toBe('')
    // Whoever is in one of the three rooms that are missing cannot be here without a room.
    const without = new Set(theirs.rooms.slice(-3).map(x => x.roomName))
    const inside = theirs.reservations.filter(x => x['status'] === 'checked_in' && (x['rooms'] as { roomName: string }[]).some(y => without.has(y.roomName)))
    expect(result.left.filter(x => x.why.endsWith('would be here without a room.'))).toHaveLength(inside.length)
    expect(result.brought + result.left.length).toBe(600)
    const b = after.h.by('bookings', 'outside', `Cloudbeds ${theirsNext.id}`)[0]
    if (b) expect(after.roomOf(b)).toBeNull()
    else expect(result.left.map(x => x.id)).toContain(theirsNext.id)
  })

  it('taxes are never charged twice, and what the hotel sells already stays as it is', async () => {
    const { v, all, by, me } = await ours()
    const at = await all()
    const steps = [step('setTax', { tax: null, name: 'Room tax', per: 'percent', amount: 11_000, included: false, fee: false, rooms: true, extras: false, most: null, from: at.today }), step('setExtra', { extra: null, name: 'breakfast', price: 15_00, per: 'both', taxed: false, online: true })]
    const o = run(at.h, steps, { now: Date.now(), by, seed: 'owntaxes0001', via: 'hand' })
    if (!o.ok) throw new Error(o.error)
    expect(await act(me.hotelId, by, { seed: 'owntaxes0001', expect: sentences(o.done), via: 'hand', steps })).toMatchObject({ ok: true })
    const tax = { name: 'State tax', per: 'percent', amount: 6000, included: false, fee: false, rooms: true, extras: true, most: null }
    const extra = (name: string) => ({ name, price: 5_00, taxed: true })
    const order = { seed: 'mtaxes00000001', from: 'Cloudbeds', closed: [], rates: [], dirty: [], taxes: [tax], extras: [extra('Breakfast'), extra('Parking'), extra('Parking'), extra('1234')] }
    expect(await v.post(rest, order)).toMatchObject({ ok: true, taxes: 0, extras: 1, behind: [{ name: 'Parking', why: 'There is already an extra called Parking.' }, { name: '1234', why: 'The name of the extra needs letters.' }] })
    const l = await all()
    expect([l.hotel.taxes.map(t => t.name), l.hotel.extras.map(x => [x.name, x.price])]).toEqual([['Room tax'], [['breakfast', 15_00], ['Parking', 5_00]]])
    // A page that is open since yesterday does not say them at all.
    const { taxes: _, extras: __, ...old } = order
    expect(await v.post(rest, { ...old, seed: 'mtaxes00000002', dirty: [l.rooms[0]!.id] })).toMatchObject({ ok: true, taxes: 0, extras: 0, behind: [] })
  })
  it('an order whose answer got lost is not done twice', async () => {
    const { v, all } = await ours()
    const l = await all()
    const some = theirs.reservations.slice(0, 40).flatMap(r => fitter(l).booking(bookingFrom(r)!) ?? [])
    const order = { seed: 'mlostanswer0001', from: 'Cloudbeds', settle: true, bookings: some }
    const [a, b] = [await v.post(take, order), await v.post(take, order)]
    expect(a).toMatchObject({ ok: true, brought: 40, known: 0 })
    expect(b).toMatchObject({ ok: true, brought: 40, known: 0 })
    const after = await all()
    expect(after.h.all('bookings').filter(x => x.outside && (!x.leadId || x.leadId === x.id))).toHaveLength(40)
    expect(after.unsettled()).toEqual([])
  })
  it('has a hotel to practise with, and asks nobody outside for it', async () => {
    const asked = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Nobody may be asked.'))
    const was = process.env.CLOUDBEDS_API
    delete process.env.CLOUDBEDS_API
    try {
      const v = new Visitor()
      const a = await v.post<{ ok: boolean; hotel: Theirs }>(look, { key: PRACTICE })
      expect(a).toMatchObject({ ok: true, hotel: { name: 'The Practice Inn', currency: 'USD' } })
      expect([a.hotel.rooms.length, a.hotel.types.length]).toEqual([20, 3])
      const { mover, me, all } = await ours()
      const here = Look.at((await readHotel(me.hotelId))!, Date.now())
      expect(await mover.read(PRACTICE, here.today, 'USD', here)).toBe(true)
      expect(mover.state.getState().bag!.bookings).toHaveLength(200)
      expect(await mover.take(here)).toBe(true)
      expect(mover.state.getState().result).toMatchObject({ brought: 200, left: [] })
      const l = await all()
      expect(inspect(l.h)).toBe('')
      // Somebody is in the house, somebody arrives, and somebody has left.
      expect(new Set(l.h.all('bookings').map(b => b.status))).toEqual(new Set(['in', 'booked', 'out', 'cancelled', 'noshow']))
      expect(l.missed().length).toBe(0)
      expect(asked).not.toHaveBeenCalled()
    } finally {
      asked.mockRestore()
      process.env.CLOUDBEDS_API = was
    }
  })
})
