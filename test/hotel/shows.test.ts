// What the button below an answer says. It is only there when it leads somewhere.
import { expect, test } from 'vitest'
import type { Context, Show } from '@/ai/types'
import type { Role } from '@/core/types'
import { pagesFor, type Place } from '@/hotel/place'
import { opens, pageOf } from '@/hotel/shows'
import { ask, lookAt } from '../ai/kit'
import { AMIRA, demo, LENA } from '../core/kit'

const h = demo()
const look = lookAt(h)
const on = (page: Place['page'], params: Place['params'] = {}, role: Role = 'manager', nights?: Context['nights']) => ({ look, role, page, params, nights })
const button = (show: Show, now = on('today')) => opens({ say: '', show }, now)

test('an answer opens its page, its nights, or its place on the page', () => {
  const elena = look.h.all('bookings').find(b => look.name(b) === 'Elena Ruiz')!
  expect(button({ booking: elena.id })).toBe('Open Elena Ruiz')
  expect(button({ booking: elena.id }, on('today', { b: String(elena.ref) }))).toBeNull()
  expect(button({ screen: 'record', at: { who: 'marco' } })).toBe('Open AI record')
  expect(button({ screen: 'record', at: { who: 'marco' } }, on('record'))).toBe('Show only these')
  expect(button({ screen: 'record', at: { who: 'marco' } }, on('record', { who: 'marco' }))).toBeNull()
  expect(button({ screen: 'record', at: { tab: 'may', at: 'cancel' } }, on('record', { tab: 'may' }))).toBe('Show it')
  expect(button({ screen: 'record' }, on('record'))).toBeNull()
  expect(button({ screen: 'calendar', from: look.today + 7 }, on('calendar'))).toBe('Show this night')
  expect(button({ screen: 'calendar', from: look.today + 7, to: look.today + 9 }, on('calendar'))).toBe('Show these nights')
  expect(button({ screen: 'reports', from: 5, to: 9 }, on('reports', {}, 'manager', { from: 5, to: 9 }))).toBeNull()
  expect(button({ rooms: ['r1'] })).toBeNull()
})
test('nobody gets a button to a page that they do not have', () => {
  const pages = pagesFor('cleaner')
  for (const screen of pagesFor('manager')) for (const page of pages) {
    const now = on(page, {}, 'cleaner')
    const shows: Show[] = [{ screen }, { screen, at: { x: 'y' } }, { screen, from: look.today + 3 }]
    for (const show of shows) if (!pages.includes(screen)) expect([screen, button(show, now), pageOf(show, 'cleaner')]).toEqual([screen, null, null])
  }
  // The answers themselves, on both of their pages.
  for (const said of ['what did marco do today', 'who changed 118', 'what did i miss', 'open the calendar', 'which rules can i change', 'change the currency', 'why was it so quiet', 'messages from priya'])
    for (const page of pages) expect([said, opens(ask(said, { h, by: AMIRA }), on(page, {}, 'cleaner'))]).toEqual([said, null])
  expect(opens(ask('what did marco do today', { h, by: LENA }), on('today'))).toBe('Open AI record')
})
