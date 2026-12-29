// The one 3D hotel behind all pages: who decides what it shows, and that nobody tells it twice what it knows. The engine itself is a stand-in here.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Shot, StageEvents } from '@/stage/types'
import { Light } from '@/hotel/theatre/light'
import { changedRooms, modelOf, Theatre, type Scene } from '@/hotel/theatre/theatre'
import { Look } from '@/core/look'
import { demo, NOW } from '../core/kit'

type Said = [what: string, ...with_: unknown[]]
const engine = vi.hoisted(() => ({ said: [] as Said[], on: {} as Record<string, (x: unknown) => void>, land: [] as (() => void)[], carried: [] as (() => void)[] }))
vi.mock('@/stage/stage', () => ({
  Stage: class {
    constructor(o: { still: boolean }) {
      engine.said.push(['new', o.still])
    }
    on(what: string, f: (x: unknown) => void) {
      engine.on[what] = f
      return () => delete engine.on[what]
    }
    begin(shot: Shot) {
      engine.said.push(['begin', shot.kind])
      return new Promise<void>(done => engine.land.push(done))
    }
    setShot(shot: Shot) {
      engine.said.push(['setShot', shot.kind])
      return Promise.resolve()
    }
    carry(from: string, to: string) {
      engine.said.push(['carry', from, to])
      return new Promise<void>(done => engine.carried.push(done))
    }
    load(...a: unknown[]) {
      engine.said.push(['load', ...a])
    }
    setRooms(...a: unknown[]) {
      engine.said.push(['setRooms', ...a])
    }
    select(id: string | null) {
      engine.said.push(['select', id])
    }
    highlight(ids: string[] | null) {
      engine.said.push(['highlight', ids])
    }
    propose(m: unknown) {
      engine.said.push(['propose', m])
    }
    hover(id: string | null) {
      engine.said.push(['hover', id])
    }
    where() {
      return { x: 700, y: 300, half: 20, visible: true }
    }
    bind = () => () => {}
    resize() {}
    setRect() {}
    setHour() {}
    show() {}
    destroy() {
      engine.said.push(['destroy'])
    }
  },
}))

const box = (x: number, y: number, width: number, height: number) => ({ getBoundingClientRect: () => ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height }) }) as unknown as HTMLElement
const canvas = box(0, 0, 1440, 900) as HTMLCanvasElement
const LARGE = box(340, 24, 1100, 560)
const STRIP = box(800, 0, 640, 186)
const look = Look.at(demo(), NOW)
const building: Scene = { shot: { kind: 'building' } }
const count = (what: string) => engine.said.filter(s => s[0] === what).length
const last = (what: string) => engine.said.findLast(s => s[0] === what)?.slice(1)

let theatre: Theatre
let end = () => {}
async function open(where: HTMLElement, { still = false, opens = true, scene = building } = {}) {
  theatre = new Theatre()
  theatre.set(modelOf(look))
  const home = theatre.put(where, scene, { hover: true, pick: true })
  end = theatre.start(canvas, still, opens)
  await vi.waitFor(() => expect(count('load')).toBe(1))
  engine.on.ready?.(undefined)
  return home
}
beforeEach(() => {
  Object.assign(engine, { said: [], on: {}, land: [], carried: [] })
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})
afterEach(() => {
  end()
  vi.unstubAllGlobals()
})

test('the hotel opens once, where it is the page, and only then the light falls', async () => {
  const home = await open(LARGE)
  expect([count('begin'), count('setShot'), theatre.state.getState().opening]).toEqual([1, 0, true])
  // The light waits until the hotel is where it belongs.
  const light = new Light(theatre) as unknown as { lit: unknown[]; canvas: unknown; goal(): unknown }
  light.canvas = canvas
  light.lit = [{ el: Object.assign(box(20, 520, 1400, 180), { querySelector: () => null }), room: look.rooms[0]!.id }]
  expect(light.goal()).toBeNull()
  engine.land[0]!()
  await vi.waitFor(() => expect(theatre.state.getState().opening).toBe(false))
  expect(light.goal()).not.toBeNull()
  home.show({ shot: { kind: 'floor', floor: 1 } })
  home.show(building)
  expect([count('begin'), count('setShot')]).toEqual([1, 2])
})

test('a small strip, a page that was seen before and a computer without movement have no opening', async () => {
  await open(STRIP)
  expect([count('begin'), count('setShot')]).toEqual([0, 1])
  end()
  await open(LARGE, { opens: false }).catch(() => {})
  end()
  engine.said = []
  await open(LARGE, { still: true })
  expect(count('begin')).toBe(0)
})

test('nobody tells it twice what it knows', async () => {
  await open(LARGE)
  const before = ['load', 'select', 'highlight', 'propose', 'setShot'].map(count)
  // The same hotel, read again from the server: every object is another one.
  const again = Look.at(demo(), NOW)
  theatre.set({ ...modelOf(again), building: structuredClone(again.hotel.building) })
  theatre.set(modelOf(look))
  expect(['load', 'select', 'highlight', 'propose', 'setShot'].map(count)).toEqual(before)
})

test('what is talked about in several places: the last one counts, and nothing is forgotten when one of them ends', async () => {
  const [a, b, c] = look.rooms.map(r => r.id)
  await open(LARGE, { scene: { ...building, only: [c!] } })
  expect(last('highlight')).toEqual([[c]])
  const first = theatre.mark({ only: [a!] })
  const second = theatre.mark({ only: [b!], move: { from: a!, to: b! } })
  expect([last('highlight'), last('propose')]).toEqual([[[b]], [{ from: a, to: b }]])
  first()
  expect(last('highlight')).toEqual([[b]])
  second()
  second()
  expect([last('highlight'), last('propose'), theatre.state.getState().marked]).toEqual([[[c]], [null], null])
})

test('a room that was just changed lights up for a moment, but not half the house and not while something else is shown', async () => {
  const ids = look.rooms.map(r => r.id)
  const { states } = modelOf(look)
  const other = states[ids[0]!] === 'closed' ? 'available' : 'closed'
  expect(changedRooms(states, { ...states, [ids[0]!]: other, brandNew: 'available' })).toEqual([ids[0]])
  const home = await open(LARGE)
  vi.useFakeTimers()
  try {
    theatre.shine([ids[0]!])
    expect(last('highlight')).toEqual([[ids[0]]])
    // The next change takes over, and the end of the first one does not end it.
    vi.advanceTimersByTime(1000)
    theatre.shine([ids[1]!])
    vi.advanceTimersByTime(1000)
    expect(last('highlight')).toEqual([[ids[1]]])
    vi.advanceTimersByTime(1000)
    expect(last('highlight')).toEqual([null])
    const before = count('highlight')
    theatre.shine([])
    theatre.shine(ids.slice(0, 7))
    home.show({ shot: { kind: 'room', id: ids[2]! } })
    const shown = count('highlight')
    theatre.shine([ids[0]!])
    expect(count('highlight')).toBe(shown)
    home.show(building)
    const off = theatre.mark({ only: [ids[3]!] })
    theatre.shine([ids[0]!])
    expect(last('highlight')).toEqual([[ids[3]]])
    off()
    expect(count('highlight')).toBeGreaterThan(before)
  } finally {
    vi.useRealTimers()
  }
})

test('a press names the room and the floor just as the 3D hotel says them', async () => {
  await open(LARGE)
  const seen: unknown[] = []
  const off = theatre.onPick(p => seen.push(p))
  const pick = (p: StageEvents['pick']) => engine.on.pick!(p)
  pick({ room: 'r5', floor: 1 })
  pick({ room: null, floor: null })
  pick({ room: 'r9', floor: 2 })
  off()
  pick({ room: 'r1', floor: 1 })
  expect(seen).toEqual([{ room: 'r5', floor: 1 }, { room: null, floor: null }, { room: 'r9', floor: 2 }])
})

test('a guest on the way: both rooms wait for the light, and then they show what is true', async () => {
  await open(LARGE)
  const [a, b] = look.rooms.map(r => r.id) as [string, string]
  theatre.set(modelOf(look), { from: a, to: b })
  const during = last('setRooms')![0] as Record<string, string>
  expect([count('carry'), a in during, b in during]).toEqual([1, false, false])
  engine.carried[0]!()
  await vi.waitFor(() => expect(a in (last('setRooms')![0] as object)).toBe(true))
  expect((last('setRooms')![0] as Record<string, string>)[b]).toBe(look.stateOf(look.room(b)!))
})

test('without a graphics card the page goes on, and it says so', async () => {
  const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await open(LARGE)
  engine.on.lost!(true)
  expect([theatre.state.getState().ready, theatre.where(look.rooms[0]!.id)]).toEqual([false, null])
  engine.on.lost!(false)
  expect(theatre.where(look.rooms[0]!.id)).toEqual({ x: 700, y: 300, half: 20 })
  quiet.mockRestore()
})
