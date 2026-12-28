import { describe, expect, it, vi } from 'vitest'
import { countsOf, pack, unpack } from '@/app/public/fill'
import { siteOf } from '@/app/public/site'
import { tell } from '@/app/public/story'
import { wayTo } from '@/app/public/way'
import type { RoomState } from '@/core/types'

vi.mock('server-only', () => ({}))

const DAY = 86_400_000

describe('the state of the rooms on their way to the browser', () => {
  const states: RoomState[] = ['occupied', 'available', 'service', 'closed', 'occupied']
  const rooms = states.map((_, i) => ({ id: `r${i}` }))
  it('comes out as it went in', () => {
    expect(Object.values(unpack(rooms, pack(states)))).toEqual(states)
    expect(countsOf(pack(states))).toEqual({ occupied: 2, available: 1, service: 1, closed: 1 })
  })
  it('leaves no room without a state', () => {
    expect(unpack(rooms, 'o')).toEqual({ r0: 'occupied', r1: 'available', r2: 'available', r3: 'available', r4: 'available' })
  })
})

describe('where somebody goes after signing in', () => {
  it.each(['/today', '/calendar?day=2027-01-03', '/bookings?b=4795'])('goes to %s', to => expect(wayTo(to)).toBe(to))
  it.each([undefined, null, '', 'today', ['/today', '/calendar'], '//evil.example/today', '/\\evil.example/today', '/\t/evil.example/today', 'https://evil.example/today', 'javascript:alert(1)', '/api/sign-out', '/sign-in', '/demo/today', '/today/../../new', '/nothing', '/%'])('does not follow %j', to =>
    expect(wayTo(to)).toBe('/today'))
})

describe('the address of this website', () => {
  const at = (h: Record<string, string>) => siteOf(new Headers(h)).href
  it('is the one the visitor wrote', () => {
    expect(at({ host: 'localhost:3000' })).toBe('http://localhost:3000/')
    expect(at({ host: '10.0.0.1:80', 'x-forwarded-host': 'guest.example', 'x-forwarded-proto': 'https' })).toBe('https://guest.example/')
  })
  it('never makes the page fail', () => {
    expect(at({})).toBe('http://localhost/')
    expect(at({ host: 'a b' })).toBe('http://localhost/')
  })
})

describe('what the first page shows', () => {
  // Every weekday, and the days on which a month and a year begin. The sentences are fixed, and the demo hotel is another one every day.
  const from = Date.UTC(2026, 11, 26, 16)
  it.each(Array.from({ length: 9 }, (_, i) => i).concat(62, 120, 200, 301))('is whole %i days later', { timeout: 30_000 }, n => {
    const s = tell(from + n * DAY)
    const known = (id: string | null) => id === null || s.rooms.some(r => r.id === id)
    const full = (fill: string) => fill.length === s.rooms.length

    expect(s.lit?.title).toBeTruthy()
    expect(known(s.lit!.room)).toBe(true)
    expect(full(s.fill)).toBe(true)

    const [broken, goes, how] = s.sayings
    expect(s.sayings).toHaveLength(3)
    expect(broken!.plan!.move).not.toBeNull()
    expect(broken!.plan!.lines).toHaveLength(2)
    expect(goes!.plan!.lines).toHaveLength(2)
    expect(how!.plan).toBeNull()
    expect(how!.say).toMatch(/\d/)
    expect(full(how!.shows!)).toBe(true)
    for (const x of s.sayings) {
      expect(x.only.every(known)).toBe(true)
      if (!x.plan) continue
      expect(x.plan.after).not.toBe(s.fill)
      expect(full(x.plan.after)).toBe(true)
      for (const line of x.plan.lines) expect(line.past).not.toBe(line.now)
    }

    expect(s.cards.length).toBeGreaterThan(0)
    for (const c of s.cards) {
      expect(c.title && c.why && c.plan.button).toBeTruthy()
      expect(known(c.room)).toBe(true)
      expect(full(c.plan.after)).toBe(true)
    }

    expect(s.nights).toHaveLength(14)
    expect(new Set(s.nights.map(x => x.name)).size).toBe(14)
    expect(s.nights[0]!.name).toBe('Tonight')
    for (const x of s.nights) expect(full(x.fill) && x.sold <= s.rooms.length).toBe(true)
  })
})
