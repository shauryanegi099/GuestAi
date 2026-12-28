import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { zones } from '@/core/days'
import { find, type Option } from '@/ui/find'

const named = (...names: string[]): Option[] => names.map(text => ({ key: text, text }))
const COUNTRIES: Option[] = [...named('Austria', 'Côte d’Ivoire', 'Curaçao', 'Equatorial Guinea', 'Germany', 'Guinea', 'Niger', 'Papua New Guinea', 'São Tomé and Príncipe', 'Türkiye'), { key: 'US', text: 'United States', also: 'USA America' }]
const texts = (options: readonly Option[], typed: string) => find(options, typed).flatMap(g => g.options.map(o => o.text))

test('accents, capitals, dashes and apostrophes do not matter', () => {
  expect(texts(COUNTRIES, 'curacao')).toEqual(['Curaçao'])
  expect(texts(COUNTRIES, 'TURK')).toEqual(['Türkiye'])
  expect(texts(COUNTRIES, "cote d'iv")).toEqual(['Côte d’Ivoire'])
  expect(texts(COUNTRIES, 'cote divoire')).toEqual(['Côte d’Ivoire'])
  expect(texts(named('Bergerdorff-Hohenfels'), 'dorff hohen')).toEqual(['Bergerdorff-Hohenfels'])
})

test('what begins like it comes first, then what has such a word, then the rest', () => {
  expect(texts(COUNTRIES, 'guinea')).toEqual(['Guinea', 'Equatorial Guinea', 'Papua New Guinea'])
  expect(texts(COUNTRIES, 'ger')).toEqual(['Germany', 'Niger'])
})

test('other words find it too, and the order of the words is free', () => {
  expect(texts(COUNTRIES, 'usa')).toEqual(['United States'])
  expect(texts(COUNTRIES, 'america united')).toEqual(['United States'])
  expect(texts(COUNTRIES, 'america austria')).toEqual([])
})

test('nothing typed is everything, in its own order', () => {
  expect(texts(COUNTRIES, '')).toEqual(COUNTRIES.map(o => o.text))
  expect(texts(COUNTRIES, '  ')).toHaveLength(COUNTRIES.length)
  expect(find([], 'a')).toEqual([])
})

const ROOMS: Option[] = [
  { key: '1', text: '102', second: 'King, 2 people', group: 'Floor 1' },
  { key: '2', text: '110', second: 'Twin, 3 people', group: 'Floor 1' },
  { key: '3', text: '201', second: 'Twin, 3 people', group: 'Floor 2' },
  { key: '4', text: '210', second: 'King, 2 people', group: 'Floor 2' },
]
test('lines stay under their heading, and the heading with the best one comes first', () => {
  expect(find(ROOMS, '').map(g => g.name)).toEqual(['Floor 1', 'Floor 2'])
  expect(find(ROOMS, 'king').map(g => [g.name, g.options.map(o => o.text)])).toEqual([
    ['Floor 1', ['102']],
    ['Floor 2', ['210']],
  ])
  expect(find(ROOMS, '2').map(g => g.name)).toEqual(['Floor 2', 'Floor 1'])
  expect(find(ROOMS, 'floor 2 twin').flatMap(g => g.options.map(o => o.text))).toEqual(['201'])
})

test('every time zone is found by its own name, first of all, and each only once', () => {
  const all: Option[] = zones().map(z => ({ key: z, text: z.replace(/.*\//, '').replaceAll('_', ' '), second: z }))
  for (const o of all) {
    const found = find(all, o.text).flatMap(g => g.options)
    expect(found[0]!.text).toBe(o.text)
    expect(new Set(found).size).toBe(found.length)
  }
})

test('more letters never find more', async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...COUNTRIES), fc.nat(20), fc.nat(20), (o, a, b) => {
      const [short, long] = [o.text.slice(0, Math.min(a, b)), o.text.slice(0, Math.max(a, b))]
      const some = texts(COUNTRIES, long)
      expect(some).toContain(o.text)
      expect(texts(COUNTRIES, short)).toEqual(expect.arrayContaining(some))
    }),
    { numRuns: 1000 },
  )
})
