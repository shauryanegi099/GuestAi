// What waits on Today: in which order, what "Not now" does, and that a browser remembers it for this hotel and this day only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { arrange, atTheDesk, firstSteps, keepLater, readLater, type Card, type Later } from '@/hotel/cards'
import { AMIRA, book, doOne, LENA, MARCO, must, NOW, tiny } from '../core/kit'

const card = (id: string, when: Card['when'] = 'today') => ({ id, when }) as Card
const ids = (cards: readonly Card[]) => cards.map(c => c.id).join(' ')

describe('the cards of Today', () => {
  it('puts away what somebody does not want now, and brings it back once it is urgent', () => {
    const all = [card('a', 'now'), card('b'), card('c', 'soon')]
    expect(ids(arrange(all, {}))).toBe('a b c')
    expect(ids(arrange(all, { b: 'today' }))).toBe('a c b')
    expect(ids(arrange(all, { a: 'now' }))).toBe('b c a')
    expect(ids(arrange(all, { a: 'today' }))).toBe('a b c')
    expect(ids(arrange(all, { a: 'now', b: 'today', c: 'soon' }))).toBe('a b c')
  })
  it('never shows more than eight at once, and not one that was put away before one that was not', () => {
    const all = Array.from({ length: 12 }, (_, i) => card(`c${i}`))
    expect(arrange(all, {})).toHaveLength(8)
    expect(ids(arrange(all, { c0: 'today' }))).toBe('c1 c2 c3 c4 c5 c6 c7 c8')
  })
  it('tells the desk as soon as the room of a waiting guest is ready, and one press is enough', () => {
    const { today } = Look.at(tiny(), NOW)
    const { h: booked, id } = book(tiny(), 'Ann Lee', 'a', today, today + 2, { room: 'r1' })
    const h = must(doOne(booked, 'waits', { booking: id, on: true })).state
    expect(atTheDesk(Look.at(must(doOne(h, 'clean', { room: 'r1', to: 'dirty' })).state, NOW))).toEqual([])
    const [c, ...more] = atTheDesk(Look.at(h, NOW))
    expect(more).toEqual([])
    expect(c).toMatchObject({ title: 'Ann Lee is waiting, and 1 is ready', why: 'Here since 11:20 am.', button: 'ID seen, check in to 1', own: true })
    const o = run(h, c!.steps!, { now: NOW, by: LENA, seed: 'x', via: 'hand' })
    expect(o.ok).toBe(true)
    const known = must(doOne(h, 'seeId', { booking: id, seen: true })).state
    expect(atTheDesk(Look.at(known, NOW))[0]!.button).toBe('Check in to 1')
  })

  it('shows a new hotel what it is still missing, and each step goes for good when it is done', () => {
    const ids = (h: ReturnType<typeof tiny>, by = LENA) => firstSteps(Look.at(h, NOW), by).map(c => c.id)
    let h = tiny()
    for (const { id } of h.all('staff')) if (id !== LENA.id) h = must(doOne(h, 'setStaff', { staff: id, active: false })).state
    expect(ids(h)).toEqual(['first:booking', 'first:people', 'first:facts'])
    // Only managers add people and say what guests are told.
    expect(ids(h, MARCO)).toEqual(['first:booking'])
    const [first] = firstSteps(Look.at(h, NOW), LENA)
    const lit = h.get('rooms', first!.show.rooms![0]!)!
    expect(first!.why).toContain(`room ${lit.number}`)
    h = must(doOne(h, 'addStaff', { name: 'Ana Lopez', role: 'cleaner' })).state
    expect(ids(h)).toEqual(['first:booking', 'first:facts'])
    h = must(doOne(h, 'setHotel', { facts: { breakfast: 'From 7 to 10.' } })).state
    expect(ids(h)).toEqual(['first:booking'])
    const { today } = Look.at(h, NOW)
    expect(ids(book(h, 'Priya Nair', 'a', today, today + 2).h)).toEqual([])
    expect(ids(tiny(), AMIRA)).toEqual(['first:booking'])
  })

  describe('in the browser', () => {
    let kept: Map<string, string>
    beforeEach(() => {
      kept = new Map()
      const store = {
        getItem: (k: string) => kept.get(k) ?? null,
        setItem: (k: string, v: string) => void kept.set(k, v),
        removeItem: (k: string) => void kept.delete(k),
      }
      // The keys of a real one can be listed like those of an object.
      vi.stubGlobal('localStorage', new Proxy(store, { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }))
    })
    afterEach(() => void vi.unstubAllGlobals())
    const later: Later = { a: 'now' }
    it('remembers it for this hotel and this day', () => {
      keepLater('h1', 100, later)
      expect(readLater('h1', 100)).toEqual(later)
      expect(readLater('h1', 101)).toEqual({})
      expect(readLater('h2', 100)).toEqual({})
    })
    it('forgets the day before, and nothing of anybody else', () => {
      keepLater('h1', 100, later)
      keepLater('h2', 100, later)
      kept.set('something', 'else')
      keepLater('h1', 101, {})
      expect([...kept.keys()].sort()).toEqual(['guest-ai:later:h1:101', 'guest-ai:later:h2:100', 'something'])
    })
    it('survives what it cannot read, and a browser that keeps nothing', () => {
      for (const bad of ['{', '5', 'null', '"x"']) {
        kept.set('guest-ai:later:h1:100', bad)
        expect(readLater('h1', 100)).toEqual({})
      }
      vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') } })
      expect(readLater('h1', 100)).toEqual({})
      expect(() => keepLater('h1', 100, later)).not.toThrow()
    })
  })
})
