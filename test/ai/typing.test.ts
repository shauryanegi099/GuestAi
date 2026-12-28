// The quick booking field reads while somebody types. Whatever was said so far has to be right at every moment, in any order.
import { expect, test } from 'vitest'
import type { Look } from '@/core/look'
import { draftFrom, type Found } from '@/ai/reader'
import { demo, NOW } from '../core/kit'
import { dice, type Dice } from '../core/play'
import { dune, seaside } from './hotels'
import { lookAt } from './kit'

/** What somebody says about a booking, and what the form must show then. */
type Piece = [string, Partial<Record<keyof ReturnType<typeof shown>, unknown>>]
const NAMES: Piece[] = [
  ['Ann Lee', { name: 'Ann Lee' }], ['ann lee', { name: 'Ann Lee' }], ['Max Roth', { name: 'Max Roth' }], ['for max roth', { name: 'Max Roth' }], ['May Parker', { name: 'May Parker' }], ['José Álvarez', { name: 'José Álvarez' }],
  ['van der Berg', { name: 'van der Berg' }], ['Dr Smith', { name: 'Dr Smith' }], ['april jones', { name: 'April Jones' }], ["Pat O'Neil", { name: "Pat O'Neil" }], ['for Will Young', { name: 'Will Young' }], ['for Mark', { name: 'Mark' }],
  ['Mrs. Ana de la Cruz', { name: 'Mrs. Ana de la Cruz' }], ['Müller, Hans', { name: 'Hans Müller' }], ['guest name Rose', { name: 'Rose' }], ['李 小龙', { name: '李 小龙' }],
]
// Today is Thursday 24 December.
const DATES: Piece[] = [
  ['8 to 10 January', { from: 15, to: 17 }], ['8-10 jan', { from: 15, to: 17 }], ['tomorrow for 2 nights', { from: 1, to: 3 }], ['tonight', { from: 0, to: 1 }], ['from friday to sunday', { from: 1, to: 3 }], ['jan 8 to jan 12', { from: 15, to: 19 }],
  ['3 nights from friday', { from: 1, to: 4 }], ['27 december to 2 january', { from: 3, to: 9 }], ['fri to mon', { from: 1, to: 4 }], ['tomorrow until sunday', { from: 1, to: 3 }], ['1 night tonight', { from: 0, to: 1 }], ['the 8th to the 10th of january', { from: 15, to: 17 }],
  ['2 nights from 8 january', { from: 15, to: 17 }], ['5 nights', { nights: 5 }], ['a week', { nights: 7 }], ['from 28 december', { day: 4 }], ['2027-01-08 to 2027-01-10', { from: 15, to: 17 }], ['28.12.2026 until 30.12.2026', { from: 4, to: 6 }],
]
const PEOPLE: Piece[] = [['2 people', { people: 2 }], ['2 adults', { people: 2 }], ['one person', { people: 1 }], ['3 guests', { people: 3 }], ['two people', { people: 2 }], ['2 adults and 1 child', { people: 3 }]]
const MORE: Piece[] = [
  ['via booking.com', { source: 'Booking.com' }], ['through expedia', { source: 'Expedia' }], ['arriving at 6 pm', { eta: 1080 }], ['late arrival 10pm', { eta: 1320 }], ['arrival time 9:30 pm', { eta: 1290 }], ['ann@example.com', { email: 'ann@example.com' }], ['+1 555 123 4567', { phone: '+1 555 123 4567' }], ['phone 555 123 4567', { phone: '555 123 4567' }],
  ['she has a dog', { note: 'She has a dog' }], ['they need a cot, and a quiet room', { note: 'They need a cot, and a quiet room' }],
]
const TYPES: Record<string, Piece[]> = {
  demo: [['king', { type: 'King' }], ['two queens', { type: 'Two queens' }], ['corner king', { type: 'Corner king' }], ['a king', { type: 'King' }], ['1 king', { type: 'King' }], ['room 110', { room: '110', type: 'King' }]],
  seaside: [['sea view suite', { type: 'Sea view suite' }]],
  dune: [['deluxe', { type: 'Deluxe' }], ['room G2', { room: 'G2' }]],
}

const NOTHING = { name: '', from: null, to: null, day: null, nights: null, people: null, type: null, room: null, email: '', phone: '', note: '', source: null, eta: null, wrong: null, rest: '' }
/** What the form shows, days counted from today. */
function shown(l: Look, f: Found) {
  const d = f.draft
  const ago = (day: number | null) => (day === null ? null : day - l.today)
  return {
    name: d.name, from: ago(d.from), to: ago(d.to), day: ago(f.day), nights: f.nights, people: d.people, type: d.type && l.type(d.type).name, room: d.room && l.room(d.room)!.number, email: d.email, phone: d.phone, note: d.note,
    source: f.source, eta: f.eta, wrong: f.wrong ?? null, rest: f.rest.join(' '),
  }
}
/** Some of the pieces, in any order. */
function sentence(d: Dice, types: readonly Piece[]): Piece[] {
  const pieces = [d.one(NAMES), d.one(DATES), d.one(PEOPLE), d.one(types), d.one(MORE)].filter(() => d.maybe(0.85))
  return pieces.map(p => ({ p, at: d.next() })).sort((a, b) => a.at - b.at).map(({ p }) => p)
}

const HOTELS = { demo, seaside, dune }
test.each(Object.keys(HOTELS) as (keyof typeof HOTELS)[])('every piece is understood as soon as it is there: %s', name => {
  const l = lookAt(HOTELS[name](), NOW)
  const d = dice(9)
  const all: string[] = []
  for (let n = 0; n < 250; n++) {
    // The first thing that is wrong in this sentence. The rest follows from it.
    const wrong: string[] = []
    let text = ''
    let want: Record<string, unknown> = { ...NOTHING }
    for (const [words, means] of sentence(d, TYPES[name]!)) {
      const before = text ? `${text}${d.one([', ', ', ', '; '])}` : ''
      // Nothing that is there gets lost while the next words are typed.
      for (let i = 1; i <= words.length; i++) {
        const now = shown(l, draftFrom(before + words.slice(0, i), l)) as Record<string, unknown>
        const lost = Object.keys(want).filter(k => want[k] !== NOTHING[k as keyof typeof NOTHING] && now[k] !== want[k] && !(k in means))
        if (lost.length) wrong.push(`${before + words.slice(0, i)}|  loses ${lost.map(k => `${k} ${want[k]}`).join(', ')}`)
        if (now.rest) wrong.push(`${before + words.slice(0, i)}|  does not know ${now.rest}`)
      }
      text = before + words
      want = { ...want, ...means }
      const got = shown(l, draftFrom(text, l)) as Record<string, unknown>
      for (const k of Object.keys(want)) if (got[k] !== want[k] && !(k === 'type' && want[k] === null)) wrong.push(`${text}|  ${k} is ${got[k]}, not ${want[k]}`)
    }
    all.push(...wrong.slice(0, 1))
  }
  expect(all).toEqual([])
})

/** Only what is there, in the words of a test. */
const known = (l: Look, text: string) => Object.fromEntries(Object.entries({ ...shown(l, draftFrom(text, l)), theirs: !!draftFrom(text, l).datesFromMessage }).filter(([, v]) => v !== null && v !== '' && v !== false))

test('details that belong together, however far apart they are said', () => {
  const l = lookAt(demo(), NOW)
  expect(known(l, 'corner king tonight 3 people 5 nights ann lee')).toEqual({ name: 'Ann Lee', from: 0, to: 5, people: 3, type: 'Corner king' })
  expect(known(l, 'corner king tonight 3 people 1 night ann lee')).toEqual({ name: 'Ann Lee', from: 0, to: 1, people: 3, type: 'Corner king' })
  expect(known(l, 'king 3 nights late arrival 10pm ana lopez via booking.com')).toEqual({ name: 'Ana Lopez', nights: 3, eta: 1320, type: 'King', source: 'Booking.com' })
  expect(known(l, 'king ann lee arriving friday at 5, leaving sunday')).toEqual({ name: 'Ann Lee', from: 1, to: 3, eta: 1020, type: 'King' })
  // Nobody is called Balcony, and the hour of leaving is no hour of arrival.
  expect(known(l, 'family of 5 next weekend balcony please')).toEqual({ from: 8, to: 10, people: 5, rest: 'balcony' })
  expect(known(l, 'king tomorrow for 2 nights ann lee leaving at 6 am')).toEqual({ name: 'Ann Lee', from: 1, to: 3, type: 'King', rest: '6 am' })
})

test('what somebody types counts more than what stands in the message of the guest', () => {
  const l = lookAt(demo(), NOW)
  const dana = { name: 'Dana Wirth', type: 'Two queens' }
  expect(known(l, 'dana wirth')).toEqual({ ...dana, from: 14, to: 16, people: 4, theirs: true })
  expect(draftFrom('dana wirth', l).from).toBe('The dates and the number of people are from their message.')
  // The number of nights stays known on its own, for a first day that was chosen in the calendar.
  expect(known(l, 'dana wirth 3 nights')).toEqual({ ...dana, from: 14, to: 17, nights: 3, people: 4, theirs: true })
  expect(known(l, 'dana wirth friday')).toEqual({ ...dana, from: 1, to: 3, people: 4, theirs: true })
  expect(known(l, 'dana wirth 2 people')).toEqual({ name: 'Dana Wirth', from: 14, to: 16, people: 2, theirs: true })
  expect(known(l, 'dana wirth friday 3 nights 2 people')).toEqual({ name: 'Dana Wirth', from: 1, to: 4, people: 2 })
  expect(known(l, 'dana wirth 8 to 10 january')).toEqual({ ...dana, from: 15, to: 17, people: 4 })
  expect(draftFrom('dana wirth friday 3 nights 2 people', l).from).toBe('Their message goes with this booking.')
})
