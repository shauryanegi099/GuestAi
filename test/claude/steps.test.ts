// What Claude writes becomes the steps the program knows, or is refused with a reason. Never something in between.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { jobsFor, personJobs, stepShapes, toStep, Unclear } from '@/ai/claude/steps'
import { iso } from '@/core/days'
import { JOBS, step, type JobName, type Step } from '@/core/jobs'
import { taxesNow } from '@/core/jobs/costs'
import { Look } from '@/core/look'
import { amountText } from '@/core/money'
import { run } from '@/core/run'
import { percentText } from '@/core/tax'
import { sameName } from '@/core/words'
import { AMIRA, book, demo, LENA, lively, MARCO, NOW, text, tiny } from '../core/kit'
import { anyStep, dice } from '../core/play'

const l = Look.at(demo(), NOW)
const two = (n: number) => String(n).padStart(2, '0')
/** How a person would write a real step. null when it is about something that has no name. */
function written(l: Look, s: Step): Record<string, unknown> | null {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(s.args as Record<string, unknown>)) {
    if (v === null || v === undefined || typeof v === 'boolean') {
      out[k] = v
      continue
    }
    const ref = (b: { ref: number } | null | undefined) => (b ? `#${b.ref}` : null)
    if (['booking'].includes(k) || (s.job === 'swapRooms' && (k === 'a' || k === 'b'))) out[k] = ref(l.booking(v as string))
    else if (k === 'guest') out[k] = ref(l.h.by('bookings', 'guest', v as string)[0])
    else if (k === 'room') out[k] = l.room(v as string)?.retired === false ? l.room(v as string)!.number : null
    else if (k === 'type') out[k] = l.h.get('types', v as string)?.name ?? null
    else if (k === 'staff') out[k] = l.h.get('staff', v as string)?.active ? l.h.get('staff', v as string)!.name : null
    else if (k === 'tax' || k === 'extra') {
      const all: readonly { id: string; name: string }[] = k === 'tax' ? taxesNow(l) : l.hotel.extras
      const its = all.find(x => x.id === v)
      // Two that share a name cannot be told apart by it. Then the newer one is meant.
      out[k] = its && all.findLast(x => sameName(x.name, its.name)) === its ? its.name : null
    } else if (s.job === 'setTax' && k === 'amount') out[k] = (s.args as { per: string }).per === 'percent' ? percentText(v as number).replace('%', '') : amountText(v as number, l.hotel.currency)
    else if ((k === 'from' || k === 'to' || k === 'until') && typeof v === 'number') out[k] = iso(v)
    else if (s.job === 'agree' && k === 'nights') out[k] = (v as number[]).map(iso)
    else if (s.job === 'agree' && k === 'cents') out['price'] = amountText(v as number, l.hotel.currency)
    else if (k === 'cents' || k === 'fee' || (k === 'price' && typeof v === 'number')) out[k] = amountText(v as number, l.hotel.currency)
    else if (['eta', 'leaveBy', 'checkInFrom', 'checkOutBy', 'cleanFrom', 'cleanUntil'].includes(k)) out[k] = `${two(Math.floor((v as number) / 60) % 24)}:${two((v as number) % 60)}`
    else out[k] = v
    if (out[k] === null) return null
  }
  return out
}

describe('what Claude can plan', () => {
  it('is described completely, for everybody', () => {
    for (const role of ['manager', 'desk', 'cleaner'] as const) {
      const shapes = stepShapes(role)
      expect(shapes).toHaveLength(jobsFor(role).length)
      for (const s of shapes as { description: string; properties: { job: { const: JobName }; args: { properties: Record<string, Record<string, unknown>>; required: string[] } } }[]) {
        const { job, args } = s.properties
        expect(s.description.length, job.const).toBeGreaterThan(20)
        for (const [k, p] of Object.entries(args.properties)) {
          const where = `${job.const}.${k}`
          expect(!!p['enum'] || !!p['type'], where).toBe(true)
          expect(Object.keys(p).filter(x => !['enum', 'type', 'items', 'description', 'additionalProperties'].includes(x)), where).toEqual([])
          if (p['type'] === 'array') expect((p['items'] as { type?: string }).type, where).toBe('string')
          // Numbers inside the program are cents, minutes and days. Claude must never see such a detail as a bare number.
          if (p['type'] === 'integer' || p['type'] === 'number') expect(['people', 'nights', 'sleeps', 'cleanMinutes', 'serviceEvery', 'count', 'most', 'floors', 'rooms_per_floor'], where).toContain(k)
        }
        for (const k of args.required) expect(args.properties, job.const).toHaveProperty(k)
      }
    }
  })
  it('leaves out what only a person can do', () => {
    for (const role of ['manager', 'desk', 'cleaner'] as const) for (const n of jobsFor(role)) expect(JOBS[n].personOnly, n).toBeFalsy()
    expect(jobsFor('desk')).not.toContain('setHotel')
    expect(jobsFor('cleaner').sort()).toEqual((Object.keys(JOBS) as JobName[]).filter(n => (JOBS[n].who as readonly string[]).includes('cleaner') && !JOBS[n].personOnly).sort())
    expect(personJobs('desk')).toEqual([])
    expect(personJobs('manager')).toEqual(['Change what Guest AI may do', 'Bring bookings over'])
    for (const job of ['setRule', 'newDay', 'bring', 'constructor', '__proto__', 'nothing']) expect(() => toStep(l, 'manager', { job, args: {} }), job).toThrow(Unclear)
  })
})

describe('what Claude writes', () => {
  it('means exactly the step it describes', () => {
    let seen = 0
    const jobs = new Set<string>()
    for (const h of [demo(), lively()]) {
      const l = Look.at(h, NOW)
      const d = dice(11)
      for (let i = 0; i < 4000; i++) {
        const s = anyStep(l, d)
        if (!jobsFor('manager').includes(s.job) || s.job === 'setPrice' || s.job === 'minStay' || s.job === 'addRooms' || s.job === 'setBuilding') continue
        const raw = written(l, s)
        if (!raw) continue
        // An hour before the hotel day starts can only mean the night after.
        const { eta } = s.args as { eta?: number | null }
        if (typeof eta === 'number' && (eta < l.hotel.dayStarts || eta >= 1440 + l.hotel.dayStarts)) continue
        let back: Step
        try {
          back = toStep(l, 'manager', JSON.parse(JSON.stringify({ job: s.job, args: raw })) as { job: string; args: Record<string, unknown> })
        } catch (e) {
          // Amounts that nobody can pay are refused a little earlier than by the job.
          expect(e, JSON.stringify(s)).toBeInstanceOf(Unclear)
          expect(run(h, [s], { now: NOW, by: LENA, seed: 'x', via: 'ai' }).ok, `${JSON.stringify(s)} ${String(e)}`).toBe(false)
          continue
        }
        expect(back).toEqual(JSON.parse(JSON.stringify(s)))
        seen++
        jobs.add(s.job)
      }
    }
    expect(seen).toBeGreaterThan(4000)
    expect(jobs.size).toBeGreaterThan(30)
  })
  it('can point to a booking that an earlier step makes', () => {
    const h = tiny()
    const t = Look.at(h, NOW)
    const steps = [
      toStep(t, 'desk', { job: 'newBooking', args: { name: 'Ann Lee', email: 'ann@example.com', type: 'small', from: iso(t.today), to: iso(t.today + 2), people: 2, room: '1' } }),
      toStep(t, 'desk', { job: 'charge', args: { booking: 'step 1', text: 'Breakfast', cents: '12.50' } }),
      // The rest of the stay, in another room.
      toStep(t, 'desk', { job: 'newBooking', args: { guest: 'step 1', name: '', type: 'big', from: iso(t.today + 2), to: iso(t.today + 3), people: 2 } }),
    ]
    const o = run(h, steps, { now: NOW, by: MARCO, seed: 'x', via: 'ai' })
    if (!o.ok) throw new Error(o.error)
    expect(o.state.all('guests')).toMatchObject([{ name: 'Ann Lee', email: 'ann@example.com' }])
    expect(o.state.all('bookings')).toHaveLength(2)
    expect(o.state.all('lines')).toMatchObject([{ text: 'Breakfast', cents: 12_50, bookingId: o.done[0]!.made }])
    expect(() => toStep(t, 'desk', { job: 'editGuest', args: { guest: 'step 1', email: 'ann@example.com' } })).toThrow('Give the details of a new guest in newBooking itself.')
  })
  it('is refused with a reason when it cannot be right', () => {
    const b = l.staying()[0]!
    const no = (job: string, args: Record<string, unknown>, role: 'manager' | 'desk' | 'cleaner' = 'manager') => {
      try {
        return `(taken: ${JSON.stringify(toStep(l, role, { job, args }))})`
      } catch (e) {
        if (!(e instanceof Unclear)) throw e
        return e.message
      }
    }
    expect(no('moveGuest', { booking: '#1', room: '118' })).toBe('There is no booking #1. Find the guest first.')
    expect(no('moveGuest', { booking: l.name(b), room: '118' })).toBe(`There is no booking ${l.name(b)}. Find the guest first.`)
    expect(no('moveGuest', { booking: b.id, room: '118' })).toMatch(/^There is no booking/)
    expect(no('moveGuest', { booking: `#${b.ref}`, room: '999' })).toBe('There is no room 999.')
    expect(no('moveGuest', { booking: `#${b.ref}` })).toBe('moveGuest needs room.')
    expect(no('moveGuest', { booking: `#${b.ref}`, room: '118', why: 'noise' })).toBe('moveGuest has no detail "why". It has booking, room and price.')
    expect(no('moveGuest', { booking: { ref: b.ref }, room: '118' })).toBe('booking: Booking number.')
    expect(no('moveGuest', { booking: `#${b.ref}`, room: '118', constructor: 1 })).toMatch(/^moveGuest has no detail "constructor"/)
    expect(no('changeDates', { booking: b.ref, to: '2027-02-30' })).toBe('2027-02-30 is not a date. Write it like 2026-12-24.')
    expect(no('changeDates', { booking: b.ref, to: 'tomorrow' })).toMatch(/is not a date/)
    expect(no('charge', { booking: b.ref, text: 'Taxi', cents: 'a lot' })).toMatch(/digits/)
    expect(no('charge', { booking: b.ref, text: 'Taxi', cents: '-5' })).toBe('Enter an amount above zero.')
    expect(no('charge', { booking: b.ref, text: 'Taxi', cents: '1.234' })).toBe('Write the amount like 1,200.50.')
    expect(no('editBooking', { booking: b.ref, leaveBy: '25:00' })).toBe('25:00 is not a time. Write it like 14:30.')
    expect(no('editBooking', { booking: b.ref, leaveBy: '2 pm' })).toMatch(/is not a time/)
    expect(no('cleaner', { room: '118', staff: 'Bob' })).toBe('Nobody called Bob works here.')
    expect(no('newBooking', { name: 'A B', type: 'Suite', from: '2026-12-24', to: '2026-12-25', people: 1 })).toBe('There is no room type "Suite". There is King, Two queens and Corner king.')
    expect(no('moveGuest', { booking: `#${b.ref}`, room: '118' }, 'cleaner')).toBe('moveGuest is not something you can plan here.')
    expect(no('setPrice', { types: ['King'], from: '2026-12-24', until: '2026-12-24' })).toBe('Give either price or change.')
    expect(no('setPrice', { types: ['King'], from: '2026-12-24', until: '2026-12-20', price: '90' })).toBe('until is before from.')
    expect(no('setPrice', { types: ['King'], from: '2026-12-24', until: '2026-12-24', only: ['mon'], price: '90' })).toBe('None of those nights is on that day of the week.')
    expect(no('setPrice', { types: ['King'], from: '2026-12-24', until: '2026-12-24', change: '10' })).toBe('change is like "+10%", "-15%" or "+20.00".')
    expect(no('setPrice', { types: ['King'], from: '2026-12-24', until: '2030-12-24', price: '90' })).toBe('That is too many nights.')
    expect(no('minStay', { types: ['King'], from: '2026-12-24', until: '2026-12-24', nights: 'two' })).toMatch(/^minStay: nights is not right/)
    expect(no('setPrice', { types: [], from: '2026-12-24', until: '2026-12-24', price: '90' })).toMatch(/^setPrice: types is not right/)
    expect(no('agree', { booking: b.ref, price: '-5' })).toBe('Enter an amount above zero.')
    expect(no('agree', { booking: b.ref, price: '90', nights: ['tomorrow'] })).toMatch(/is not a date/)
    expect(no('setHotel', { cleanFrom: '8' })).toBe('8 is not a time. Write it like 14:30.')
  })
  it('never becomes anything but a step or a refusal, whatever it is', async () => {
    const d = l.staying()[0]!
    await fc.assert(fc.property(fc.constantFrom(...jobsFor('manager')), fc.dictionary(fc.constantFrom('booking', 'room', 'type', 'staff', 'from', 'to', 'cents', 'fee', 'eta', 'text', 'why', 'types', 'until', 'only', 'price', 'change', 'nights', 'facts', 'guest', 'people'), fc.oneof(fc.string(), fc.integer(), fc.constantFrom<unknown>(null, true, [], {}, ['all'], `#${d.ref}`, '118', 'King', '2026-12-26', '12.50', '14:00', 'Amira', 'step 1', 'step 99', ['mon'], '+10%'), fc.anything())), (job, args) => {
      let s: Step
      try {
        s = toStep(l, 'manager', { job, args })
      } catch (e) {
        return e instanceof Unclear && e.message.length > 5 && e.message.length < 4000
      }
      // The job checks the rest, and never breaks.
      const o = run(l.h, [s], { now: NOW, by: LENA, seed: 'x', via: 'ai' })
      return o.ok || o.error.length > 0
    }), { numRuns: 4000 })
  })
  it('finds a colleague by one of their names, unless two have it', () => {
    let h = tiny()
    h = h.with([{ t: 'staff', id: 'amira2', was: null, now: { ...h.get('staff', 'amira')!, id: 'amira2', name: 'Amira Haddad' } }, { t: 'staff', id: 'jo', was: null, now: { ...h.get('staff', 'joel')!, id: 'jo', name: 'Joel Kern' } }, { t: 'staff', id: 'gone', was: null, now: { ...h.get('staff', 'joel')!, id: 'gone', name: 'Paul Kern', active: false } }])
    const t = Look.at(h, NOW)
    const who = (staff: string) => (toStep(t, 'desk', { job: 'cleaner', args: { room: '1', staff } }).args as { staff: string }).staff
    expect(who('amira')).toBe('amira')
    expect(who('haddad')).toBe('amira2')
    expect(who('Joel Kern')).toBe('jo')
    expect(() => who('Paul')).toThrow('Nobody called Paul works here.')
    h = h.with([{ t: 'staff', id: 'z', was: null, now: { ...h.get('staff', 'joel')!, id: 'z', name: 'Mina Haddad' } }])
    expect(() => toStep(Look.at(h, NOW), 'desk', { job: 'cleaner', args: { room: '1', staff: 'Haddad' } })).toThrow('More than one colleague is called Haddad.')
    expect(AMIRA.role).toBe('cleaner')
  })
})

describe('prices and shortest stays', () => {
  const cells = (args: Record<string, unknown>) => (toStep(l, 'manager', { job: 'setPrice', args }).args as { cells: { type: string; day: number; cents: number | null }[] }).cells
  const [king, queens] = [l.types.find(t => t.name === 'King')!, l.types.find(t => t.name === 'Two queens')!]
  it('covers exactly the nights and types that were named', () => {
    expect(cells({ types: ['king'], from: '2026-12-24', until: '2026-12-26', price: '120' })).toEqual([0, 1, 2].map(i => ({ type: king.id, day: l.today + i, cents: 120_00 })))
    // 25 and 26 December 2026 are a Friday and a Saturday, 1 and 2 January 2027 as well.
    expect(cells({ types: ['King', 'Two queens'], from: '2026-12-24', until: '2027-01-02', only: ['fri', 'sat'], price: '99.50' })).toEqual([king, queens].flatMap(t => [1, 2, 8, 9].map(i => ({ type: t.id, day: l.today + i, cents: 99_50 }))))
    expect(new Set(cells({ types: ['all'], from: '2026-12-24', until: '2026-12-24', price: null }).map(c => c.type)).size).toBe(l.types.length)
    expect(cells({ types: ['King'], from: '2026-12-24', until: '2026-12-24', price: null })[0]!.cents).toBeNull()
  })
  it('counts a change from the price of each night, in whole amounts', () => {
    const [a, b] = cells({ types: ['King'], from: '2026-12-24', until: '2026-12-25', change: '+10%' })
    expect([l.price(king.id, l.today), l.price(king.id, l.today + 1)]).toEqual([98_00, 113_00])
    expect([a!.cents, b!.cents]).toEqual([108_00, 124_00])
    expect(cells({ types: ['King'], from: '2026-12-24', until: '2026-12-24', change: '-15%' })[0]!.cents).toBe(83_00)
    expect(cells({ types: ['King'], from: '2026-12-24', until: '2026-12-24', change: '+20.50' })[0]!.cents).toBe(118_50)
    expect(cells({ types: ['King'], from: '2026-12-24', until: '2026-12-24', change: '- 8' })[0]!.cents).toBe(90_00)
    // Down to nothing is the job's to refuse, with its own sentence.
    const o = run(l.h, [toStep(l, 'manager', { job: 'setPrice', args: { types: ['King'], from: '2026-12-24', until: '2026-12-24', change: '-100%' } })], { now: NOW, by: LENA, seed: 'x', via: 'ai' })
    expect(o.ok).toBe(false)
  })
  it('sets the shortest stay', () => {
    expect(toStep(l, 'desk', { job: 'minStay', args: { types: ['all'], from: '2026-12-31', until: '2026-12-31', nights: 3 } })).toEqual(step('minStay', { types: l.types.map(t => t.id), days: [l.today + 7], nights: 3 }))
  })
})

it('what one guest pays for a night can change, also to nothing', () => {
  const b = l.staying()[0]!
  const [ref, day] = [`#${b.ref}`, iso(b.from)]
  expect(toStep(l, 'desk', { job: 'agree', args: { booking: ref, price: 90 } })).toEqual({ job: 'agree', args: { booking: b.id, cents: 90_00 } })
  expect(toStep(l, 'desk', { job: 'agree', args: { booking: b.ref, price: '0', nights: [day] } })).toEqual(step('agree', { booking: b.id, cents: 0, nights: [b.from] }))
  expect(toStep(l, 'desk', { job: 'agree', args: { booking: 'step 1', price: '90', nights: null } }).args).toMatchObject({ booking: '#1' })
  expect(toStep(l, 'manager', { job: 'setHotel', args: { cleanFrom: '08:30', cleanUntil: '16:00' } })).toEqual({ job: 'setHotel', args: { cleanFrom: 510, cleanUntil: 960 } })
})

it('a room can be named the way people do', () => {
  const { h, id } = book(tiny(), 'Ann Lee', 'a', Look.at(tiny(), NOW).today, Look.at(tiny(), NOW).today + 1)
  const t = Look.at(h, NOW)
  for (const room of ['2', 'Room 2', '#2', 'room 2', 2]) expect(toStep(t, 'desk', { job: 'moveGuest', args: { booking: '#1001', room } })).toEqual({ job: 'moveGuest', args: { booking: id, room: 'r2' } })
  for (const booking of ['1001', '#1001', ' #1001 ', 1001]) expect(toStep(t, 'desk', { job: 'moveGuest', args: { booking, room: '2' } }).args).toMatchObject({ booking: id })
  expect(text(h)).toBe(text(h))
})
