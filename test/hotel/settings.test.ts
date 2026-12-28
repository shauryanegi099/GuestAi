import { describe, expect, it } from 'vitest'
import { buildingFrom, checkBuilding, FORMS, placesOf, PRESQUE_ISLE } from '@/core/building'
import { JOBS, step } from '@/core/jobs'
import { placeKey } from '@/core/jobs/hotel'
import { Look } from '@/core/look'
import { answersOf, buildingOf, differs, numbersText, roomsIn, schemeOf, type Answers } from '@/hotel/building/plan'
import { drawingOf, fillsTheCorner, sampleOf } from '@/hotel/building/drawing'
import { askedFor, fieldText } from '@/hotel/building/asked'
import { askWhom, chosenText, factsOf, nextToInvite, personText, placesFor, plannedOf, planOf, planSays, shownAs, shownIn, teamOf, typeRows, zoneOptions } from '@/hotel/screens/settings/view'
import { AMIRA, demo, doAll, LENA, lively, MARCO, must, NOW, tiny } from '../core/kit'
import { large } from '../ai/hotels'

const look = () => Look.at(demo(), NOW)
const change = (l: Look, a: Partial<Answers>, type = l.types[0]!.id) => planOf(l, { ...answersOf(l.hotel.building, plannedOf(l)), ...a }, type)
const numbers = (rooms: readonly { number: string }[]) => rooms.map(r => r.number)

describe('the questions about a building', () => {
  it('know every shape again that they have made', () => {
    for (const form of FORMS)
      for (const [floors, perFloor, roof, shared] of [[1, 4, 'pitched', []], [3, 14, 'flat', ['pool']], [2, 20, 'pitched', ['reception', 'restaurant', 'pool', 'hall']], [12, 9, 'flat', ['reception']]] as const) {
        const a: Answers = { form, floors, perFloor, roof, shared, numbers: { style: 'sides', lowest: 1 } }
        const b = buildingOf(a, PRESQUE_ISLE)
        expect(checkBuilding(b) ?? '', `${form} ${floors} ${perFloor}`).toBe('')
        const rooms = roomsIn(b, { ...b, wings: [] }, [], a.numbers, 't')
        expect(new Set(numbers(rooms)).size, `${form} ${floors} ${perFloor}: every number once`).toBe(rooms.length)
        const known = answersOf(b, rooms)
        expect(known).toMatchObject({ floors, roof, shared, numbers: a.numbers })
        // A low tower can be the same building as a straight one, so the name may differ.
        expect(buildingOf(known, PRESQUE_ISLE), `${form} ${floors} ${perFloor}`).toEqual(b)
      }
  })
  it('know the demo hotel as a drawing of its own', () => {
    const l = look()
    expect(answersOf(l.hotel.building, plannedOf(l))).toMatchObject({ form: 'own', floors: 2, numbers: { style: 'sides', lowest: 1 } })
    expect(schemeOf(l.hotel.building, plannedOf(l))).toEqual({ style: 'sides', lowest: 1 })
  })
  it('add a floor and take it away again', () => {
    const l = look()
    const more = change(l, { floors: 3 })
    expect(more.added).toEqual(numbers(more.rooms).filter(n => n.startsWith('3')))
    expect(more.gone).toEqual([])
    expect(more.rooms).toHaveLength(84)
    expect(planSays(more)).toBe('3 floors, 84 rooms. 28 are new: 301 to 328.')
    const back = roomsIn(buildingOf({ ...answersOf(l.hotel.building, plannedOf(l)), floors: 2 }, more.building), more.building, more.rooms, null, 'king')
    expect(differs(plannedOf(l), back)).toEqual({ added: [], gone: [] })
    expect(change(l, {}).same).toBe(true)
    expect(planSays(change(l, { floors: 1 }))).toBe('1 floor, 28 rooms. 201 to 228 go away.')
  })
  it('keep number and type of every room that still has a place', () => {
    const l = look()
    for (const form of FORMS) {
      const p = change(l, { form, perFloor: 28 })
      expect(p.gone, form).toEqual([])
      const type = new Map(plannedOf(l).map(r => [r.number, r.type]))
      for (const r of p.rooms) if (type.has(r.number)) expect(r.type, `${form} ${r.number}`).toBe(type.get(r.number))
      const places = new Set(placesOf(p.building).map(placeKey))
      expect(p.rooms.every(r => places.has(placeKey(r))), form).toBe(true)
      expect(new Set(p.rooms.map(placeKey)).size).toBe(p.rooms.length)
    }
  })
  it('make a hotel that the job accepts, or a reason that names a room', () => {
    for (const l of [look(), Look.at(lively(), NOW), Look.at(tiny(), NOW), Look.at(large(), NOW)])
      for (const form of ['own', ...FORMS] as const)
        for (const floors of [1, 2, 3, 7])
          for (const numbers of [null, { style: 'order', lowest: 0 }, { style: 'sides', lowest: 1 }] as const) {
            const own = answersOf(l.hotel.building, plannedOf(l))
            if (own.form !== 'own' && form === 'own') continue
            const p = change(l, { form, floors, numbers })
            if (p.same) continue
            const why = JOBS.setBuilding.check(l, { building: p.building, rooms: p.rooms }, LENA)
            expect(why, `${l.rooms.length} rooms, ${form}, ${floors} floors, ${numbers?.style}`).toMatch(/^$|Move (it|them) first|is staying in|The new building has no|Open it first|Nothing changed/)
          }
  })
  it('leave a place empty that was left empty on purpose', () => {
    const l = look()
    const rooms = plannedOf(l).filter(r => r.number !== '113')
    const p = roomsIn(buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: 28, roof: 'pitched', shared: [] }), l.hotel.building, rooms, null, 'king')
    expect(numbers(p)).toContain('112')
    const same = roomsIn(l.hotel.building, l.hotel.building, rooms, null, 'king')
    expect(numbers(same)).not.toContain('113')
    expect(same).toHaveLength(rooms.length)
  })
  it('say numbers as people do', () => {
    expect(numbersText(['122', '118', '120'])).toBe('118, 120 and 122')
    expect(numbersText(Array.from({ length: 28 }, (_, i) => String(301 + i)))).toBe('301 to 328')
    expect(numbersText(['1', '3', '5', '7', '9', '11'])).toBe('1, 3, 5 and 3 more')
    expect(numbersText(['1', '3', '5', '7', '8', '9', '11'])).toBe('1, 3, 5 and 4 more')
    expect(numbersText(['101', '102'])).toBe('101 and 102')
    expect(numbersText([])).toBe('')
  })
  it('draw every building without a hole in its numbers', () => {
    // The long house of the demo leaves the place for a long headline, a stocky one does not.
    expect(fillsTheCorner(PRESQUE_ISLE)).toBe(false)
    expect(fillsTheCorner(buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: 4, roof: 'pitched', shared: ['reception'] }))).toBe(true)
    for (const d of [drawingOf(PRESQUE_ISLE), ...FORMS.map(sampleOf)]) {
      expect(d.faces.length).toBeGreaterThan(3)
      expect(d.box.every(Number.isFinite)).toBe(true)
      expect(d.faces.every(f => !/NaN|undefined|Infinity/.test(f.d))).toBe(true)
    }
  })
  it('show the plan with what is in the real rooms', () => {
    const l = look()
    const s = shownAs(l, change(l, { floors: 3 }))
    const [room] = l.rooms
    expect(s.rooms.find(r => r.number === room!.number)?.id).toBe(room!.id)
    expect(s.states[room!.id]).toBe(l.stateOf(room!))
    expect(s.states[s.rooms.find(r => r.number === '301')!.id]).toBe('available')
    expect(new Set(s.rooms.map(r => r.id)).size).toBe(s.rooms.length)
  })
})

describe('rooms in Settings', () => {
  it('are found by what somebody types', () => {
    const l = look()
    expect(numbers(askedFor(l, '118, 120-122').rooms)).toEqual(['118', '120', '121', '122'])
    expect(askedFor(l, '')).toEqual({ rooms: [], fresh: [], perhaps: [], error: '' })
    expect(askedFor(l, '101 229 230')).toMatchObject({ fresh: ['229', '230'], perhaps: [] })
    expect(askedFor(l, 'king, ??').error).not.toBe('')
    expect(askedFor(l, '101-102')).toMatchObject({ perhaps: [], fresh: [] })
  })
  it('can be all of them, a floor or a type', () => {
    const l = look()
    expect(askedFor(l, 'all').rooms).toHaveLength(56)
    expect(numbers(askedFor(l, 'floor 2').rooms).every(n => n.startsWith('2'))).toBe(true)
    expect(askedFor(l, 'king').rooms).toHaveLength(28)
    expect(askedFor(l, 'Two queens, 101').rooms.length).toBeGreaterThanOrEqual(20)
    expect(askedFor(l, 'floor 9')).toMatchObject({ rooms: [], fresh: [], error: 'There is no floor 9.' })
    const suite = Look.at(must(doAll(demo(), [step('addType', { name: 'Suite', beds: 'One king bed', price: 20000, sleeps: 2, cleanMinutes: 60 })], { by: LENA })).state, NOW)
    expect(askedFor(suite, 'suite')).toMatchObject({ rooms: [], fresh: [], error: 'No room is a Suite yet.' })
    expect(numbers(askedFor(l, '101, 101').rooms)).toEqual(['101'])
  })
  it('ask about a dash only when nobody can know', () => {
    const l = look()
    expect(askedFor(l, '10-11').perhaps).toEqual(['10-11'])
    expect(askedFor(l, '10-11', ['10-11'])).toMatchObject({ perhaps: [], fresh: ['10-11'] })
    expect(askedFor(l, '10-11', [], ['10-11'])).toMatchObject({ perhaps: [], fresh: ['10', '11'] })
  })
  it('stand in the field so that it can be read again', () => {
    for (const l of [look(), Look.at(large(), NOW), Look.at(lively(), NOW)]) {
      const all = numbers(l.rooms)
      expect(numbers(askedFor(l, fieldText(all)).rooms).sort()).toEqual([...all].sort())
      const some = all.filter((_, i) => i % 3 !== 1)
      expect(numbers(askedFor(l, fieldText(some)).rooms).sort()).toEqual([...some].sort())
      const two = all.slice(0, 2)
      expect(askedFor(l, fieldText(two))).toMatchObject({ perhaps: [], fresh: [], error: '' })
    }
    expect(fieldText(['103', '101', '102', '204'])).toBe('101-103, 204')
  })
  it('say what they are', () => {
    const l = look()
    const two = l.rooms.filter(r => l.type(r.typeId).name === 'King').slice(0, 2)
    expect(chosenText(l, two)).toBe(`${two[0]!.number} and ${two[1]!.number}: King`)
    expect(chosenText(l, l.rooms)).toMatch(/: .*King.*and|: .* and /)
  })
  it('get a free place on the floor that their number names', () => {
    const start = demo()
    const l = Look.at(start, NOW)
    expect(placesFor(l, ['229'], 'king')).toMatchObject({ rooms: [], without: '229' })
  })
  it('come back to the place they had', () => {
    const start = tiny()
    const l = Look.at(start, NOW)
    const spare = l.rooms.find(r => !JOBS.dropRoom.check(l, { room: r.id }, LENA))
    expect(spare).toBeDefined()
    const h = must(doAll(start, [step('dropRoom', { room: spare!.id })], { by: LENA })).state
    const then = Look.at(h, NOW)
    const again = placesFor(then, [spare!.number], spare!.typeId)
    expect(again.without).toBeNull()
    expect(again.rooms[0]).toMatchObject({ number: spare!.number, floor: spare!.floor, wing: spare!.wing, side: spare!.side, slot: spare!.slot })
    expect(JOBS.addRooms.check(then, { rooms: again.rooms }, LENA)).toBe('')
    const other = placesFor(then, [`${spare!.floor}99`], spare!.typeId)
    expect(other.rooms[0]?.floor).toBe(spare!.floor)
  })
  it('are counted by type', () => {
    const rows = typeRows(look())
    expect(rows.map(r => [r.type.name, r.rooms.length])).toEqual([['King', 28], ['Two queens', 20], ['Corner', 8]].map(([n, k]) => [expect.stringContaining(String(n)), k]))
    expect(rows[0]!.text).toBe('28 rooms, $98 a night')
  })
})

describe('people in Settings', () => {
  it('begin with whoever looks, and say how each of them gets in', () => {
    const l = look()
    const { here, gone } = teamOf(l, LENA)
    expect(here[0]!.id).toBe(LENA.id)
    expect(gone).toEqual([])
    const [marco] = here.filter(p => p.id === MARCO.id)
    expect(personText(here[0]!, LENA, null)).toBe('Manager, this is you')
    expect(personText(marco!, LENA, null)).toBe('Front desk')
    expect(personText(marco!, LENA, { can: [], invited: [], code: [] })).toBe('Front desk, cannot sign in yet')
    expect(personText(marco!, LENA, { can: [], invited: [marco!.id], code: [] })).toBe('Front desk, has a link and has not used it yet')
    expect(personText(marco!, LENA, { can: [marco!.id], invited: [], code: [] })).toBe('Front desk')
    expect(nextToInvite(l, LENA, null)).toBeNull()
    expect(nextToInvite(l, LENA, { can: here.map(p => p.id), invited: [], code: [] })).toBeNull()
    expect(nextToInvite(l, LENA, { can: [LENA.id], invited: [], code: [] })?.id).not.toBe(LENA.id)
  })
  it('know whom to ask', () => {
    expect(askWhom(look())).toBe('Only a manager can change this. Ask Lena Ortiz.')
    const two = must(doAll(demo(), [step('setStaff', { staff: MARCO.id, role: 'manager' })], { by: LENA })).state
    expect(askWhom(Look.at(two, NOW))).toMatch(/^Only a manager can change this\. Ask .+ or .+\.$/)
  })
  it('get a page for every address', () => {
    expect(shownIn({})).toBe('hotel')
    expect(shownIn({ part: 'building' })).toBe('building')
    expect(shownIn({ part: 'nonsense' })).toBe('hotel')
    expect(teamOf(look(), AMIRA).here[0]!.id).toBe(AMIRA.id)
  })
})

describe('the hotel in Settings', () => {
  it('has a line for every question of a guest', () => {
    const facts = factsOf(look().hotel)
    expect(facts.map(f => f.title)).toEqual(['Breakfast', 'Front door', 'Parking', 'Wifi', 'Pets', 'Luggage', 'The way here'])
    expect(facts.every(f => f.question.endsWith('?'))).toBe(true)
  })
  it('finds every time zone by its city', () => {
    const all = zoneOptions()
    expect(all.length).toBeGreaterThan(300)
    expect(all.find(o => o.key === 'America/New_York')).toMatchObject({ text: 'New York', second: 'America' })
  })
})
