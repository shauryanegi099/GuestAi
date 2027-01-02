import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { amountText, CURRENCIES, money } from '@/core/money'
import { percentText } from '@/core/tax'
import { emailHint, readCount, readEmail, readMoney, readName, readPassword, readPercent, readPhone, readRate, readText, type Read } from '@/core/read'

const got = <T>(r: Read<T>) => (r.ok ? r.value : r.error)

describe('money', () => {
  it('writes amounts', () => {
    expect(money(123450, 'USD')).toBe('$1,234.50')
    expect(money(-500, 'USD')).toBe('-$5.00')
    expect(money(9800, 'USD', true)).toBe('$98')
    expect(money(9850, 'USD', true)).toBe('$98.50')
    expect(money(1234567, 'JPY')).toBe('¥1,234,567')
    expect(money(12345678900, 'INR')).toBe('₹12,34,56,789.00')
    expect(money(1234567, 'KWD')).toBe('KWD\u00a01,234.567')
    expect(money(0, 'EUR')).toBe('€0.00')
  })
  it('reads back everything it writes, in every currency', async () => {
    await fc.assert(fc.property(fc.constantFrom(...CURRENCIES), fc.integer({ min: 1, max: 100_000_000 }), fc.boolean(), (c, cents, short) => {
      expect(got(readMoney(amountText(cents, c.code), c.code))).toBe(cents)
      // "1,250" in dinar could be one and a quarter.
      expect(got(readMoney(money(cents, c.code, short && c.digits !== 3), c.code))).toBe(cents)
    }), { numRuns: 3000 })
  })
  it('reads what people type', () => {
    const ok: [string, number][] = [['98', 9800], ['98.5', 9850], ['98,50', 9850], ['$1,200.50', 120050], ['1.200,50', 120050], ['1,200', 120000], ["1'200.00", 120000], ['  12 ', 1200], ['12.', 1200], ['.5', 50], ['0.05', 5], ['１２', 1200], ['USD 20', 2000], ['20 usd', 2000], ['+20', 2000]]
    for (const [t, n] of ok) expect(got(readMoney(t, 'USD')), t).toBe(n)
    for (const t of ['', ' ', '-5', '(5)', '5-', '−5', '0', '0.00', 'free', '1.2.3', '1,2,3', '12.345,6,7', '1e5', '12.999', '1.200', '12.500', '12.3456', '12.300000', 'NaN', 'Infinity', '9'.repeat(30), '1000000.01', '$', '12 or 13']) {
      const r = readMoney(t, 'USD')
      expect(r.ok, t).toBe(false)
      if (!r.ok) expect(r.error).toMatch(/^[A-Z].*\.$/)
    }
    expect(got(readMoney('1200', 'JPY'))).toBe(1200)
    expect(got(readMoney('1200.5', 'JPY'))).toBe('Japanese yen has no smaller unit. Write the amount like 1,200.')
    expect(got(readMoney('1.234', 'KWD'))).toBe(1234)
    expect(got(readMoney('1.200', 'EUR'))).toBe(120000)
    expect(got(readMoney('1,200', 'EUR'))).toBe(120000)
  })
  it('never breaks, whatever is typed', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'grapheme' }), fc.constantFrom('USD', 'JPY', 'KWD', 'INR', 'CHF'), (t, c) => {
      const r = readMoney(t, c)
      if (r.ok) expect(Number.isSafeInteger(r.value) && r.value > 0).toBe(true)
    }), { numRuns: 2000 })
  })
})

describe('what people type', () => {
  it('names', () => {
    const ok: [string, string][] = [['  ann   LEE ', 'ann LEE'], ['Élodie', 'Élodie'], ["O'Hara", "O'Hara"], ['李小龍', '李小龍'], ['Ann\u200b Lee', 'Ann Lee'], ['Ann\nLee', 'Ann Lee'], ['😀 Ann', 'Ann'], ['Ann Lee,', 'Ann Lee'], ['e\u0301', 'é'], ['Dr. Jr. X', 'Dr. Jr. X'], ['محمد', 'محمد']]
    for (const [t, v] of ok) expect(got(readName(t)), t).toBe(v)
    for (const t of ['', '  ', '123', '---', '😀', '<b>Ann</b>', 'http://x.y Ann', 'a'.repeat(81), '\u200b']) expect(readName(t).ok, t).toBe(false)
    expect(readName('👨‍👩‍👧 Ann').ok).toBe(true)
  })
  it('emails', () => {
    const ok: [string, string][] = [['', ''], [' a@b.co ', 'a@b.co'], ['A.b+c@Example.COM', 'A.b+c@example.com'], ['Ann Lee <ann@x.org>', 'ann@x.org'], ['mailto:ann@x.org', 'ann@x.org'], ['ann@x.org,', 'ann@x.org'], ['ann @ x.org', 'ann@x.org'], ['ann@münchen.de', 'ann@münchen.de']]
    for (const [t, v] of ok) expect(got(readEmail(t)), t).toBe(v)
    for (const t of ['ann', 'ann@', '@x.org', 'ann@x', 'a@b@c.de', 'a b@c.de', 'a..b@c.de', '.a@c.de', 'a@-c.de', 'a@c..de', 'a@c.d', 'a@c.de; b@c.de', 'a'.repeat(250) + '@c.de']) expect(readEmail(t).ok, t).toBe(false)
    expect(emailHint('ann@gmial.com')).toBe('ann@gmail.com')
    expect(emailHint('ann@gmail.con')).toBe('ann@gmail.com')
    // No address ends like this, whoever it belongs to.
    expect(emailHint('ann@presque-isle.con')).toBe('ann@presque-isle.com')
    expect(emailHint('ann@mail.hotel.cmo')).toBe('ann@mail.hotel.com')
    for (const t of ['ann@gmail.com', 'ann@mail.com', 'ann@hotel.com', 'ann@presque.fr', 'ann@hotel.co', 'ann@con', 'ann@.con', '', 'x']) expect(emailHint(t), t).toBeNull()
  })
  it('phone numbers', () => {
    const ok: [string, string][] = [['', ''], ['+1 (555) 010-9999', '+1 (555) 010-9999'], ['tel: 555 0199 22', '555 0199 22'], ['+49 30 123456 ext 12', '+49 30 123456 ext. 12'], ['０３０１２３４５６', '030123456']]
    for (const [t, v] of ok) expect(got(readPhone(t)), t).toBe(v)
    for (const t of ['12345', '1'.repeat(16), 'call me', '555-CALL', '+']) expect(readPhone(t).ok, t).toBe(false)
  })
  it('counts, percentages, texts, passwords', () => {
    expect([' 3 ', 'three', '３', '+3'].map(t => got(readCount(t, 1, 9, 'The number')))).toEqual([3, 3, 3, 3])
    for (const t of ['', '0', '-1', '2.5', '10', 'x', '1e1', '999999999999']) expect(readCount(t, 1, 9, 'The number').ok, t).toBe(false)
    expect(['10', '10%', '12,5 %'].map(t => got(readPercent(t)))).toEqual([10, 10, 12.5])
    for (const t of ['', '0', '101', '-5', 'x']) expect(readPercent(t).ok, t).toBe(false)
    expect(got(readText(' a \r\n\r\n\r\n\r\n b ', 100, 'The note'))).toBe('a\n\n b')
    expect(readText('😀'.repeat(100), 100, 'The note').ok).toBe(true)
    expect(readText('x'.repeat(101), 100, 'The note').ok).toBe(false)
    for (const t of ['short', 'aaaaaaaaaaaa', 'password123', '1234567890']) expect(readPassword(t).ok, t).toBe(false)
    expect(got(readPassword('  my long secret  '))).toBe('  my long secret  ')
  })
  it('repaired text stays the same when it is read again', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'grapheme', maxLength: 60 }), t => {
      for (const read of [readName, readEmail, readPhone, (x: string) => readText(x, 200, 'It')]) {
        const r = read(t)
        if (!r.ok) {
          expect(r.error).toMatch(/^[A-Z].*[^.\s].*[.\-@]?$/)
          continue
        }
        const again = read(r.value)
        expect(got(again)).toBe(r.value)
      }
    }), { numRuns: 4000 })
  })
})

it('a percentage of a tax is read to the last of its three digits', () => {
  const ok: [string, number][] = [['6', 6000], ['8.875', 8875], ['6,25%', 6250], ['6.5 percent', 6500], ['0.125', 125], ['100', 100_000], ['+7', 7000], ['6.', 6000], ['6.8750', 6875]]
  for (const [t, n] of ok) expect(readRate(t), t).toEqual({ ok: true, value: n })
  for (const t of ['', '%', '0', '-6', '6.8755', '100.001', '1000', 'six', '6 7', '1e3', '9'.repeat(500)]) expect(readRate(t).ok, t.slice(0, 20)).toBe(false)
  for (let n = 1; n <= 100_000; n += 37) expect(readRate(percentText(n))).toEqual({ ok: true, value: n })
})
