import { describe, expect, it } from 'vitest'
import { FORMS, SHARED_PARTS } from '@/core/building'
import { isTimezone, zoneName, zones } from '@/core/days'
import { isCurrency } from '@/core/money'
import { currencyAt } from '@/app/new/guess'
import {
  broughtBack, drawn, full, given, KEEP, KINDS, kindSet, kindText, lampOf, leftOut, NAME, newDraft, numbered, NUMBERS, only, setupOf, sizeText, withKind, withList, withoutKind, withoutList, wrongAt, wrongKind, type Draft, type Who,
} from '@/app/new/draft'
import { askedFor } from '@/hotel/building/asked'
import { readList } from '@/hotel/building/list'
import { heardIn } from '@/hotel/building/said'
import { dice } from '../core/play'

const NOW = Date.UTC(2026, 11, 24, 16, 20)
const start = newDraft('America/New_York')
const priced = (d: Draft): Draft => ({ ...d, name: 'Casa Nova', kinds: d.kinds.map((k, i) => ({ ...k, price: String(98 + 10 * i) })) })
const WHO: Who = { owner: 'Ana Sousa', email: 'ana@example.com', password: 'blue lamp over water' }
const listed = (d: Draft, text: string) => {
  const r = withList(d, readList(text))
  if (!r.ok) throw new Error(r.error)
  return r.value
}
const numbers = (d: Draft) => drawn(d).rooms.map(r => r.number)

describe('a building in one sentence', () => {
  const hear = (text: string) => heardIn(text, start.answers)
  it('understands the usual ways to say it', () => {
    expect(hear('3 floors, 14 rooms on each, corner building, pool')).toMatchObject({ answers: { form: 'corner', floors: 3, perFloor: 14, shared: ['reception', 'pool'] }, rooms: null, error: null, heard: ['3 floors', '14 rooms on each', 'corner', 'pool'] })
    for (const [text, floors, perFloor] of [
      ['two floors, 28 rooms per floor', 2, 28], ['five stories with 12 rooms a floor', 5, 12], ['4-storey hotel, each floor has 9 rooms', 4, 9], ['twenty-four floors, 20 per floor', 24, 20], ['3 x 14', 3, 14],
      ['3 floors each with 14 rooms', 3, 14], ['ground floor and 2 upper floors, 10 on each floor', 3, 10], ['single story motel, 12 rooms', 1, 12], ['42 rooms on 3 floors', 3, 14], ['We have 3 levels and 14 guest rooms on every level.', 3, 14], ['6 rooms', 1, 6], ['14 rooms each, 3 floors', 3, 14],
    ] as const)
      expect(hear(text).answers, text).toMatchObject({ floors, perFloor })
    expect(hear('a U-shaped hotel').answers.form).toBe('u')
    expect(hear('built around a courtyard, flat roof').answers).toMatchObject({ form: 'courtyard', roof: 'flat' })
    expect(hear('high-rise').answers.form).toBe('tower')
    expect(hear('L-shape').answers.form).toBe('corner')
    expect(hear('no reception, a restaurant and two meeting rooms').answers.shared).toEqual(['restaurant', 'hall'])
    expect(hear('without a pool').answers.shared).toEqual(['reception'])
  })
  it('says how many rooms there really are when they do not fill the floors', () => {
    const h = hear('40 rooms on 3 floors')
    expect(h).toMatchObject({ answers: { floors: 3, perFloor: 14 }, rooms: 40, heard: ['3 floors', '40 rooms'] })
    const d = only({ ...start, answers: h.answers }, h.rooms!)
    expect(drawn(d).rooms).toHaveLength(40)
    expect(drawn(d).out.map(r => r.number)).toEqual(['313', '314'])
  })
  it('changes nothing for words that say nothing, and refuses what does not fit', () => {
    expect(hear('')).toEqual({ answers: start.answers, rooms: null, heard: [], error: null })
    expect(hear('a lovely old place by the sea').answers).toEqual(start.answers)
    expect(hear('31 floors')).toMatchObject({ answers: { floors: 3 }, error: 'Floors can be at most 30.' })
    expect(hear('0 floors').error).toBe('Floors must be at least 1.')
    expect(hear('2 floors, 70 rooms on each').error).toBe('Rooms on each floor can be at most 60.')
    expect(hear('one floor with 90 rooms').error).toBe('At most 60 rooms fit on one floor.')
  })
  it('holds against any text', () => {
    const words = ['3', '0', '999999999999', 'floors', 'rooms', 'each', 'per', 'floor', 'x', 'corner', 'no', 'pool', 'flat', ',', '-', '٣', '🏨', 'ground floor plus']
    const d = dice(7)
    for (let i = 0; i < 3000; i++) {
      const text = Array.from({ length: d.int(0, 9) }, () => d.one(words)).join(' ')
      const h = hear(text)
      expect(h.answers.floors, text).toBeGreaterThan(0)
      expect(h.answers.floors, text).toBeLessThanOrEqual(30)
      expect(h.answers.perFloor, text).toBeLessThanOrEqual(60)
      expect(h.answers.perFloor, text).toBeGreaterThan(0)
    }
  })
})

describe('a pasted list', () => {
  it('reads what people have', () => {
    expect(readList('101 King\n102 King\n103, Two queens, $112\n\n104\tTwin\t98.50')).toEqual({
      rooms: [{ number: '101', kind: 'King' }, { number: '102', kind: 'King' }, { number: '103', kind: 'Two queens' }, { number: '104', kind: 'Twin' }],
      kinds: [{ name: 'King', price: '' }, { name: 'Two queens', price: '$112' }, { name: 'Twin', price: '98.50' }], unclear: [],
    })
    expect(readList('Room\tType\tRate\n101\tKing\t$98\n102\tking\t$98')).toMatchObject({ rooms: [{ number: '101', kind: 'King' }, { number: '102', kind: 'King' }], kinds: [{ name: 'King', price: '$98' }], unclear: [] })
    expect(readList('King: 101-104, 106\nSuite: 201').rooms.map(r => `${r.number} ${r.kind}`)).toEqual(['101 King', '102 King', '103 King', '104 King', '106 King', '201 Suite'])
    expect(readList('King 101-103\nSuite 4').rooms).toEqual([{ number: '101', kind: 'King' }, { number: '102', kind: 'King' }, { number: '103', kind: 'King' }, { number: 'Suite 4', kind: null }])
    expect(readList('101, 102, 103').rooms.map(r => r.number)).toEqual(['101', '102', '103'])
    expect(readList('101-103 Standard at $80').kinds).toEqual([{ name: 'Standard', price: '$80' }])
    expect(readList('101 2 queens\n102, 2 queens').rooms).toEqual([{ number: '101', kind: '2 queens' }, { number: '102', kind: '2 queens' }])
    expect(readList('Room 101 - King\nRoom 102 - King').rooms).toHaveLength(2)
    expect(readList('A101 King\nB207 King').rooms.map(r => r.number)).toEqual(['A101', 'B207'])
    expect(readList('Attic, King').rooms).toEqual([{ number: 'Attic', kind: 'King' }])
    for (const line of ['Suite 4, Suite, 220', 'Suite 4\tSuite\t220', 'Suite 4 - Suite - 220', 'Suite 4 | Suite | 220']) expect(readList(line), line).toEqual({ rooms: [{ number: 'Suite 4', kind: 'Suite' }], kinds: [{ name: 'Suite', price: '220' }], unclear: [] })
    expect(readList('Suite 4, 220').rooms).toEqual([{ number: 'Suite 4', kind: null }])
    expect(readList('Loft, Suite, 1,200').kinds).toEqual([{ name: 'Suite', price: '1,200' }])
    expect(readList('101, King, 1,200\n102, King').kinds).toEqual([{ name: 'King', price: '1,200' }])
    expect(readList('Deluxe 201 202 203').rooms.map(r => `${r.number} ${r.kind}`)).toEqual(['201 Deluxe', '202 Deluxe', '203 Deluxe'])
    expect(readList('101 102 103').rooms.map(r => r.number)).toEqual(['101', '102', '103'])
    expect(readList('101,102,103').rooms.map(r => r.number)).toEqual(['101', '102', '103'])
    expect(readList('King, 201, 202\nType 2: 301-303').rooms.map(r => `${r.number} ${r.kind}`)).toEqual(['201 King', '202 King', '301 Type 2', '302 Type 2', '303 Type 2'])
    expect(readList('King $98: 101-103').kinds).toEqual([{ name: 'King', price: '$98' }])
  })
  it('shows what it did not understand instead of guessing', () => {
    expect(readList('101 King\nask Maria about the others\n101 Twin').unclear).toEqual(['ask Maria about the others', '101 Twin'])
    expect(readList('').rooms).toEqual([])
  })
  it('makes the building as large as the list', () => {
    const d = listed(start, '101-112 King\n201-214 Twin\n401-403 Suite')
    expect(d.answers).toMatchObject({ floors: 3, perFloor: 14, numbers: null })
    expect(drawn(d).rooms).toHaveLength(29)
    expect(new Set(numbers(d)).size).toBe(29)
    expect(d.kinds.map(k => k.name)).toEqual(['King', 'Twin', 'Suite'])
    expect(drawn(d).rooms.filter(r => d.kinds.find(k => k.id === r.typeId)!.name === 'Twin').map(r => r.floor)).toEqual(Array(14).fill(2))
    expect(drawn(d).rooms.find(r => r.number === '401')!.floor).toBe(3)
  })
  it('sees when a list is only the usual way, and keeps the kinds of before', () => {
    const d = listed(kindSet(start, 'k1', { name: 'King', price: '120' }), '101-114 King\n201-214 King\n301-314 Queen')
    expect(d.answers.numbers).toEqual({ style: 'sides', lowest: 1 })
    expect(d.kinds.map(k => [k.id, k.name, k.price])).toEqual([['k1', 'King', '120'], ['k2', 'Queen', '']])
    expect(Object.values(d.own).every(o => o.kind === 'k2')).toBe(true)
    // Another way of counting and back again.
    const listedOnes = listed(start, '101-103\n105\n201-204')
    expect(listedOnes.answers.numbers).toBeNull()
    const other = { ...listedOnes, answers: { ...listedOnes.answers, numbers: { style: 'order' as const, lowest: 1 as const } } }
    expect(numbers(other)).not.toContain('105')
    expect(numbers({ ...other, answers: listedOnes.answers })).toContain('105')
    expect(numbers(withoutList(listedOnes))).toEqual(['101', '102', '103', '104', '201', '202', '203', '204'])
  })
  it('takes names without a floor in them, and refuses more than a building can have', () => {
    expect(numbers(listed(start, 'Suite 1\nSuite 2\nSuite 3\nSuite 4\nSuite 5')).sort()).toEqual(['Suite 1', 'Suite 2', 'Suite 3', 'Suite 4', 'Suite 5'])
    expect(withList(start, readList(''))).toEqual({ ok: false, error: 'There is no room number in it yet.' })
    expect(withList(start, readList('101-170'))).toEqual({ ok: false, error: 'The numbers name 70 rooms on one floor, and at most 60 fit there.' })
  })
  it('never loses a room, whatever the list', () => {
    const d = dice(11)
    for (let i = 0; i < 300; i++) {
      const lines = Array.from({ length: d.int(1, 60) }, () => `${d.one(['', 'A', 'B'])}${d.int(1, d.one([20, 999, 2999]))}${d.maybe(0.1) ? 'b' : ''} ${d.one(['King', 'Twin', '', 'Suite'])}`)
      const list = readList(lines.join('\n'))
      const r = withList({ ...start, answers: { ...start.answers, form: d.one(FORMS), shared: d.maybe(0.5) ? SHARED_PARTS : [] } }, list)
      if (!r.ok) continue
      expect(numbers(r.value).sort(), lines.join('|')).toEqual(list.rooms.map(x => x.number).sort())
      expect(r.value.kinds.length).toBeGreaterThan(0)
      expect(wrongAt(r.value, drawn(r.value), NUMBERS)).toBeNull()
    }
  })
})

describe('the hotel that is being set up', () => {
  it('begins with a hotel that could open right away', () => {
    expect(sizeText(drawn(start))).toBe('3 floors, 42 rooms')
    expect(numbers(start).slice(0, 4)).toEqual(['101', '102', '103', '104'])
    expect(lampOf(drawn(start))).toMatch(/^main\/2\/south\//)
    // On a corner building the wing that comes forward is the one beside the words.
    expect(lampOf(drawn({ ...start, answers: { ...start.answers, form: 'corner' } }))).not.toMatch(/^main\//)
    const d = priced(start)
    const r = setupOf(d, drawn(d), WHO, NOW)
    expect(r.ok && r.setup).toMatchObject({ name: 'Casa Nova', timezone: 'America/New_York', currency: 'USD', checkInFrom: 900, checkOutBy: 720, types: [{ name: 'Standard', beds: 'One double bed', sleeps: 2, price: 9800, cleanMinutes: 30 }], owner: 'Ana Sousa', email: 'ana@example.com' })
    expect(r.ok && r.setup.rooms).toHaveLength(42)
  })
  it('every shape, size and way of counting makes a hotel that the server takes', () => {
    for (const form of FORMS)
      for (const [floors, perFloor] of [[1, 1], [2, 3], [3, 14], [9, 37], [30, 60]] as const)
        for (const style of ['sides', 'order'] as const) {
          const d = priced({ ...start, answers: { form, floors, perFloor, roof: floors > 4 ? 'flat' : 'pitched', shared: SHARED_PARTS, numbers: { style, lowest: floors % 2 ? 0 : 1 } } })
          const r = setupOf(d, drawn(d), WHO, NOW)
          expect(r.ok ? '' : r.wrong.error, `${form} ${floors} x ${perFloor} ${style}`).toBe('')
          expect(lampOf(drawn(d))).not.toBeNull()
        }
  }, 30_000)
  it('counts on where rooms are only on one side of the corridor', () => {
    const small = { ...start, answers: { ...start.answers, floors: 1, perFloor: 4 } }
    expect(numbers(small)).toEqual(['101', '102', '103', '104'])
    expect(numbers({ ...small, answers: { ...small.answers, form: 'corner' } })).toEqual(['101', '102', '103', '104'])
  })
  it('rooms get other numbers, are left out and come back', () => {
    const room = drawn(start).roomNumbered('105')!
    const typed = numbered(start, room, '7a')
    expect(typed.ok && numbers(typed.value)).toContain('7a')
    expect(typed.ok && (r => r.ok && r.value.own)(numbered(typed.value, drawn(typed.value).roomNumbered('7a')!, ''))).toEqual({})
    expect(numbered(start, room, '!!').ok).toBe(false)
    const less = leftOut(start, [room.id])
    expect(numbers(less)).not.toContain('105')
    expect(drawn(less).out.map(r => r.number)).toEqual(['105'])
    expect(broughtBack(less, [room.id]).own).toEqual({})
    // It is still left out after the building was another one for a while.
    const other = { ...less, answers: { ...less.answers, floors: 2, form: 'u' as const } }
    expect(numbers({ ...other, answers: less.answers })).not.toContain('105')
  })
  it('finds two rooms with one number and says where they are', () => {
    const d = (r => (r.ok ? r.value : start))(numbered(start, drawn(start).roomNumbered('105')!, '106'))
    const plan = drawn(d)
    expect(wrongAt(d, plan, NUMBERS)).toMatchObject({ step: NUMBERS, error: 'Two rooms have the number 106.' })
    expect(wrongAt(d, plan, NUMBERS)!.rooms).toHaveLength(2)
    expect(wrongAt(leftOut(start, plan.rooms.map(r => r.id)), drawn(leftOut(start, plan.rooms.map(r => r.id))), NUMBERS)!.error).toBe('A hotel needs at least one room.')
  })
  it('kinds of rooms fill themselves in from their name', () => {
    expect(full({ ...start.kinds[0]!, name: 'Twin' })).toMatchObject({ beds: 'Two single beds', sleeps: '2', minutes: '30' })
    expect(full({ ...start.kinds[0]!, name: 'Family room', sleeps: '5' })).toMatchObject({ beds: 'One double and two single beds', sleeps: '5' })
    const two = withKind(priced(start), 'Suite')
    const rooms = askedFor(drawn(two), '301-304').rooms.map(r => r.id)
    expect(wrongAt(two, drawn(two), KINDS)).toMatchObject({ at: 1, field: 'price', error: 'What does Suite cost for one night?' })
    const both = kindSet(two, two.made, { price: '180' })
    expect(wrongAt(both, drawn(both), KINDS)).toMatchObject({ at: 1, field: 'rooms', error: 'No room is a Suite yet. Press the ones that are, or remove this kind.' })
    const done = given(both, rooms, two.made)
    expect(wrongAt(done, drawn(done), KINDS)).toBeNull()
    expect(kindText(done.kinds[1]!, 4, 'USD')).toBe('4 rooms, $180 a night')
    expect(askedFor(drawn(done), 'suite').rooms.map(r => r.number)).toEqual(['301', '302', '303', '304'])
    expect(given(done, rooms, 'k1').own).toEqual({})
    expect(drawn(withoutKind(done, two.made)).rooms.every(r => r.typeId === 'k1')).toBe(true)
    // The first one goes: its rooms belong to the next.
    expect(drawn(withoutKind(done, 'k1')).rooms.every(r => r.typeId === two.made)).toBe(true)
    expect(wrongKind(withKind(start, 'standard'), start.kinds[0]!).name).toBe('There are two kinds called standard.')
  })
  it('names the first thing that is missing, at the question it belongs to', () => {
    const now = (d: Draft, who = WHO) => (r => (r.ok ? null : [r.wrong.step, r.wrong.field, r.wrong.error]))(setupOf(d, drawn(d), who, NOW))
    expect(now(start)).toEqual([KINDS, 'price', 'What does Standard cost for one night?'])
    expect(now({ ...priced(start), name: ' ' })?.slice(0, 2)).toEqual([NAME, 'name'])
    expect(now({ ...priced(start), checkInFrom: null })).toEqual([NAME, 'checkInFrom', 'When can guests arrive?'])
    expect(now(priced(start), { ...WHO, email: 'ana' })?.slice(0, 2)).toEqual([KEEP, 'email'])
    expect(now(priced(start), { ...WHO, password: '' })).toEqual([KEEP, 'password', 'Choose a password.'])
    expect(now(priced(start), { ...WHO, password: 'casanova12' })).toEqual([KEEP, 'password', 'That password is too easy to guess.'])
    expect(now({ ...priced(start), kinds: [{ ...priced(start).kinds[0]!, price: '1,2,3' }] })?.slice(0, 2)).toEqual([KINDS, 'price'])
  })
})

it('guesses the currency from the time zone', () => {
  expect(zoneName('Asia/Calcutta')).toBe('Asia/Kolkata')
  for (const [zone, code] of [['Europe/Lisbon', 'EUR'], ['Asia/Kolkata', 'INR'], ['Asia/Calcutta', 'INR'], ['Australia/Perth', 'AUD'], ['America/Argentina/Salta', 'ARS'], ['America/Detroit', 'USD'], ['America/Toronto', 'CAD'], ['Europe/London', 'GBP'], ['UTC', 'USD']] as const) expect(currencyAt(zone), zone).toBe(code)
  for (const zone of zones()) expect(isCurrency(currencyAt(zone)) && isTimezone(zone), zone).toBe(true)
})
