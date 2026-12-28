// The Housekeeping page: who cleans what when, what it says about it, what a drop means, and what somebody who cleans sees on their phone.
import { expect, test } from 'vitest'
import { buildingFrom, numberOf, placesOf } from '@/core/building'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { newHotel } from '@/core/setup'
import { HotelState } from '@/core/state'
import { CLEAN, type Actor, type Clean, type Room } from '@/core/types'
import { dataFor } from '@/core/view'
import * as v from '@/hotel/screens/housekeeping/view'
import { AMIRA, demo, doAll, LENA, lively, must, NOW, worked } from '../core/kit'
import { Desk } from '../core/front'
import { dice } from '../core/play'

const JOEL: Actor = { id: 'joel', name: 'Joel', role: 'cleaner' }
const l = Look.at(demo(), NOW)
const lanes = v.lanesOf(l)
/** What the phone of a cleaner has. */
const phone = (h: HotelState, now = NOW) => Look.at(HotelState.from(dataFor('cleaner', h.data()), h.version), now)
const slot = (x: Look, n: string) => v.slotsOf(v.lanesOf(x)).find(j => j.room.number === n)!
/** Every sentence of the page. */
const words = (x: Look) => {
  const all = v.lanesOf(x)
  return [v.titleOf(x, all), v.restOf(x, all), ...all.map(v.loadOf), ...all.flatMap(o => o.slots.flatMap(j => [v.saysOf(x, j, o.staff), v.whoOf(x, j), v.timeOf(j, !!o.staff), v.nextStep(x, j)?.text ?? ''])), ...x.rooms.map(r => v.tonightOf(x, r, v.comingInto(x).get(r.id) ?? null))]
}
const mineWords = (x: Look, me: Actor) => {
  const { mine, then } = v.mineOf(x, me)
  return [...(mine ? [mine.says, mine.more, mine.go?.text ?? ''] : []), ...then.map(j => v.thenOf(x, j))]
}
const plain = (all: string[]) => all.forEach(t => expect(t).not.toMatch(/undefined|null|NaN|\bInfinity|\s\s|\s[.,]|\.\./))

test('the address says which list is seen, and nonsense in it is the timetable', () => {
  expect(['todo', 'clean', 'checked', 'all', 'x', '', undefined].map(v.tabOf)).toEqual(['todo', 'clean', 'checked', 'all', 'todo', 'todo', 'todo'])
})

test('every room that has to be cleaned stands on one list, once, in the order in which it is cleaned', () => {
  for (const x of [l, Look.at(lively(), NOW)]) {
    const all = v.lanesOf(x)
    const ids = v.slotsOf(all).map(j => j.room.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids].sort()).toEqual([...x.cleaners.flatMap(c => x.order(c.id)), ...x.withoutCleaner()].map(r => r.id).sort())
    for (const { staff, slots } of all) if (staff) for (const [i, j] of slots.entries()) if (i && !j.still && !slots[i - 1]!.still) expect(j.from).toBeGreaterThanOrEqual(slots[i - 1]!.to)
    // The lists beside the timetable have the rest.
    const n = Object.fromEntries(v.countsOf(x, all).map(c => [c.key, c.count]))
    for (const tab of ['todo', 'clean', 'checked', 'all'] as const) expect(v.linesOf(x, tab, all)).toHaveLength(n[tab] ?? 0)
    expect(n.all).toBe(x.rooms.length)
  }
})

test('the demo begins with one room that will be late, and says so in the same words everywhere', () => {
  expect(v.titleOf(l, lanes)).toBe('1 room will be late')
  expect(v.lateGuests(l).map(b => l.person(b))).toEqual(['Mei Tanaka'])
  expect(v.slotsOf(lanes).filter(j => j.late).map(j => j.room.number)).toEqual(['215'])
  expect(lanes.map(x => `${x.staff?.name ?? 'Nobody yet'}: ${v.loadOf(x)}`)).toEqual(['Amira: 7 rooms, until 3:50 pm', 'Joel: 7 rooms, until 4:07 pm', 'Nobody yet: 3 rooms, given out when guests leave'])
  expect(v.whoOf(l, slot(l, '215'))).toBe('Mei Tanaka, 1:00 pm, too late')
  expect(v.whoOf(l, slot(l, '116'))).toBe('Nora Pelletier leaves by 12:00 pm, then Greta Holm, 6:00 pm')
  expect(v.saysOf(l, slot(l, '118'), l.h.get('staff', 'amira')!)).toBe('118, Two queens. Amira cleans it now, until 11:40 am. Priya Nair, 1:30 pm.')
  expect(v.restSays(l, slot(l, '118'), l.h.get('staff', 'amira')!)).toBe('Amira cleans it now, until 11:40 am.')
  expect(v.restSays(l, slot(l, '215'), l.h.get('staff', 'amira')!)).toBe('Amira, 12:30 pm to 1:30 pm. Mei Tanaka, 1:00 pm, too late.')
  expect(v.restSays(l, slot(l, '116'), null)).toBe('Nobody has it yet. Nora Pelletier leaves by 12:00 pm, then Greta Holm, 6:00 pm.')
  expect(v.restOf(l, lanes)).toBe('17 rooms to clean. The last one is ready about 4:07 pm. Nobody waits for 3 of them.')
  plain(words(l))
})

test('the hours show now and everything that is planned, also early in the morning and late', () => {
  for (const [hour, h] of [[4.1, demo()], [7, demo()], [11.4, demo()], [16.9, demo()], [23.5, demo()], [11, lively()]] as const) {
    const x = Look.at(h, NOW + (hour - 11.33) * 3_600_000)
    const all = v.lanesOf(x)
    const scale = v.scaleOf(x, all)
    const hours = v.hoursOf(scale)
    expect(scale.to % 60).toBe(0)
    expect(scale.to - scale.from).toBeGreaterThanOrEqual(180)
    expect(hours.length).toBeGreaterThanOrEqual(2)
    expect(hours.length).toBeLessThanOrEqual(14)
    // What somebody is cleaning may have begun before the hours that are drawn.
    for (const j of all.flatMap(o => (o.staff ? o.slots : []))) if (!j.over) expect([j.now ? scale.from : j.from, j.to].every(m => m >= scale.from && m <= scale.to), `${hour} ${j.room.number}`).toBe(true)
    expect([v.placeOf(scale, scale.from - 50), v.placeOf(scale, scale.from), v.placeOf(scale, scale.to), v.placeOf(scale, scale.to + 50)]).toEqual([0, 0, 1, 1])
  }
})

test('a drop says before what it means after, for everybody who waits', () => {
  const try_ = (n: string, staff: string | null, first: boolean) => {
    const room = l.roomNumbered(n)!
    // The first way that is possible, like the hand does it.
    const o = v.waysTo(room, { staff, first }).map(steps => doAll(demo(), steps)).find(o => o.ok)
    if (!o?.ok) return ''
    const then = Look.at(o.state, NOW)
    return v.meansOf(l, then, then.room(room.id)!)
  }
  expect(try_('215', 'amira', true)).toBe('215 is then ready at 12:40 pm. Mei Tanaka comes at 1:00 pm.')
  expect(try_('215', 'joel', true)).toBe('215 is then ready at 12:45 pm. Mei Tanaka comes at 1:00 pm.')
  expect(try_('215', null, false)).toBe('Nobody cleans it then. Mei Tanaka comes at 1:00 pm.')
  expect(try_('101', 'amira', true)).toMatch(/^101 is then ready at .*\.$/)
  // It is there already.
  expect(v.waysTo(l.roomNumbered('215')!, { staff: 'amira', first: false })).toEqual([])
  expect(v.waysTo(l.roomNumbered('103')!, { staff: null, first: true })).toEqual([])
  // The first room of a list cannot come before itself, but it can still go to that list.
  expect(v.waysTo(l.roomNumbered('220')!, { staff: 'amira', first: true }).map(w => w.map(s => s.job))).toEqual([['cleaner', 'cleanFirst'], ['cleaner']])
})

test('sharing out gives every room to somebody, and nobody gets all of it', () => {
  const none = must(doAll(demo(), v.slotsOf(lanes).filter(j => !j.now && l.cleanerOf(j.room)).map(j => step('cleaner', { room: j.room.id, staff: null })))).state
  const before = Look.at(none, NOW)
  const steps = v.shareOut(before, v.lanesOf(before))
  expect(steps.length).toBe(before.withoutCleaner().length)
  const can = steps.filter(s => !v.whyNotGive(before, before.room((s.args as { room: string }).room)!, (s.args as { staff: string }).staff, LENA))
  const after = Look.at(must(doAll(none, can)).state, NOW)
  const loads = after.cleaners.map(c => after.order(c.id).length)
  expect(Math.max(...loads) - Math.min(...loads)).toBeLessThan(5)
  expect(after.withoutCleaner().length).toBe(steps.length - can.length)
  // Nobody is here today: there is nobody to give them to.
  const alone = Look.at(must(doAll(demo(), [step('shift', { staff: 'amira', here: false }), step('shift', { staff: 'joel', here: false })])).state, NOW)
  expect(v.shareOut(alone, v.lanesOf(alone))).toEqual([])
  expect(v.awayToday(alone).map(s => s.name)).toEqual(['Amira', 'Joel'])
})

test('several rooms at once: what can be done is done, and the rest is said in one sentence', () => {
  const r = (...n: string[]) => n.map(x => l.roomNumbered(x)!)
  const mark = (all: Room[], to: Clean) => v.forAll(all, x => v.whyNot(l, x, to, LENA), x => step('clean', { room: x.id, to }))
  expect(mark(r('215', '205'), 'clean')).toMatchObject({ left: '', steps: [{ job: 'clean' }, { job: 'clean' }] })
  expect(mark(r('102', '104'), 'clean')).toEqual({ steps: [], left: 'They are already like that.' })
  expect(mark(r('102', '104', '215'), 'clean')).toMatchObject({ steps: [{ job: 'clean' }], left: '2 of them stay as they are.' })
  expect(mark(r('102'), 'clean').left).toBe('102 is already marked "clean".')
  const give = v.forAll(r('102', '104'), x => v.whyNotGive(l, x, null, LENA), x => step('cleaner', { room: x.id, staff: null }))
  expect(give).toEqual({ steps: [], left: 'They are on no list.' })
  // Every state of every room: either it can be done, or there is a reason.
  for (const room of l.rooms) for (const to of v.STATES) expect(v.whyNot(l, room, to, LENA) === '').toBe(doAll(demo(), [step('clean', { room: room.id, to })]).ok)
})

test('a quiet day, a day without cleaners, and the evening have their own words', () => {
  const d = new Desk()
  const says = () => [v.titleOf(d.l, v.lanesOf(d.l)), v.restOf(d.l, v.lanesOf(d.l))]
  expect(says()).toEqual(['Every room is clean', 'Nobody leaves today or tomorrow.'])
  const ida = d.guest('Ida Bell', 'r1', 0, 1)
  expect(says()).toEqual(['Every room is clean', 'Tomorrow 1 guest leaves.'])
  d.time(1, 9)
  d.do('newDay', {})
  expect(says()[1]).toMatch(/^(Next: 1, when Ida Bell leaves by 1\d:00 [ap]m\.|1 room to clean\..*)$/)
  d.do('checkOut', { booking: ida, unused: 'keep', owes: 'Pays by bank' })
  expect(says()).toEqual(['Every room is on time', expect.stringMatching(/^1 room to clean\. The last one is ready about .*\. Nobody waits for them today\.$/)])
  d.time(1, 20)
  expect(says()).toEqual(['1 room left for tomorrow', 'Cleaning ended at 5:00 pm. It goes on new lists in the morning.'])
  d.time(1, 10)
  for (const staff of ['amira', 'joel']) d.do('shift', { staff, here: false })
  plain(words(d.l))
  expect(v.loadOf(v.lanesOf(d.l).find(x => !x.staff)!)).toBe('1 room')
})

test('a hotel where nobody has a list says what is to clean, and lets whoever did it say so', () => {
  const alone = (h: HotelState) => Look.at(HotelState.from({ ...h.data(), staff: h.all('staff').filter(s => s.role !== 'cleaner'), rooms: h.all('rooms').map(r => ({ ...r, cleanerId: null, clean: r.clean === 'cleaning' ? ('dirty' as const) : r.clean })) }, 1), NOW)
  const x = alone(demo())
  const all = v.lanesOf(x)
  const n = v.slotsOf(all).length
  expect([v.titleOf(x, all), v.restOf(x, all)]).toEqual([`${n} rooms to clean`, 'Nobody cleans here yet. A colleague who does gets a list of their own, and every room its time.'])
  for (const j of v.slotsOf(all)) {
    const next = v.nextStep(x, j)
    // Its guest has to leave first.
    if (!next) expect(j.inside).not.toBe(null)
    else expect([next.text, doAll(x.h, next.steps).ok]).toEqual(['It is clean', true])
  }
  plain(words(x))
  const tidy = alone(lively().with([]))
  expect(v.titleOf(tidy, v.lanesOf(tidy))).toMatch(/^\d rooms to clean$/)
})

test('two guests with the same name: the room beside them says which one it is', () => {
  const d = new Desk()
  d.guest('Ana Silva', 'r1', 0, 1)
  d.guest('Ana Silva', 'r2', 0, 2)
  d.book('Ana Silva', 'r1', 1, 2)
  d.time(1, 9)
  d.do('newDay', {})
  for (const t of words(d.l)) expect(t).not.toContain('(')
  expect(v.whoOf(d.l, slot(d.l, '1'))).toMatch(/^Ana Silva leaves by .*, then Ana Silva, /)
})

test('the phone of somebody who cleans says what comes now, and never who the guest is', () => {
  const mine = phone(demo())
  const names = l.h.all('guests').flatMap(g => g.name.split(' ')).filter(n => n.length > 3)
  const check = (x: Look, me: Actor) => {
    const all = mineWords(x, me)
    plain(all)
    for (const t of all) for (const n of names) expect(t.includes(n), `${t} (${n})`).toBe(false)
  }
  expect(v.mineOf(mine, AMIRA)).toMatchObject({ mine: { slot: { room: { number: '118' } }, says: 'The next guest comes at 1:30 pm, 2\u00a0people.', more: '', go: { text: '118 is clean', to: 'clean' }, empty: false } })
  // A whole day: whatever the button says is done, until nothing is left.
  let h = demo()
  const seen: string[] = []
  const all = l.order('amira').length
  for (let i = 0; i < 60; i++) {
    const x = phone(h)
    check(x, AMIRA)
    const { mine: m } = v.mineOf(x, AMIRA)
    if (!m) break
    seen.push(m.slot.room.number)
    const s: Step[] = m.go ? [step('clean', { room: m.slot.room.id, to: m.go.to })] : [step('cleaner', { room: m.slot.room.id, staff: 'joel' })]
    h = must(doAll(h, s, { by: m.go ? AMIRA : LENA })).state
  }
  expect(v.mineOf(phone(h), AMIRA)).toEqual({ mine: null, then: [] })
  expect(new Set(seen).size).toBe(all)
  expect(v.mineOf(mine, { id: 'nobody', name: 'X', role: 'cleaner' })).toEqual({ mine: null, then: [] })
})

test('a room with somebody in it says who has to do something first', () => {
  const d = new Desk()
  const ida = d.guest('Ida Bell', 'r1', 0, 1)
  d.book('Per Lund', 'r1', 1, 2, { eta: 900, people: 2 })
  d.time(1, 9)
  d.do('newDay', {})
  if (d.l.room('r1')!.cleanerId !== 'amira') d.do('cleaner', { room: 'r1', staff: 'amira' })
  const says = () => v.mineOf(phone(d.h, d.now), AMIRA).mine!
  expect(says()).toMatchObject({ go: null, empty: true, says: expect.stringMatching(/^The guest leaves by \d+:00 [ap]m\.$/), more: 'Then a guest comes at 3:00 pm, 2\u00a0people.' })
  d.time(1, 14)
  expect(says().says).toMatch(/^The guest should have left at/)
  expect(says().go).toBe(null)
  d.do('checkOut', { booking: ida, unused: 'keep', owes: 'Pays by bank' })
  expect(says()).toMatchObject({ go: { text: 'Start 1', to: 'cleaning' }, says: 'The next guest comes at 3:00 pm, 2\u00a0people.' })
  const per = d.l.bookingNumbered('1002')!
  d.do('waits', { booking: per.id, on: true })
  expect(says().says).toBe('A guest is waiting since 2:00 pm, 2\u00a0people.')
  expect(v.titleOf(d.l, v.lanesOf(d.l))).toBe('1 room will be late')
  expect(v.comesShort(d.l, d.l.booking(per.id)!)).toBe('waits')
})

test('when two people press at the same time, the one who was slower reads who was faster', () => {
  const room = l.roomNumbered('215')!
  const after = (by: Actor, ...to: Clean[]) => phone(must(doAll(demo(), [step('clean', { room: l.roomNumbered('126')!.id, to: 'clean' }), step('cleaner', { room: room.id, staff: by.id }), ...to.map(x => step('clean', { room: room.id, to: x }))], { by: LENA })).state)
  expect(v.lostTo(after(JOEL, 'cleaning'), room.id, AMIRA)).toBe('Joel has already started 215.')
  expect(v.lostTo(after(JOEL, 'cleaning', 'clean'), room.id, AMIRA)).toMatch(/^(Joel|Lena Ortiz|Somebody) marked 215 as clean before you\.$/)
  expect(v.lostTo(phone(demo()), room.id, AMIRA)).toBe('215 was changed by somebody else a moment ago.')
  expect(v.lostTo(l, 'x', AMIRA)).toBe('')
})

test('the second look: only where the hotel wants it, and never by the person who cleaned', () => {
  expect(v.toCheck(l, AMIRA)).toEqual([])
  const h = must(doAll(demo(), [step('setHotel', { secondLook: true })])).state
  const x = phone(h)
  const mine = v.toCheck(x, AMIRA)
  expect(mine.length).toBeGreaterThan(0)
  for (const r of mine) expect(doAll(h, [step('clean', { room: r.id, to: 'checked' })], { by: AMIRA }).ok, r.number).toBe(true)
  const own = must(doAll(h, [step('clean', { room: l.roomNumbered('118')!.id, to: 'clean' })], { by: AMIRA })).state
  const at = (me: Actor) => v.toCheck(phone(own), me).some(r => r.number === '118')
  expect([at(AMIRA), at(JOEL)]).toEqual([false, true])
  expect(v.countsOf(l, lanes).map(c => c.key)).toEqual(['todo', 'clean', 'checked', 'all'])
  const lo = Look.at(lively(), NOW)
  expect(v.countsOf(lo, v.lanesOf(lo)).map(c => c.key)).toEqual(['todo', 'clean', 'all'])
})

test('whatever happens in the rooms, the page keeps its words together', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = dice(seed)
    let h = seed % 2 ? demo() : lively()
    let now = NOW
    for (let turn = 0; turn < 40; turn++) {
      now += r.int(0, 25) * 60_000
      const x = Look.at(h, now)
      const room = r.one(x.rooms)
      const who = r.one(['amira', 'joel'])
      const s = r.one<Step[]>([
        [step('clean', { room: room.id, to: r.one(v.STATES) })],
        ...v.waysTo(room, { staff: r.one([who, null]), first: r.int(0, 1) === 1 }),
        [step('shift', { staff: who, here: r.int(0, 1) === 1 })],
        [step('dnd', { room: room.id, on: r.int(0, 1) === 1 })],
        [step('notice', { room: room.id, kind: r.one(['inside', 'empty'] as const), text: '' })],
        [step('block', { room: room.id, from: x.today, to: x.today + 2, why: 'Paint' })],
        ...x.leaving().slice(0, 1).map(b => [step('checkOut', { booking: b.id, unused: 'keep' as const, owes: 'Pays by bank' })]),
        ...x.arriving().slice(0, 1).map(b => [step('waits', { booking: b.id, on: b.waitingSince === null })]),
      ])
      const o = run(h, s, { now, by: LENA, seed: `${seed}.${turn}`, via: 'hand' })
      if (!o.ok) continue
      h = o.state
      const y = Look.at(h, now)
      const all = v.lanesOf(y)
      plain(words(y))
      for (const me of [AMIRA, JOEL]) plain(mineWords(phone(h, now), me))
      const late = v.lateGuests(y)
      expect(v.titleOf(y, all).endsWith('will be late')).toBe(late.length > 0)
      for (const j of v.slotsOf(all)) if (j.late) expect(late).toContain(j.next)
      for (const r of y.rooms) expect(CLEAN[r.clean]).toBeTruthy()
    }
  }
}, 60_000)

test('with 300 rooms and ten people who clean, the page is worked out in a few milliseconds', () => {
  const building = buildingFrom({ form: 'corner', floors: 5, roomsPerFloor: 60, roof: 'flat', shared: ['reception'] })
  const made = newHotel('h-large', {
    name: 'Large', timezone: 'America/New_York', currency: 'USD', checkInFrom: 900, checkOutBy: 660, building, owner: 'Lena Ortiz', email: 'lena@example.com',
    types: [{ name: 'Small', beds: '1 bed', sleeps: 2, price: 10_000, cleanMinutes: 25 }],
    rooms: placesOf(building).map(p => ({ number: numberOf(p), type: 0, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })),
  }, NOW)
  if (!made.ok) throw new Error(made.error)
  const { data } = made.value
  const staff = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `Cleaner ${i}`, role: 'cleaner' as const, email: '', active: true, awayOn: null }))
  const h = HotelState.from({ ...data, staff: [...data.staff, ...staff], rooms: data.rooms.map((r, i) => ({ ...r, clean: 'dirty' as const, cleanerId: `c${i % 10}`, cleanOrder: i })) }, 1)
  const ms = [1, 2, 3, 4, 5].map(i => {
    const x = Look.at(h.fork(i + 1), NOW + i)
    const start = worked()
    const all = v.lanesOf(x)
    v.scaleOf(x, all)
    words(x)
    v.countsOf(x, all)
    return worked() - start
  })
  expect(v.slotsOf(v.lanesOf(Look.at(h, NOW)))).toHaveLength(300)
  expect(Math.min(...ms)).toBeLessThan(40)
})
