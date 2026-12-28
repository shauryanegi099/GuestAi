// Email addresses, telephone numbers and passports in what people type, however they are written. Claude never gets them, and they go when somebody's personal details are removed.
import { CURRENCIES } from './money'
import { typed } from './read'

// ---- addresses

/** For the @ and the dots of an address, also as people write them so that no program finds it: "ida (at) example dot com". */
export const AT = '(?:\\s?[@\\uff20]\\s?|\\s?[([{]\\s?(?:at|@)\\s?[)\\]}]\\s?|\\sat\\s|_at_)'
export const DOT = '(?:\\.|\\s?[([{]\\s?(?:dot|\\.)\\s?[)\\]}]\\s?|\\sdot\\s)'
const LETTER = '[^\\s@\\uff20<>"“”„(),;:[\\]{}]'
const ADDRESS = new RegExp(`(?<!${LETTER})(${LETTER}+)(${AT})(${LETTER}{1,200}(?:${DOT}\\p{L}[\\p{L}\\d-]+)+)`, 'giu')
/** Where a sentence goes on without a blank: "She is at work.Please call" has no address in it. */
const ENDING = /\.(?:\p{L}{2,3}|info|name|mobi|email|online|hotel|travel|shop|site|cloud|club|agency|group|world|example)$/iu
/** What stands in front of the page of somebody else: "Booked at booking.com", "It is cheaper at example.com". */
const NO_MAILBOX = /^(?:book(?:ed|ing|ings)?|reserv(?:ed|ation|ations)|look(?:s|ed|ing)?|see|seen|saw|find|found|check(?:ed)?|rated|reviews?|reviewed|read|pay|paid|buy|bought|order(?:ed)?|register(?:ed)?|sign(?:ed)?|cheaper|better|prices?|rates?|offers?|deals?|available|online|info|information|details|more|pages?|website|sites?|links?|photos?|pictures|menu|map|tickets?|vouchers?|me|us|you|him|her|it|them|is|are|was|were|be|been|here|there|only|also|now|not|or|and|but)$/i
const SITE = /^(?:www\.)?(?:booking|expedia|airbnb|agoda|hotels|trip|tripadvisor|trivago|hostelworld|hrs|google|kayak|vrbo|priceline|facebook|instagram)\./i
/** An @ with nothing around it is always one. With blanks, or as a word, it can also be a time, a place or a page. */
function isAddress(box: string, at: string, domain: string): boolean {
  if (!/^\s|\s$/.test(at) || /[([{]/.test(at)) return true
  const where = domain.replace(new RegExp(DOT, 'gi'), '.')
  if (!ENDING.test(where) || /\.\p{Lu}\p{Ll}/u.test(where) || /^\d+\.[ap]m$/i.test(where)) return false
  return at.trim().toLowerCase() !== 'at' || !(NO_MAILBOX.test(box) || SITE.test(where))
}
/** put: what stands there instead of an address. before: the text in front of it. */
export function addresses(text: string, put: (address: string, before: string) => string): string {
  let [out, from] = ['', 0]
  const next = new RegExp(ADDRESS)
  for (let m; (m = next.exec(text)); ) {
    const [address, box, at, domain] = m as unknown as [string, string, string, string]
    // "Mail her at ida at example.com": the first "at" is only a word, and the address begins behind it.
    if (!isAddress(box, at, domain)) next.lastIndex = m.index + box.length + at.length
    else {
      out += text.slice(from, m.index)
      out += put(address, out)
      from = next.lastIndex
    }
  }
  return out + text.slice(from)
}

// ---- numbers

/** Eight digits or more, with anything between them that people put there. */
const LONG = /\+?\(?\d(?:[\s()./_\p{Pd}\u2212\u00b7\u2022]{0,4}\d){7,}/gu
/** Passports and identity cards, in one piece or with their letters in front: C01X00T47, P1234567, YA 1234567. */
const CARD = /(?<![A-Za-z\d])(?:(?=\d*[A-Za-z])[A-Za-z\d]{7,24}|[A-Z]{1,3}\s\d{7})(?![A-Za-z\d])/g
/** 24DEC2026, 180x200cm and 12000sqm are none, and neither is a word with a number behind it, such as Lakeside12345. */
const NO_CARD = /^\d{1,2}(?:jan|feb|mar|apr|ma[iy]|jun|jul|aug|sep|o[ck]t|nov|de[cz])\d{2,4}$|^\d+(?:x\d+)+[a-z]*$|^\d+[a-z]+$|(?=[a-z]*[aeiou])[a-z]{4}/i
/** Some have few digits: C4VJPK2R8. Then nine or ten characters are mixed up, or none of them is a vowel. */
const MIXED = /^(?=.{9,10}$)(?=.*\d)(?:.*[a-z]\d+[a-z]|[^aeiou]+$)/i
const isCard = (x: string) => !NO_CARD.test(x) && (x.replace(/\D/g, '').length > 4 || MIXED.test(x))

const DAY = '(?:0?[1-9]|[12]\\d|3[01])'
const YEAR = '(?:19|20)\\d\\d'
const CODES = CURRENCIES.map(c => c.code).join('|')
const AMOUNT = '\\d{1,3}(?:(?:\\.\\d{3})+|(?:\\s\\d{3})+)|\\d+'
/** Stands alone: the same sign and more digits before or behind it would make it a part of something longer. */
const alone = (sign: string, what: string) => `(?<!\\d${sign}?)(?:${what})(?!${sign}?\\d)`
/** Numbers that only look long, also when several of them stand next to each other. */
const SHORT = new RegExp([
  // 24.12.2026, 12/24/26, 2026-12-24, 24 12 2026, 20261224
  ...['\\.', '/', '-'].map(s => alone(s, `${DAY}${s}\\s?${DAY}${s}\\s?(?:${YEAR}|\\d\\d)|${YEAR}${s}${DAY}${s}${DAY}`)),
  `(?<!\\d[\\s./-]?)${DAY} ${DAY} ${YEAR}(?![./-]?\\d)`, alone('[\\s./-]', '20\\d\\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])'),
  // 10.30, 24.12, 120.50 and 1.250.000
  alone('\\.', '\\d{1,4}\\.\\d\\d|\\d{1,2}\\.\\d{3}\\.\\d{3}'),
  // 24/12 - 27/12
  alone('/', `${DAY}/${DAY}(?:(?:\\s?[\\p{Pd}\\u2212]\\s?|\\s)${DAY}/${DAY})+`),
  // IDR 112.500.000, 112 500 000 €
  `(?:\\p{Sc}|\\b(?:${CODES}))\\s?(?:${AMOUNT})(?:[.,]\\d\\d)?(?![\\s./-]?\\d)`, `(?<!\\d[\\s./-]?)(?:${AMOUNT})(?:,\\d\\d)?\\s?(?:\\p{Sc}|(?:${CODES})\\b)(?!\\s?\\d)`,
].join('|'), 'gu')

// While the long numbers are looked for, the digits of the others are letters that nobody types.
const AWAY = 0x10f000
const aside = (text: string) => text.replace(/\d/g, d => String.fromCodePoint(AWAY + Number(d)))
const back = (text: string) => text.replace(/[\u{10f000}-\u{10f009}]/gu, c => String(c.codePointAt(0)! - AWAY))

export type Contact = 'email' | 'phone' | 'card'
/** Goes through everything in a text by which somebody can be found. put: what stands there instead. before: the text in front of it. room: the rooms of this hotel, which are no phone number when somebody writes them one after the other. */
export function contacts(text: string, put: (what: string, kind: Contact, before: string) => string, room: (number: string) => unknown = () => false): string {
  const rooms = (run: string) => run.match(/\d+/g)!.every((n, i, all) => room(n) && (!i || Number(n) > Number(all[i - 1])))
  const phone = (run: string, before: string): string => {
    if (rooms(run)) return run
    // "Room 207 0171 4443322"
    const front = /^(\d+)\D+(?=0(?:\D*\d){7})/.exec(run)
    return front && room(front[1]!) ? front[0] + phone(run.slice(front[0].length), before + front[0]) : put(run, 'phone', before)
  }
  return back(addresses(text.replace(/[^\P{Nd}\d]/gu, d => typed(d)), (x, before) => put(x, 'email', before))
    .replace(SHORT, x => aside(x))
    .replace(CARD, (x: string, at: number, all: string) => (isCard(x) ? put(x, 'card', all.slice(0, at)) : x))
    .replace(LONG, (x: string, at: number, all: string) => phone(x, all.slice(0, at))))
}
/** Where somebody can be reached by what stands in a text, written as in the details of a guest. */
export function contactsIn(text: string, room?: (number: string) => unknown): { email: string; phone: string }[] {
  const all: { email: string; phone: string }[] = []
  // Most texts have neither.
  if (!/[@\uff20]|(?:^|[^\p{L}])at(?!\p{L})/iu.test(text) && !/(?:\p{Nd}\P{Nd}{0,4}){8}/u.test(text)) return all
  contacts(text, (x, kind) => {
    if (kind === 'email') all.push({ email: x.replace(new RegExp(AT, 'i'), '@').replace(new RegExp(DOT, 'gi'), '.').toLowerCase(), phone: '' })
    if (kind === 'phone') all.push({ email: '', phone: x })
    return ' '
  }, room)
  return all
}
