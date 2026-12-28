// What somebody has begun to type is still there after the page has loaded again, and never for somebody else.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Kept } from '@/hotel/kept'

let box: Map<string, string>
beforeEach(() => {
  box = new Map()
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) })
})
afterEach(() => vi.unstubAllGlobals())

describe('what was begun', () => {
  it('comes back for the same person, once the page is awake', () => {
    const first = new Kept('h1 lena')
    first.set('note b1', 'Allergic to')
    first.set('new booking', { said: 'king for ann', hand: {}, thread: null })
    first.set('today tab', 'leaving')
    const next = new Kept('h1 lena')
    const heard = vi.fn()
    next.subscribe(heard)
    expect([next.size, next.loads]).toEqual([0, 0])
    next.load()
    expect(next.get('note b1')).toBe('Allergic to')
    expect(next.get('new booking')).toEqual({ said: 'king for ann', hand: {}, thread: null })
    // Which list was open is no draft.
    expect(next.has('today tab')).toBe(false)
    expect([next.loads, heard.mock.calls.length]).toEqual([1, 1])
  })
  it('does not write over what was typed before it came back', () => {
    new Kept('h1 lena').set('note b1', 'old')
    const next = new Kept('h1 lena')
    next.set('report r1', 'The lamp')
    expect(next.get('report r1')).toBe('The lamp')
    next.load()
    expect([...next.keys()]).toEqual(['report r1'])
  })
  it('is not for anybody else', () => {
    new Kept('h1 lena').set('write t1', 'Dear Elena')
    const other = new Kept('h1 marco')
    other.load()
    expect([other.size, other.loads, box.size]).toEqual([0, 0, 0])
  })
  it('goes when it is sent, emptied, or when somebody signs out', () => {
    const k = new Kept('h1 lena')
    k.set('note b1', 'x')
    k.set('note b1', '')
    expect(box.size).toBe(0)
    k.set('close r1', { reason: 'Water' })
    expect(k.delete('close r1')).toBe(true)
    expect(box.size).toBe(0)
    k.set('write b2', { text: 'Hello' })
    k.set('today tab', 'staying')
    k.forget()
    expect([box.size, [...k.keys()]]).toEqual([0, ['today tab']])
  })
  it('lives without a place to keep it, and with a broken one', () => {
    box.set('guest-ai begun', '{"shape":1,"of":"h1 lena","items":7}')
    const k = new Kept('h1 lena')
    k.load()
    box.set('guest-ai begun', 'not json')
    k.load()
    expect(k.size).toBe(0)
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') } })
    k.set('note b1', 'still here')
    k.load()
    k.forget()
    expect(k.size).toBe(0)
  })
})
