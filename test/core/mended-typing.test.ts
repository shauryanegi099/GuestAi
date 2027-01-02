// What went wrong while people typed, each with the words somebody would use to tell us about it.
import { describe, expect, it, vi } from 'vitest'
import { CURRENCIES } from '@/core/money'
import { step } from '@/core/jobs'
import { inCurrency } from '@/core/jobs/hotel'
import { Look } from '@/core/look'
import { readBuilding } from '@/core/plan'
import { hideCards, readCount, readEmail, readMessage, readMoney, readName, readPercent, readPhone, readReason, readRoomNumber, readRoomNumbers, readText, tidy, tidyLines, type Read } from '@/core/read'
import { HotelState } from '@/core/state'
import { searchKey } from '@/core/words'
import { Desk, today } from './front'
import { back, book, demo, doAll, doOne, lively, must, NOW, refusal, tiny } from './kit'

const got = <T>(r: Read<T>) => (r.ok ? r.value : r.error)
const each = <T>(read: (t: string) => Read<T>, typed: readonly string[], result: T | string) => {
  for (const t of typed) expect(got(read(t)), JSON.stringify(t)).toEqual(result)
}
const note = (t: string) => readText(t, 500, 'The note')
const CARD = 'Do not write card numbers here.'

describe('card numbers', () => {
  it('are found with the date and the code behind them, and however they are written', () => {
    const all = [
      '4111 1111 1111 1111 12/27 123', '4111111111111111 12/27 123', 'pays with 4111-1111-1111-1111 exp 12/27 cvc 123', '4111.1111.1111.1111', '4111/1111/1111/1111', '4111_1111_1111_1111', '4111–1111–1111–1111', '4111 — 1111 — 1111 — 1111', '4111·1111·1111·1111',
      '4111\u200b1111\u200b1111\u200b1111', '4111\n1111\n1111\n1111', '٤١١١ ١١١١ ١١١١ ١١١١', '+4111 1111 1111 1111', 'Room 204 4111 1111 1111 1111', '4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1',
    ]
    for (const t of all) {
      expect(got(note(t)), t).toBe(CARD)
      expect(got(readReason(t, 120)), t).toBe(CARD)
      expect(got(readName(`Ana ${t}`)), t).toBe(CARD)
    }
  })
  it('are found when a blank is forgotten, or when somebody writes commas', () => {
    const forgotten = ['5555 5555 55554444 12/27 123', '4111 11111111 1111 12/27', '41111111 11111111 12/27', '55555555555544441227', '55555555 55554444 0827', '55555555 55554444 1227 123', 'room 107 55555555 55554444', '1. 55555555 55554444', 'on 24/12 55555555 55554444', '555555555555 4444 08/27', '5555 555555554444', '37828224631 0005 12/27', 'Guarantee 4915 1928 10 06 4601', '41 11 11 11 11 11 11 11']
    const signs = [...[',', ', ', ':', ';', '=', '+', '#', '/', ' / '].map(sign => ['4111', '1111', '1111', '1111'].join(sign)), '4111,1111 1111 1111', '4111 1111 1111 / 1111']
    for (const t of [...forgotten, ...signs, ...['Card ', 'Visa: ', 'pays with ', 'Ann Lee '].flatMap(x => signs.map(t => x + t)), 'Ann Lee\n4111\n1111\n1111\n1111', 'Ann Lee, 4111, 1111, 1111, 1111, 1227', 'Card 5555 5555 55554444 12/27 123', 'Card 4111-1111-1111-11 11', 'Guarantee 4111 1111-1111 1111']) {
      expect(got(note(t)), t).toBe(CARD)
      expect(got(readName(`Ana ${t}`)), t).toBe(CARD)
      expect(hideCards(t), t).not.toMatch(/\d{4}|12\/27/)
    }
    const { h, id } = book(tiny(), 'Ann Lee', 'a', Look.at(tiny(), NOW).today, Look.at(tiny(), NOW).today + 1)
    expect(refusal(doOne(h, 'note', { booking: id, text: 'Card 4111, 1111, 1111, 1111' }))).toBe(CARD)
    expect(refusal(doOne(h, 'setHotel', { facts: { parking: 'Card 5555 5555 55554444 12/27 123' } }))).toBe(CARD)
  })
  it('are found wherever the card is named in the line, and behind the word password', () => {
    const named = ['4111, 1111, 1111, 1111 is the card of Mr Lee', 'Please take the card of his wife for the two rooms, 4111/1111/1111/1111', '41111111/11111111 is the visa of the company', 'Zahlt mit der Karte seiner Frau: 4111, 1111, 1111, 1111', 'Credit card of the company, for the room only\n4111\n1111\n1111\n1111']
    const hidden = ['Password', 'Wifi password:', 'WLAN-Key', 'the password is'].flatMap(p => ['4111 1111 1111 1111', '4111-1111-1111-1111 12/27', '4111111111111111', '3782 822463 10005'].map(t => `${p} ${t}`))
    for (const t of [...named, ...hidden]) {
      expect(got(note(t)), t).toBe(CARD)
      expect(hideCards(t), t).not.toMatch(/\d{4}/)
    }
  })
  it('of India, Turkey, Japan, American Express and Diners are card numbers too', () => {
    each(note, ['8172 3456 7890 1236', '8234 1234 5678 9016', '9792 1234 5678 9018', '3530 1113 3330 0000', '3782 822463 10005', '3782 8224 6310 005', '3056 930902 5904', '6011 1111 1111 1117'], CARD)
  })
  it('do not get into the telephone field', () => {
    each(readPhone, ['378282246310005', '3782 822463 10005', '30569309025904', '36004244846408', '38000000000006', '4111 1111 1111 1111'], CARD)
    // With a plus it is a number of San Marino.
    expect(got(readPhone('+378 2822 4631 0005'))).toBe('+378 2822 4631 0005')
  })
  it('are left out of what is kept as it was said, with their date and their code', () => {
    expect(hideCards('note for mary: pays by card 4111 1111 1111 1111 12/27 123, late')).toBe('note for mary: pays by card (card number left out), late')
    expect(hideCards('4111-1111-1111-1111, exp 12/27, cvc 123 for 2 nights')).toBe('(card number left out) for 2 nights')
    expect(hideCards('Card 5555 5555 55554444 12/27 123, late')).toBe('Card (card number left out), late')
    expect(hideCards('3782 822463 10005 (code 1234) or 5555 5555 5555 4444')).toBe('(card number left out) or (card number left out)')
    for (const t of ['call +49 171 2345678', 'book ann from 3 to 5 march', 'DE25 8370 4066 8894 5422 43', '']) expect(hideCards(t)).toBe(t)
  })
  it('are not telephone numbers, dates, rooms and bookings', () => {
    let seed = 1
    const n = (k: number) => Array.from({ length: k }, () => ((seed = (seed * 48271) % 2147483647) % 10)).join('')
    for (let i = 0; i < 400; i++)
      for (const t of [`555 ${n(3)} ${n(4)} 555 ${n(3)} ${n(4)}`, `2${n(1)} ${n(2)} ${n(2)} ${n(2)} / 3${n(1)} ${n(2)} ${n(2)} ${n(2)}`, `Call 49151${n(8)}`, `2${n(1)}.12.2026 - 2${n(1)}.12.2026`, `2026-12-1${n(1)} 2026-12-2${n(1)}`, `${2101 + 7 * i} ${2102 + 7 * i} ${2104 + 7 * i} ${2110 + 7 * i}`]) expect(got(note(t))).toBe(t)
  })
  it('are not a list of dates, times, prices or rooms, or a place on the map', () => {
    const taken = ['Extra cleaning 30.09.26 24.03.26 20.08.26', 'Breakfast 23.05 30.04 24.12 21.01', 'Away 21 12 2026 25 12 2026', 'Dinner 23.26 21.43 21.05 22.19', 'Extras 384.68 84.21 335.04 112.30', 'Rooms 290 277 326 495 269 435', 'Meet at 54.654640 16.572773', 'DNS 61.4.28.128 88.252.162.69', 'Tel 2275-4937 6973-9609', 'Tel 612 765 696 695 350 787', 'Paid by card 5-24-2026 1205.00 204', 'Paid by card 24.12.2026 1215.00 118', 'Paid by card 24.12.26 220.00 26.12.26 118.00']
    for (const t of taken) expect(got(note(t))).toBe(t)
    let seed = 3
    const n = (from: number, to: number) => from + ((seed = (seed * 48271) % 2147483647) % (to - from + 1))
    const day = () => `${n(20, 28)}.${n(10, 12)}`
    for (let i = 0; i < 400; i++)
      for (const t of [`${day()}.26 ${day()}.26 ${day()}.26`, `${day()} ${day()} ${day()} ${day()}`, `${day()}.2026 ${day()}.2026`, `${n(200, 400)}.50 ${n(200, 400)}.90 ${n(20, 99)}.10 ${n(200, 400)}.20`, `Tel ${n(6000, 9999)}-${n(1000, 9999)} ${n(6000, 9999)}-${n(1000, 9999)}`]) expect(got(note(t))).toBe(t)
  })
  it('are not two telephone numbers, a list of bookings or rooms, or the password of the wifi', () => {
    const taken = ['Call 6686 6879 / 9795 4674', 'Tel 9944-8324 / 6282-6708', 'Phone numbers:\n8173 7297\n8493 4562', 'Together with bookings 7770 / 7703 / 6166 / 9576', 'Codes gate/door/garage/pool 2059/2716/3250/8373', 'Wifi password 8990-4351-2868-5628-1965']
    for (const t of taken) expect(got(note(t))).toBe(t)
    let seed = 7
    const n = (k: number, first = '') => first + Array.from({ length: k - first.length }, () => ((seed = (seed * 48271) % 2147483647) % 10)).join('')
    for (let i = 0; i < 400; i++)
      for (const t of [`Call ${n(4, '8')} ${n(4)} / ${n(4, '9')} ${n(4)}`, `Phone numbers:\n${n(4, '6')} ${n(4)}\n${n(4, '9')} ${n(4)}`, `Together with bookings ${4101 + 7 * i} / ${4205 + 7 * i} / ${4377 + 7 * i} / ${4402 + 7 * i}`, `Late check-out ${n(4, '4')}, ${n(4, '2')}, ${n(4, '3')}, ${n(4, '3')}, ${n(4, '4')}`]) expect(got(note(t))).toBe(t)
    // Four numbers in any order can look exactly like a card. Never to store one is worth more, and "and" makes it a list.
    expect(['4916, 4306, 3635, 2613', '4916, 4306, 3635 and 2613'].map(t => got(note(`Late check-out ${t}`)))).toEqual([CARD, 'Late check-out 4916, 4306, 3635 and 2613'])
  })
  it('are not amounts paid by card, the rooms of a floor, or the number on the card for a door', () => {
    const taken = ['Paid by card 61.90 24.80 64.90 93.20', 'Paid by card 4479.20 3712.75 3213.90', 'Towels for 343 409 218 632 932', 'Extensions 344 440 209 326 845', 'Lunch boxes for 3036, 3330, 2234, 3203, 7.30', 'Key card 70326682 11048484', 'Key card number 7147279824985682', 'Door card 7244 8179 1379 7997', 'Codes 7535 7896 0560 3858', 'SIM 8904499344160802943']
    for (const t of taken) expect(got(note(t))).toBe(t)
    let seed = 5
    const n = (from: number, to: number) => from + ((seed = (seed * 48271) % 2147483647) % (to - from + 1))
    const [sum, room, phone] = [() => `${n(20, 400)}.${n(10, 99)}`, () => n(340, 399), () => `${n(6000, 9999)} ${n(1000, 9999)}`]
    for (let i = 0; i < 400; i++)
      for (const t of [`Paid by card ${sum()} ${sum()} ${sum()} ${sum()}`, `Towels for ${room()} ${room()} ${room()} ${room()} ${room()}`, `Taxis: ${phone()}, ${phone()}, ${phone()}`, `Taxis:\n${phone()}\n${phone()}`]) expect(got(note(t))).toBe(t)
  })
  it('are not bank accounts: the hotel can send its own to a guest', () => {
    let seed = 1
    const n = (k: number) => Array.from({ length: k }, () => ((seed = (seed * 48271) % 2147483647) % 10)).join('')
    const check = (country: string, rest: string) => {
      const left = [...rest, ...country, '0', '0'].reduce((a, x) => (/\d/.test(x) ? a * 10 + Number(x) : a * 100 + x.charCodeAt(0) - 55) % 97, 0)
      return `${country}${String(98 - left).padStart(2, '0')}${rest}`
    }
    const kinds: (() => string)[] = [() => check('DE', n(18)), () => check('AT', n(16)), () => check('CH', n(17)), () => check('FR', n(23)), () => check('ES', n(20)), () => check('IT', `N${n(22)}`), () => check('GB', `RCKU${n(14)}`), () => check('PL', n(24)), () => check('HU', n(24))]
    for (let i = 0; i < 300; i++)
      for (const make of kinds) {
        const own = make()
        const groups = own.replace(/(.{4})(?=.)/g, '$1 ')
        for (const t of [`Please pay to ${groups}. BIC COBADEFF`, `${groups} BIC COBADEFF`, `IBAN ${own}`, own.toLowerCase(), `IBAN${groups}`, groups.replaceAll(' ', '.'), `${own.slice(0, 2)} ${own.slice(2)}`, `IBAN: ${own.slice(0, 2)} ${groups.slice(2)}`]) expect(got(readMessage(t)), t).toBe(t)
      }
  })
})

describe('text from somewhere else', () => {
  it('a soft line break from Word is a space, not nothing', () => {
    expect(['No nuts\u000bRoom 5', 'No nuts\u000cRoom 5', 'No nuts\u0085Room 5', 'No nuts\u2028Room 5'].map(tidy)).toEqual(Array(4).fill('No nuts Room 5'))
    expect(['No nuts\u000bRoom 5', 'No nuts\u0085Room 5', 'No nuts\u2029Room 5', 'No nuts\rRoom 5'].map(tidyLines)).toEqual(Array(4).fill('No nuts\nRoom 5'))
    expect(got(readReason('Burst\u0085pipe', 120))).toBe('Burst pipe')
    // Two numbers do not become one.
    expect(readMoney('100\u000b50', 'USD').ok).toBe(false)
    expect(got(readPhone('030 123456\u000b030 123457'))).not.toBe('030 123456030 123457')
  })
  it('two people whose names look the same have the same name', () => {
    const joel = ['Joel', 'Jo\u200del', 'Jo\u200cel', 'Jo\u061cel', 'Jo\u180eel', 'Joel\ufe0e', 'Joel\u{e0067}\u{e007f}', 'Jo\u034fel', 'Jo\ud83del']
    for (const t of joel) expect(got(readName(t)), JSON.stringify(t)).toBe('Joel')
    expect(got(readName('Ann 👩‍💻 Lee'))).toBe('Ann Lee')
    expect(got(readName('Ann 🏴󠁧󠁢󠁥󠁮󠁧󠁿'))).toBe('Ann')
    expect(got(readName('\u2800'))).toBe('The name is missing.')
  })
  it('a damaged letter does not disappear: a name is asked for again, and a note shows it', () => {
    each(readName, ['M\ufffdller', 'Jos\ufffd Garc\ufffda'], 'The name has a damaged letter. Type it again.')
    expect(refusal(doOne(tiny(), 'newBooking', { name: 'M\ufffdller', type: 'a', from: today, to: today + 1, people: 1 }))).toBe('The guest name has a damaged letter. Type it again.')
    expect(got(note('Ask Jos\ufffd'))).toBe('Ask Jos\ufffd')
    expect(got(readEmail('jos\ufffd@example.com'))).toBe('That email address does not look right.')
  })
  it('letters that need a mark between them keep it, and are found without it', () => {
    expect(got(readName('علی\u200cرضا'))).toBe('علی\u200cرضا')
    expect(searchKey('علی\u200cرضا')).toBe(searchKey('علیرضا'))
    expect(searchKey('أحمد')).toBe(searchKey('احمد'))
  })
  it('a whole booking in the field of the name is no name', () => {
    const [mail, long] = ['an email address', 'a long number'].map(x => `There is ${x} in the name. Write only the name here.`)
    for (const t of ['king tomorrow 2 nights ana.lopez@example.com', 'Ana Bell <ana@gmail.com>', 'Ana, ana＠gmail.com, 2 people']) expect(got(readName(t)), t).toBe(mail)
    for (const t of ['Ana Lopez 555 123 4567', 'Ana Lopez +49 (0)170/1234567', 'Ana 5550199', 'Ana ٥٥٥ ٠١٩٩', '555 123 4567 Ana Lopez', 'Booking.com 4104771234']) expect(got(readName(t)), t).toBe(long)
    for (const t of ['Henry 3rd', 'Room 12', 'Ana Lopez 2', 'Ana @ Booking.com', 'Wedding Miller 24.12.2026', 'Rugby club 2026/27', 'Family Lee 12.-14.01.2027', 'Louis XIV 2+2', '1234567 Ontario Inc.', '9123-4567 Québec inc.']) expect(got(readName(t)), t).toBe(t)
    // Everywhere somebody writes the name of a person. The name of a hotel is another matter.
    const h = lively()
    for (const [job, args] of [['newBooking', { type: 'a', from: today + 5, to: today + 6, people: 1 }], ['editGuest', { guest: h.all('guests')[0]!.id }], ['addStaff', { role: 'desk' }], ['setStaff', { staff: 'joel' }]] as const) expect(refusal(doOne(h, job, { ...args, name: 'Ana Lopez 555 123 4567' } as never)), job).toBe(long)
    expect(must(doOne(h, 'setHotel', { name: 'Hotel 1234567' })).state.hotel.name).toBe('Hotel 1234567')
  })
  it('the name of a group can hold its days, its flights and its rooms, and still no telephone number', () => {
    const groups = ['Wedding Miller 24.12.26 - 26.12.26', 'Wedding Miller 12/24/26 - 12/26/26', 'Hochzeit Maier 24. 12. 2026', 'Hochzeit 24. 12. - 26. 12. 2026', 'Wedding 24 12 2026', 'Tour 2026-0412', 'TUI 4711-2026', 'Lufthansa Crew LH 2490/2491', 'Crew BA 117-118-119', 'Rooms 204/205/206', 'Guest of 1204-1205']
    for (const t of groups) expect(got(readName(t)), t).toBe(t)
    for (const t of ['John Smith 555-1234', 'Ana (0171) 2345678', 'Ana 0171 / 234 5678', 'Luc 06.12.34.56.78', 'Анна 8 917 123 45 67', '山田太郎 090-1234-5678', 'Booking 1234567']) expect(got(readName(t)), t).toBe('There is a long number in the name. Write only the name here.')
  })
  it('pictures in a message arrive whole', () => {
    for (const t of ['See you soon 👩🏽‍💻❤️', 'Come on 🏴󠁧󠁢󠁥󠁮󠁧󠁿!', 'Gate 2️⃣, then left 🇩🇪']) expect(got(note(t))).toBe(t)
  })
})

describe('amounts', () => {
  it('are read only when they can mean one thing', () => {
    const like: Record<string, string> = { USD: 'Write the amount like 1,200.50.', CNY: 'Write the amount like 1,200.50.', INR: 'Write the amount like 1,200.50.', JPY: 'Japanese yen has no smaller unit. Write the amount like 1,200.', KRW: 'South Korean won has no smaller unit. Write the amount like 1,200.', KWD: 'Write the amount like 1,200.500.' }
    for (const [code, error] of Object.entries(like)) for (const t of ['1,0000', '10,0000', '1,5000']) expect(got(readMoney(t, code)), `${t} ${code}`).toBe(error)
    expect(['12,00', '12.00', '1200.5'].map(t => got(readMoney(t, 'JPY')))).toEqual(Array(3).fill(like['JPY']))
    expect(['12.5000', '12.300000', '1,000.000'].map(t => got(readMoney(t, 'EUR')))).toEqual(Array(3).fill('Use at most 2 digits after the point.'))
    expect(['1.000,000', '1 234,567'].map(t => got(readMoney(t, 'EUR')))).toEqual(Array(2).fill('Write the amount like 1,200.50.'))
    // "1 200" is most likely 1200 or 1.200 dollars, but nothing else than 1200 yen.
    expect([got(readMoney('1 200', 'USD')), got(readMoney('1 200', 'JPY')), got(readMoney('1 200', 'EUR'))]).toEqual(['Write the amount like 1,200.50.', 1200, 1200_00])
  })
  it('a 0 that stood in the field changes nothing', () => {
    expect(['05,000', '5,000', '005,000.00'].map(t => got(readMoney(t, 'USD')))).toEqual([5000_00, 5000_00, 5000_00])
    expect(['01,200', '0100', '0100.50', '0.50'].map(t => got(readMoney(t, 'USD')))).toEqual([1200_00, 100_00, 100_50, 50])
    expect(got(readMoney('01.200', 'EUR'))).toBe(1200_00)
  })
  it('the example in a sentence is an amount this hotel can type', () => {
    for (const { code } of CURRENCIES)
      for (const t of ['abc', '1,2,3', '1..5', '9'.repeat(3000)]) {
        const r = readMoney(t, code)
        const example = r.ok ? '' : /(?:like|for example) ([\d.,]*\d)\.$/.exec(r.error)?.[1]
        expect(example, `${t} ${code}`).toBeTruthy()
        expect(readMoney(example!, code).ok, `${example} ${code}`).toBe(true)
      }
  })
  it('a full stop behind a number changes nothing', () => {
    expect([got(readMoney('98.', 'USD')), ...['10.', '10%.', '10,'].map(t => got(readPercent(t)))]).toEqual([98_00, 10, 10, 10])
    each(t => readCount(t, 1, 20, 'The number of people'), ['2.', '2,', '2 people.', 'two.'], 2)
    each(t => readCount(t, 1, 20, 'The number of people'), ['2.5', '2.5.'], 'The number of people must be a whole number.')
  })
  it('1,000 percent is not 1 percent', () => {
    expect(['1,000', '10.55'].map(t => got(readPercent(t)))).toEqual(Array(2).fill('Use at most one digit after the point.'))
    expect(['10.00%', '10,5'].map(t => got(readPercent(t)))).toEqual([10, 10.5])
  })
})

describe('email addresses', () => {
  it('typed with a Turkish keyboard reach somebody', () => {
    expect(got(readEmail('ALİ@HOTMAİL.COM'))).toBe('ALI@hotmail.com')
    expect(got(readEmail('ALI@hotmail.com'))).toBe('ALI@hotmail.com')
  })
  it('pasted with quotes, from a link or from Outlook are read', () => {
    each(readEmail, ['“ana@gmail.com”', '«ana@gmail.com»', "'ana@gmail.com'", 'mailto:ana@gmail.com?subject=hi', 'ana@gmail.com?subject=hi&body=x', 'Ana Bell <ana@gmail.com>;', 'Ana Bell [mailto:ana@gmail.com]', 'ana@gmail.com <mailto:ana@gmail.com>', 'E-mail address: ana@gmail.com'], 'ana@gmail.com')
    expect(got(readEmail('Ana <ana@x.org>, Bo <bo@x.org>'))).toBe('Enter one email address, without spaces.')
  })
  it('with a comma for a dot get a question', () => {
    expect(got(readEmail('ana@gmail,com'))).toBe('Did you mean ana@gmail.com?')
    expect(got(readEmail('ana@gmail.co,uk'))).toBe('Did you mean ana@gmail.co.uk?')
    each(readEmail, ['ana,bell@gmail.com', 'ana,bell@gmail,com', ',ana,bell@gmail.com'], 'Did you mean ana.bell@gmail.com?')
    expect(got(readEmail('ana,,bell@gmail.com'))).toBe('Enter one email address, without spaces.')
  })
  it('with a name behind the comma get a question about the address alone', () => {
    each(readEmail, ['ana@gmail.com,Ana', 'ana@gmail.com,bo', 'ana@gmail,com,Ana'], 'Did you mean ana@gmail.com?')
    expect(got(readEmail('ana@gmail.com, Ana Lopez'))).toBe('Enter one email address, without spaces.')
  })
  it('with a letter from another keyboard are refused, and the letter is named', () => {
    expect(got(readEmail('аnna@example.com'))).toBe('The letter "а" is from another alphabet. Type the address again.')
    expect(got(readEmail('ben@gmail.сom'))).toBe('The letter "с" is from another alphabet. Type the address again.')
    for (const t of ['анна@почта.рф', 'info@почта.рф', 'ana@bücher.de']) expect(got(readEmail(t))).toBe(t)
  })
  it('that are needed are never called something to leave empty', () => {
    for (const t of ['', ' ', '-', 'none', 'n/a', '.']) expect(got(readEmail(t, { needed: true })), t).toBe('Enter your email address.')
    expect(got(readEmail('ana@x.org', { needed: true }))).toBe('ana@x.org')
  })
})

it('telephone numbers are read with the words in front of them', () => {
  each(readPhone, ['Tel.: 030 123456', 'Phone number: 030 123456', 'T: 030 123456', 'Mob: 030 123456', 'Teléfono: 030 123456', '📞 030 123456', '030 123456,', "'030 123456"], '030 123456')
  expect(got(readPhone('030 123456 Ext: 12'))).toBe('030 123456 ext. 12')
  // A word alone is no number, and it does not get lost without a sentence.
  each(readPhone, ['Tel:', 'mobile'], 'That phone number is too short.')
})
it('a telephone number with 0049 and a slash is one number', () => {
  for (const t of ['0049 711/1234567', '0049 780/95594766', '0049 (0) 711/1234567', '0049 35205/1234567', '+49 711/1234567', '0711/1234567', '0044 20/79460018']) expect(got(readPhone(t))).toBe(t)
  // From America: 011, and up to fifteen digits behind it.
  expect(got(readPhone('011 49 1512 3456789'))).toBe('011 49 1512 3456789')
  each(readPhone, ['6686 6879 / 9795 4674', '0049 711 1234567/0049 711 1234568', '0171 4443322 / 0172 4443323', '030 123456, 030 123457'], 'Enter one phone number.')
})

it('a telephone number with its country in brackets is one', () => {
  each(readPhone, ['(+49) 711 1234567', '(+49)711 1234567', '( +49 ) 711 1234567', 'Tel (+49) 711 1234567'], '+49 711 1234567')
  expect(['(+1)555-010-0199', '(+44)(0)20 7946 0958'].map(t => got(readPhone(t)))).toEqual(['+1 555-010-0199', '+44 (0)20 7946 0958'])
  expect(got(readPhone('(+49) 711 1234567, (+49) 711 1234568'))).toBe('Enter one phone number.')
})

describe('room numbers', () => {
  it('10-11 is one double room', () => {
    each(readRoomNumber, ['10-11', '10–11', 'Room 10-11'], '10-11')
    expect(got(readRoomNumber('102-110'))).toBe('102-110')
  })
  it('in a list 10-11 are two rooms, and somebody is asked', () => {
    expect(got(readRoomNumbers('101-103, 201 and Suite 1'))).toEqual({ numbers: ['101', '102', '103', '201', 'Suite 1'], perhaps: ['101-103'] })
    expect(got(readRoomNumbers('10-11, 12'))).toEqual({ numbers: ['10', '11', '12'], perhaps: ['10-11'] })
    expect(got(readRoomNumbers('10-11, 12', ['10-11']))).toEqual({ numbers: ['10-11', '12'], perhaps: [] })
    expect(got(readRoomNumbers('G01-G03\n101 102'))).toEqual({ numbers: ['G01', 'G02', 'G03', '101', '102'], perhaps: ['G01-G03'] })
    expect(got(readRoomNumbers('Rooms 1 3-5 1.1 1.2'))).toEqual({ numbers: ['1', '3', '4', '5', '1.1', '1.2'], perhaps: ['3-5'] })
    expect(got(readRoomNumbers('10-11 12', ['10-11']))).toEqual({ numbers: ['10-11', '12'], perhaps: [] })
    expect(got(readRoomNumbers('1..3, A1…A2'))).toEqual({ numbers: ['1', '2', '3', 'A1', 'A2'], perhaps: [] })
    expect(got(readRoomNumbers(' , '))).toBe('The room number is missing.')
    expect(got(readRoomNumbers('1-2000'))).toBe('From 1 to 2000 are too many rooms.')
    expect(got(readRoomNumbers('101, x*y'))).toBe('"x*y" is no room number. A room number has up to 8 letters, digits, spaces or dashes.')
  })
  it('in a list are the same with a word in front of them and a full stop behind them', () => {
    const run = (from: number, to: number, wing = '') => Array.from({ length: to - from + 1 }, (_, i) => `${wing}${from + i}`)
    each(readRoomNumbers, ['101-110, 201-210.', 'Rooms: 101-110, 201-210', 'No. 101-110\nNo. 201-210'], { numbers: [...run(101, 110), ...run(201, 210)], perhaps: ['101-110', '201-210'] } as never)
    each(readRoomNumbers, ['101-110.', '#101-110', 'Room numbers 101-110', 'Zimmer Nr. 101-110'], { numbers: run(101, 110), perhaps: ['101-110'] } as never)
    // The wing need not be written twice.
    each(readRoomNumbers, ['W101-108', 'Rooms W101-108.'], { numbers: run(101, 108, 'W'), perhaps: ['W101-108'] } as never)
    expect(got(readRoomNumbers('W101-108', ['W101-108']))).toEqual({ numbers: ['W101-108'], perhaps: [] })
  })
  it('in a list 10² is not 102, and 110-101 is asked about', () => {
    for (const t of ['10²', '²1', '9, 10²']) expect(got(readRoomNumbers(t)), t).toBe(`"${t.split(', ').at(-1)}" is no room number. A room number has up to 8 letters, digits, spaces or dashes.`)
    for (const t of ['110-101', '201-105', '101-5', '1-1', 'G03-G01']) {
      expect(got(readRoomNumbers(`7, ${t}`)), t).toEqual({ numbers: ['7', t], perhaps: [t] })
      expect(got(readRoomNumbers(`7, ${t}`, [t])), t).toEqual({ numbers: ['7', t], perhaps: [] })
    }
    expect(got(readRoomNumbers('5 to 1'))).toBe('"5 to 1" counts backwards. Write the lower number first.')
    expect(got(readRoomNumbers('Rooms 7, № 8, 9 to 11'))).toEqual({ numbers: ['7', '8', '9', '10', '11'], perhaps: [] })
  })
  it('letters are only left out when they are a word of their own', () => {
    each(readRoomNumber, ['Room 7', 'Room No. 7', 'Room #7', 'n°7', 'Nº 7', '№7', 'Rm. 7', 'Zimmer 7', '7.', '7-', '7/'], '7')
    for (const t of ['NR7', 'NO1', 'RM12', 'Room107']) expect(got(readRoomNumber(t))).toBe(t)
    expect(readRoomNumber('²1').ok).toBe(false)
  })
  it('of Hindi and Thai letters are room numbers', () => {
    for (const t of ['कमरा 12', 'ห้อง1', 'မြွှေ့', 'Ẩ1']) expect(got(readRoomNumber(t))).toBe(tidy(t).normalize('NFKC'))
  })
  it('of one letter with a heap of marks are refused', () => {
    for (const n of [20, 1000, 1500]) expect(refusal(doOne(tiny(), 'setRoom', { room: 'r1', number: 'A' + '\u0316\u0301'.repeat(n / 2) }))).toBe('A room number has up to 8 letters, digits, spaces or dashes.')
  })
})

describe('finding somebody', () => {
  /** A hotel with these guests, and a few hundred others whose names have the same letters in them. */
  const crowd = (...guests: (readonly [name: string, email?: string, phone?: string])[]) => {
    const d = lively().data()
    const like = d.bookings[0]!
    const others = Array.from({ length: 300 }, (_, i) => [`${['Collin', 'Olivia', 'Hong', 'Yoong', 'Eliot'][i % 5]} ${['Lindqvist', 'Young', 'Singh', 'Molina', 'Longo', 'Wong'][i % 6]}`] as const)
    for (const [i, [name, email = '', phone = '']] of [...others, ...guests].entries()) {
      d.guests.push({ id: `g${i}`, name, email, phone, home: '', forgotten: false })
      d.bookings.push({ ...like, id: `b${i}`, ref: 4000 + i, guestId: `g${i}`, status: i < 300 ? 'in' : 'out' })
    }
    return Look.at(HotelState.from(d, 1), NOW)
  }
  const names = (l: Look, text: string, most?: number) => l.find(text, most).bookings.map(b => l.name(b))

  it('by an email address, whole or in part', () => {
    const l = crowd(['Mia Rossi', 'mary-ann.oneil@my-hotel.co.uk'], ['Bo Ek', 'BO.EK@Example.org'])
    for (const t of ['mary-ann.oneil@my-hotel.co.uk', 'MARY-ANN.ONEIL@MY-HOTEL.CO.UK', '<mary-ann.oneil@my-hotel.co.uk>', 'my-hotel.co.uk', 'my-hotel', 'oneil@my', '@my-hotel']) expect(names(l, t), t).toEqual(['Mia Rossi'])
    expect(names(l, 'bo.ek@example.org')).toEqual(['Bo Ek'])
  })
  it('by a telephone number, whoever wrote it and however', () => {
    const l = crowd(['Home', '', '07700 900123'], ['Abroad', '', '+44 (0)7700 900555'], ['Berlin', '', '+49 30 1234567'], ['Singapore', '', '6123 4567'], ['Stockholm', '', '00 46 8 765 43 21'], ['Leeds', '', '0113 496 0000'])
    const all: Record<string, string[]> = {
      Home: ['+44 7700 900123', '0044 7700 900123', '07700 900123', '\u202a+44 7700 900123\u202c', '٠٧٧٠٠ ٩٠٠١٢٣', '+44.7700.900123', 'Tel. 07700 900123'],
      Abroad: ['+44 7700 900555', '07700 900555', '+44 (0)7700 900555', '0555'], Berlin: ['+49 (0)30 1234567', '030 1234567', '030/1234567'], Singapore: ['+65 6123 4567', '61234567'], Stockholm: ['08-765 43 21', '+46 8 765 43 21'], Leeds: ['0113', '0113 49', '0000', '+44 113 496 0000'],
    }
    for (const [name, typed] of Object.entries(all)) for (const t of typed) expect(names(l, t), t).toEqual([name])
  })
  it('with a short name before everybody who has these letters somewhere', () => {
    const l = crowd(['Li Wei'], ['Ng'], ['O'], ['李'], ['Una Hong'])
    expect(['Li Wei', 'li', 'Ng', 'O', '李', 'una hong'].map(t => names(l, t)[0])).toEqual(['Li Wei', 'Li Wei', 'Ng', 'O', '李', 'Una Hong'])
    // Then those with this word, then those whose name goes on.
    expect(names(crowd(['Sam Longoria'], ['Longo']), 'longo', 999).slice(0, 52)).toEqual(['Longo', ...Array.from({ length: 50 }, () => expect.stringMatching(/ Longo$/)), 'Sam Longoria'])
  })
  it('by a name that is written in another way', () => {
    const l = crowd(['Hans Müller'], ['Petra Mueller'], ['Mary Ann Lee'], ['Zoe-May Lee'], ['山田 太郎'], ['J. R. R. Tolkien'], ['Åse Søren'], ['Ann & Bob Stone'], ['Vera van der Berg'])
    for (const t of ['Müller', 'MUELLER', 'Mu\u0308ller']) expect(names(l, t).sort(), t).toEqual(['Hans Müller', 'Petra Mueller'])
    for (const t of ['Mary-Ann', 'Maryann', 'Mary-Ann Lee', 'LEE/MARY ANN MS', 'Mrs. Mary Ann Lee', 'mary.ann_lee']) expect(names(l, t), t).toEqual(['Mary Ann Lee'])
    for (const t of ['Mrs Lee', 'Mr. Lee', 'Dr Lee', 'Family Lee']) expect(names(l, t).sort(), t).toEqual(['Mary Ann Lee', 'Zoe-May Lee'])
    expect(['山田太郎', 'J.R.R. Tolkien', 'aase', 'soeren', 'soren', 'Ann and Bob', 'Vanderberg', 'tolkein'].map(t => names(l, t))).toEqual([['山田 太郎'], ['J. R. R. Tolkien'], ['Åse Søren'], ['Åse Søren'], ['Åse Søren'], ['Ann & Bob Stone'], ['Vera van der Berg'], ['J. R. R. Tolkien']])
  })
  it('with a slip of the finger, also when two names of somebody else hold these letters', () => {
    const l = Look.at(demo(), NOW)
    const first: Record<string, string> = { Lous: 'Louis', Lcas: 'Lucas', Anay: 'Anya', Rasa: 'Rosa', ganaka: 'Mei Tanaka', lFinch: 'Finch' }
    for (const [t, name] of Object.entries(first)) expect(names(l, t)[0], t).toContain(name)
    // The words of a name stand together in many email addresses.
    const other = crowd(['Pablo Usman', 'pablousman@example.com'], ['Louis Varga'])
    expect(names(other, 'lous')).toEqual(['Pablo Usman', 'Louis Varga'])
    expect(names(other, 'louis')).toEqual(['Louis Varga'])
  })
  it('for the first time as quickly as later, however large the hotel is', () => {
    const l = crowd()
    const spy = vi.spyOn(String.prototype, 'normalize')
    l.find('nobody')
    // A name in plain letters needs no change, and nearly all names are like that.
    expect(spy.mock.calls.length).toBeLessThan(20)
    spy.mockRestore()
  })
  it('by the number of the booking, as our own sentences write it', () => {
    const l = crowd(['Ana Bell'])
    for (const t of ['4300', '#4300', '# 4300', 'booking 4300', 'Booking #4300', 'Ref. 4300', 'no. 4300', '4300?', '٤٣٠٠']) expect(names(l, t), t).toEqual(['Ana Bell'])
  })
  it('a room, as its field reads it, and by a part of its name', () => {
    const d = lively().data()
    const numbers = ['107', '12A', 'Suite 1', 'Suite 2', 'The Loft', 'A-102', '10-11', 'G 3']
    const l = Look.at(HotelState.from({ ...d, rooms: d.rooms.map((r, i) => ({ ...r, number: numbers[i]! })) }, 1), NOW)
    const all: Record<string, string[]> = {
      '107': ['107', '107\u200b', '\u202a107\u202c', '١٠٧', 'Rm 107', 'room no. 107', 'Zimmer 107', '# 107', '107?', '(107)', '1O7'],
      '12A': ['12 a', 'rm 12A', 'no 12A', 'Zimmer 12A', '12-a'], 'Suite 1': ['suite1', 'Room Suite 1'], 'Suite 1, Suite 2': ['suite', 'sui'], 'The Loft': ['loft', 'the lof'], 'A-102': ['102', 'a102'], '10-11': ['10', '10-11'],
    }
    for (const [rooms, typed] of Object.entries(all)) for (const t of typed) expect(l.find(t).rooms.map(r => r.number).sort().join(', '), t).toBe(rooms)
  })
  it('a room called NR7, with the word room in front of it', () => {
    const d = lively().data()
    const numbers = ['NR7', 'No9', 'RM3', '3', '9']
    const l = Look.at(HotelState.from({ ...d, rooms: d.rooms.map((r, i) => ({ ...r, number: numbers[i] ?? r.number + '0' })) }, 1), NOW)
    const all: Record<string, string[]> = { NR7: ['NR7', 'room NR7', 'Zimmer nr7', 'roomNR7'], No9: ['no9', 'room No9'], RM3: ['RM3', 'room RM3', 'room no. RM3'], '3': ['3', 'room 3', 'room no. 3', '#3'], '9': ['room 9'] }
    for (const [room, typed] of Object.entries(all)) for (const t of typed) expect(l.find(t).rooms[0]?.number, t).toBe(room)
  })
  it('takes no longer when somebody pastes a whole email', () => {
    const l = crowd()
    l.find('warm')
    const from = performance.now()
    for (const t of ['a'.repeat(100_000), '我们将于三月三日抵达'.repeat(1000), 'We arrive on Monday. '.repeat(20_000)]) l.find(t)
    expect(performance.now() - from).toBeLessThan(500)
  })
})

describe('setting up the hotel', () => {
  it('a type of room can be called after its rooms', () => {
    for (const name of ['Suite 1201/1202', 'Double 1100-1299', 'Double 11 12 13 14', 'Bungalow 1-2-3-4-5-6-7']) {
      expect(must(doOne(tiny(), 'setType', { type: 'a', name })).state.get('types', 'a')?.name).toBe(name)
      expect(must(doOne(tiny(), 'addType', { name, beds: 'One bed', sleeps: 2, price: 100_00, cleanMinutes: 30 })).done[0]!.past).toContain(name)
    }
    expect(refusal(doOne(tiny(), 'setType', { type: 'a', name: '1201' }))).toBe('The name of the room type needs letters.')
  })
  const plan = () => {
    const h = tiny()
    const rooms = h.all('rooms').map(r => ({ number: r.number, type: r.typeId, wing: r.wing, floor: r.floor, side: r.side, slot: r.slot }))
    return { h, rooms, building: h.hotel.building }
  }
  it('a part of the building that nobody knows is refused, and nothing breaks', () => {
    const { h, rooms, building } = plan()
    const extra = (w: object) => refusal(doOne(h, 'setBuilding', { rooms, building: { ...building, wings: [...building.wings, w as never] } }))
    const spa = { id: 'spa', kind: 'shared', x: [100, 110], y: [100, 110], floors: 1, ridge: 'x', rise: 0, windows: 'rows' }
    for (const kind of ['constructor', 'toString', '__proto__', 5, null]) expect(extra({ ...spa, kind }), String(kind)).toBe('One part of the building is not complete.')
    for (const label of [{ toString: 1 }, {}, 5]) expect(extra({ ...spa, label })).toBe('The name of the shared part "spa" has to be text, with at most 60 letters.')
    expect(extra({ ...spa, label: 'Pay with 4111 1111 1111 1111' })).toBe(CARD)
    expect(extra({ ...spa, label: 'x'.repeat(5000) })).toBe('The name of a part of the building is too long. Keep it under 60 letters.')
    for (const odd of [{ glassEnd: 'up' }, { windows: { a: 1 } }, { water: 'x' }]) expect(extra({ ...spa, ...odd })).toMatch(/^(The |“)?.*\.$/)
    for (const nothing of [null, 5, 'x', [], {}, { floors: 2 }]) expect(refusal(doOne(h, 'setBuilding', { rooms, building: nothing as never })), JSON.stringify(nothing)).toBe('This is not a building.')
  })
  it('the name of a part is stored as it is read, and what does not belong there is left out', () => {
    const { building } = plan()
    const at = Math.max(...building.wings.map(w => w.x[1])) + 1
    const wing = { id: 'spa', kind: 'shared', label: ' Spa\n& pool ', x: [at, at + 9], y: building.wings[0]!.y, floors: 1, ridge: 'x', rise: 0, windows: 'rows', color: 'red' }
    const r = readBuilding({ ...building, wings: [...building.wings, wing], owner: 'x' })
    expect(r.ok && r.value.wings.at(-1)).toEqual({ id: 'spa', kind: 'shared', label: 'Spa & pool', x: wing.x, y: wing.y, floors: 1, ridge: 'x', rise: 0, windows: 'rows' })
    expect(r.ok && Object.keys(r.value)).toEqual(['floors', 'wings'])
    const none = readBuilding({ ...building, wings: [...building.wings, { ...wing, label: '\u200b' }] })
    expect(none.ok && none.value.wings.at(-1)).not.toHaveProperty('label')
  })
  it('two room numbers that look the same are the same', () => {
    let h = must(doOne(tiny(), 'setRoom', { room: 'r1', number: '102' })).state
    h = must(doOne(h, 'setRoom', { room: 'r2', number: '12A' })).state
    const no = (number: string) => refusal(doOne(h, 'setRoom', { room: 'r3', number }))
    for (const t of ['102.', '102-', 'Room 102']) expect(no(t), t).toBe('There is already a room 102.')
    for (const t of ['1O2', 'l02', 'I02']) expect(no(t), t).toBe('There is a room 102 already, and this looks the same.')
    for (const t of ['12 A', '12-a', '12\u0410']) expect(no(t), t).toBe('There is a room 12A already, and this looks the same.')
    // Another way to write it is no other room for its own.
    expect(must(doOne(h, 'setRoom', { room: 'r2', number: '12 a' })).done[0]!.past).toBe('Changed room 12A: number 12 a')
  })
  it('beds are written in one line', () => {
    const o = must(doOne(tiny(), 'setType', { type: 'a', beds: 'One bed\nand a cot' }))
    expect(o.state.get('types', 'a')!.beds).toBe('One bed and a cot')
    expect(refusal(doOne(o.state, 'setType', { type: 'a', beds: 'One bed and a cot' }))).toBe('Nothing changed.')
  })
  it('the record says the name that is stored', () => {
    const said = (o: ReturnType<typeof doOne>) => must(o).done[0]!.past
    expect(said(doOne(tiny(), 'addStaff', { name: '😀 Paul', role: 'desk' }))).toBe('Added Paul as front desk')
    expect(said(doOne(tiny(), 'setStaff', { staff: 'joel', name: 'Joel Park,' }))).toBe('Changed Joel: name Joel Park')
    expect(said(doOne(tiny(), 'addType', { name: 'Suite 🙂,', beds: 'One bed', sleeps: 2, price: 200_00, cleanMinutes: 40 }))).toBe('Added room type Suite, sleeps 2, $200.00 a night')
    expect(said(doOne(tiny(), 'setType', { type: 'a', name: '- Cosy' }))).toBe('Changed Small: name Cosy')
  })
  it('the same email address, written in another way, is no change', () => {
    for (const email of [' lena@example.com ', 'Lena <lena@example.com>', 'LENA@example.com']) {
      const o = must(doOne(tiny(), 'setStaff', { staff: 'lena', name: 'Lena O', email }))
      expect([o.done[0]!.past, o.state.get('staff', 'lena')!.email], email).toEqual(['Changed Lena Ortiz: name Lena O', 'lena@example.com'])
      expect(refusal(doOne(tiny(), 'setStaff', { staff: 'lena', email }))).toBe('Nothing changed.')
    }
  })
  it('what guests are told keeps its lines, and never holds a card number', () => {
    const way = 'From the airport:\n- Bus 20\n- Get off at the pier'
    const o = must(doOne(tiny(), 'setHotel', { facts: { way } }))
    expect(o.state.hotel.facts).toEqual({ way })
    expect(refusal(doOne(o.state, 'setHotel', { facts: { way } }))).toBe('Nothing changed.')
    expect(refusal(doOne(tiny(), 'setHotel', { facts: { wifi: 'Network Inn, card 4111 1111 1111 1111' } }))).toBe(CARD)
    expect(refusal(doOne(tiny(), 'setHotel', { facts: { pets: 'x'.repeat(301) } }))).toBe('The answer to "Are pets allowed?" is too long. Keep it under 300 letters.')
  })
  it('a pasted text that is far too long gets a sentence with the limit', () => {
    const long = 'a'.repeat(5000)
    const h = tiny()
    expect([
      doOne(h, 'setHotel', { name: long }), doOne(h, 'addStaff', { name: long, role: 'desk' }), doOne(h, 'setStaff', { staff: 'joel', email: `${long}@x.org` }), doOne(h, 'setType', { type: 'a', beds: long }), doOne(h, 'setType', { type: 'a', name: long }), doOne(h, 'setRoom', { room: 'r1', number: long }), doOne(h, 'setHotel', { facts: { pets: long } }),
    ].map(refusal)).toEqual([
      'The hotel name is too long. Keep it under 80 letters.', 'The name is too long. Keep it under 80 letters.', expect.stringMatching(/email address/), 'The description of the beds is too long. Keep it under 60 letters.', 'The name of the room type is too long. Keep it under 40 letters.',
      'A room number has up to 8 letters, digits, spaces or dashes.', 'The answer to "Are pets allowed?" is too long. Keep it under 300 letters.',
    ])
  })
})

describe('another currency', () => {
  const priced = () => must(doOne(tiny(), 'setPrice', { cells: [{ type: 'b', day: today + 3, cents: 180_00 }] })).state
  it('keeps the numbers that people see, and says so with an example', () => {
    const o = must(doOne(priced(), 'setHotel', { currency: 'JPY' }))
    expect(o.done[0]).toMatchObject({ now: 'Change the currency to JPY', unusual: 'Every price keeps its number: Small costs ¥100 then, not $100.00.' })
    expect(o.state.all('types').map(t => t.price)).toEqual([100, 150])
    expect(Look.at(o.state, NOW).money(Look.at(o.state, NOW).price('b', today + 3))).toBe('¥180')
    // And back again, as a change of its own or with undo.
    for (const dollars of [must(doOne(o.state, 'setHotel', { currency: 'USD' })), must(back(o.state, o))]) {
      expect(dollars.state.all('types').map(t => t.price)).toEqual([100_00, 150_00])
      expect(dollars.state.all('rates').map(r => r.price)).toEqual([180_00])
    }
  })
  it('is not possible any more when somebody has booked, also not by taking the last change back', () => {
    const o = must(doOne(tiny(), 'setHotel', { currency: 'EUR' }))
    const { h } = book(o.state, 'Ann Lee', 'a', today, today + 1)
    expect(refusal(doOne(h, 'setHotel', { currency: 'USD' }))).toBe('The currency cannot change once there are bookings.')
    expect(refusal(back(h, o))).toBe('That cannot be undone now. The currency cannot change once there are bookings.')
  })
  it('is possible again in a new hotel when the only booking was a test and was taken back', () => {
    /** Set up this many days ago, with one booking that was taken back at once. */
    const tried = (days: number) => {
      const h = HotelState.from({ ...tiny().data(), rooms: tiny().all('rooms').map(r => ({ ...r, since: today - days })) }, 1)
      const o = must(doOne(h, 'newBooking', { name: 'Test', type: 'a', from: today, to: today + 1, people: 1 }))
      return must(back(o.state, o)).state
    }
    for (const days of [0, 50]) expect(must(doOne(tried(days), 'setHotel', { currency: 'EUR' })).state.hotel.currency).toBe('EUR')
    // Bookings from long ago are not all in memory, so nobody can be sure there.
    expect(refusal(doOne(tried(400), 'setHotel', { currency: 'EUR' }))).toBe('This hotel had bookings before, so its currency has to stay. Set up a new hotel for another currency.')
    const yen = must(doOne(tried(0), 'setHotel', { currency: 'JPY' }))
    expect(must(back(yen.state, yen)).state.hotel.currency).toBe('USD')
  })
  it('counts for what stands in the record too: the numbers that people saw stay', () => {
    const loft = { id: 'loft', name: 'Loft', beds: 'One bed', sleeps: 2, price: 119_00, cleanMinutes: 30, position: 3 }
    const night = { id: 'a:20000', typeId: 'a', day: 20_000, price: 94_50, minStay: null }
    const entry = [{ t: 'types' as const, id: 'loft', was: loft, now: null, currency: 'USD' }, { t: 'rates' as const, id: night.id, was: { ...night, price: null, minStay: 2 }, now: night, currency: 'USD' }]
    expect(inCurrency(entry, 'KRW')).toMatchObject([{ was: { ...loft, price: 119 }, now: null }, { was: { price: null, minStay: 2 }, now: { ...night, price: 95 } }])
    // Nothing changes in the same currency, the second time, or when nobody wrote it down.
    expect(inCurrency(entry, 'USD')).toEqual(entry)
    expect(inCurrency(inCurrency(entry, 'KRW'), 'KRW')).toEqual(inCurrency(entry, 'KRW'))
    expect(inCurrency(entry.map(({ currency: _, ...c }) => c), 'KRW')).toMatchObject([{ was: loft }, { now: night }])
  })
  it('a price that would be more than anybody may enter now does not come back', () => {
    const d = new Desk()
    d.do('setHotel', { currency: 'IDR' })
    d.do('addType', { name: 'Villa', beds: 'One bed', sleeps: 2, price: 25_000_000, cleanMinutes: 30 })
    const gone = d.do('dropType', { type: d.l.types.find(t => t.name === 'Villa')!.id })
    d.do('setHotel', { currency: 'USD' })
    expect(d.undo(gone)).toBe('That cannot be undone now. Villa would cost $25,000,000.00, and the most is $1,000,000.00.')
  })
  it('is not taken back when a price was set since then, because $200.00 would come from ¥20,000', () => {
    const o = must(doOne(priced(), 'setHotel', { currency: 'JPY' }))
    const no = (name: string) => `That cannot be undone now. ${name} got a price in JPY since then. Change the currency in the hotel details instead.`
    const more = must(doOne(o.state, 'addType', { name: 'Suite', beds: 'One bed', sleeps: 2, price: 20_000, cleanMinutes: 40 })).state
    expect(refusal(back(more, o))).toBe(no('Suite'))
    expect(refusal(back(must(doOne(o.state, 'setPrice', { cells: [{ type: 'a', day: today + 9, cents: 120 }] })).state, o))).toBe(no('Small'))
    expect(must(doOne(more, 'setHotel', { currency: 'USD' })).state.all('types').map(t => t.price)).toEqual([100_00, 150_00, 20_000_00])
    // Euros and dollars have the same small unit, so nothing becomes another number.
    const euro = must(doOne(tiny(), 'setHotel', { currency: 'EUR' }))
    const suite = must(doOne(euro.state, 'addType', { name: 'Suite', beds: 'One bed', sleeps: 2, price: 200_00, cleanMinutes: 40 })).state
    expect(must(back(suite, euro)).state.hotel.currency).toBe('USD')
  })
  it('says which price is too much for it', () => {
    const yen = must(doOne(tiny(), 'setHotel', { currency: 'IDR' })).state
    const rich = must(doOne(yen, 'setType', { type: 'b', price: 25_000_000 })).state
    expect(refusal(doOne(rich, 'setHotel', { currency: 'USD' }))).toBe('Big costs Rp\u00a025,000,000, and the most in the new currency is $1,000,000.00. Change the price first.')
  })
})

describe('taking back what was added to the hotel', () => {
  it('a room type that a room had in past nights stays, as when somebody removes it', () => {
    const d = new Desk()
    const added = d.do('addType', { name: 'Loft', beds: 'One bed', sleeps: 2, price: 200_00, cleanMinutes: 30 })
    const loft = d.l.types.find(t => t.name === 'Loft')!.id
    d.do('setRoom', { room: 'r1', type: loft })
    d.time(1, 10).do('newDay', {})
    d.do('setRoom', { room: 'r1', type: 'a' })
    const stays = 'Loft appears in past bookings, so it has to stay.'
    expect([d.no('dropType', { type: loft }), d.undo(added)]).toEqual([stays, `That cannot be undone now. ${stays}`])
    expect(d.l.left(loft, today)).toBe(1)
    // Nobody had the next one.
    expect(d.undo(d.do('addType', { name: 'Attic', beds: 'One bed', sleeps: 2, price: 200_00, cleanMinutes: 30 }))).toBe('')
  })
  it('the last room of the hotel stays', () => {
    const d = new Desk()
    const added = d.do('addRooms', { rooms: [{ number: '9', type: 'a', wing: 'main', floor: 1, side: 'north', slot: 0 }] })
    d.does(...['r1', 'r2', 'r3', 'r4'].map(room => step('dropRoom', { room })))
    expect(d.undo(added)).toBe('That cannot be undone now. A hotel needs at least one room.')
    expect(d.no('dropRoom', { room: d.l.rooms[0]!.id })).toBe('A hotel needs at least one room.')
  })
})

describe('changing the building', () => {
  const same = (h: HotelState, types: Record<string, string>) => ({ building: h.hotel.building, rooms: h.all('rooms').map(r => ({ number: r.number, type: types[r.number] ?? r.typeId, wing: r.wing, floor: r.floor, side: r.side, slot: r.slot })) })
  it('says which rooms become another type, and who would not fit any more', () => {
    const { h } = book(tiny(), 'Ann Lee', 'b', today, today + 2, { people: 4, room: 'r3' })
    const o = must(doOne(h, 'setBuilding', same(h, { '3': 'a' })))
    expect(o.done[0]).toMatchObject({ now: 'Change the building: 2 floors, 4 rooms, room 3 becomes Small', unusual: 'Ann Lee has room 3 for 4 people.' })
    expect(must(doOne(tiny(), 'setBuilding', same(tiny(), { '1': 'b', '2': 'b' }))).done[0]).toMatchObject({ past: 'Changed the building: 2 floors, 4 rooms, rooms 1 and 2 become Big', unusual: '' })
  })
  it('leaves the nights that are over with the type they had, so that type has to stay', () => {
    const h = must(doOne(tiny(), 'setBuilding', same(tiny(), { '1': 'b', '2': 'b' }))).state
    expect(h.get('rooms', 'r1')!.earlier).toEqual([{ typeId: 'a', until: today }])
    expect(refusal(doOne(h, 'dropType', { type: 'a' }))).toBe('Small appears in past bookings, so it has to stay.')
  })
  it('is not taken back when a room stands in the new part, and the hours for cleaning never end before they begin', () => {
    const h = tiny()
    const wings = h.hotel.building.wings.map(w => (w.kind === 'rooms' && w.id === 'main' ? { ...w, floors: 3 } : w))
    const o = must(doOne(h, 'setBuilding', { ...same(h, {}), building: { floors: 3, wings } }))
    expect(must(back(o.state, o)).state.hotel.building).toEqual(h.hotel.building)
    const more = must(doOne(o.state, 'addRooms', { rooms: [{ number: '301', type: 'a', wing: 'main', floor: 3, side: 'south', slot: 0 }] }))
    const homeless = 'That cannot be undone now. Room 301 would have no place in the building.'
    expect(refusal(back(more.state, o))).toBe(homeless)
    const gone = must(doOne(more.state, 'dropRoom', { room: Look.at(more.state, NOW).roomNumbered('301')!.id }))
    expect(refusal(back(must(doOne(gone.state, 'setBuilding', same(h, {}))).state, gone))).toBe(homeless)
    const long = must(doOne(h, 'setHotel', { cleanUntil: 22 * 60 }))
    const evening = must(doOne(long.state, 'setHotel', { cleanFrom: 20 * 60 }))
    expect(refusal(back(evening.state, long))).toBe('That cannot be undone now. Cleaning has to end after it begins.')
  })
})

describe('who cleans', () => {
  const dirty = () => must(doAll(tiny(), ['r1', 'r3'].map(room => step('clean', { room, to: 'dirty' })))).state
  const nobody = () => must(doAll(dirty(), ['amira', 'joel'].map(staff => step('shift', { staff, here: false })))).state
  const lists = (h: HotelState) => h.all('rooms').filter(r => r.cleanerId).map(r => `${r.number} ${h.get('staff', r.cleanerId)!.name}`)
  it('a substitute gets the rooms that nobody has', () => {
    expect(lists(nobody())).toEqual([])
    expect(lists(must(doOne(nobody(), 'addStaff', { name: 'Omar', role: 'cleaner' })).state)).toEqual(['1 Omar', '3 Omar'])
    const h = must(doOne(nobody(), 'addStaff', { name: 'Omar', role: 'desk' })).state
    expect(lists(h)).toEqual([])
    const omar = h.all('staff').find(s => s.name === 'Omar')!.id
    expect(lists(must(doOne(h, 'setStaff', { staff: omar, role: 'cleaner' })).state)).toEqual(['1 Omar', '3 Omar'])
  })
  it('somebody who comes back gets them too, with the rooms of guests who leave today', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', today - 1 + 1, today + 1, { room: 'r1' })
    const inside = must(doAll(h, [step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id })])).state
    const morning = NOW + 86_400_000
    const day = must(doOne(inside, 'newDay', {}, { now: morning })).state
    const alone = must(doAll(day, [step('setStaff', { staff: 'amira', active: false }), step('setStaff', { staff: 'joel', active: false })], { now: morning })).state
    expect(lists(alone)).toEqual([])
    expect(lists(must(doOne(alone, 'setStaff', { staff: 'joel', active: true }, { now: morning })).state)).toEqual(['1 Joel'])
  })
  it('a guest who never came does not push a room to the front', () => {
    const a = book(tiny(), 'Ann Lee', 'a', today, today + 1, { room: 'r1' })
    const b = book(a.h, 'Bo Ek', 'a', today + 2, today + 3, { room: 'r2', eta: 780 })
    const late = NOW + 2 * 86_400_000
    const one = must(doAll(b.h, [step('setStaff', { staff: 'joel', active: false }), ...['r1', 'r2'].map(room => step('clean', { room, to: 'dirty' as const }))])).state
    const h = must(doOne(one, 'newDay', {}, { now: late })).state
    expect(Look.at(h, late).order('amira').map(r => r.number)).toEqual(['2', '1'])
  })
})
