import { expect, it } from 'vitest'
import { Look } from '@/core/look'
import { demo, inspect, NOW } from './kit'

const DAY = 86_400_000
it('the demo hotel is correct all year round, at any hour', () => {
  // Every third day, and every day around the two clock changes.
  for (const i of Array.from({ length: 366 }, (_, i) => i).filter(i => i % 3 === 0 || Math.abs(i - 80) < 4 || Math.abs(i - 312) < 4)) {
    const now = NOW + i * DAY + ((i * 7) % 24) * 3_600_000
    const h = demo(now)
    const l = Look.at(h, now)
    expect(inspect(h, now), `day ${i}`).toBe('')
    expect(l.time).toBe(11 * 60 + 20)
    expect(l.unplaced().map(b => l.name(b))).toEqual(['Callum Reid', 'Nadia Petrov'])
    for (const b of l.unplaced()) expect(l.roomsFor(b).length, `day ${i}: a room for ${l.name(b)}`).toBeGreaterThan(0)
    expect(l.counts()).toEqual({ occupied: 34, service: 6, closed: 3, available: 13 })
  }
}, 60_000)

it('tells the same small stories every time', () => {
  const h = demo()
  const l = Look.at(h, NOW)
  const who = (name: string) => h.all('bookings').find(b => l.name(b) === name)!
  expect(l.arriving().map(b => l.name(b))).toEqual(['Mei Tanaka', 'Priya Nair', 'Jonah Whitlock', 'Hannah Boyd', 'Lucas Ferreira', 'Omar Haddad', 'Greta Holm', 'Samuel Osei'])
  expect(l.leaving().map(b => l.name(b))).toEqual(['Amara Okafor', 'Nora Pelletier', 'Yusuf Demir', 'Clara Voss', 'Ben Achter'])
  expect(l.bill(who('Amara Okafor')).due).toBe(1800)
  expect(l.bill(who('Ben Achter')).due).toBe(11200)
  expect(l.bill(who('Elena Ruiz')).due).toBe(21400)
  expect(l.lateFor(who('Mei Tanaka'))).toEqual({ at: expect.any(Number) })
  expect(h.all('messages').every(m => m.at < NOW)).toBe(true)
  expect(h.all('lines').every(m => m.at < NOW)).toBe(true)
  expect(h.all('bookings').every(b => b.madeAt < NOW)).toBe(true)
})
