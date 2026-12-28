import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { clockIn, dayOf, epochAt, fromIso, fullDay, iso, isTimezone, isWeekend, longDay, partsOf, sayTime, shortDay } from '@/core/days'
import { momentAt } from '@/core/look'
import { demo } from './kit'

const ZONES = ['America/New_York', 'Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Lord_Howe', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/London', 'America/St_Johns', 'UTC', 'Africa/Casablanca']

describe('days', () => {
  it('counts like the calendar', () => {
    expect(dayOf(1970, 1, 1)).toBe(0)
    expect(dayOf(2026, 12, 24)).toBe(20811)
    expect(iso(20811)).toBe('2026-12-24')
    expect(fullDay(20811)).toBe('Thursday 24 December 2026')
    expect(longDay(20811)).toBe('Thursday 24 December')
    expect(shortDay(20811, 20811)).toBe('Thu 24 Dec')
    expect(shortDay(20811 + 400, 20811)).toBe('Fri 28 Jan 2028')
    expect([20810, 20811, 20812, 20813, 20814].map(isWeekend)).toEqual([false, false, true, true, false])
  })
  it('refuses days that do not exist', () => {
    for (const [y, m, d] of [[2026, 2, 29], [2026, 2, 31], [2026, 4, 31], [2026, 13, 1], [2026, 0, 1], [2026, 1, 0], [2100, 2, 29]] as const) expect(dayOf(y, m, d)).toBeNull()
    expect(dayOf(2028, 2, 29)).not.toBeNull()
    for (const t of ['', '2026-2-3', '2026-02-30', '26-02-03', '2026/02/03', '2026-02-03T00:00']) expect(fromIso(t)).toBeNull()
  })
  it('goes there and back for every day', async () => {
    await fc.assert(fc.property(fc.integer({ min: -10_000, max: 200_000 }), day => {
      const p = partsOf(day)
      expect(dayOf(p.year, p.month, p.date)).toBe(day)
      expect(fromIso(iso(day))).toBe(day)
      expect(partsOf(day + 1).weekday).toBe((p.weekday + 1) % 7)
    }))
  })
  it('says times', () => {
    expect([0, 60, 719, 720, 780, 1439, 1440, 1500].map(sayTime)).toEqual(['12:00 am', '1:00 am', '11:59 am', '12:00 pm', '1:00 pm', '11:59 pm', '12:00 am', '1:00 am'])
  })
  it('knows the clock in every zone, also on days when it changes', async () => {
    await fc.assert(fc.property(fc.constantFrom(...ZONES), fc.integer({ min: 20_400, max: 22_000 }), fc.integer({ min: 0, max: 1439 }), (zone, day, minutes) => {
      const seen = clockIn(zone, epochAt(zone, day, minutes))
      const off = (seen.day - day) * 1440 + seen.minutes - minutes
      // Only the hour that the clocks jump over cannot be shown.
      expect(Math.abs(off)).toBeLessThanOrEqual(60)
      if (minutes >= 240) expect(off).toBe(0)
    }), { numRuns: 800 })
  })
  it.each<[zone: string, date: [number, number, number], typed: number, shown: number]>([
    // Midnight itself is missing.
    ['Africa/Cairo', [2026, 4, 24], 0, 60], ['Africa/Cairo', [2026, 4, 24], 30, 60], ['Asia/Beirut', [2027, 3, 28], 0, 60], ['America/Havana', [2027, 3, 14], 0, 60],
    ['Europe/London', [2027, 3, 28], 75, 120], ['America/New_York', [2027, 3, 14], 150, 180], ['America/Santiago', [2027, 9, 5], 0, 60],
    // Here the clocks move by half an hour only.
    ['Australia/Lord_Howe', [2027, 10, 3], 125, 150],
  ])('a time that no clock shows becomes the first one after it: %s', (zone, date, typed, shown) => {
    const day = dayOf(...date)!
    const at = epochAt(zone, day, typed)
    expect(clockIn(zone, at)).toEqual({ day, minutes: shown })
    // One minute earlier the clocks had not jumped yet.
    expect(clockIn(zone, at - 60_000).minutes).not.toBe(shown - 1)
  })
  it('a time that is shown twice is the first one', () => {
    const at = epochAt('Europe/London', dayOf(2027, 10, 31)!, 90)
    expect(clockIn('Europe/London', at)).toEqual(clockIn('Europe/London', at + 3_600_000))
    expect(clockIn('Europe/London', at - 3_600_000).minutes).toBe(30)
  })
  it('a night has one length for the bill, whatever the clocks do', () => {
    const hotel = { ...demo().hotel, clockShift: 0, timezone: 'Europe/London' }
    for (const [y, m, d] of [[2027, 3, 28], [2027, 10, 31]] as const) {
      const day = dayOf(y, m, d)!
      const [before, after] = [epochAt(hotel.timezone, day, 239), epochAt(hotel.timezone, day, 240)]
      expect([momentAt(hotel, before).today, momentAt(hotel, after).today]).toEqual([day - 1, day])
    }
  })
  it('after midnight it is still the same hotel day', () => {
    const hotel = { ...demo().hotel, clockShift: 0 }
    const at = (d: number, m: number) => momentAt(hotel, epochAt(hotel.timezone, d, m))
    expect(at(20812, 60)).toMatchObject({ today: 20811, time: 1500 })
    expect(at(20812, 239)).toMatchObject({ today: 20811, time: 1679 })
    expect(at(20812, 240)).toMatchObject({ today: 20812, time: 240 })
    expect(at(20811, 1439)).toMatchObject({ today: 20811, time: 1439 })
  })
  it('knows time zones', () => {
    expect(isTimezone('Asia/Kolkata')).toBe(true)
    for (const t of ['', 'Mars/Base', 'New York']) expect(isTimezone(t)).toBe(false)
  })
})
