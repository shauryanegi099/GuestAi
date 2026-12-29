import { describe, expect, test } from 'vitest'
import { buildingFrom, checkBuilding, floorHeight, FORMS, MOST_FLOORS, numberOf, placesOf, PRESQUE_ISLE, roomArea, roomy, SHARED_PARTS, sidesOf, type Area, type Building, type BuildingAnswers, type RoomWing, type Side, type Wing } from '../src/core/building'
import { faultOf, planOf } from '../src/stage/plan'

const meet = (a: Area, b: Area) => Math.min(a.x[1], b.x[1]) - Math.max(a.x[0], b.x[0]) > 0.02 && Math.min(a.y[1], b.y[1]) - Math.max(a.y[0], b.y[0]) > 0.02
const touch = (a: Area, b: Area) => {
  const x = Math.min(a.x[1], b.x[1]) - Math.max(a.x[0], b.x[0])
  const y = Math.min(a.y[1], b.y[1]) - Math.max(a.y[0], b.y[0])
  return (Math.abs(x) < 0.02 && y > 1) || (Math.abs(y) < 0.02 && x > 1)
}
const wing = (b: Building, id: string) => b.wings.find(w => w.id === id) as RoomWing
/** Writes something that the types would never allow. */
const set = (part: object, field: string, value: unknown) => void Reflect.set(part, field, value)
const every = <T,>(list: readonly T[]): T[][] => list.reduce<T[][]>((all, x) => [...all, ...all.map(l => [...l, x])], [[]])
const label = (a: BuildingAnswers) => `${a.form}, ${a.floors} floors, ${a.roomsPerFloor} rooms, ${a.roof}, ${a.shared.join('+') || 'nothing else'}`

describe('Presque Isle', () => {
  const places = placesOf(PRESQUE_ISLE)
  test('is sound', () => expect(checkBuilding(PRESQUE_ISLE)).toBeNull())
  test('has 28 rooms on each of 2 floors', () => {
    expect(places).toHaveLength(56)
    expect(places.filter(p => p.floor === 1)).toHaveLength(28)
  })
  test('numbers are 101 to 128 and 201 to 228, odd ones south', () => {
    const numbers = places.map(p => numberOf(p, 'sides'))
    expect(new Set(numbers).size).toBe(56)
    expect(numbers.toSorted()).toEqual([1, 2].flatMap(f => Array.from({ length: 28 }, (_, i) => String(f * 100 + i + 1))))
    for (const p of places) expect(Number(numberOf(p, 'sides')) % 2).toBe(p.side === 'south' ? 1 : 0)
    // Along the south side and back along the north side.
    const order = (side: string) => places.filter(p => p.floor === 1 && p.side === side).toSorted((a, b) => a.slot - b.slot).map(p => numberOf(p, 'order'))
    expect(order('south')).toEqual(Array.from({ length: 14 }, (_, i) => String(101 + i)))
    expect(order('north')).toEqual(Array.from({ length: 14 }, (_, i) => String(128 - i)))
  })
})

describe('numbers', () => {
  const uneven: Building = { floors: 3, wings: [{ id: 'a', kind: 'rooms', x: [0, 22], y: [0, 20], floors: 3, ridge: 'x', sides: { north: 2, south: 5 } }, { id: 'b', kind: 'rooms', x: [22, 42], y: [-30, 0], floors: 2, ridge: 'y', sides: { east: 3, west: 3 } }] }
  test('do not depend on the order in which the database returns the sides', () => {
    const turned = structuredClone(uneven)
    ;(turned.wings[0] as RoomWing).sides = { south: 5, north: 2 }
    expect(placesOf(turned)).toEqual(placesOf(uneven))
  })
  test('go on from one wing to the next, and stay unique', () => {
    for (const style of ['sides', 'order'] as const) {
      const n = placesOf(uneven).map(p => numberOf(p, style))
      expect(new Set(n).size).toBe(n.length)
    }
    const first = placesOf(uneven).filter(p => p.floor === 1)
    expect(first.filter(p => p.wing === 'a' && p.side === 'south').map(p => numberOf(p))).toEqual(['101', '103', '105', '107', '109'])
    expect(first.filter(p => p.wing === 'b' && p.side === 'west').map(p => numberOf(p))).toEqual(['111', '113', '115'])
    expect(first.map(p => numberOf(p, 'order')).toSorted()).toEqual(Array.from({ length: 13 }, (_, i) => String(101 + i)))
    // One turns into the second wing at the end where the first one ends.
    expect(first.filter(p => p.wing === 'b' && p.side === 'west').map(p => p.slot)).toEqual([2, 1, 0])
  })
  test('the lowest floor can be called 0', () => expect(numberOf(placesOf(uneven)[0]!, { style: 'sides', lowest: 0 })).toBe('001'))
  test('floors above ten', () => {
    const b = buildingFrom({ form: 'tower', floors: 12, roomsPerFloor: 9, roof: 'flat', shared: [] })
    expect(placesOf(b).map(p => Number(numberOf(p, 'order'))).toSorted((a, b) => a - b).slice(-2)).toEqual([1208, 1209])
  })
  const long = (floors: number, south: number, north: number): Building => ({ floors, wings: [{ id: 'a', kind: 'rooms', x: [0, 2.6 * Math.max(south, north)], y: [0, 20.4], floors, ridge: 'x', sides: { south, north } }] })
  test('with more than 99 rooms on a floor every number gets one digit more, so that none is there twice', () => {
    expect(placesOf(long(12, 55, 55)).map(p => numberOf(p, 'order')).toSorted((a, b) => Number(a) - Number(b)).filter((_, i) => i < 2 || i > 1317)).toEqual(['1001', '1002', '12109', '12110'])
    for (const [floors, south, north] of [[12, 50, 50], [12, 55, 55], [30, 60, 0], [12, 0, 60], [11, 99, 0], [5, 200, 200]] as const)
      for (const style of ['sides', 'order'] as const) {
        const b = long(floors, south, north)
        expect(checkBuilding(b)).toBeNull()
        const n = placesOf(b).map(p => numberOf(p, style))
        expect(new Set(n).size, `${floors} floors with ${south} and ${north} rooms, ${style}`).toBe(n.length)
      }
  })
  test('up to 99 rooms on a floor they have two digits after the floor', () => expect(numberOf(placesOf(long(12, 49, 50))[0]!, 'order')).toBe('101'))
  test('where no corridor has rooms on both sides both ways are the same', () => {
    for (const p of placesOf(long(3, 7, 0))) expect(numberOf(p, 'sides')).toBe(numberOf(p, 'order'))
    expect(placesOf(long(1, 4, 0)).map(p => numberOf(p))).toEqual(['101', '102', '103', '104'])
  })
  test('in every form the numbers follow the corridor: the next one is never at the other end of the house', () => {
    for (const form of FORMS)
      for (const roomsPerFloor of [2, 5, 7, 12, 14, 23, 40, 60]) {
        const b = buildingFrom({ form, floors: 2, roomsPerFloor, roof: 'flat', shared: [] })
        const wing = new Map(b.wings.map(w => [w.id, w as RoomWing]))
        const floor = placesOf(b).filter(p => p.floor === 1).map(p => ({ ...p, at: (a => [(a.x[0] + a.x[1]) / 2, (a.y[0] + a.y[1]) / 2] as const)(roomArea(wing.get(p.wing)!, p.side, p.slot)) }))
        const far = (by: 'along' | 'paired', step: number) => {
          const at = new Map(floor.map(p => [p[by], p.at]))
          return Math.max(0, ...floor.map(p => (next => (next ? Math.hypot(next[0] - p.at[0], next[1] - p.at[1]) : 0))(at.get(p[by] + step))))
        }
        // Round a corner of two deep wings, or past the stairs of a tall house.
        // Where one wing has no rooms on its outer side, nobody passes a door on the way back through it.
        const facing = b.wings.filter(w => w.kind === 'rooms').map(w => sidesOf(w).every(s => (w.sides[s] ?? 0) > 0))
        if (new Set(facing).size > 1) continue
        expect(far('along', 1), `${form}, ${roomsPerFloor} rooms, one after the other`).toBeLessThan(34)
        expect(far('paired', 2), `${form}, ${roomsPerFloor} rooms, odd and even`).toBeLessThan(34)
      }
  })
  test('in every form and every size no number is there twice, whatever the lowest floor is called', () => {
    for (const form of FORMS)
      for (const [floors, roomsPerFloor] of [[1, 1], [2, 28], [3, 99], [11, 100], [12, 101], [30, 240]] as const) {
        const b = buildingFrom({ form, floors, roomsPerFloor, roof: 'flat', shared: [] })
        for (const style of ['sides', 'order'] as const)
          for (const lowest of [0, 1] as const) {
            const n = placesOf(b).map(p => numberOf(p, { style, lowest }))
            expect(new Set(n).size, `${form}, ${floors} floors with ${roomsPerFloor} rooms, ${style}, from ${lowest}`).toBe(n.length)
          }
      }
  })
})

describe('checkBuilding says what is wrong', () => {
  const good = (): Building => ({ floors: 2, wings: [{ id: 'a', kind: 'rooms', x: [0, 22], y: [0, 20], floors: 2, ridge: 'x', sides: { north: 5, south: 5 } }, { id: 'b', kind: 'shared', label: 'Bar', x: [22, 40], y: [0, 20], floors: 1, ridge: 'x', rise: 0, windows: 'rows' }] })
  test('nothing', () => expect(checkBuilding(good())).toBeNull())
  const wrong: [string, (b: Building) => unknown, RegExp][] = [
    ['overlap', b => (b.wings[1]!.x = [20, 40]), /overlap/],
    ['no wings', b => (b.wings = []), /no parts/],
    ['too many floors', b => (b.floors = 31), /1 to 30/],
    ['half a floor', b => (b.floors = 1.5), /1 to 30/],
    ['a wing higher than the building', b => ((b.wings[0] as RoomWing).floors = 3), /1 to 2 floors/],
    ['the same name twice', b => (b.wings[1]!.id = 'a'), /both called/],
    ['no rooms at all', b => b.wings.shift(), /no rooms/],
    ['too many rooms', b => ((b.wings[0] as RoomWing).sides.north = 30), /too narrow/],
    ['rooms on the short side', b => ((b.wings[0] as RoomWing).sides = { east: 2 }), /south and north side/],
    ['rooms that are not a number', b => ((b.wings[0] as RoomWing).sides = { north: NaN }), /not right/],
    ['a flat wing', b => (b.wings[0]!.y = [0, 5]), /not deep enough/],
    ['turned inside out', b => (b.wings[0]!.x = [22, 0]), /too small/],
    ['far away', b => (b.wings[0]!.x = [5000, 5022]), /1,000 metres/],
    ['nowhere', b => (b.wings[0]!.x = [0, Infinity]), /no position/],
    ['a floor that nobody can reach', b => (b.floors = 30), /30 floors, but its highest part has only 2/],
    ['a part that stands far away', b => (b.wings[1]!.x = [522, 540]), /"Bar" is more than 100 metres away/],
    ['a name that is not text', b => set(b.wings[1]!, 'label', { a: 1 }), /name of the shared part "b" has to be text/],
    ['a very long name', b => set(b.wings[1]!, 'label', 'x'.repeat(1e6)), /at most 60 letters/],
    ['a very long id', b => (b.wings[1]!.id = 'x'.repeat(1e6)), /no proper name/],
    ['an id with a slash', b => (b.wings[1]!.id = 'a/1'), /no proper name/],
    ...['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', '__defineGetter__'].map((id): (typeof wrong)[number] => [`a part with the name ${id}`, b => (b.wings[1]!.id = id), /can be called/]),
    ['windows that do not exist', b => set(b.wings[1]!, 'windows', 'zebra'), /rows, tall windows or none/],
    ['windows that are a number', b => set(b.wings[1]!, 'windows', 7), /rows, tall windows or none/],
    ['no word about windows', b => set(b.wings[1]!, 'windows', undefined), /rows, tall windows or none/],
    ['a roof that does not exist', b => set(b.wings[0]!, 'roof', 'thatched'), /pitched or flat/],
    ['a glass end that points up', b => set(b.wings[1]!, 'glassEnd', 'up'), /north, south, east or west/],
    ['water that is a word', b => set(b.wings[1]!, 'water', 'yes'), /has a pool or not/],
    ['a pool like a bath tub', b => (set(b.wings[1]!, 'water', true), (b.wings[1]!.y = [0, 5])), /too small for a pool/],
    ['dormers that are a word', b => set(b.wings[1]!, 'dormers', 'five'), /at most 40 dormers/],
    ['dormers that are nothing', b => set(b.wings[1]!, 'dormers', null), /at most 40 dormers/],
    ['dormers that look up', b => set(b.wings[1]!, 'dormers', { side: 'up', count: 2 }), /south and north side/],
    ['dormers at the end of the roof', b => set(b.wings[1]!, 'dormers', { side: 'west', count: 2 }), /south and north side/],
    ['more dormers than fit', b => set(b.wings[1]!, 'dormers', { side: 'south', count: 40 }), /space for 6 dormers/],
    ...['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf', 7, null].map((kind): (typeof wrong)[number] => [`a part of the kind ${kind}`, b => b.wings.push({ ...b.wings[0]!, id: 'c', x: [40, 62], sides: { west: 1, east: 1 }, kind } as unknown as Wing), /not complete/]),
  ]
  test.each(wrong)('%s', (_, spoil, say) => {
    const b = good()
    spoil(b)
    expect(checkBuilding(b)).toMatch(say)
  })
  test('survives anything a browser could send', () => {
    for (const x of [null, undefined, 1, 'x', [], {}, { floors: 1 }, { floors: 1, wings: {} }, { floors: 1, wings: [null] }, { floors: 1, wings: [{ id: 'a', kind: 'toString' }] }, { floors: 1, wings: [{ id: 'a', kind: 'rooms', x: [0, 9], y: [0, 9], floors: 1, ridge: 'x' }] }]) {
      expect(typeof checkBuilding(x as unknown as Building)).toBe('string')
    }
  })
  test('whatever it accepts can be numbered, and shown in 3D', () => {
    // Nonsense in random places, the same on every run.
    let seed = 7
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!
    const odd: unknown[] = [null, undefined, true, 'x', '', -1, 0, 1, 2, 2.01, 3, 7, 40, 1e9, NaN, Infinity, [], {}, [0, 2], [0, 6], [22, 24], [22, 200], { side: 'south', count: 2 }, { south: 1 }, { north: 200 }, 'rows', 'none', 'flat', 'pitched', 'x', 'y', 'west', 'shared', 'rooms', 'canopy', 'constructor']
    const fields = ['id', 'kind', 'label', 'x', 'y', 'floors', 'ridge', 'rise', 'windows', 'dormers', 'water', 'glassEnd', 'sides', 'roof']
    let accepted = 0
    for (let i = 0; i < 20_000; i++) {
      const b = i % 2 ? good() : structuredClone(PRESQUE_ISLE)
      for (let k = 0; k < 1 + (i % 3); k++) set(pick([...b.wings, b as unknown as Wing]), pick(fields), pick(odd))
      const wrong = checkBuilding(b)
      if (wrong !== null) {
        expect(wrong).toMatch(/^[A-Z"].{10,200}\.$/)
        continue
      }
      accepted++
      const numbers = placesOf(b).map(p => numberOf(p))
      expect(new Set(numbers).size).toBe(numbers.length)
      expect(faultOf(planOf(b)), JSON.stringify(b)).toBeNull()
    }
    expect(accepted).toBeGreaterThan(1000)
  })
})

describe('buildingFrom', () => {
  const answers: BuildingAnswers[] = []
  for (const form of FORMS) for (const floors of [1, 2, 3, 4, 5, 6, 8, 9, 12, 18, 25, 30]) for (let roomsPerFloor = 1; roomsPerFloor <= 60; roomsPerFloor++) for (const roof of ['pitched', 'flat'] as const) for (const shared of every(SHARED_PARTS)) answers.push({ form, floors, roomsPerFloor, roof, shared })

  test(`${answers.length.toLocaleString('en')} hotels are all sound`, () => {
    const bad: string[] = []
    const say = (a: BuildingAnswers, what: string) => bad.length < 20 && bad.push(`${label(a)}: ${what}`)
    for (const a of answers) {
      const b = buildingFrom(a)
      const wrong = checkBuilding(b)
      if (wrong) say(a, wrong)
      if (b.floors !== a.floors) say(a, `${b.floors} floors`)
      const wings = b.wings.filter((w): w is RoomWing => w.kind === 'rooms')
      const count = wings.reduce((n, w) => n + sidesOf(w).reduce((m, s) => m + (w.sides[s] ?? 0), 0), 0)
      if (count !== a.roomsPerFloor || wings.some(w => w.floors !== a.floors)) say(a, `${count} rooms on a floor`)
      if (!wings.some(w => w.id === 'main')) say(a, 'no main wing')
      for (const s of a.shared) if (!b.wings.some(w => w.id === s)) say(a, `no ${s}`)
      if (b.wings.some(w => (SHARED_PARTS as readonly string[]).includes(w.id) && !(a.shared as readonly string[]).includes(w.id))) say(a, 'a part nobody asked for')
      // Rooms lie inside their wing and never in each other.
      const areas = wings.flatMap(w => sidesOf(w).flatMap(side => Array.from({ length: w.sides[side] ?? 0 }, (_, slot) => ({ w, a: roomArea(w, side, slot) }))))
      if (a.shared.length === 0 && a.roof === 'flat') {
        for (const { w, a: r } of areas) if (r.x[0] < w.x[0] || r.x[1] > w.x[1] || r.y[0] < w.y[0] || r.y[1] > w.y[1] || r.x[1] - r.x[0] < 3.5 || r.y[1] - r.y[0] < 3.5) say(a, `a room sticks out of ${w.id}, or is tiny`)
        for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) if (meet(areas[i]!.a, areas[j]!.a)) say(a, 'two rooms overlap')
      }
      // Nothing stands right in front of a window.
      for (const w of wings) for (const s of sidesOf(w)) if (w.sides[s]) for (const o of b.wings) if (o !== w && meet(o, front(w, s, 5))) say(a, `${o.id} blocks the ${s} windows of ${w.id}`)
      // Everything belongs together. Only the pool may stand alone in the court.
      for (const w of b.wings) if (b.wings.length > 1 && !b.wings.some(o => o !== w && touch(o, w)) && !(w.id === 'pool' && (a.form === 'courtyard' || a.form === 'u'))) say(a, `${w.id} stands alone`)
      // No needles, no giants.
      const wide = Math.max(...b.wings.map(w => w.x[1])) - Math.min(...b.wings.map(w => w.x[0]))
      const deep = Math.max(...b.wings.map(w => w.y[1])) - Math.min(...b.wings.map(w => w.y[0]))
      const high = a.floors * floorHeight(a.floors)
      if (high / Math.min(wide, deep) > 9.6 || Math.max(wide, deep) > 210) say(a, `${Math.round(wide)} by ${Math.round(deep)} by ${Math.round(high)} metres`)
    }
    expect(bad).toEqual([])
  })
  test('the entrance belongs to the reception', () => {
    let without = 0
    for (const a of answers) {
      const b = buildingFrom(a)
      const canopy = b.wings.find(w => w.kind === 'canopy')
      if (canopy) expect(touch(canopy, b.wings.find(w => w.id === 'reception')!)).toBe(true)
      if (!canopy && a.shared.includes('reception')) without++
    }
    expect(without).toBe(0)
  })
  test('the same answers always give the same building', () => {
    for (let i = 0; i < answers.length; i += 997) expect(buildingFrom(answers[i]!)).toEqual(buildingFrom(answers[i]!))
  })
  test('strange answers are put right', () => {
    const b = buildingFrom({ form: 'castle', floors: -3, roomsPerFloor: NaN, roof: 'thatched', shared: null } as unknown as BuildingAnswers)
    expect(checkBuilding(b)).toBeNull()
    expect(buildingFrom({ form: 'tower', floors: 1e9, roomsPerFloor: 1e9, roof: 'flat', shared: [] }).floors).toBe(MOST_FLOORS)
  })
  test('a wing keeps its name when an answer changes, so that the model can grow', () => {
    const base: BuildingAnswers = { form: 'straight', floors: 2, roomsPerFloor: 20, roof: 'pitched', shared: ['reception'] }
    for (const form of FORMS) expect(wing(buildingFrom({ ...base, form }), 'main').kind).toBe('rooms')
  })
})
function front(w: Wing, s: Side, d: number): Area {
  if (s === 'south') return { x: w.x, y: [w.y[0] - d, w.y[0]] }
  if (s === 'north') return { x: w.x, y: [w.y[1], w.y[1] + d] }
  return s === 'west' ? { x: [w.x[0] - d, w.x[0]], y: w.y } : { x: [w.x[1], w.x[1] + d], y: w.y }
}

describe('a floor with many rooms', () => {
  const crowded = (rooms: number): Building => ({ ...PRESQUE_ISLE, wings: PRESQUE_ISLE.wings.map(w => (w.kind === 'rooms' ? { ...w, sides: { south: Math.ceil(rooms / 2), north: Math.floor(rooms / 2) } } : w)) })
  const narrowest = (b: Building) =>
    Math.min(...placesOf(b).map(p => (w => (a => (w.ridge === 'x' ? a.x[1] - a.x[0] : a.y[1] - a.y[0]))(roomArea(w, p.side, p.slot)))(wing(b, p.wing))))
  const size = (w: Area) => [w.x[1] - w.x[0], w.y[1] - w.y[0]]

  test('makes the building longer, and no room narrower', () => {
    const usual = narrowest(PRESQUE_ISLE)
    for (const rooms of [29, 30, 40, 58, 60, 120, 400]) {
      const b = roomy(crowded(rooms))
      expect(narrowest(b), `${rooms} rooms`).toBeGreaterThan(usual - 0.05)
      expect(checkBuilding(b), `${rooms} rooms`).toBeNull()
      expect(faultOf(planOf(crowded(rooms)))).toBeNull()
      // What stood next to each other still does, and nothing else got larger.
      for (const [i, w] of b.wings.entries()) {
        const old = PRESQUE_ISLE.wings[i]!
        if (w.id !== 'main') size(w).forEach((s, k) => expect(s).toBeCloseTo(size(old)[k]!, 1))
        b.wings.forEach((o, j) => expect(touch(w, o), `${w.id} and ${o.id}`).toBe(touch(old, PRESQUE_ISLE.wings[j]!)))
      }
    }
  })
  test('leaves a building with enough space exactly as it is', () => {
    expect(roomy(PRESQUE_ISLE)).toBe(PRESQUE_ISLE)
    expect(roomy(crowded(12))).toEqual(crowded(12))
    for (const form of FORMS) for (const floors of [1, 3, 12, 30]) for (let n = 1; n <= 60; n++) {
      const b = buildingFrom({ form, floors, roomsPerFloor: n, roof: 'pitched', shared: SHARED_PARTS })
      expect(roomy(b), `${form} ${floors} ${n}`).toBe(b)
    }
  })
  test('works for every shape, both ways of a corridor, and only once', () => {
    for (const form of FORMS) for (const n of [6, 24, 60]) for (const times of [1.3, 2, 5]) for (const only of ['all', 'x', 'y', 'first']) {
      const b = buildingFrom({ form, floors: 2, roomsPerFloor: n, roof: 'flat', shared: SHARED_PARTS })
      const full = { ...b, wings: b.wings.map((w, i): Wing => (w.kind === 'rooms' && (only === 'all' || w.ridge === only || (only === 'first' && i === 0)) ? { ...w, sides: Object.fromEntries(Object.entries(w.sides).map(([s, k]) => [s, Math.ceil(k * times)])) } : w)) }
      const big = roomy(full)
      const what = `${form} ${n} x ${times} ${only}`
      expect(narrowest(big), what).toBeGreaterThan(Math.min(narrowest(b), 3.9) - 0.05)
      big.wings.forEach((w, i) => big.wings.slice(i + 1).forEach(o => expect(meet(w, o), `${what}: ${w.id} and ${o.id}`).toBe(false)))
      expect(roomy(big), what).toBe(big)
      expect(faultOf(planOf(full)), what).toBeNull()
      expect(placesOf(big).map(p => numberOf(p)), what).toEqual(placesOf(full).map(p => numberOf(p)))
    }
  })
})
