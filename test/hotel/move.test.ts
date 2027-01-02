// Lists of bookings as other programs export them, and the names of rooms that differ between two programs.
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fromIso } from '@/core/days'
import type { Moved } from '@/core/moved'
import { bookingFrom, closedFrom, dirtyFrom, extrasFrom, hotelFrom, isLast, itemsFrom, ratesFrom, taxesFrom, usualPrices } from '@/move/cloudbeds'
import { cameOver, type Bag } from '@/move/mover'
import { fitter, inTurn, kindFrom, learnt, likely, numberFrom, tellOf, unknownIn } from '@/move/fit'
import { readLines, readDocument, readSheet } from '@/move/sheet'
import { readAmount, readDate, readTable, spread } from '@/move/table'
import { tiny } from '../core/kit'

const day = (t: string) => fromIso(t)!
const today = day('2026-12-24')
const table = (text: string, currency = 'USD') => readTable(readLines(text), { currency, today })
const good = (text: string, currency?: string) => {
  const r = table(text, currency)
  if (!r.ok) throw new Error(r.error)
  return r
}

describe('a table', () => {
  it('as Cloudbeds writes it', () => {
    const { bookings, unclear } = good(`Name,Email,Phone Number,Mobile,Adults,Children,Room Number,Accommodation Total,Amount Paid,Check in Date,Check out Date,Nights,Room Type,Grand Total,Deposit,Balance Due,Reservation Date,Source,Status,Country,Estimated Arrival Time,Third Party Confirmation Number,Reservation Number
"Lee, Ann",ann@example.com,,+1 906 555 0101,2,1,"101, 102",$400.00,$100.00,12/28/2026,12/30/2026,2,"King, Two queens","$440.00",0,$340.00,12/01/2026,Booking.com (Hotel Collect),Confirmed,US,9:30 PM,BK77,8837261512
Bo Ek,,555 0102 333,,1,0,201,98.00,107.80,12/23/2026,12/26/2026,3,King,107.80,,0.00,12/20/2026,Walk-In,Checked In,US,,,8837261513
Cy Oh,,,,1,0,,0,0,01/05/2027,01/06/2027,1,King,0,,0,12/21/2026,Phone,Canceled,US,,,8837261514
`)
    expect(unclear).toEqual([])
    expect(bookings.map(b => b.id)).toEqual(['8837261512', '8837261513', '8837261514'])
    expect(bookings[0]).toEqual({
      id: '8837261512', name: 'Lee, Ann', email: 'ann@example.com', phone: '+1 906 555 0101', home: 'US', source: 'Booking.com (Hotel Collect)', made: day('2026-12-01') * 86_400_000, ended: null, eta: 1290, total: 440_00, paid: 100_00, notes: ['Number at Booking.com (Hotel Collect): BK77'],
      rooms: [
        { id: '8837261512', type: 'King', room: '101', from: day('2026-12-28'), to: day('2026-12-30'), status: 'booked', people: 2, prices: [100_00, 100_00], guest: '' },
        { id: '8837261512/2', type: 'Two queens', room: '102', from: day('2026-12-28'), to: day('2026-12-30'), status: 'booked', people: 1, prices: [100_00, 100_00], guest: '' },
      ],
    })
    expect(bookings[1]!.rooms[0]).toMatchObject({ status: 'in', prices: [32_67, 32_67, 32_66] })
    expect(bookings[2]!.rooms[0]).toMatchObject({ status: 'cancelled', room: null })
  })
  it('from anywhere else, with other words, other dates and other money', () => {
    const { bookings } = good('Guest;Arrival;Departure;Room;Price;Paid;Booking\nMüller, Jörg;24.12.2026;27.12.2026;12;1.234,50 €;0,00 €;A-1\nRéne;13.01.2027;14.01.2027;;80;;A-2\n', 'EUR')
    expect(bookings.map(b => [b.name, b.rooms[0]!.from - today, b.rooms[0]!.room, b.rooms[0]!.status, b.total, b.paid])).toEqual([['Müller, Jörg', 0, '12', 'in', 1234_50, 0], ['Réne', 20, null, 'booked', 80_00, 0]])
  })
  it('with one line for each room, and with lines that are none', () => {
    const { bookings, unclear } = good('Bookings of December\n\nReservation,First name,Last name,Check-in,Nights,Room,Total,Comments\n7,Ann,Lee,2026-12-28,2,1,200,Late\n7,Ann,Lee,2026-12-28,2,2,300,\n8,Bo,Ek,sometime,2,3,50,\n9,Cy,Oh,2026-12-28,0,3,50,\n,,,,,Total,550,\n')
    expect(bookings).toHaveLength(1)
    expect(bookings[0]).toMatchObject({ name: 'Ann Lee', total: 500_00, notes: ['Late'] })
    expect(bookings[0]!.rooms.map(r => [r.id, r.room, r.prices])).toEqual([['7', '1', [100_00, 100_00]], ['7/2', '2', [150_00, 150_00]]])
    expect(unclear).toEqual([{ line: 6, why: 'It has no day of arrival or no day of departure.' }, { line: 7, why: 'It has no day of arrival or no day of departure.' }])
  })
  it('says what is missing in it', () => {
    expect(table('a,b\n1,2')).toEqual({ ok: false, error: 'I find no bookings in this file. The first line has to name the columns, such as Guest, Check-in and Check-out.' })
    expect(table('Guest name,Email,Check-in\nAnn,x,2026-12-28')).toEqual({ ok: false, error: 'This list does not say the day of departure. Export it again with this column.' })
    expect(table('Guest,Check-in,Check-out\n')).toEqual({ ok: false, error: 'There are no bookings in this file.' })
  })
  it('reads dates and amounts as people write them', () => {
    for (const t of ['2026-12-28', '12/28/2026', '12/28/26', 'Dec 28, 2026', 'Mon, 28 Dec 2026', '28-Dec-26', '28th December 2026', '2026-12-28 15:00']) expect(readDate(t, true), t).toBe(day('2026-12-28'))
    expect([readDate('05/06/2026', true), readDate('05/06/2026', false), readDate('31/02/2026', false), readDate('soon', true)]).toEqual([day('2026-05-06'), day('2026-06-05'), null, null])
    expect(['$1,234.50', '1.234,50 €', '1234.5', '1,234', '1.234', '12.5', '(20.00)', '-3', '', 'free', 'USD 98'].map(t => readAmount(t, 'USD'))).toEqual([1234_50, 1234_50, 1234_50, 1234_00, 1234_00, 12_50, -20_00, -3_00, null, null, 98_00])
    expect(['¥12,000', '12000'].map(t => readAmount(t, 'JPY'))).toEqual([12_000, 12_000])
    expect(spread(100, 3)).toEqual([34, 33, 33])
  })
})

// ---- files
const crcFree = (files: Record<string, string>) => {
  const [parts, list]: [Buffer[], Buffer[]] = [[], []]
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const [n, raw] = [Buffer.from(name), Buffer.from(text)]
    const packed = deflateRawSync(raw)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(8, 8)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(raw.length, 22)
    head.writeUInt16LE(n.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(packed.length, 20)
    entry.writeUInt32LE(raw.length, 24)
    entry.writeUInt16LE(n.length, 28)
    entry.writeUInt32LE(at, 42)
    parts.push(head, n, packed)
    list.push(entry, n)
    at += 30 + n.length + packed.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...parts, ...list, end]))
}
describe('an Excel file', () => {
  it('is read with its words, its numbers and its dates', async () => {
    const r = await readSheet(crcFree({
      'xl/workbook.xml': '<workbook><sheets/></workbook>',
      'xl/sharedStrings.xml': '<sst><si><t>Guest</t></si><si><t>Check-in</t></si><si><t>Check-out</t></si><si><r><t xml:space="preserve">Ann </t></r><r><t>O&apos;Lee &amp; Bo</t></r></si></sst>',
      'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/><numFmt numFmtId="171" formatCode="&quot;day&quot; 0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/><xf numFmtId="22"/></cellXfs></styleSheet>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>46384</v></c><c r="C2" s="3"><v>12.5</v></c><c r="D2" s="4"><v>46386.625</v></c><c r="E2" t="inlineStr"><is><t>Hi</t></is></c><c r="F2"/></row></sheetData></worksheet>',
    }))
    expect(r).toEqual({ ok: true, sheets: [[['Guest', 'Check-in', '', 'Check-out'], ["Ann O'Lee & Bo", '2026-12-28', '12.5', '2026-12-30 15:00', 'Hi', '']]] })
    expect(r.ok && good(r.sheets[0]!.map(c => c.join(',')).join('\n')).bookings[0]).toMatchObject({ name: "Ann O'Lee & Bo" })
  })
  it('or a letter from Word gives its lines, and the cells of its tables', async () => {
    const p = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`
    const word = `<w:document><w:body>${p('Our group')}<w:tbl><w:tr><w:tc>${p('Name')}</w:tc><w:tc>${p('Arrival')}</w:tc></w:tr><w:tr><w:tc>${p('Anna &amp; Bo')}</w:tc><w:tc>${p('2026-12-28')}</w:tc></w:tr></w:tbl><w:p><w:r><w:t>Cleo Marsh</w:t><w:tab/><w:t>king</w:t></w:r></w:p></w:body></w:document>`
    expect(await readDocument(crcFree({ 'word/document.xml': word }))).toEqual({ ok: true, sheets: [[['Our group'], ['Name', 'Arrival'], ['Anna & Bo', '2026-12-28'], ['Cleo Marsh', 'king']]] })
    expect(await readDocument(new TextEncoder().encode('Name,Arrival\nAnna,2026-12-28'))).toEqual({ ok: true, sheets: [[['Name', 'Arrival'], ['Anna', '2026-12-28']]] })
    expect((await readDocument(crcFree({ 'other.xml': '<a/>' }))).ok).toBe(false)
  })
  it('of another kind says what to do', async () => {
    const say = async (bytes: number[]) => ((await readSheet(new Uint8Array(bytes))) as { error: string }).error
    expect(await say([])).toBe('This file is empty.')
    expect(await say([0xd0, 0xcf, 0x11, 0xe0])).toBe('This is an Excel file of the old kind. Open it and save it as .xlsx or .csv.')
    expect(await say([0x25, 0x50, 0x44, 0x46])).toBe('A PDF cannot be read here. Export the list as Excel or CSV.')
    expect(await say([0x50, 0x4b, 3, 4, 0, 0])).toMatch(/^This file cannot be read\./)
  })
  it('as a list keeps commas, quotes and new lines inside of quotes', () => {
    expect(readLines('\ufeffa;"b;1";c\r\n"say ""hi""";"two\nlines";3')).toEqual([['a', 'b;1', 'c'], ['say "hi"', 'two\nlines', '3']])
  })
})

describe('names that differ', () => {
  it('a room is found by its number, however it is called', () => {
    expect(['101', 'Room 101', 'KNG(1)', 'Deluxe King 204', 'DBL (12)', '#7', 'Lakeside', 'The Presidential Suite'].map(numberFrom)).toEqual(['101', '101', 'KNG 1', '204', 'DBL 12', '7', 'Lakeside', 'The Pres'])
  })
  const h = tiny()
  const here = { rooms: h.all('rooms'), types: h.all('types') }
  const m = (x: Partial<Moved['rooms'][number]>, id = '1'): Moved => ({ id, name: 'Ann Lee', email: '', phone: '', home: '', source: '', made: 0, ended: null, eta: null, total: 100, paid: 0, notes: [], rooms: [{ id, type: 'Small', room: '1', from: today + 1, to: today + 2, status: 'booked', people: 1, prices: [], guest: '', ...x }] })
  it('a type is known by its name, by its room, or by what a person says', () => {
    const fit = fitter(here)
    expect(fit.booking(m({}))!.rooms[0]).toMatchObject({ type: 'a', room: 'r1' })
    expect(fit.booking(m({ type: 'Budget', room: 'Room 3' }))!.rooms[0]).toMatchObject({ type: 'b', room: 'r3' })
    expect(fit.booking(m({ type: 'Budget', room: null }))).toBeNull()
    expect(fitter(here, { Budget: 'b' }).booking(m({ type: 'Budget', room: '77' }))!.rooms[0]).toMatchObject({ type: 'b', room: null })
    expect(unknownIn([m({ type: 'Budget', room: null }), m({ type: 'Budget', room: '77', status: 'in' }), m({})], fit)).toEqual({ types: [{ name: 'Budget', bookings: 2, now: 1 }], rooms: [{ name: '77', bookings: 1, now: 1 }] })
    expect(likely('Big room with a bed', here.types)?.name).toBe('Big')
    expect(likely('Penthouse', here.types)).toBeNull()
  })
  it('a type with a long name is found by the short one that it has here', () => {
    const long = 'Deluxe Two Queen Beds Room with Lake View and Balcony'
    expect([long, 'Penthouse', 'King Suite (Lake View) with a large Balcony', 'x'.repeat(60), ' <b> '].map(n => kindFrom(n))).toEqual(['Deluxe Two Queen Beds Room with Lake', 'Penthouse', 'King Suite (Lake View) with a large', 'x'.repeat(40), 'b'])
    const here = { rooms: [], types: [{ ...h.all('types')[0]!, id: 'long', name: kindFrom(long) }] }
    expect([fitter(here).type(long), fitter(here).type('Something else')]).toEqual(['long', null])
  })
  it('a type that somebody has renamed here is learnt from its bookings, and a name that fits is not touched', () => {
    const [a, b] = h.all('types')
    const now = { rooms: [], types: [{ ...a!, name: 'Garden side' }, b!] }
    const all = [m({ type: 'Old name' }, '1'), m({ type: 'Old name' }, '2'), m({ type: 'Old name' }, '3'), m({ type: b!.name }, '4'), m({ type: 'Never here' }, '5'), m({ type: 'Gone' }, '6')]
    // One of the three has moved to a better room, and somebody has changed the type of the fourth.
    const here = new Map([['1', a!.id], ['2', b!.id], ['3', a!.id], ['4', a!.id], ['6', 'a type that is no more']])
    expect(learnt(all, here, now)).toEqual({ 'Old name': a!.id })
    expect([fitter(now).booking(all[4]!), fitter(now).booking(all[4]!, b!.id)?.rooms[0]!.type]).toEqual([null, b!.id])
  })
  it('whoever is in the house comes first, and what is over comes last', () => {
    const all = [m({ from: today - 9, to: today - 8, status: 'out' }, 'old'), m({ room: null }, 'open'), m({ from: today + 5, to: today + 6 }, 'later'), m({}, 'soon'), m({ from: today - 1, status: 'in' }, 'here')]
    expect(inTurn(all).map(x => x.id)).toEqual(['here', 'soon', 'later', 'open', 'old'])
    expect(tellOf(all, today)).toEqual({ bookings: 5, guests: 1, here: 1, coming: 3, open: 1, from: '2026-12-15', to: '2026-12-30' })
  })
})

it('says in a sentence how it went', () => {
  const none = { brought: 0, known: 0, left: [], differs: [], closed: 0, nights: 0, taxes: 0, extras: 0, behind: [] }
  const left = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), name: 'Ann Lee', why: 'x' }))
  const bag = { from: 'Cloudbeds', missing: [], failed: [] } as unknown as Bag
  const why = 'Under Settings, Hotel you can look again and see why.'
  expect([
    cameOver({ ...none, brought: 1, nights: 213 }, bag),
    cameOver({ ...none, brought: 1200, known: 34, left: left(2) }, { ...bag, missing: ['notes'], failed: ['prices', 'closed rooms'] }),
    cameOver({ ...none, nights: 213 }, bag),
    cameOver(none, { ...bag, missing: ['prices'] }),
    cameOver({ ...none, brought: 2, taxes: 1, extras: 3, behind: [{ name: 'Beach fee', why: 'x' }] }, bag),
    cameOver({ ...none, brought: 2, extras: 1 }, bag),
    cameOver({ ...none, left: left(1) }, bag),
    cameOver({ ...none, left: left(3) }, bag),
  ]).toEqual([
    '1 booking came over from Cloudbeds.',
    `1,234 bookings came over from Cloudbeds. This key may not read notes. Cloudbeds did not tell us everything about prices and closed rooms. 2 could not come. ${why}`,
    'There are no bookings in Cloudbeds yet. When some have come, bring them over under Settings, Hotel. The prices of the coming year are in place.',
    'There are no bookings in Cloudbeds yet. When some have come, bring them over under Settings, Hotel. This key may not read prices.',
    '2 bookings came over from Cloudbeds. 1 tax and 3 extras from Cloudbeds are in place. 1 tax or extra could not come. Add it under Settings: Beach fee.',
    '2 bookings came over from Cloudbeds. 1 extra from Cloudbeds is in place.',
    `The only booking could not come over. ${why}`,
    `None of the 3 bookings could come over. ${why}`,
  ])
})

describe('what Cloudbeds answers', () => {
  it('is read with care, also when something is missing', () => {
    expect(bookingFrom(null)).toBeNull()
    expect(bookingFrom({ reservationID: 1, rooms: [] })).toBeNull()
    expect(bookingFrom({ reservationID: '5', guestName: 'Ann Lee', status: 'confirmed', isDeleted: true, rooms: [{ roomCheckIn: '2026-12-28', roomCheckOut: '2026-12-29' }] })).toBeNull()
    // Only the balance is said, and one night has no price.
    const b = bookingFrom({ reservationID: '5', guestName: 'Ann Lee', status: 'checked_in', total: '220.00', balance: 20, estimatedArrivalTime: '01:15', dateCreatedUTC: '2026-12-01 10:30:00', propertyCurrency: 'USD', rooms: [{ subReservationID: '5', roomTypeName: 'King', roomName: '', roomCheckIn: '2026-12-28 00:00:00', roomCheckOut: '2026-12-30', adults: '2', children: '1', detailedRoomRates: { '2026-12-28': '100.10' } }, { subReservationID: '5', roomTypeName: 'King', roomName: '9', roomCheckIn: '2026-12-28', roomCheckOut: '2026-12-30', adults: '1', roomStatus: 'cancelled', guestName: 'Bo Ek' }] })!
    expect(b).toMatchObject({ total: 220_00, paid: 200_00, eta: 1515, made: Date.UTC(2026, 11, 1, 10, 30) })
    expect(b.rooms.map(r => [r.id, r.room, r.status, r.people, r.prices, r.guest])).toEqual([['5', null, 'in', 3, [100_10, 100_10], ''], ['5/2', '9', 'cancelled', 1, [0, 0], 'Bo Ek']])
  })
  it('takes the price of the booking when its only room has none, and a room that is no room for none', () => {
    const b = (more: object, room: object) => bookingFrom({ reservationID: '5', guestName: 'Ann O&#039;Lee &amp; Bo', status: 'confirmed', total: 200, propertyCurrency: 'USD', rooms: [{ roomTypeName: 'King &amp; Sofa', roomName: 'N/A', roomCheckIn: '2026-12-28', roomCheckOut: '2026-12-30', ...room }], ...more })!
    expect(b({ detailedRates: { '2026-12-28': 90, '2026-12-29': '95.50' } }, { detailedRoomRates: [] })).toMatchObject({ name: "Ann O'Lee & Bo", rooms: [{ type: 'King & Sofa', room: null, prices: [90_00, 95_50] }] })
    expect(b({}, { detailedRoomRates: [{ date: '2026-12-28', rate: 80 }, { date: '2026-12-29', rate: 85 }] }).rooms[0]!.prices).toEqual([80_00, 85_00])
    expect([bookingFrom({ ...{ propertyID: '2' }, reservationID: '5', rooms: [{ roomCheckIn: '2026-12-28', roomCheckOut: '2026-12-30' }] }, '1'), b({ propertyID: 1 }, {}).id]).toEqual([null, '5'])
  })
  it('knows the kinds from the rooms when the list of them is missing, and leaves out what is not in use', () => {
    const rooms = [{ propertyID: 1, rooms: [{ roomID: 'a', roomName: '101', roomTypeID: 9, roomTypeName: 'King', maxGuests: 2 }, { roomID: 'b', roomName: '102', roomTypeID: '9', roomTypeName: 'King (old name)' }, { roomID: 'c', roomName: 'All', roomTypeID: '8', roomTypeName: 'Whole house', isVirtual: true }, { roomID: 'd', roomName: '103', roomTypeID: '7', roomTypeName: 'Gone', archivedAt: '2026-01-01' }] }, { propertyID: '2', rooms: [{ roomID: 'e', roomName: '101', roomTypeID: '5', roomTypeName: 'Elsewhere' }] }]
    const h = hotelFrom({ propertyID: '1', propertyName: 'Inn', propertyCurrency: 'eur' }, [], rooms)
    expect(h).toEqual({ id: '1', name: 'Inn', currency: 'EUR', checkInFrom: null, checkOutBy: null, types: [{ id: '9', name: 'King', cents: null, people: 2 }], rooms: [{ id: 'a', name: '101', type: 'King' }, { id: 'b', name: '102', type: 'King' }] })
  })
  it('knows when a list has ended', () => {
    // got, asked, seen, total
    for (const [ended, ...how] of [[true, 0, 100, 100, 300], [true, 40, 100, 40, 40], [true, 40, 100, 40, null], [false, 100, 100, 100, null], [false, 20, 100, 20, 56], [false, 100, 100, 100, 1], [true, 3, 100, 103, 1]] as const) expect(isLast(...(how as [number, number, number, number | null])), how.join(' ')).toBe(ended)
  })
  it('the price that most nights have is the usual one', () => {
    const nights = (type: string, ...all: number[]) => all.map((cents, i) => ({ type, day: today + i, cents, least: 1 }))
    expect([...usualPrices([...nights('a', 98, 98, 118, 118, 98), ...nights('b', 50, 70, 60), ...nights('c', 10, 20)])]).toEqual([['a', 98], ['b', 60], ['c', 10]])
  })
  it('the ordinary price wins over offers, and a closed room is closed for a night at least', () => {
    const rate = (more: object, price: number) => ({ roomTypeID: '9', roomRateDetailed: [{ date: '2026-12-28', totalRate: price, minLos: 2 }, { date: 'x', totalRate: 5 }], ...more })
    expect(ratesFrom([rate({ ratePlanNamePublic: 'Half board', isDerived: true }, 150), rate({ ratePlanNamePublic: null, isDerived: false }, 98.5), rate({ ratePlanNamePublic: 'Early', isDerived: false }, 80), rate({ promoCode: 'FRIENDS', isDerived: false }, 10)], 'USD')).toEqual([{ type: '9', day: day('2026-12-28'), cents: 98_50, least: 2 }])
    expect(closedFrom({ roomBlocks: [{ startDate: '2026-12-28', endDate: '2026-12-28', roomBlockReason: 'Paint', rooms: [{ roomID: '1-9' }, {}] }] })).toEqual([{ room: '1-9', from: day('2026-12-28'), to: day('2026-12-29'), why: 'Paint' }])
    expect(dirtyFrom([{ roomName: '101', roomCondition: 'dirty' }, { roomName: '102', roomCondition: 'clean' }])).toEqual(['101'])
  })
})

describe('taxes and extras of Cloudbeds', () => {
  const tax = (more: object) => ({ type: 'tax', taxID: 't', name: 'Sales tax', amount: '6', amountType: 'percentage', availableFor: ['rate'], feesCharged: [], taxesCharged: [], inclusiveOrExclusive: 'exclusive', exclusiveBase: 'gross', isDeleted: false, expiredAt: null, roomTypes: null, dateRanges: null, lengthOfStaySettings: [], ...more })
  const fee = (more: object) => tax({ type: 'fee', taxID: undefined, feeID: 'f', name: 'Resort fee', amountType: 'fixed', amount: 15, ...more })
  const read = (...all: object[]) => taxesFrom(all, 'USD', ['1', '2'], today)
  const why = (...all: object[]) => read(...all).behind.map(b => `${b.name}: ${b.why}`)
  const plain = { name: 'Sales tax', per: 'percent', amount: 6000, included: false, fee: false, rooms: true, extras: false, most: null }

  it('come as they are charged there', () => {
    expect(read(tax({}))).toEqual({ taxes: [plain], behind: [] })
    expect(read(tax({ amount: 8.875, availableFor: ['rate', 'product', 'custom_item'], inclusiveOrExclusive: 'inclusive', name: 'Food &amp; rooms' })).taxes).toEqual([{ ...plain, name: 'Food & rooms', amount: 8875, included: true, extras: true }])
    expect(read(tax({ availableFor: ['product'] })).taxes).toEqual([{ ...plain, rooms: false, extras: true }])
    expect(read(tax({ amountType: 'fixed', amount: '2.50' }), tax({ name: 'City', amountType: 'fixed_per_person', amount: null, amountAdult: '3', amountChild: 3 }), fee({ amountType: 'fixed_per_accomodation' })).taxes.map(t => [t.per, t.amount, t.fee])).toEqual([['night', 2_50, false], ['person', 3_00, false], ['stay', 15_00, true]])
    // Only the first nights of a stay, and days that have begun long ago and never end.
    expect(read(tax({ lengthOfStaySettings: { applicationType: 'progressive_application', ranges: [{ minimumNights: 1, maximumNights: 30, amount: 6 }] } })).taxes[0]!.most).toBe(30)
    expect(read(tax({ dateRanges: [{ range: '2020-01-01/', amount: '6' }] }))).toEqual({ taxes: [plain], behind: [] })
    expect(read(tax({ roomTypes: [{ roomTypeID: '1' }, { roomTypeID: 2 }] })).taxes).toEqual([plain])
    // What is over, or only for single things written by hand, is nobody's business.
    expect(read(tax({ isDeleted: true }), tax({ expiredAt: '2020-01-01 00:00:00' }), tax({ availableFor: ['custom_item'] }), tax({ name: '' }))).toEqual({ taxes: [], behind: [] })
    expect([taxesFrom(null, 'USD', [], today), taxesFrom({ a: 5 }, 'USD', [], today)]).toEqual([{ taxes: [], behind: [] }, { taxes: [], behind: [] }])
    expect(taxesFrom([tax({ amountType: 'fixed', amount: 200 })], 'JPY', [], today).taxes[0]!.amount).toBe(200)
  })
  it('stay behind with a reason when a bill here would say another sum', () => {
    expect([
      why(tax({ amountType: 'percentage_rate_based' })), why(tax({ dateRanges: [{ range: '--06-01/--08-31' }] })), why(tax({ dateRanges: [{ range: '2020-01-01/', amount: 7 }] })), why(tax({ expiredAt: '2099-01-01' })),
      why(tax({ roomTypes: [{ roomTypeID: '1' }] })), why(tax({ amountType: 'fixed_per_person', amountAdult: 3, amountChild: 0 })), why(tax({ amountType: 'fixed_per_person', amountAdult: 3, amountChild: null })), why(tax({ amountType: 'fixed_per_reservation' })),
      why(tax({ amount: null })), why(tax({ amount: 6.12345 })), why(tax({ amount: 120 })), why(tax({ amount: 0 })), why(tax({ taxesCharged: ['9'] })), why(tax({ amountType: 'fixed', availableFor: ['product'] })),
      why(tax({ lengthOfStaySettings: { applicationType: 'retroactive_adjustment', ranges: [{ minimumNights: 1, maximumNights: 30 }] } })), why(tax({ lengthOfStaySettings: { applicationType: 'progressive_application', ranges: [{ minimumNights: 3, maximumNights: 30 }] } })),
    ].map(x => x.length)).toEqual(Array.from({ length: 16 }, () => 1))
    expect(why(tax({ exclusiveBase: 'net' }), tax({ name: 'VAT', inclusiveOrExclusive: 'inclusive' }))).toEqual(['Sales tax: It is charged on the price without the taxes in it.'])
  })
  it('a tax on a fee comes only when it is on every fee beside it, as here', () => {
    expect(read(tax({ feesCharged: ['f'] }), fee({})).taxes.map(t => t.name)).toEqual(['Sales tax', 'Resort fee'])
    expect(why(tax({}), fee({}))).toEqual(['Sales tax: Here it would also be charged on Resort fee.'])
    // Of two fees only the one that is not charged is named.
    expect(why(tax({ feesCharged: ['f'] }), fee({}), fee({ feeID: 'g', name: 'Pool fee' }))).toEqual(['Sales tax: Here it would also be charged on Pool fee.'])
    expect(why(tax({ feesCharged: ['f'] }), fee({ dateRanges: [{ range: '--06-01/--08-31' }] }))).toEqual(['Resort fee: It is only charged on some days of the year, or changes with them.', 'Sales tax: It is also charged on Resort fee, which stays behind.'])
    expect(why(tax({ feesCharged: ['f'], inclusiveOrExclusive: 'inclusive' }), fee({}))).toEqual(['Sales tax: Here it would not be charged on Resort fee.'])
    // A fixed sum is charged on nothing.
    expect(why(tax({ amountType: 'fixed' }), fee({}))).toEqual([])
  })
  it('an extra has all taxes on extras, or none', () => {
    const items = itemsFrom([{ name: 'Breakfast', price: 14, taxes: [{ taxName: 'Sales tax' }] }, { name: 'Parking', price: '8.50' }, { name: 'Wine', price: 30, taxes: [{ taxName: 'Sales tax' }, { taxName: 'Wine tax' }] }, { name: 'Late checkout', price: 0 }, { name: 'Voucher', price: -5 }, { price: 5 }], 'USD')
    expect(items.map(x => [x.name, x.cents])).toEqual([['Breakfast', 14_00], ['Parking', 8_50], ['Wine', 30_00]])
    const { taxes } = read(tax({ availableFor: ['rate', 'product'] }))
    expect(extrasFrom(items, taxes)).toEqual({ extras: [{ name: 'Breakfast', price: 14_00, taxed: true }, { name: 'Parking', price: 8_50, taxed: false }], behind: [{ name: 'Wine', why: 'Its taxes are not the same as those on the other extras.' }] })
    expect(extrasFrom(items, []).extras.map(x => x.name)).toEqual(['Parking'])
  })
})
