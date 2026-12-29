// What Guest AI shows somebody who is new in a hotel: a few places, one or two sentences at each. It begins with what they said takes most of their time.
import type { Screen } from '@/ai/types'
import type { Role } from '@/core/types'
import type { Met } from './met'

export interface Stop {
  page: Screen
  /** The place on that page, by its data-guide. null: the page as a whole. */
  at: string | null
  title: string
  text: string
}
const HOTEL: Stop = { page: 'today', at: null, title: 'Your hotel, right now', text: 'Every window is a room. Amber is taken, green is free, blue is being cleaned, and grey is closed.' }
const FIRST: Stop = { page: 'today', at: 'first', title: 'The light shows what comes first', text: 'I look through everything and put the most important thing here. One press, and it is done.' }
const BOX: Stop = { page: 'today', at: 'box', title: 'Here you talk to me', text: 'Type it or say it in your own words, such as "Who leaves tomorrow?". Before I change anything I show you what I will do, and you say yes.' }
const CALENDAR: Stop = { page: 'calendar', at: 'sheet', title: 'Every booking on one sheet', text: 'Drag a guest to another room or to other nights. Press an empty night, and you have begun a new booking.' }
const CLEANING: Stop = { page: 'housekeeping', at: 'work', title: 'The cleaning is in order', text: 'Rooms for guests who arrive today come first. Your cleaners see the same list on their phones.' }
const MESSAGES: Stop = { page: 'messages', at: 'talk', title: 'I write, you send', text: 'I read what your guests write and prepare the answer. Change it if you like, and press Send.' }
const PRICES: Stop = { page: 'prices', at: 'work', title: 'A price for every night', text: 'When a night should cost more or less, I tell you, and why. You decide.' }
const RECORD: Stop = { page: 'record', at: 'work', title: 'Everything can be undone', text: 'Whatever I or anybody else has changed stands here. One press takes it back.' }
const END: Stop = { page: 'today', at: 'box', title: 'That is all', text: 'You find me down here, on every page. Ask me whatever you like.' }

const CLEANER: readonly Stop[] = [
  { page: 'housekeeping', at: 'work', title: 'Your rooms, in the right order', text: 'Rooms for guests who arrive today come first. Press the button when one is ready, and the front desk sees it at once.' },
  { page: 'rooms', at: null, title: 'The whole hotel', text: 'Every window is a room. Blue is being cleaned, and green is ready for the next guest.' },
  { page: 'housekeeping', at: 'box', title: 'Here you talk to me', text: 'Say what you find, such as "The lamp in 114 is broken". I pass it on.' },
]
const FAVOURITE: Record<string, Stop> = { 'Messages from guests': MESSAGES, Cleaning: CLEANING, Prices: PRICES, 'Bookings and check-in': CALENDAR }

export function stopsFor(role: Role, met: Met = {}): readonly Stop[] {
  if (role === 'cleaner') return CLEANER
  const wish = met.first ? FAVOURITE[met.first] : undefined
  const pages = [CALENDAR, CLEANING, MESSAGES, PRICES]
  const own = wish ? [{ ...wish, title: `You said it takes most of your time: ${wish === MESSAGES ? 'messages' : wish === CLEANING ? 'cleaning' : wish === PRICES ? 'prices' : 'bookings'}` }, ...pages.filter(p => p !== wish)] : pages
  return [HOTEL, FIRST, BOX, ...own, RECORD, END]
}
