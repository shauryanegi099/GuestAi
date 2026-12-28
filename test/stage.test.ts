// The 3D hotel without a browser: framing, the board, springs, speed control and picking. What is really drawn is checked by lab/check.mjs.
import { describe, expect, it } from 'vitest'
import { HOTELS, hotelFrom, roomsOf } from '../lab/hotels'
import { landing, spaceBeside } from '@/stage/arc'
import { Lens, mixPose } from '@/stage/camera'
import { hitBox, hitRoof } from '@/stage/pick'
import { boardOf, levelY, planOf, SLAB, slotOf, type Slot } from '@/stage/plan'
import { Pace } from '@/stage/quality'
import { besides, liftOf, poseFor, type Known } from '@/stage/shots'
import { mix, Spring, Springs, turnTo } from '@/stage/spring'
import type { Pose, Rect, Shot } from '@/stage/types'

const NAMES = [...Object.keys(HOTELS), 'straight-1-1-pitched-reception', 'straight-1-4-pitched-reception', 'corner-2-14-flat-reception.restaurant', 'u-6-30-flat-reception.restaurant', 'courtyard-7-40-flat-reception', 'tower-9-6-pitched-reception.restaurant.pool', 'straight-8-60-flat-']
const SIZES: [number, number][] = [[1440, 900], [1024, 768], [390, 844], [180, 130], [900, 240], [300, 900]]

function known(name: string, [width, height]: [number, number]): { known: Known; rect: Rect; numbers: string[] } {
  const building = hotelFrom(name)
  const plan = planOf(building)
  const list = roomsOf(building).flatMap(r => {
    const slot = slotOf(plan, r)
    return slot ? [{ id: r.id, number: r.number, slot }] : []
  })
  list.sort((a, b) => a.slot.level - b.slot.level || a.number.localeCompare(b.number, 'en', { numeric: true }))
  return { known: { plan, rooms: list, board: boardOf(list.map(r => r.slot.level), width / height, 0, height, Math.max(...list.map(r => r.number.length))) }, rect: { x: 0, y: 0, width, height }, numbers: list.map(r => r.number) }
}
const lensFor = (p: Pose, { width, height }: Rect) => {
  const lens = new Lens()
  lens.set(p, width, height, 0, 0, 0.1, p.distance * 4)
  return lens
}
const corners = (s: Slot, y: number, high: number): [number, number, number][] => {
  const [c, n] = [Math.abs(Math.cos(s.turn)), Math.abs(Math.sin(s.turn))]
  const [hx, hz] = [(s.wide * c + s.deep * n) / 2, (s.wide * n + s.deep * c) / 2]
  return [0, 1, 2, 3, 4, 5, 6, 7].map(k => [s.x + (k & 1 ? hx : -hx), y + (k & 2 ? high : 0), s.z + (k & 4 ? hz : -hz)])
}

describe('every shot shows all of its subject', () => {
  it.each(NAMES)('%s', name => {
    for (const size of SIZES) {
      const { known: k, rect } = known(name, size)
      const { plan, rooms, board } = k
      const inside = (shot: Shot, p: Pose, points: Iterable<readonly [number, number, number]>) => {
        const lens = lensFor(p, rect)
        for (const v of [...p.target, p.azimuth, p.elevation, p.distance, p.fov]) expect(Number.isFinite(v)).toBe(true)
        for (const [x, y, z] of points) {
          const [px, py, far] = lens.project(x, y, z)
          const where = `${JSON.stringify(shot)} ${size.join('x')} ${px.toFixed(1)} ${py.toFixed(1)}`
          expect(far, where).toBeGreaterThan(0)
          expect(Math.min(px, rect.width - px, py, rect.height - py), where).toBeGreaterThan(0)
        }
      }
      const boxes = (lift: number) => plan.boxes.flatMap(b => [0, 1, 2, 3, 4, 5, 6, 7].map(c => [b.box[c & 1 ? 3 : 0]!, b.box[c & 2 ? 4 : 1]! + liftOf(plan, b.level, lift), b.box[c & 4 ? 5 : 2]!] as const))
      for (const kind of ['arrival', 'building', 'mini', 'floors'] as const) inside({ kind }, poseFor({ kind }, k, rect), boxes(kind === 'floors' ? 1 : 0))
      for (const floor of new Set([1, Math.ceil(plan.floors / 2), plan.floors])) {
        const shot: Shot = { kind: 'floor', floor }
        inside(shot, poseFor(shot, k, rect), rooms.filter(r => r.slot.level === floor).flatMap(r => corners(r.slot, levelY(plan, floor) + SLAB, r.slot.high)))
      }
      for (const r of [rooms[0]!, rooms[rooms.length >> 1]!, rooms.at(-1)!]) {
        const shot: Shot = { kind: 'room', id: r.id }
        const p = poseFor(shot, k, rect)
        inside(shot, p, corners(r.slot, levelY(plan, r.slot.level) + SLAB, r.slot.high * 0.85))
        expect(p.floor).toBe(r.slot.level)
      }
      inside({ kind: 'board' }, poseFor({ kind: 'board' }, k, rect), board.spots.flatMap(s => corners({ level: 1, x: s.x, y: 0, z: s.z, wide: board.wide, high: board.high, deep: board.deep, turn: 0 }, 0, board.high)))
    }
  })
  it('a shot of something that is not there falls back to the building', () => {
    const { known: k, rect } = known('presque', [1440, 900])
    expect(poseFor({ kind: 'room', id: 'nobody' }, k, rect)).toEqual(poseFor({ kind: 'building' }, k, rect))
    expect(poseFor({ kind: 'floor', floor: 99 }, k, rect).floor).toBe(2)
  })
})

describe('the board', () => {
  it.each(NAMES)('%s: in number order, nothing on top of something else', name => {
    for (const size of SIZES) {
      const { known: k, numbers } = known(name, size)
      const { board, rooms } = k
      expect(board.spots).toHaveLength(rooms.length)
      const [x0, z0, x1, z1] = board.area
      board.spots.forEach((s, i) => {
        // Every room lies on the tray of its own floor.
        const tray = board.trays.get(rooms[i]!.slot.level)!
        expect(s.x - board.wide / 2).toBeGreaterThan(tray[0])
        expect(s.x + board.wide / 2).toBeLessThan(tray[2])
        expect(s.z - board.deep / 2).toBeGreaterThan(tray[1])
        expect(s.z + board.deep / 2).toBeLessThan(tray[3])
        // Read like text: to the right, then the next row.
        const before = board.spots[i - 1]
        if (before && rooms[i - 1]!.slot.level === rooms[i]!.slot.level) {
          expect(numbers[i - 1]!.localeCompare(numbers[i]!, 'en', { numeric: true })).toBeLessThan(0)
          expect(s.z > before.z + board.deep || (Math.abs(s.z - before.z) < 1e-6 && s.x > before.x + board.wide)).toBe(true)
        }
      })
      const trays = [...board.trays.values()]
      trays.forEach((a, i) => {
        expect(a[0] >= x0 - 1e-6 && a[1] >= z0 - 1e-6 && a[2] <= x1 + 1e-6 && a[3] <= z1 + 1e-6).toBe(true)
        for (const b of trays.slice(i + 1)) expect(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]).toBe(true)
      })
    }
  })
  // The digits themselves are measured in the browser, by lab/check.mjs shots.
  it.each([[390, 844], [900, 700], [1440, 900]] as [number, number][])('is large enough to read 300 rooms on %i x %i', (...size) => {
    const { known: k, rect } = known('big', size)
    const lens = lensFor(poseFor({ kind: 'board' }, k, rect), rect)
    for (const s of k.board.spots) {
      const at = (x: number, z: number) => lens.project(s.x + (x * k.board.wide) / 2, k.board.high, s.z + (z * k.board.deep) / 2)
      expect(at(1, 0)[0] - at(-1, 0)[0]).toBeGreaterThan(22)
      expect(at(0, 1)[1] - at(0, -1)[1]).toBeGreaterThan(13.5)
    }
  })
  it.each(['six', 'presque', 'corner'])('%s: where numbers are large anyway, they do not change how the rooms are laid out', name => {
    for (const [width, height] of SIZES.slice(0, 2)) {
      const levels = known(name, [width, height]).known.rooms.map(r => r.slot.level)
      expect(boardOf(levels, width / height, 0, height)).toEqual(boardOf(levels, width / height))
    }
  })
})

describe('movement', () => {
  it('a spring arrives without swinging back', () => {
    for (const pace of [1.9, 4.1, 9, 26]) {
      const s = new Spring(0)
      s.to = 1
      let steps = 0
      for (let before = 0; s.step(1 / 60, pace) && steps < 2000; steps++) {
        expect(s.at).toBeGreaterThanOrEqual(before)
        expect(s.at).toBeLessThanOrEqual(1)
        before = s.at
      }
      expect(s.at).toBe(1)
      expect(steps / 60).toBeLessThan(14 / pace)
    }
  })
  it('it does not matter how often it is drawn', () => {
    const [often, seldom] = [new Spring(0), new Spring(0)]
    often.to = seldom.to = 5
    for (let i = 0; i < 48; i++) often.step(1 / 240, 4)
    for (let i = 0; i < 6; i++) seldom.step(1 / 30, 4)
    expect(often.at).toBeCloseTo(seldom.at, 9)
  })
  it('sent somewhere else on the way, it keeps its speed', () => {
    const s = new Springs([0, 10])
    s.to.set([100, -5])
    let step = [0, 0]
    for (let i = 0; i < 200; i++) {
      if (i % 23 === 7) s.to.set([Math.sin(i) * 100, Math.cos(i) * 40])
      const before = [...s.at]
      s.step(1 / 60, 4.1)
      const now = [...s.at].map((v, k) => v - before[k]!)
      // From one frame to the next the speed changes only a little, also when the goal jumps to the other side.
      now.forEach((v, k) => expect(Math.abs(v - step[k]!)).toBeLessThan((200 * 4.1 ** 2) / 3600 + 0.05))
      step = now
    }
  })
  it('turns the short way round', () => {
    expect(turnTo(Math.PI * 1.9, 0)).toBeCloseTo(-Math.PI * 0.1)
    expect(turnTo(-3, 3)).toBeCloseTo(2 * Math.PI - 3)
  })
  it('a picture between two others starts and ends exactly at them', () => {
    const { known: k, rect } = known('presque', [1440, 900])
    const [a, b] = [poseFor({ kind: 'arrival' }, k, rect), poseFor({ kind: 'floor', floor: 1 }, k, rect)]
    expect(mixPose(a, b, 0).target).toEqual(a.target)
    expect(mixPose(a, b, 1).distance).toBeCloseTo(b.distance, 9)
    expect(mixPose(a, b, 0.5).open).toBeCloseTo(0.5)
  })
})

describe('speed control', () => {
  /** Draws for some seconds on a computer that needs this many milliseconds, waiting for a screen with this many pictures a second. */
  const run = (pace: Pace, seconds: number, cost: (scale: number) => number, screen = 60) => {
    let changes = 0
    for (let t = 0; t < seconds * 1000; ) {
      const beat = 1000 / screen
      const ms = Math.max(1, Math.ceil(cost(pace.scale) / beat - 1e-9)) * beat
      if (pace.frame(ms)) changes++
      t += ms
    }
    return changes
  }
  it('leaves a quick computer alone', () => {
    const pace = new Pace(true)
    expect(run(pace, 60, () => 6)).toBe(0)
    expect(pace.scale).toBe(1)
  })
  it('finds the size a slow one can draw, and stays there', () => {
    const pace = new Pace(true)
    run(pace, 5, s => 4 + 22 * s * s)
    expect(pace.scale).toBeLessThan(0.8)
    expect(4 + 22 * pace.scale ** 2).toBeLessThan(17)
    // After that it only rarely tries more.
    expect(run(pace, 60, s => 4 + 22 * s * s)).toBeLessThan(8)
  })
  it('comes back when the computer is free again', () => {
    const pace = new Pace(true)
    run(pace, 4, s => 5 + 30 * s * s)
    expect(pace.scale).toBeLessThan(0.75)
    run(pace, 150, () => 5)
    expect(pace.scale).toBe(1)
  })
  it('does not spoil the picture when a smaller one is not quicker', () => {
    const pace = new Pace(true)
    run(pace, 30, () => 30)
    expect(pace.scale).toBe(1)
  })
  it('does nothing when the page has chosen the quality', () => {
    const pace = new Pace(false)
    expect(run(pace, 20, () => 40)).toBe(0)
  })
})

describe('picking and neighbours', () => {
  it('meets a box and a roof where they are', () => {
    expect(hitBox([0, 10, 0], [0, -1, 0], [-1, 0, -1], [1, 2, 1])).toBeCloseTo(8)
    expect(hitBox([5, 10, 0], [0, -1, 0], [-1, 0, -1], [1, 2, 1])).toBe(Infinity)
    // Eaves at 3, ridge along x 4 above them, 0.2 thick, 10 long and 8 deep, with a valley of 2 at its right end.
    const roof = [-5, -4, 5, 4, 3, 4, 0, 2] as const
    expect(hitRoof([0, 20, 0], [0, -1, 0], 'x', [...roof])).toBeCloseTo(12.8)
    expect(hitRoof([0, 20, 2], [0, -1, 0], 'x', [...roof])).toBeCloseTo(14.8)
    expect(hitRoof([4.6, 20, 0], [0, -1, 0], 'x', [...roof])).toBeLessThan(14)
    expect(hitRoof([4.6, 20, 3.6], [0, -1, 0], 'x', [...roof])).toBe(Infinity)
    expect(hitRoof([-4.6, 20, 3.6], [0, -1, 0], 'x', [...roof])).toBeLessThan(18)
  })
  it.each(['presque', 'courtyard', 'tower', 'big'])('%s: beside a room are only the ones that touch it', name => {
    const { rooms } = known(name, [1440, 900]).known
    for (const r of rooms) {
      const near = besides(rooms, r.id)
      expect(near).toContain(r)
      expect(near.length).toBeLessThanOrEqual(3)
      for (const o of near) expect(o.slot.level).toBe(r.slot.level)
    }
    expect(besides(rooms, 'nobody')).toEqual([])
  })
})

it('the end of a thread never lies on a number when there is space beside it', () => {
  let tried = 0
  for (const wide of [0.6, 1.4, 2, 3.2, 4])
    for (const deep of [0.6, 1.2, 2, 4])
      for (const size of [0.2, 0.31, 0.6])
        for (const [share, tall] of [[0.3, 0.2], [0.6, 0.5], [0.8, 0.7], [0.5, 0.95]] as const)
          for (const [u, v] of [[0, 0], [0.1, -0.3], [-0.12, 0.25], [0, -0.9]] as const)
            for (const side of [-1, 1])
              for (const away of [-1, 1])
                for (const lean of [0, 0.4, 1]) {
                  const number = { u: u * wide, v: v * deep, wide: share * wide, high: tall * deep }
                  const [x, y] = landing([wide, deep], number, size, side, away, lean)
                  expect(Number.isFinite(x + y)).toBe(true)
                  const beside = spaceBeside([wide, deep], number, size, side)
                  const behind = (deep - away * number.v - number.high) / (2 * size)
                  if (Math.max(beside, behind) < 1.6) continue
                  tried++
                  const free = Math.hypot(Math.max(0, Math.abs(x - number.u) - number.wide), Math.max(0, Math.abs(y - number.v) - number.high))
                  const where = JSON.stringify({ wide, deep, size, number, side, away, lean, x, y })
                  expect(free, where).toBeGreaterThan(size)
                  expect(Math.abs(y), where).toBeLessThanOrEqual(deep)
                }
  expect(tried).toBeGreaterThan(1000)
})

it('floors come apart from the top and never pass through each other', () => {
  for (const name of ['presque', 'tower', 'high']) {
    const { plan } = known(name, [1440, 900]).known
    for (let lift = 0; lift <= 1.0001; lift += 0.05)
      for (let level = 1; level <= plan.floors; level++) expect(liftOf(plan, level + 1, lift)).toBeGreaterThanOrEqual(liftOf(plan, level, lift) - 1e-9)
    expect(liftOf(plan, plan.floors, 1)).toBeCloseTo((plan.floors - 1) * plan.gap)
    expect(mix(0, plan.gap, 1)).toBeGreaterThan(1)
  }
})
