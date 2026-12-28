import { beforeEach, expect, test, vi } from 'vitest'
import { useMeant, type Answer } from '@/ui/meant'
import { live } from './host'

vi.mock('react', async () => (await import('./host')).react)

const HOUR = 60
/** "3" can be night or afternoon, "15" can not. */
const read = (text: string): Answer<number> => {
  const n = Number(text)
  if (!Number.isInteger(n)) return { ok: false, error: 'Write the time like 3 pm or 15:00.' }
  if (n > 24) return { ok: false, error: 'A day has 24 hours.' }
  return n < 12 ? { ask: [n * HOUR, (n + 12) * HOUR] } : { ok: true, value: n * HOUR }
}
let value: number | null = null
const sent = vi.fn((v: number | null) => void (value = v))
const time = () => live(() => useMeant({ value, say: v => `${v / HOUR}:00`, read, onChange: sent }))
beforeEach(() => {
  value = null
  sent.mockClear()
})

test('what was understood is written out when they leave', () => {
  const now = time()
  now().set('15')
  expect(value).toBe(15 * HOUR)
  expect(now()).toMatchObject({ text: '15', typing: true })
  now().leave()
  expect(now()).toMatchObject({ text: '15:00', typing: false, error: null })
})

test('what can mean two things is asked, and nobody guesses', () => {
  const now = time()
  now().set('3')
  expect(value).toBe(null)
  expect(now().ask).toEqual([3 * HOUR, 15 * HOUR])
  now().leave()
  expect(now()).toMatchObject({ text: '3', ask: [3 * HOUR, 15 * HOUR], error: null })
  now().take(15 * HOUR)
  expect(value).toBe(15 * HOUR)
  expect(now()).toMatchObject({ text: '15:00', ask: null })
})

test('as long as it cannot be read, nobody works with the older value', () => {
  value = 15 * HOUR
  const now = time()
  now().set('1x')
  expect(value).toBe(null)
  expect(now()).toMatchObject({ text: '1x', error: null, wrong: 'Write the time like 3 pm or 15:00.' })
  now().leave()
  expect(now()).toMatchObject({ text: '1x', error: 'Write the time like 3 pm or 15:00.' })
  now().set('16')
  expect(now()).toMatchObject({ error: null, wrong: null })
  expect(value).toBe(16 * HOUR)
})

test('a value that is chosen elsewhere wins over an old text', () => {
  const now = time()
  now().set('15')
  value = 18 * HOUR
  expect(now()).toMatchObject({ text: '18:00', typing: false })
})

test('an emptied field means nothing, and that is no mistake', () => {
  value = 15 * HOUR
  const now = time()
  now().set('')
  expect(sent).toHaveBeenLastCalledWith(null)
  now().leave()
  expect(now()).toMatchObject({ text: '', error: null })
})
