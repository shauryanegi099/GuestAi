import { expect, test, vi } from 'vitest'
import { readEmail, readMoney, readName, type Read } from '@/core/read'
import { useTyped } from '@/ui/typed'
import { live } from './host'

vi.mock('react', async () => (await import('./host')).react)

const name = (first = '', optional = false) => live(() => useTyped(first, t => readName(t, 'The guest name'), { optional }))

test('what is typed stays as it is typed, and is read beside it', () => {
  const now = name()
  now().set('  ada   lovelace ')
  expect(now()).toMatchObject({ text: '  ada   lovelace ', value: 'ada lovelace', error: null })
  expect(now().bind.value).toBe('  ada   lovelace ')
})

test('nobody is told off while they type, only when they leave', () => {
  const email = live(() => useTyped('', readEmail))
  for (const text of ['a', 'ad', 'ada', 'ada@', 'ada@ho']) {
    email().set(text)
    expect(email().error).toBe(null)
  }
  email().bind.onBlur()
  expect(email().error).toEqual(expect.any(String))
  expect(email().bind.error).toBe(email().error)
})

test('an error goes the moment the text is right, and does not come back while they type on', () => {
  const email = live(() => useTyped('ada@', readEmail))
  email().bind.onBlur()
  expect(email().error).not.toBe(null)
  email().set('ada@hotel.com')
  expect(email()).toMatchObject({ error: null, value: 'ada@hotel.com' })
  email().set('ada@hotel.')
  expect(email()).toMatchObject({ error: null, value: null })
  email().bind.onBlur()
  expect(email().error).not.toBe(null)
})

test('while they mend it, no other error takes the place of the first', () => {
  const amount = live(() => useTyped('abc', t => readMoney(t, 'USD')))
  amount().bind.onBlur()
  const first = amount().error
  expect(first).toBe('An amount has only digits, for example 98.50.')
  amount().set('')
  expect(amount().error).toBe(null)
  amount().bind.onBlur()
  expect(amount().error).toBe('Enter an amount.')
})

test('passing through an empty field says nothing, emptying one does', () => {
  const now = name()
  now().bind.onBlur()
  expect(now().error).toBe(null)
  now().set('A')
  now().set('')
  now().bind.onBlur()
  expect(now().error).toEqual(expect.any(String))
})

test('show() says what is wrong at once, also in the moment of typing', () => {
  const now = name()
  expect(now().show()).toBe(false)
  expect(now().error).toEqual(expect.any(String))
  const before = now()
  before.set('Ada')
  expect(before.show()).toBe(true)
  expect(now().error).toBe(null)
  before.set(' ')
  expect(before.show()).toBe(false)
})

test('an optional field may be empty, but not wrong', () => {
  const email = live(() => useTyped('', readEmail, { optional: true }))
  email().set('  ')
  email().bind.onBlur()
  expect(email()).toMatchObject({ value: null, error: null })
  expect(email().show()).toBe(true)
  email().set('ada')
  expect(email().show()).toBe(false)
  expect(email().error).not.toBe(null)
})

test('it starts afresh, with the first text or another one', () => {
  const now = name('Ada')
  now().set('')
  now().show()
  now().reset()
  expect(now()).toMatchObject({ text: 'Ada', value: 'Ada', error: null })
  now().reset('')
  now().bind.onBlur()
  expect(now()).toMatchObject({ text: '', value: null, error: null })
})

test('the way it is read can change, for example with the currency', () => {
  let read: (text: string) => Read<number> = t => readMoney(t, 'USD')
  const amount = live(() => useTyped('98.50', t => read(t)))
  expect(amount().value).toBe(9850)
  read = t => readMoney(t, 'JPY')
  expect(amount()).toMatchObject({ text: '98.50', value: null, error: null })
  amount().bind.onBlur()
  expect(amount().error).toEqual(expect.any(String))
  read = t => readMoney(t, 'USD')
  expect(amount()).toMatchObject({ value: 9850, error: null })
})
