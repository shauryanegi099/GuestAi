// What people type can hold things that are nobody else's business. Before anything goes to Claude, email addresses are taken out of it, and numbers as long as those of phones, cards and passports. Dates, times, prices and the rooms of the hotel stay, because no question can be answered without them.
import { contacts } from '@/core/contacts'
import type { Look } from '@/core/look'

/** l: the hotel, whose rooms are no phone number when somebody writes them one after the other. */
export const masked = (text: string, l?: Look): string => contacts(text, (_, kind) => (kind === 'email' ? '(an email address)' : '(a long number)'), n => l?.roomNumbered(n))
/** Text that somebody wrote. Nothing in it can end the quotes, or the part of the question it stands in. */
export const inQuotes = (text: string) => JSON.stringify(text).replaceAll('<', '\\u003c')
/** The same for what a guest, a colleague or a booking site wrote, and so masked as well. */
export const quoted = (text: string, l?: Look) => inQuotes(masked(text, l))
