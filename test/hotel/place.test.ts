// Addresses, Back and Close.
import { describe, expect, it, vi } from 'vitest'
import { pagesFor, Places } from '@/hotel/place'
import { all, now, smallBrowser, startAt } from './address'

smallBrowser()
const start = (path = '/demo/today') => {
  startAt(path)
  const p = new Places(path, true)
  p.listen()
  return p
}

describe('where somebody is', () => {
  it('stands in the address, with a booking as a number and never a name', () => {
    const p = start('/demo/bookings?b=4795&find=lee')
    expect(p.get()).toEqual({ page: 'bookings', params: { b: '4795', find: 'lee' } })
    expect(p.hrefOpen({ b: 12 })).toBe('/demo/bookings?find=lee&b=12')
    expect(p.hrefOpen({ room: '109' })).toBe('/demo/bookings?find=lee&room=109')
    expect(p.href('calendar', { day: 20_000, x: null, y: undefined, z: '', new: true })).toBe('/demo/calendar?day=20000&new=1')
    expect(new Places('/today', false).href('rooms', { room: 'A 1&2' })).toBe('/rooms?room=A+1%262')
  })
  it('knows no page under any other name', () => {
    for (const path of ['/demo/nowhere', '/demo/', '/demo/Today', '/demo/today/x', '/demo/__proto__']) expect(new Places(path, true).get().page, path).toBeNull()
    expect(pagesFor('cleaner')).toEqual(['housekeeping', 'rooms'])
  })
  it('one press on Back closes what is open, however many were opened one after the other', () => {
    const p = start()
    p.open({ b: 1 })
    p.open({ b: 2 })
    p.open({ room: '109' })
    expect(all()).toEqual(['/demo/today', '/demo/today?room=109'])
    history.back()
    vi.runAllTimers()
    expect(p.get()).toEqual({ page: 'today', params: {} })
  })
  it('Close goes back, so that Back does not open it again', () => {
    const p = start()
    p.go('bookings')
    p.open({ b: 1 })
    p.close()
    expect(p.get()).toEqual({ page: 'bookings', params: {} })
    vi.runAllTimers()
    expect(now()).toBe('/demo/bookings')
    history.back()
    vi.runAllTimers()
    expect(p.get().page).toBe('today')
  })
  it('whoever opens the next one before the browser has gone back does not lose it', () => {
    const p = start()
    p.open({ b: 1 })
    p.close()
    p.open({ b: 2 })
    p.set({ line: 'bill' })
    expect(p.get().params).toEqual({ b: '2', line: 'bill' })
    vi.runAllTimers()
    expect(p.get().params).toEqual({ b: '2', line: 'bill' })
    expect(all()).toEqual(['/demo/today', '/demo/today?b=2&line=bill'])
    p.close()
    p.close()
    vi.runAllTimers()
    expect(now()).toBe('/demo/today')
  })
  it('closes a booking that somebody came to by a link, without leaving the website', () => {
    const p = start('/demo/today?b=4795')
    p.close()
    vi.runAllTimers()
    expect(all()).toEqual(['/demo/today'])
    expect(p.get().params).toEqual({})
  })
  it('does not go to a step that is not the page below', () => {
    const p = start('/demo/today?b=1')
    p.go('calendar', { day: 5 })
    p.open({ b: 7 })
    p.set({ day: 6 })
    p.close()
    vi.runAllTimers()
    expect(now()).toBe('/demo/calendar?day=6')
    history.back()
    vi.runAllTimers()
    expect(p.get().params.day).not.toBe('7')
  })
  it('keeps a tab or a week without a step of its own, and leaves nothing open on another page', () => {
    const p = start()
    p.set({ tab: 'leaving' })
    p.set({ tab: null })
    expect(all()).toEqual(['/demo/today'])
    p.open({ b: 1, line: 'bill' })
    p.go('prices')
    expect(p.get()).toEqual({ page: 'prices', params: {} })
    history.back()
    vi.runAllTimers()
    expect(p.get()).toEqual({ page: 'today', params: { b: '1', line: 'bill' } })
  })
  it('tells everybody once, and nobody when nothing has changed', () => {
    const p = start()
    let n = 0
    const off = p.subscribe(() => n++)
    p.go('today')
    p.close()
    expect(n).toBe(0)
    p.open({ b: 1 })
    expect(n).toBe(1)
    p.close()
    vi.runAllTimers()
    expect(n).toBe(2)
    off()
    p.open({ b: 1 })
    expect(n).toBe(2)
  })
  it('remembers how far a page was scrolled, also while something is open on it', () => {
    const p = start()
    window.scrollY = 300 as never
    p.open({ b: 1 })
    window.scrollY = 0 as never
    p.go('calendar')
    expect(p.scrolled('today')).toBe(300)
    expect(p.scrolled('rooms')).toBe(0)
  })
  it('holds after any clicks, however fast', () => {
    for (let seed = 1; seed <= 300; seed++) {
      let x = seed * 7919
      const dice = (n: number) => (x = (x * 1_103_515_245 + 12_345) % 2_147_483_648) % n
      const p = start()
      for (let i = 0; i < 25; i++) {
        const what = dice(6)
        if (what === 0) p.open({ b: dice(4) + 1 })
        else if (what === 1) p.close()
        else if (what === 2) p.go(p.get().page === 'today' ? 'rooms' : 'today')
        else if (what === 3) p.set({ tab: dice(2) ? 'x' : null })
        else if (what === 4) vi.advanceTimersByTime(dice(30))
        else p.open({ room: '109', line: dice(2) ? 'closing' : null })
      }
      vi.runAllTimers()
      expect(now(), `play ${seed}`).toBe(p.href(p.get().page, p.get().params))
    }
  })
})
