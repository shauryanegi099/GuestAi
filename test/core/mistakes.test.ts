// The table of typing mistakes: what is repaired without a word, and the exact sentence for everything else.
import { describe, expect, it } from 'vitest'
import { emailHint, readCount, readEmail, readMessage, readMoney, readName, readPassword, readPercent, readPhone, readReason, readRoomNumber, readText, type Read } from '@/core/read'

const got = <T>(r: Read<T>) => (r.ok ? r.value : r.error)
const table = <T>(read: (t: string) => Read<T>, rows: [typed: string | string[], T | string][]) => {
  for (const [typed, result] of rows) for (const t of [typed].flat()) expect(got(read(t)), JSON.stringify(t)).toEqual(result)
}
const same = <T extends string>(read: (t: string) => Read<T>, ...all: string[]) => table(read as (t: string) => Read<string>, all.map(t => [t, t]))
const long = (n: number) => 'ab'.repeat(n).slice(0, n)

describe('guests', () => {
  const name = (t: string) => readName(t, 'The guest name')
  it('names', () => {
    table(name, [
      [['  Ana\u200b  Bell\n', 'Ana\tBell', 'Ana Bell,', 'Ana Bell 😀', '\u202eAna Bell\u202c'], 'Ana Bell'],
      [['', '   ', '\u200b\u3164', '😀'], 'The guest name is missing.'],
      [['123', '???'], 'The guest name needs letters.'],
      ['...', 'The guest name is missing.'],
      ['ana@gmail.com', 'That is an email address. Write the name here.'],
      [['<b>Ana</b>', 'https://x.org'], 'The guest name has characters that do not belong in a name.'],
      [long(97), 'The guest name is too long. Keep it under 80 letters.'],
      ['Ana 4111 1111 1111 1111', 'Do not write card numbers here.'],
    ])
    same(name, 'Li', 'Madonna', 'X Æ A-12', 'O’Brien', '李小龍', 'محمد علي', 'ANA BELL', 'ana bell', 'Bell, Ana', 'Jean-Luc', 'می‌خواهم')
  })
  it('email addresses', () => {
    table(readEmail, [
      [[' ana@gmail.com ', '<ana@gmail.com>', 'Ana Bell <ana@gmail.com>', 'mailto:ana@gmail.com', 'ana@gmail.com,', 'ana@gmail.com.', 'ａｎａ@gmail.com', 'ana@GMAIL.COM'], 'ana@gmail.com'],
      ['ANA@GMAIL.COM', 'ANA@gmail.com'],
      ['', ''],
      ['ana.gmail.com', 'That email address has no @.'],
      [['ana@gmail', 'ana@b..com'], 'The part after the @ is incomplete, for example hotel.com.'],
      [['ana@x.org, bo@x.org', 'ana@x.org bo@x.org'], 'Enter one email address, without spaces.'],
      [['none', '-', 'n/a', 'N/A', 'no email'], 'Leave this empty if there is no email address.'],
      [`${long(64)}@${long(60)}.${long(60)}.${long(60)}.${long(60)}.org`, 'That email address is too long.'],
    ])
    expect(['ana@gmial.com', 'ana@gmail.con', 'ana@mail.com', 'ana@ymail.com', 'ana@hotmail.fr'].map(emailHint)).toEqual(['ana@gmail.com', 'ana@gmail.com', null, null, null])
  })
  it('phone numbers', () => {
    same(readPhone, '+1 (555) 010-0199', '0555.010.199', '+49 30 / 1234567', '555 0199 ext. 4')
    table(readPhone, [
      [['tel: 555 0199', '５５５ ０１９９', '٥٥٥ ٠١٩٩'], '555 0199'],
      [['123', '......'], 'That phone number is too short.'],
      ['1234567890123456', 'That phone number is too long.'],
      ['1-800-FLOWERS', 'A phone number has only digits, spaces and + ( ) -'],
      ['unknown', 'Leave this empty if there is no phone number.'],
      ['555 0199 or 555 0200', 'Enter one phone number.'],
    ])
  })
  it('people', () => {
    table(t => readCount(t, 1, 20, 'The number of people'), [
      [['2', '２', 'two', '2 people', '2 adults', ' 2 '], 2],
      [['2+1', '2 adults 1 child'], 'Enter one number, with children.'],
      ['2,5', 'The number of people must be a whole number.'],
      ['', 'The number of people is missing.'],
      ['0', 'The number of people must be at least 1.'],
    ])
  })
})

describe('money', () => {
  const usd = (t: string) => readMoney(t, 'USD')
  it('amounts', () => {
    table(usd, [
      [['24', '24.00', '$24', 'USD 24', '24 dollars', ' 24 ', '２４', '٢٤', '24,-', '24.--', '24/-', 'US$ 24'], 24_00],
      [['24.5', '24,50'], 24_50],
      [['1,200', '1200'], 1200_00],
      [['1,200.50', '1.200,50', '1 200,50', "1'200.50"], 1200_50],
      ['1,23,456.50', 123456_50],
      [['1.200', '12.505', '24 50', '12 505'], 'Write the amount like 1,200.50.'],
      ['24.5055', 'Use at most 2 digits after the point.'],
      [['£24', '24 €'], 'This hotel works in US dollars.'],
      [['0', '-24', '(24)'], 'Enter an amount above zero.'],
      [['1e5', '0x10', 'twenty', 'l00'], 'An amount has only digits, for example 98.50.'],
      [['', '  ', '$'], 'Enter an amount.'],
      [['1000000.01', '9'.repeat(40)], 'The most is $1,000,000.00.'],
      ['98-112', 'Enter one amount.'],
    ])
    expect(got(readMoney('1,250', 'KWD'))).toBe('Write the amount like 1,200.500.')
    expect(got(readMoney('98.50', 'JPY'))).toBe('Japanese yen has no smaller unit. Write the amount like 1,200.')
  })
  it('percentages', () => {
    table(t => readPercent(t), [
      [['10', '10%', '10 %', '１０％', '10 percent'], 10],
      ['10,5', 10.5],
      ['10.55', 'Use at most one digit after the point.'],
      ['-10', 'Enter the percentage without a minus.'],
      ['0', 'Enter a percentage above zero.'],
      ['', 'Enter a percentage.'],
      ['101', 'The most is 100%.'],
    ])
  })
})

describe('words', () => {
  it('reasons', () => {
    table(t => readReason(t, 120), [
      [['', '  ', '.', '?!'], 'The reason is empty.'],
      [['Burst\npipe', ' Burst  pipe. '], 'Burst pipe'],
      ['Wait...', 'Wait...'],
      [long(121), 'The reason is too long. Keep it under 120 letters.'],
      ['Card 4111-1111-1111-1111', 'Do not write card numbers here.'],
    ])
  })
  it('notes', () => {
    const note = (t: string) => readText(t, 500, 'The note')
    same(note, 'Line one\nLine two 😀', '<script>', '=1+1', 'Booking 4111 1111 1111 1112', 'Call +1 555 010 0199 22')
    table(note, [
      ['One\n\n\n\nTwo', 'One\n\nTwo'],
      ['', 'The note is empty.'],
      [long(501), 'The note is too long. Keep it under 500 letters.'],
      ['４１１１ 1111 1111 1111', 'Do not write card numbers here.'],
    ])
  })
  it('messages', () => {
    table(readMessage, [
      ['', 'The message is empty.'],
      [long(901), 'The message is too long. Keep it under 900 letters.'],
      ['Hello [name],', 'There is still a blank in the message: [name].'],
      ['Hello Ana,\nsee you soon.', 'Hello Ana,\nsee you soon.'],
    ])
  })
})

describe('the hotel', () => {
  it('room numbers', () => {
    table(readRoomNumber, [
      [[' 102 ', '１０２', 'Room 102', '#102', 'No. 102', 'rm 102'], '102'],
      ['', 'The room number is missing.'],
      [['123456789', '10*2'], 'A room number has up to 8 letters, digits, spaces or dashes.'],
    ])
    same(readRoomNumber, '12A', '0102', 'P-1', 'Garden', '102-110')
  })
  it('floors, rooms and nights', () => {
    table(t => readCount(t, 1, 30, 'The number of floors'), [[['3', 'three', '3 floors'], 3], ['31', 'The number of floors can be at most 30.'], ['2.5', 'The number of floors must be a whole number.'], ['G+2', 'The number of floors must be a number.']])
    table(t => readCount(t, 1, 60, 'The number of rooms'), [[['28', '28 rooms'], 28], ['12/12/10', 'Enter one number.'], ['61', 'The number of rooms can be at most 60.']])
    table(t => readCount(t, 1, 30, 'The number of nights'), [[['2', '2 nights', 'two'], 2], ['1.5', 'The number of nights must be a whole number.'], ['-1', 'The number of nights cannot be below 1.']])
  })
  it('names of the hotel and its rooms', () => {
    expect(got(readName('1898', 'The hotel name', 80, { digits: true }))).toBe('1898')
    expect(got(readName('1', 'The name of the room type', 40))).toBe('The name of the room type needs letters.')
    expect(got(readName(long(41), 'The name of the room type', 40))).toBe('The name of the room type is too long. Keep it under 40 letters.')
  })
  it('passwords', () => {
    const own = ['Presque Isle Hotel', 'lena@hotel.com', 'Lena Ortiz']
    for (const t of ['password12', '1234567891', 'abcdefghij', 'hotelhotel', 'aaaaaaaaaa', 'qwertyuiop', 'Presque Isle Hotel', 'presqueislehotel1', 'lena@hotel.com', 'lenaortiz1']) expect(got(readPassword(t, own)), t).toBe('That password is too easy to guess.')
    expect(got(readPassword('short'))).toBe('Use at least 10 characters.')
    expect(got(readPassword(long(201)))).toBe('Use at most 200 characters.')
    for (const t of ['  three blue lamps  ', 'мой длинный пароль', 'x9!Kq2_vv7Lz', 'the hotel by the sea']) expect(got(readPassword(t, own)), t).toBe(t)
  })
  it('a page never freezes on a long paste', () => {
    const huge = ['1 '.repeat(500_000), 'a'.repeat(1_000_000), '@'.repeat(300_000), ' \n'.repeat(400_000), '4111 '.repeat(200_000), '(((('.repeat(200_000), '1,'.repeat(400_000)]
    const reads = [readName, readEmail, readPhone, (t: string) => readMoney(t, 'USD'), readPercent, readRoomNumber, readReason, readMessage, readPassword, (t: string) => readCount(t, 1, 9, 'It')] as ((t: string, n: number) => Read<unknown>)[]
    for (const read of reads) for (const t of huge) {
      const start = performance.now()
      const r = read(t, 100)
      expect(performance.now() - start, `${read.name} ${t.slice(0, 5)}`).toBeLessThan(200)
      expect(r.ok, `${read.name} ${t.slice(0, 5)}`).toBe(false)
    }
  })
})
