// Where guests come from, what kind of guests they are, and emptying the hotel.
import { expect, test } from 'vitest'
import { homeFrom, homeName, readHome, STATES } from '@/core/places'
import { run } from '@/core/run'
import { demo, LENA, NOW } from '../core/kit'
import { ask, wrong } from './kit'

test('a state or a country, however somebody writes it', () => {
  const read = (t: string) => { const r = readHome(t); return r.ok ? r.value : r.error.slice(0, 26) }
  expect(['Maine', ' maine ', 'ME', 'Portland, Maine', 'Portland, ME', 'Maine, USA', 'Canada', 'New Brunswick', 'Toronto, Canada', 'Georgia', 'DE', 'Germany', 'UK', 'Washington, D.C.', 'USA', '', 'Narnia'].map(read)).toEqual([
    'US-ME', 'US-ME', 'US-ME', 'US-ME', 'US-ME', 'US-ME', 'CA', 'CA', 'CA', 'US-GA', 'US-DE', 'DE', 'GB', 'US-DC', 'US', '', 'I do not know that place. ',
  ])
  expect([homeFrom('ME', 'US'), homeFrom('Maine', 'United States'), homeFrom('ON', 'CA'), homeFrom('', 'Canada'), homeFrom('CA', ''), homeFrom('', 'us'), homeFrom('x', 'US'), homeFrom('', '')]).toEqual(['US-ME', 'US-ME', 'CA', 'CA', 'US-CA', 'US', 'US', ''])
  expect([homeName('US-ME'), homeName('CA'), homeName('')]).toEqual(['Maine', 'Canada', ''])
  const spots = Object.values(STATES).map(([, x, y]) => `${x} ${y}`)
  expect([spots.length, new Set(spots).size]).toEqual([51, 51])
})

test('questions about where the guests come from and what kind they are', () => {
  expect(wrong(`
    where do our guests come from => says: Most guests come from New England, 62% in the last 30 nights. Maine is first with 32%. Maine: 173 bookings, 32% Massachusetts: 66 bookings, 12% Canada: 53 bookings, 10% …
    give me an analysis of where most of the guests are coming from => says: Most guests come from New England, 62% in the last 30 nights. …
    which part of america are our guests from => says: Most guests come from New England, 62% …
    which state do most guests come from => says: Most guests come from New England, 62% in the last 30 nights. Maine is first with 32%. …
    where do the guests who arrive tomorrow come from => says: Most guests come from New England, 50% of those who arrive tomorrow. Maine is first with 28%. …
    where do our bookings come from => says: Most come from Booking.com, …
    what kind of guests are coming tomorrow => says: 18 bookings arrive tomorrow, 37 people. Most are two together, and they stay 2.9 nights on average. How many together: 3 on their own, 11 two together and 4 three or more together How long: …
    what kind of guests are coming => says: 108 bookings arrive in the next 7 days, 217 people. …
    elena is from Vermont => does: Write down that Elena Ruiz lives in Vermont
    elena lives in New York => does: Write down that Elena Ruiz lives in New York
    set elena's home to Canada => does: Write down that Elena Ruiz lives in Canada
    make a list of everyone in the hotel => says: Here is the guest list. …
    list everyone in the hotel => says: 65 people in 34 bookings are here now. …
  `)).toEqual([])
  expect(ask('where do our guests come from').map).toMatchObject({ 'US-ME': 173, CA: 53 })
})

test('the whole hotel is emptied only after a yes', () => {
  expect(wrong(`
    remove everyone from the hotel => offers: Check out Tess Thorne from 101, …/ 65 people leave 34 rooms now. 19 guests still owe $4,545.00, and that stays open. Nights they do not use stay on their bills. [Take the unused nights off their bills]
    empty the hotel => offers: …65 people leave 34 rooms now. …
    empty the hotel and take the unused nights off their bills => offers: …65 people leave 34 rooms now. 10 guests still owe $1,614.00, and that stays open.
    remove everything from the hotel => chooses: What should go? The rooms, the prices and the bills of the past stay in any case. [Everybody who is here now] [All bookings still to come] [Both]
    remove all guests and bookings from the hotel => offers: …601 bookings are cancelled. …
    cancel all bookings => offers: …/ 601 bookings are cancelled. What was paid is kept.
    cancel all bookings for tomorrow => offers: …/ 18 bookings that begin tomorrow are cancelled. What was paid is kept.
    check out everyone but nora => lost: That is too much at once. Say who or which room you mean.
  `)).toEqual([])
  const h = demo()
  const o = run(h, ask('empty the hotel').steps!, { now: NOW, by: LENA, seed: 'all', via: 'ai' })
  expect(o.ok && [o.state.by('bookings', 'status', 'in').length, h.by('bookings', 'status', 'in').length]).toEqual([0, 34])
})
