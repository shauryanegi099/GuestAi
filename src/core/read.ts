// Reading what people type. Harmless mistakes are repaired, everything else gets one short sentence that says how to fix it.
import { CURRENCIES, currencyNames, currencyOf, money, mostOf, type Cents } from './money'
import { searchKey } from './words'

export type Read<T> = { ok: true; value: T } | { ok: false; error: string }
const good = <T>(value: T): Read<T> => ({ ok: true, value })
const bad = (error: string): Read<never> => ({ ok: false, error })

// A picture is one letter or several that belong together: a tone of the skin, "woman" and "laptop", the letters in a flag.
const ONE = '\\p{Extended_Pictographic}[\\ufe0e\\ufe0f]?[\\u{1f3fb}-\\u{1f3ff}]?[\\u{e0020}-\\u{e007f}]*'
const PICTURE = `${ONE}(?:\\u200d${ONE})*`
const EMOJI = new RegExp(`${PICTURE}|[\\u{1f1e6}-\\u{1f1ff}\\u{1f3fb}-\\u{1f3ff}\\u20e3]`, 'gu')
// Characters nobody can see, which arrive with pasted text: zero-width marks, direction marks, control codes, tags, signs that choose another form of a letter, empty Korean letters, halves of a picture.
const HIDDEN = '[\\u0000-\\u0008\\u000e-\\u001f\\u007f-\\u009f\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u200b\\u200e\\u200f\\u202a-\\u202e\\u2060-\\u206f\\u3164\\ufe00-\\ufe0f\\ufeff\\uffa0\\ufff0-\\ufffc\\u{1bca0}-\\u{1bca3}\\u{1d173}-\\u{1d17a}\\u{e0000}-\\u{e0fff}\\p{Cs}]'
// These two join or part letters from Arabic to Burmese, Khmer and Mongolian. Anywhere else nobody can see them.
const JOINED = '[\\u0600-\\u109f\\u1780-\\u18af]'
const SEEN = new RegExp(`(${PICTURE}|[\\d#*]\\ufe0f?\\u20e3)|${HIDDEN}|(?<!${JOINED})[\\u200c\\u200d]|[\\u200c\\u200d](?!${JOINED})`, 'gu')
/** Only what can be seen, with one kind of line break. Word, web pages and old computers have others. */
const seen = (text: string) => text.replace(/\r\n?|[\u000b\u000c\u0085\u2028\u2029]/g, '\n').replace(/\u2800/g, ' ').replace(SEEN, '$1').normalize('NFC')
/** Without spaces at the ends. A loop, because a pattern looks at every gap in a long text again and again. */
function trim(text: string) {
  let [from, to] = [0, text.length]
  while (from < to && /\s/u.test(text[from]!)) from++
  while (to > from && /\s/u.test(text[to - 1]!)) to--
  return text.slice(from, to)
}
/** One line: no hidden characters, single spaces, nothing at the ends. */
export const tidy = (text: string) => trim(seen(text).replace(/\s+/gu, ' '))
/** Several lines, each tidy, at most one empty line in a row. */
export const tidyLines = (text: string) => trim(seen(text).split('\n').map(l => l.replace(/\s+/gu, ' ').trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n'))
const symbols = (text: string) => [...text].length
/** Nobody types this much into one line. Asked before anything else, so that a huge paste cannot freeze the page. */
const huge = (text: string) => text.length > 2000

// The digit zero in Arabic, Persian, Hindi, Bengali, Tamil, Thai and other scripts.
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20, 0x1040, 0x17e0, 0x1810]
/** Every digit as one of 0 to 9, and wide letters as normal ones. */
const western = (text: string) =>
  text.normalize('NFKC').replace(/[^\P{Nd}0-9]/gu, c => {
    const n = c.codePointAt(0)!
    const zero = ZEROS.find(z => n >= z && n < z + 10)
    return zero === undefined ? c : String(n - zero)
  })
/** One line as a field reads it: tidy, with plain digits, plain letters and plain dashes. */
export const typed = (text: string) => tidy(western(tidy(text))).replace(/[\u2010-\u2015\u2212]/g, '-')

// ---- card numbers
// None may ever be stored. One long number in ten passes the check of a card by chance, so it is a card when it stands in the groups of one, or when the words beside it say so.
/** Diners has 14 digits, American Express 15 and all others 16 to 19. None begins like a year, with 7 (petrol) or with 89 (telephone). The last digit checks the rest. */
const isCard = (d: string) =>
  /^(?:3[47]\d{13}|3[0689]\d{12}|(?:2[2-7]|35|[4-69]\d|8[126])\d{14,17})$/.test(d) && [...d].reverse().reduce((n, c, i) => n + (i % 2 ? (Number(c) * 2 > 9 ? Number(c) * 2 - 9 : Number(c) * 2) : Number(c)), 0) % 10 === 0
// How many digits stand together on a card. Then the same with a blank forgotten here and there, or one by one.
const WHOLE = /^(?:4,4,4,[234]|4,4,4,4,[123]|4,6,[45])$/
const GROUPS = /^(?:(?:(?:4|8|12|16),)*\d+|(?:4,6|10),[45]|6,13|1(?:,1)+)$/
// One blank or one of these signs keeps a number together. Commas, slashes and new lines part two things.
const SIGN = '[ ._*\\u00b7\\u2022\\u2219-]'
const [JOINS, WIDE] = [new RegExp(`^${SIGN}$`), new RegExp(`^ ?${SIGN} ?$`)]
// "9944-8324 6282-6708" and "88630136 - 65319325" are two telephone numbers.
const TWO = /^(?:(4[^ ]4) \1|8 . 8)$/
// Until when a card is good, "1227" or "12 27", also with the code glued to it. Or the code alone.
const SHORT = /^(?: ?(?:0[1-9]|1[0-2]) ?(?:2[6-9]|3\d)(?:\d{3,4})?| \d{3})(?!\d)/
/** What makes it a card in the line of a number, where # is the number itself. */
const SAID = [
  // A word for a card, but not the card for a door.
  /(?<!\p{L})(?:(?<!(?:key|room|door|gift|welcome|registration)[ -]?)(?:credit|debit)?(?:card|crd)s?(?:numbers?|no|nr)?|cardholder|visa|cc|vc[cn]|c\/c|cb|kk|ec|mc|master ?card|amex|american express|maestro|diners|discover|jcb|union ?pay|credit|debit|guaranteed?|(?:kredit|bank)?(?:kart(?:en|[aeuy])?|kort)(?:nummer)?|cartes?|carta|cart[aã]o|tarjetas?|kaart|карт\p{L}*|κάρτα)(?!\p{L})|カード|卡|카드/iu,
  // "Deposit" or "pays with", directly in front.
  /(?:pa(?:ys?|id|ying) (?:with|by)|(?:payment|deposit|charge|pre-?auth)(?: with| by)?)[^\p{L}\p{N}]*#/iu,
  // "cvc", "exp", "12/27", "until 12/27" or "1227 123", directly behind.
  /#[^\p{L}\p{N}]{0,4}(?:(?:exp|cv[cv]2?|csc)(?!\p{L})|(?:\p{L}+[^\p{L}\p{N}]{1,3}){0,2}(?:0?[1-9]|1[0-2]) ?(?:[/-] ?(?:20)?(?:2[6-9]|3\d)(?!\d)|(?:2[6-9]|3\d) \d{3}(?!\d)))/iu,
]
const PASSWORD = /(?<!\p{L})(?:pass(?:word|wort|code)?|pwd?|wi-?fi|wlan|wpa\d?)(?:[^\p{L}\p{N}]*(?:key|code|is)(?!\p{L}))*[^\p{L}\p{N}]*$/iu

// How long a bank account is in each country.
const ACCOUNTS = 'AD24AE23AL28AT20AZ28BA20BE16BG22BH22BI27BR29BY28CH21CR22CY28CZ24DE22DJ27DK18DO28EE20EG29ES24FI18FK18FO18FR27GB22GE22GI23GL18GR27GT28HN28HR21HU28IE22IL23IQ23IS26IT27JO30KW30KZ20LB28LC32LI21LT20LU20LV21LY25MC27MD24ME22MK19MN20MR27MT31MU30NI28NL18NO15OM23PK24PL28PS29PT25QA29RO24RS22RU33SA24SC31SD18SE24SI19SK24SM27SO23ST25SV28TL23TN24TR26UA29VA22VG24XK20YE30'
// "24.12.26", "24 12 2026", "2026-12-24", "14:30", "1,205.00" and "61.90" as they stand.
const DAYS_AND_AMOUNTS = /(?<!\d[.,/-]?)(?:\d{1,2}([./-])( ?)\d{1,2}\1\2(?:(?:19|20)\d\d|\d\d)|(?:[012]?\d|3[01]) (?:[012]?\d|3[01]) 20[23]\d|(?:19|20)\d\d([./-])\d{1,2}\3\d{1,2}|\d{1,2}:\d\d|\d{1,3}(?:[.,]\d{3})+(?:[.,]\d\d)?|\d{1,6}[.,]\d\d)(?![.,/-]?\d)/g
/** The same text and just as long, without what holds no digit of a card: days, times, amounts, and the bank accounts that hotels write into messages. */
function withoutOthers(text: string): string {
  const hide = (what: string) => '¤'.repeat(what.length)
  let out = text
  // "is 4387" is no account in Iceland: with a blank behind it, a country has capitals.
  for (const { 0: country, index: from } of text.matchAll(/(?<=^|[^\p{L}\p{N}]|[Ii][Bb][Aa][Nn])(?:[A-Za-z]{2}(?=\d\d)|[A-Z]{2}(?=[\s.-]{1,3}\d\d))/gu)) {
    const long = Number(ACCOUNTS.split(country.toUpperCase())[1]?.slice(0, 2))
    const own = long && new RegExp(`^${country}(?:[\\s.-]{0,3}[a-z\\d]){${long - 2}}(?![\\p{L}\\p{N}])`, 'iu').exec(text.slice(from, from + 4 * long))?.[0]
    if (!own) continue
    // The two digits behind the country check the rest.
    const c = own.replace(/[^a-z\d]/gi, '').toUpperCase()
    if ([...c.slice(4), ...c.slice(0, 4)].reduce((n, x) => (/\d/.test(x) ? n * 10 + Number(x) : n * 100 + x.charCodeAt(0) - 55) % 97, 0) === 1) out = out.slice(0, from) + hide(own) + out.slice(from + own.length)
  }
  return out.replace(DAYS_AND_AMOUNTS, hide)
}
/** The line of a number, which becomes #. Where no word stands in front of it or behind it, the next lines too, up to the first word. */
function beside(text: string, from: number, to: number): string {
  const word = (line: string) => /\p{L}/u.test(line)
  const [front, back] = [text.slice(Math.max(0, from - 1000), from), text.slice(to, to + 1000)].map(t => t.split(/[\n\r\u2028\u2029]/)) as [string[], string[]]
  return western(`${front.slice(front.findLastIndex(word)).join(' ')}#${back.slice(0, (back.findIndex(word) + 1 || back.length)).join(' ')}`)
}
/** "2101 2102 2104" are rooms, flights or bookings. */
const rises = (numbers: readonly string[], most = 100) => numbers.length > 1 && numbers.every((x, i) => !i || (Number(x) > Number(numbers[i - 1]) && Number(x) < Number(numbers[i - 1]) + most))
/** Where card numbers stand in a text, however their digits are written. */
function cards(typed: string): [from: number, to: number][] {
  const text = withoutOthers(typed)
  const found: [number, number][] = []
  for (const run of text.matchAll(/\p{Nd}+(?:[^\p{L}\p{N}\p{Sc}]{1,6}\p{Nd}+)*/gu)) {
    const parts = [...run[0].matchAll(/\p{Nd}+/gu)].map(p => ({ d: western(p[0]), from: run.index + p.index, to: run.index + p.index + p[0].length }))
    // What stands in front of each, and whether it belongs to the one before.
    const gaps = parts.map((p, i) => (i ? text.slice(parts[i - 1]!.to, p.from) : '').replace(/[\s\p{Cf}]+/gu, s => (/[\n-\r\u0085\u2028\u2029]/.test(s) ? '\n' : ' ')).replace(/[\u2010-\u2015\u2212]/g, '-'))
    const joined = [...gaps.map(g => JOINS.test(g)), false]
    // Whether a blank or a new line parts it from what stands there, as it does not in "12/27 5551234".
    const free = (i: number) => !joined[i] && /[ \n]|^$/.test(gaps[i] ?? '')
    /** Whether the parts from i to before k were meant as one card. glued: how many digits at the end are its date. */
    const meant = (i: number, k: number, glued: number): boolean => {
      const own = parts.slice(i, k).map(p => p.d)
      const [from, to] = [parts[i]!.from, parts[k - 1]!.to]
      // No telephone number has more than 15 digits after its plus.
      if (rises(own) || (own.join('').length < 16 && text[from - 1] === '+')) return false
      const dated = SHORT.test(western(text.slice(to, to + 20)))
      // The key of a wifi is longer than a card, in parts of one length.
      const row = parts.slice(joined.lastIndexOf(false, i), joined.indexOf(false, k))
      if (!dated && row.length * own[0]!.length > 19 && row.every(p => p.d.length === own[0]!.length) && PASSWORD.test(text.slice(Math.max(0, row[0]!.from - 40), row[0]!.from))) return false

      const said = () => {
        const line = beside(text, from, to)
        return SAID.some(s => s.test(line))
      }
      const sizes = own.map((o, n) => o.length - (n === own.length - 1 ? glued : 0))
      const signs = gaps.slice(i + 1, k)
      const [usual, same, odd] = [GROUPS.test(sizes.join()), new Set(signs).size === 1, signs.filter(s => !JOINS.test(s)).length]
      // Nothing else stands in its row but its date or its code.
      const lonely = free(i) && (dated || free(k))
      if (!odd || (same && WIDE.test(signs[0]!))) {
        if (usual) return !TWO.test(sizes.map((n, j) => (signs[j - 1] ?? '') + n).join('')) || said()
        // In other groups. Rooms have three digits, and sums have " - " between them.
        return [15, 16].includes(own.join('').length - glued) && ((!odd && same && lonely && sizes.some(n => n !== 3)) || said())
      }
      // With commas, slashes or new lines between them. One is a slip, but in the middle it parts two telephone numbers.
      const slip = odd === 1 && JOINS.test(signs[1]!) && lonely
      // A fifth group that is no date makes it a list of rooms or bookings, and so do numbers in their order and round sums.
      const fifth = (n: number, gap: string | undefined) => gap === signs[0] && parts[n]?.d.length === 4 && !SHORT.test(parts[n].d)
      const list = fifth(i - 1, gaps[i]) || fifth(k, gaps[k]) || rises(own, 1000) || own.every(o => o.endsWith('00'))
      return usual && ((WHOLE.test(sizes.join()) && (slip || (same && !list))) || said())
    }
    for (let i = 0; i < parts.length; i++) {
      let [end, d] = [0, '']
      for (let k = i + 1; k <= parts.length && d.length < 19; k++) {
        const last = parts[k - 1]!.d
        d += last
        // "...44441227": the date is glued to it.
        const glued = [0, 4, 7, 8].find(n => n < last.length && (!n || SHORT.test(d.slice(-n))) && isCard(d.slice(0, d.length - n)))
        if (glued !== undefined && meant(i, k, glued)) end = k
      }
      if (!end) continue
      found.push([parts[i]!.from, parts[end - 1]!.to])
      i = end - 1
    }
  }
  return found
}
const CARD = 'Do not write card numbers here.'
const hasCard = (text: string) => cards(text).length > 0
// The date and the code of a card, with the words people write in front of them.
const SECRET = '(?:(?:exp(?:ires|iry|\\.)?|valid(?: until| thru)?|until|date|cv[cv]2?|csc|pin|code|and)[\\s.:]{0,3})*(?:\\p{Nd}{1,2} ?[/.-] ?(?:\\p{Nd}\\p{Nd}){1,2}|\\p{Nd}{2} \\p{Nd}{2}|\\p{Nd}{3,4})(?![.,]?\\p{Nd})'
const BEHIND = new RegExp(`^(?:[^\\p{L}\\p{N}(]{0,3}(?:${SECRET}|\\(${SECRET}\\)))+`, 'iu')
/** The same text without card numbers, their dates and their codes, for everything that is kept as it was said. */
export function hideCards(text: string): string {
  let [out, at] = ['', 0]
  const all = cards(text)
  for (const [i, [from, to]] of all.entries()) {
    out += `${text.slice(at, from)}(card number left out)`
    at = to + (BEHIND.exec(text.slice(to, Math.min(to + 80, all[i + 1]?.[0] ?? text.length)))?.[0].length ?? 0)
  }
  return out + text.slice(at)
}

// Days and years can stand in the name of a group: "24.12.26 - 26.12.26", "TUI 4711-2026". Companies in Canada are called "1234567 Ontario Inc.".
const DAY = '(?:[012]?\\d|3[01])[./-] ?(?:[012]?\\d|3[01])(?:[./-] ?\\d\\d)?'
const NUMBERS = new RegExp(`(?<!\\d[./-]?)${DAY}(?: ?- ?${DAY})?(?![./-]?\\d)|(?<!\\d)(?:19|20)\\d\\d(?!\\d)|^\\d{4}-?\\d{3,4}(?= \\p{L})`, 'gu')
/** digits: a name like "1898" is fine, as some hotels are called. numbers: it is no person, so "Double 1100-1299" is fine too. */
export function readName(text: string, what = 'The name', max = 80, { digits = false, numbers = false } = {}): Read<string> {
  const long = `${what} is too long. Keep it under ${max} letters.`
  if (huge(text)) return bad(long)
  const v = tidy(text.replace(EMOJI, ' ')).replace(/^[,;.\-_\s]+|[,;_\s]+$/gu, '')
  if (!v) return bad(`${what} is missing.`)
  if (symbols(v) > max) return bad(long)
  if (/^\S+@\S+\.\S+$/.test(v)) return bad('That is an email address. Write the name here.')
  // Somebody typed the whole booking into this field, or pasted a line from a list.
  const plain = digits || numbers ? '' : typed(v)
  const more = (what: string) => bad(`There is ${what} in the name. Write only the name here.`)
  if (/[^\s@]@[^\s@]+\.\p{L}{2}/u.test(plain)) return more('an email address')
  if (/[<>{}\\]|https?:/i.test(v)) return bad(`${what} has characters that do not belong in a name.`)
  // Programs write this sign where they could not read a letter.
  if (v.includes('\ufffd')) return bad(`${what} has a damaged letter. Type it again.`)
  if (hasCard(v)) return bad(CARD)
  // Of a telephone, or of the booking at an agency. Flights and rooms in a row are none: "Crew LH 2490/2491".
  if (plain.replace(NUMBERS, 'x').match(/\d(?:[\s().+/-]*\d){6,}/g)?.some(n => !rises(n.match(/\d+/g)!, 20))) return more('a long number')
  return (digits ? /[\p{L}\p{N}]/u : /\p{L}/u).test(v) ? good(v) : bad(`${what} needs letters.`)
}

export function readText(text: string, max: number, what: string): Read<string> {
  const long = `${what} is too long. Keep it under ${max} letters.`
  if (text.length > 20 * max + 2000) return bad(long)
  const v = tidyLines(text)
  if (!v) return bad(`${what} is empty.`)
  if (hasCard(v)) return bad(CARD)
  if (symbols(v) > max) return bad(long)
  return good(v)
}
/** One line that says something. A full stop is no reason. */
export function readReason(text: string, max: number, what = 'The reason'): Read<string> {
  if (text.length > 20 * max + 2000) return bad(`${what} is too long. Keep it under ${max} letters.`)
  const r = readText(tidy(text).replace(/(?<![.\s])\.$/u, ''), max, what)
  return r.ok && !/[\p{L}\p{N}]/u.test(r.value) ? bad(`${what} is empty.`) : r
}
/** A message to a guest, with nothing left to fill in. */
export function readMessage(text: string): Read<string> {
  const r = readText(text, 900, 'The message')
  const blank = r.ok && /\[[\p{L}\p{N} _-]{2,30}\]/u.exec(r.value)
  return blank ? bad(`There is still a blank in the message: ${blank[0]}.`) : r
}

const NOTHING = /^(none|no|nil|null|nothing|unknown|n\/?a|x+|-+|no (e-?mail|phone).*)$/i
const [LATIN, OTHER] = [/\p{Script=Latin}/gu, /[\p{Script=Cyrillic}\p{Script=Greek}]/gu]
/** A letter that is not what it looks like: an "а" from a Russian keyboard in "аnna". Mail would never arrive. */
function strange(name: string, domain: string): string | null {
  for (const part of [name, ...domain.split('.')]) {
    const [latin, other] = [part.match(LATIN) ?? [], part.match(OTHER) ?? []]
    if (latin.length && other.length) return latin.length < other.length ? latin[0] : other[0]!
  }
  return domain.match(OTHER) ? null : (name.match(OTHER)?.[0] ?? null)
}
/** Empty is fine: many guests give no email. needed: where somebody signs in with it. */
export function readEmail(text: string, { needed = false } = {}): Read<string> {
  if (huge(text)) return bad('That email address is too long.')
  // İ is how a Turkish keyboard writes a capital i.
  let v = typed(text).replace(/İ/g, 'I').replace(/^(?:mailto|(?:e-?)?mail(?: address)?)\s*:\s*/i, '')
  // One sign can stand for several letters, such as ㌀.
  if (v.length > 1000) return bad('That email address is too long.')
  if (NOTHING.test(v)) return bad(needed ? 'Enter your email address.' : 'Leave this empty if there is no email address.')
  if (new Set([...v.toLowerCase().matchAll(/[^\s<>()[\]"'“”„‘’«»,;:]+@[^\s<>()[\]"'“”„‘’«»,;:?]+/g)].map(m => m[0])).size > 1) return bad('Enter one email address, without spaces.')
  // Mail programs write the name with it: "Ana Bell <ana@gmail.com>;"
  const inside = /[<[]\s*(?:mailto:)?([^<>[\]]+@[^<>[\]]+)[>\]][\s,;]*$/i.exec(v)
  if (inside) v = inside[1]!
  v = v.replace(/\s*@\s*/g, '@').replace(/\?\w+=.*$/, '').replace(/^["'“”„‘’«»(<,;\s]+|[>"'“”„‘’«»),;.\s]+$/g, '')
  if (!v) return needed ? bad('Enter your email address.') : good('')
  // A comma is a slip for a point where the address is not complete before it: "ana,bell@gmail.com", "ana@gmail,com", "ana@gmail.co,uk".
  if (v.includes(',') && /^[^\s@;]+@[^\s@;]+$/.test(v)) {
    const near = readEmail(v.split(',').reduce((a, x) => (!readEmail(a).ok || (/\.co$/i.test(a) && x.length === 2) ? `${a}.${x}` : a + ' ')))
    if (near.ok) return bad(`Did you mean ${near.value}?`)
  }
  if (/[\s,;]/.test(v)) return bad('Enter one email address, without spaces.')
  if (!v.includes('@')) return bad('That email address has no @.')
  const [name, domain, ...more] = v.split('@') as [string, string, ...string[]]
  if (more.length || !name || v.includes('\ufffd') || !/^[^\s@"(),:;<>[\\\]]+$/.test(name) || name.startsWith('.') || name.endsWith('.') || name.includes('..')) return bad('That email address does not look right.')
  const odd = strange(name, domain)
  if (odd) return bad(`The letter "${odd}" is from another alphabet. Type the address again.`)
  if (!/^(?=.{3,253}$)([\p{L}\p{N}]([\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(\p{L}{2,24}|xn--[a-z0-9-]{2,59})$/iu.test(domain)) return bad('The part after the @ is incomplete, for example hotel.com.')
  if (v.length > 254) return bad('That email address is too long.')
  return good(`${name}@${domain.toLowerCase()}`)
}

const COMMON = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'aol.com', 'mail.com', 'ymail.com', 'email.com', 'gmx.com', 'gmx.net', 'me.com', 'mac.com', 'msn.com', 'pm.me', 'proton.me', 'yahoo.co.uk', 'hotmail.co.uk', 'yahoo.co.in', 'gmx.de', 'web.de', 'orange.fr', 'wanadoo.fr', 'libero.it']
/** Letters to add, drop, change or swap to get from one word to the other. Small numbers mean a slip of the finger. */
export function slips(a: string, b: string): number {
  const n = b.length + 1
  if (rows[0]!.length < n) rows = rows.map(() => new Uint16Array(n * 2))
  // The row for the letter that is looked at, and the two before it.
  let [now, last, first] = rows as [Uint16Array, Uint16Array, Uint16Array]
  for (let j = 0; j < n; j++) last[j] = j
  for (let i = 1; i <= a.length; i++) {
    now[0] = i
    const [x, before] = [a.charCodeAt(i - 1), a.charCodeAt(i - 2)]
    for (let j = 1; j < n; j++) {
      let least = Math.min(last[j]!, now[j - 1]!) + 1
      const y = b.charCodeAt(j - 1)
      least = Math.min(least, last[j - 1]! + (x === y ? 0 : 1))
      if (i > 1 && j > 1 && x === b.charCodeAt(j - 2) && before === y) least = Math.min(least, first[j - 2]! + 1)
      now[j] = least
    }
    ;[now, last, first] = [first, now, last]
  }
  return last[b.length]!
}
let rows = [0, 1, 2].map(() => new Uint16Array(64))
/** "maria@gmail.com" for "maria@gmial.com", or null when there is nothing to suggest. */
export function emailHint(email: string): string | null {
  const [name, domain] = email.split('@')
  if (!name || !domain || COMMON.includes(domain)) return null
  const near = COMMON.find(c => slips(domain, c) === 1) ?? COMMON.find(c => c.endsWith('.com') && domain.replace(/\.(con|cmo|comm|co|om|cm|vom|xom)$/, '.com') === c)
  if (near) return `${name}@${near}`
  // No address in the world ends like this.
  return /[^.]\.(con|cmo|comm|coom|ocm|cpm|vom|xom)$/.test(domain) ? `${name}@${domain.replace(/[a-z]+$/, 'com')}` : null
}

// "Tel.: 030 …", "Mobile number: …", "T: …"
export const CALLED = /^(?:(?:tel(?:[eé]fono?|ephone)?|phone|ph|mobile?|mob|cell(?:phone)?|handy|whats ?app|call|number|no|nr|t|m|p)(?!\p{L})[\s.:]*)+/iu
/** Empty is fine. */
export function readPhone(text: string): Read<string> {
  if (huge(text)) return bad('That phone number is too long.')
  const said = typed(text)
  if (!said) return good('')
  if (NOTHING.test(said)) return bad('Leave this empty if there is no phone number.')
  // "(+49) 711 1234567"
  const v = typed(said.replace(EMOJI, ' ').replace(/\(\s*(\+[\d\s./-]+)\)/g, '$1 ')).replace(CALLED, '').replace(/^['"]+|(?<=[\d)])[\s,;.'"]+$/g, '')
  if (hasCard(v)) return bad(CARD)
  const two = /^(\+|00)?([\d\s().-]+)(?:\s(?:or|and|&)\s|[,;/])\s*\+?([\d\s().-]+)$/i.exec(v)
  // "0049 711/1234567" is one number: no country has numbers so short that the first part could be a whole one.
  const [first, second] = two ? two.slice(2).map(x => x.replace(/\(0\)|\D/g, '').length) as [number, number] : [0, 0]
  if (two && (/[,;a-z&]/i.test(v) || (first > (two[1] ? 7 : 6) && second > 6))) return bad('Enter one phone number.')
  const m = /^(\+?[\d\s().\-/]+?)(?:\s*(?:ext(?:ension)?[.:]*|x|#)\s*(\d{1,6}))?$/i.exec(v)
  if (v && !m) return bad('A phone number has only digits, spaces and + ( ) -')
  // The way out of the country, 011 in America, does not belong to the number.
  const digits = m?.[1]!.replace(/^(?:00|011)|\D/g, '') ?? ''
  if (digits.length < 6) return bad('That phone number is too short.')
  if (digits.length > 15) return bad('That phone number is too long.')
  return good(m![1]!.trim() + (m![2] ? ` ext. ${m![2]}` : ''))
}

/** "2." is 2, as "98." is an amount. */
const unended = (text: string) => typed(text).replace(/(?<=[\p{L}\d%])[\s.,]+$/u, '')
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** A whole number between two limits. Understands "3", " 3 ", "three", "3 nights" and digits of other scripts. */
export function readCount(text: string, min: number, max: number, what: string): Read<number> {
  if (huge(text)) return bad(`${what} must be a number.`)
  const v = unended(text).toLowerCase().replace(/^(\S+) ?(people|persons?|pax|adults?|guests?|nights?|floors?|rooms?|minutes?|min)$/, '$1')
  if (!v) return bad(`${what} is missing.`)
  if (/^\d+\D*[^\d.,]\D*\d/.test(v)) return bad(/people|guests/.test(what) ? 'Enter one number, with children.' : 'Enter one number.')
  const n = WORDS.includes(v) ? WORDS.indexOf(v) : /^\+?\d{1,9}$/.test(v) ? Number(v) : NaN
  if (Number.isNaN(n)) return bad(/^-/.test(v) ? `${what} cannot be below ${min}.` : /^\d+[.,]\d+$/.test(v) ? `${what} must be a whole number.` : `${what} must be a number.`)
  if (n < min) return bad(`${what} must be at least ${min}.`)
  if (n > max) return bad(`${what} can be at most ${max}.`)
  return good(n)
}

// Where these are used, 1.200 means one thousand two hundred.
const DOTTED = new Set(['EUR', 'IDR', 'VND', 'BRL', 'ARS', 'CLP', 'COP', 'TRY', 'DKK', 'NOK', 'SEK', 'RON', 'HUF', 'CZK', 'PLN'])
// Where these are used, 1 200 means the same. Elsewhere it is more likely a forgotten point, unless nothing can stand behind a point.
const SPACED = new Set(['EUR', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'CHF', 'ZAR', 'CAD', 'RON', 'VND'])
/** Other ways to write a currency, besides its sign, its three letters and its name. */
const ALSO: Record<string, string> = {
  USD: '$ us$', CAD: '$ c$', AUD: '$ au$', NZD: '$', SGD: '$', HKD: '$', MXN: '$', ARS: '$', CLP: '$', COP: '$', JPY: '円 ¥', CNY: '元 ¥ rmb', KRW: '원', CHF: 'fr. sfr. fr sfr', INR: 'rs. rs', LKR: 'rs. rs', NPR: 'rs. rs', IDR: 'rp.',
  SEK: 'kr. kr', NOK: 'kr. kr', DKK: 'kr. kr', KES: 'ksh. sh', PLN: 'zł zl', CZK: 'kč kc', HUF: 'ft', TRY: 'tl', ILS: 'nis', AED: 'dhs dh', MAD: 'dhs dh', SAR: 'sr', KWD: 'kd', EGP: 'le £', VND: 'đ d',
}
const signs = new Map(CURRENCIES.map(c => {
  const name = c.name.toLowerCase()
  const last = name.split(' ').pop()!
  return [c.code, [...new Set([c.code.toLowerCase(), c.symbol.normalize('NFKC').toLowerCase(), name, currencyNames(c.code).toLowerCase(), last, currencyNames(c.code).toLowerCase().split(' ').pop()!, ...(ALSO[c.code] ?? '').split(' ').filter(Boolean)])].sort((a, b) => b.length - a.length)] as const
}))
/** Takes a currency off the front or the end, if it is there. */
function without(v: string, all: readonly string[]): string {
  for (const s of all) {
    if (v.startsWith(s) && !/^\p{L}/u.test(/\p{L}$/u.test(s) ? v.slice(s.length) : '')) return v.slice(s.length).trim()
    if (v.endsWith(s) && !/\p{L}$/u.test(/^\p{L}/u.test(s) ? v.slice(0, -s.length) : '')) return v.slice(0, -s.length).trim()
  }
  return v
}
/** Reads "98", "$1,200.50", "1.200,50", "24 dollars", "500/-". Says no when it could mean two things. */
export function readMoney(text: string, code: string, { min = 1, max = mostOf(code) }: { min?: Cents; max?: Cents } = {}): Read<Cents> {
  const { digits, name } = currencyOf(code)
  // An example has to be an amount of this currency: 98 yen, 98.50 dollars, 98.500 dinars.
  const small = digits ? '.5'.padEnd(digits + 1, '0') : ''
  const [ONLY, LIKE] = [`An amount has only digits, for example 98${small}.`, `Write the amount like 1,200${small}.`]
  if (huge(text)) return bad(ONLY)
  let v = typed(text).toLowerCase().replace(/٫/g, '.').replace(/[٬،]/g, ',')
  const own = signs.get(code) ?? [code.toLowerCase()]
  // "$24 USD" has it twice. "24,-" and "500/-" mean no small change.
  for (let i = 0; i < 3; i++) v = without(v, own).replace(/(\d) ?[.,:/][-=]{1,2}$/, '$1')
  if (!v) return bad('Enter an amount.')
  if (/[^\d\s.,'’()+-]/.test(v) && CURRENCIES.some(c => /^[-+(]?\d/.test(without(v, signs.get(c.code)!)) && without(v, signs.get(c.code)!) !== v)) return bad(`This hotel works in ${currencyNames(code)}.`)
  if (/^\(.*\)$|^-|-$/.test(v)) return bad('Enter an amount above zero.')
  if (/\d ?- ?\d/.test(v)) return bad('Enter one amount.')
  // Zeros at the front say nothing: "05,000" was typed behind the 0 that stood there.
  v = v.replace(/^\+ ?/, '').replace(/^0+(?=\d)/, '')
  if (/\s/.test(v)) {
    if (/[^\d\s.,]/.test(v)) return bad(ONLY)
    if (!/^\d{1,3}( \d{3})+([.,]\d{1,3})?$/.test(v) || (digits && !/[.,]/.test(v) && !SPACED.has(code))) return bad(LIKE)
    v = v.replace(/\s/g, '')
  }
  v = v.replace(/(\d)['’](?=\d{3}(\D|$))/g, '$1')
  if (!/^[\d.,]+$/.test(v) || !/\d/.test(v)) return bad(ONLY)
  const dots = v.split('.').length - 1
  const commas = v.split(',').length - 1
  let whole = v
  let part = ''
  if (dots && commas) {
    const mark = v.lastIndexOf('.') > v.lastIndexOf(',') ? '.' : ','
    if (v.split(mark).length > 2) return bad(LIKE)
    ;[whole, part] = v.split(mark) as [string, string]
  } else if (dots === 1 || commas === 1) {
    const [a, b] = v.split(/[.,]/) as [string, string]
    if (b.length === 3 && /^[1-9]\d{0,2}$/.test(a)) {
      // "1,200" is thousands. "1.200" only where people write it like that. With three decimals only the point is clear.
      if (digits === 3 ? commas : dots && !DOTTED.has(code)) return bad(LIKE)
      if (digits === 3) [whole, part] = [a, b]
      else whole = v
    } else [whole, part] = [a, b]
  }
  const marks = whole.replace(/\d/g, '')
  if (marks && !/^\d{1,3}([.,]\d{3})+$/.test(whole) && !/^\d{1,2}(,\d{2})*,\d{3}$/.test(whole)) return bad(LIKE)
  if (marks && new Set(marks).size > 1) return bad(LIKE)
  const n = whole.replace(/\D/g, '') || '0'
  // Also when the last ones are zeros: "1,0000" was meant to be more than 1.
  if (part.length > digits) return bad(!digits ? `${name} has no smaller unit. ${LIKE}` : v.at(-1 - part.length) === '.' ? `Use at most ${digits} digits after the point.` : LIKE)
  if (n.length > 12) return bad(`The most is ${money(max, code)}.`)
  const cents = Number(n) * 10 ** digits + Number(part.slice(0, digits).padEnd(digits, '0') || 0)
  if (cents === 0 && min > 0) return bad('Enter an amount above zero.')
  if (cents < min) return bad(`The least is ${money(min, code)}.`)
  if (cents > max) return bad(`The most is ${money(max, code)}.`)
  return good(cents)
}

/** A percentage without its sign, up to one digit after the point. */
export function readPercent(text: string, max = 100): Read<number> {
  if (huge(text)) return bad('A percentage has only digits, for example 10.')
  const v = unended(text).replace(/ ?(%|percent|per cent)$/i, '').replace(',', '.')
  if (!v) return bad('Enter a percentage.')
  if (/^-/.test(v)) return bad('Enter the percentage without a minus.')
  if (!/^\+?\d{1,4}(\.\d+)?$/.test(v)) return bad('A percentage has only digits, for example 10.')
  if (/\.\d(?:0*[1-9]|\d\d)/.test(v)) return bad('Use at most one digit after the point.')
  const n = Number(v)
  if (n <= 0) return bad('Enter a percentage above zero.')
  if (n > max) return bad(`The most is ${max}%.`)
  return good(n)
}

/** The rate of a tax in thousandths of a percent, because there are some of 8.875%. That is 8875. */
export function readRate(text: string): Read<number> {
  if (huge(text)) return bad('A percentage has only digits, for example 6 or 8.875.')
  const v = unended(text).replace(/ ?(%|percent|per cent)$/i, '').replace(',', '.')
  if (!v) return bad('Enter a percentage.')
  if (/^-/.test(v)) return bad('Enter the percentage without a minus.')
  const [, whole, rest = ''] = /^\+?(\d{1,4})(?:\.(\d*))?$/.exec(v) ?? []
  if (whole === undefined) return bad('A percentage has only digits, for example 6 or 8.875.')
  if (/[1-9]/.test(rest.slice(3))) return bad('Use at most three digits after the point.')
  const n = Number(whole) * 1000 + Number(rest.slice(0, 3).padEnd(3, '0'))
  if (n <= 0) return bad('Enter a percentage above zero.')
  return n > 100_000 ? bad('The most is 100%.') : good(n)
}

const ROOM = 'A room number has up to 8 letters, digits, spaces or dashes.'
// "10²" would become 102.
const SMALL = /[²³¹\u2070-\u209f]/
/** "102" for "Room 102", "No. 102", "#102", "102." and digits of other scripts, "A1" for "Room A1". "NR7" stays "NR7". */
const onlyRoom = (text: string) =>
  typed(text.replace(/№|\bn\s?[°º]/gi, '#')).replace(/^(?:(?:rooms?|rm|numbers?|no|nr|zimmer)(?:[.:]\s*|\s+|(?=#))|#\s*)+(?=\p{L}{0,3}\d)/iu, '').replace(/^#\s*|[\s.\-/]+$/g, '')
export function readRoomNumber(text: string): Read<string> {
  if (huge(text) || SMALL.test(text)) return bad(ROOM)
  const v = onlyRoom(text)
  if (!v) return bad('The room number is missing.')
  // A mark that belongs to a letter, as in Hindi and Thai, is no letter of its own. No letter has more than a few.
  return /^(?:\p{L}\p{M}{0,6}|\p{N})(?:\p{L}\p{M}{0,6}|[\p{N} .\-/])*$/u.test(v) && symbols(v.replace(/\p{M}/gu, '')) <= 8 ? good(v) : bad(ROOM)
}
/** A list of rooms: "101-110, 201 and 202". A range becomes all its rooms. perhaps: what can be a range and the name of one room, such as "10-11", so that somebody asks. "110-101" counts backwards, so it stays a name until then. one: those that are one room. */
export function readRoomNumbers(text: string, one: readonly string[] = []): Read<{ numbers: string[]; perhaps: string[] }> {
  if (text.length > 20_000) return bad('That is too long for a list of rooms.')
  const [numbers, perhaps]: [string[], string[]] = [[], []]
  const wrong = (said: string) => bad(`"${said.slice(0, 30)}" is no room number. ${ROOM}`)
  for (const said of tidyLines(text).split(/[\n,;&+]|\s(?:and|und|et|y)\s/i)) {
    const all = onlyRoom(said)
    if (!all) continue
    if (SMALL.test(said)) return wrong(tidy(said))
    // "101 102 105-110" has only blanks between the rooms.
    for (const piece of /^\d[\d .-]*$/.test(all) ? all.split(/(?<=\d) (?=\d)/) : [all]) {
      const [, wing = '', first = '', sign, last = ''] = (!one.includes(piece) && /^(\p{L}{0,3})(\d{1,4}) ?(-|\.\.+|to|bis) ?(?:\1)?(\d{1,4})$/iu.exec(piece)) || []
      const [from, to] = [Number(first), Number(last)]
      const name = sign === '-' && readRoomNumber(piece).ok
      if (name) perhaps.push(piece)
      if (sign && (name ? to > from : to >= from)) {
        if (to - from > 500) return bad(`From ${first} to ${last} are too many rooms.`)
        for (let n = from; n <= to; n++) numbers.push(wing + String(n).padStart(first.length, '0'))
        continue
      }
      if (sign && !name) return bad(`"${piece}" counts backwards. Write the lower number first.`)
      const word = piece === all ? tidy(said) : piece
      const r = readRoomNumber(word)
      if (!r.ok) return wrong(word)
      numbers.push(r.value)
    }
  }
  return numbers.length ? good({ numbers, perhaps }) : bad('The room number is missing.')
}

// Letters of the Cyrillic and the Greek alphabet that look like one of ours.
const TWINS = new Map([...'АВЕКМНОРСТУХІЈЅΑΒΕΖΗΙΚΜΝΟΡΤΥΧ'].map((c, i) => [c, 'ABEKMHOPCTYXIJSABEZHIKMNOPTYX'[i]!]))
/** What somebody sees at a glance: "12 A" is "12a", "1O2" and "102" look the same, and so does a letter from another alphabet. */
export const glance = (n: string) =>
  n.replace(/(?<=\p{L})[ .\-/]+|[ .\-/]+(?=\p{L})/gu, '').replace(/[ .\-/]+/g, '-').replace(/\p{L}/gu, c => TWINS.get(c.toUpperCase()) ?? c).replace(/[lI]/g, '1').replace(/[oO]/g, '0').toUpperCase()
/** Finds a room by its number, however it is written. */
export function roomsByNumber<R extends { number: string }>(rooms: Iterable<R> = []) {
  const [same, alike] = [new Map<string, R>(), new Map<string, R>()]
  const add = (r: R) => {
    same.set(r.number.toLowerCase(), r)
    alike.set(glance(r.number), r)
  }
  for (const r of rooms) add(r)
  return { add, get: (number: string) => same.get(number.toLowerCase()) ?? alike.get(glance(number)) }
}

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'qwertzuiop', 'azertyuiop', '1q2w3e4r5t6z7u8i9o0p', '1q2w3e4r5t6y7u8i9o0p']
/** own: what somebody who knows this person would try first, such as the name of the hotel. */
export function readPassword(text: string, own: readonly string[] = []): Read<string> {
  // Never repaired: a password must stay exactly as typed.
  if (text.length > 200) return bad('Use at most 200 characters.')
  if (symbols(text) < 10) return bad('Use at least 10 characters.')
  const small = text.toLowerCase()
  const near = [...small].slice(1).filter((c, i) => Math.abs(c.codePointAt(0)! - small.codePointAt(i)!) < 2).length
  const bare = searchKey(text).replace(/[^\p{L}\p{N}]/gu, '')
  const easy =
    /^(.{1,12}?)\1+$/su.test(small) || near >= 0.8 * (small.length - 1) || (bare && ROWS.some(r => r.includes(bare.slice(0, 10)) || bare.startsWith(r))) || /^(pass?wor[dt]|welcome|letmein|iloveyou|administrator|guestai).{0,5}$/.test(bare) ||
    own.some(o => [o, o.split('@')[0]!].some(x => searchKey(x).replace(/[^\p{L}\p{N}]/gu, '') === bare.replace(/\d{1,4}$/, '') && bare))
  return easy ? bad('That password is too easy to guess.') : good(text)
}
