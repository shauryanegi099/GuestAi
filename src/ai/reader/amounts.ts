// Money, percentages and people. Money is read by the core, so the same text means the same amount here and in every form.
import { CURRENCIES, currencyNames, currencyOf, type Cents, type Currency } from '@/core/money'
import { readMoney, readPercent } from '@/core/read'
import type { Hit } from './names'
import { isNumber, numberAt, type Word } from './words'

export interface Amount {
  cents: Cents
  /** Why it is not an amount here, in a sentence. */
  wrong?: string
  /** Said as money: "$24", "24 dollars", "24.50". Not for a plain "24". */
  clear: boolean
}

const EXTRA: Record<string, string[]> = { USD: ['buck', 'bucks'], GBP: ['quid'], INR: ['rs'], LKR: ['rs'], NPR: ['rs'], SEK: ['kronor', 'kr'], NOK: ['kroner', 'kr'], DKK: ['kroner', 'kr'], CNY: ['rmb'], CZK: ['crowns'], RON: ['lei'] }
/** What people call this money: "dollar", "dollars", "usd". */
const wordsFor = new Map(CURRENCIES.map(c => {
  const last = c.name.split(' ').at(-1)!.toLowerCase()
  return [c.code, new Set([last, last + 's', c.code.toLowerCase(), ...(EXTRA[c.code] ?? [])])]
}))
const anyWord = new Set([...wordsFor.values()].flatMap(w => [...w]))
const signs = CURRENCIES.map(c => c.symbol).filter(x => /[^A-Za-z]/.test(x)).sort((a, b) => b.length - a.length)
/** The part of a symbol that people type: "$" for "CA$". */
const plainSign = (c: Currency) => c.symbol.replace(/[A-Za-z]/g, '')
const isMine = (sign: string, own: Currency) => sign === own.symbol || sign === plainSign(own)

const foreign = (code: string): Pick<Amount, 'wrong'> => ({ wrong: `This hotel works in ${currencyNames(code)}.` })

/** An amount of money that starts here. A plain number counts too, with clear: false. */
export function amountAt(words: readonly Word[], i: number, end: number, code: string): Hit<Amount> | null {
  if (i >= end) return null
  const own = currencyOf(code)
  const mine = wordsFor.get(code) ?? new Set([code.toLowerCase()])
  let k = i
  let sign = ''
  let raw = words[k]!.raw
  // "usd 24", "rs 500"
  if (anyWord.has(words[k]!.w) && k + 1 < end && !words[k]!.after && isNumber(words[k + 1]!.w)) {
    sign = mine.has(words[k]!.w) ? 'word' : 'other'
    raw = words[++k]!.raw
  }
  const found = signs.find(x => raw.startsWith(x) || raw.endsWith(x))
  if (found) {
    if (sign === '' || sign === 'word') sign = isMine(found, own) ? 'word' : 'other'
    raw = raw.split(found).join('')
    if (!raw && k + 1 < end) raw = words[++k]!.raw
  }
  // "24usd"
  const stuck = /^([\d.,]+)([a-z]{2,4})$/i.exec(raw)
  if (stuck && anyWord.has(stuck[2]!.toLowerCase())) {
    sign = mine.has(stuck[2]!.toLowerCase()) ? sign || 'word' : 'other'
    raw = stuck[1]!
  }
  let to = k + 1
  let number: string | null = isNumber(raw) ? raw : null
  if (number === null && !found) {
    const spoken = numberAt(words.slice(0, end), k)
    if (spoken) [number, to] = [String(spoken.n), spoken.to]
  }
  if (number === null) return null
  const next = to < end && !words[to - 1]!.after ? words[to]!.w : ''
  if (signs.includes(next)) {
    // "24 €"
    if (sign !== 'other') sign = isMine(next, own) ? 'word' : 'other'
    to++
  } else if (next && anyWord.has(next)) {
    if (sign !== 'other') sign = mine.has(next) ? 'word' : 'other'
    to++
  } else if (next && to + 1 < end && anyWord.has(words[to + 1]!.w) && CURRENCIES.some(c => c.name.toLowerCase().split(' ')[0] === next)) {
    // "24 swiss francs"
    const said = CURRENCIES.find(c => c.name.toLowerCase().startsWith(next + ' ') && wordsFor.get(c.code)!.has(words[to + 1]!.w))
    if (said) {
      sign = said.code === code ? 'word' : 'other'
      to += 2
    }
  }
  if (sign === 'other') return { to, value: { cents: 0, clear: true, ...foreign(code) } }
  const r = readMoney(number, code)
  const clear = sign === 'word' || /[.,]\d\d$/.test(number)
  return { to, value: r.ok ? { cents: r.value, clear } : { cents: 0, clear, wrong: r.error } }
}

export interface Share {
  percent: number
  wrong?: string
}
/** "10%", "10 percent", "half" */
export function percentAt(words: readonly Word[], i: number, end: number): Hit<Share> | null {
  if (i >= end) return null
  const w = words[i]!.w
  let text = w
  let to = i + 1
  if (!w.endsWith('%')) {
    const n = isNumber(w) ? { text: w, to } : numberAt(words.slice(0, end), i)
    if (!n || n.to >= end || !['%', 'percent', 'pct', 'procent'].includes(words[n.to]!.w)) return null
    text = 'text' in n ? n.text : String(n.n)
    to = n.to + 1
  }
  const r = readPercent(text)
  return { to, value: r.ok ? { percent: r.value } : { percent: 0, wrong: r.error } }
}

const ONE = ['alone', 'solo', 'single']
const GROWN = ['person', 'people', 'persons', 'adult', 'adults', 'guest', 'guests', 'pax', 'ppl']
const SMALL = ['child', 'children', 'kid', 'kids', 'baby', 'babies', 'infant', 'infants', 'toddler', 'toddlers']
interface Group extends Hit<number> {
  /** Somebody grown up is counted, too. */
  grown: boolean
}
/** One count: "4 people", "a child", "a couple", "family of four" */
function groupAt(words: readonly Word[], i: number, end: number): Group | null {
  const w = (k: number) => (k < end ? words[k]!.w : '')
  if (ONE.includes(w(i))) return { to: i + 1, value: 1, grown: true }
  const lead = ['a', 'the', 'just', 'only'].includes(w(i)) ? i + 1 : i
  if (lead > i && w(lead) === 'me') return { to: lead + 1, value: 1, grown: true }
  if (w(lead) === 'couple' && w(lead + 1) !== 'of') return { to: lead + 1, value: 2, grown: true }
  if (['family', 'party', 'group'].includes(w(lead)) && w(lead + 1) === 'of') {
    const n = numberAt(words.slice(0, end), lead + 2)
    return n && { to: n.to, value: n.n, grown: true }
  }
  const one = ['a', 'an'].includes(w(i))
  const n = one ? { n: 1, to: i + 1 } : numberAt(words.slice(0, end), i)
  // "Phone 555 4567, guest name Rose" is not about 4567 guests.
  if (!n || /[,;:.?!]/.test(words[n.to - 1]!.after)) return null
  if (w(n.to) === 'of' && w(n.to + 1) === 'us') return { to: n.to + 2, value: n.n, grown: true }
  const grown = GROWN.includes(w(n.to))
  // "A guest" is somebody, not a number of people.
  if (!(grown || SMALL.includes(w(n.to))) || (one && grown && w(n.to) !== 'person')) return null
  return { to: n.to + 1, value: n.n, grown }
}
/** "2 adults and 1 child", "2 adults, 1 child" are three. In "4 people, 2 children" the children may be among the four. */
function crowdAt(words: readonly Word[], i: number, end: number): Group | null {
  let all = groupAt(words, i, end)
  while (all) {
    const between = words[all.to]?.w ?? ''
    const more = groupAt(words, ['and', 'plus', '&', 'with'].includes(between) ? all.to + 1 : all.to, end)
    const apart = [all, more].some(g => g?.grown && /^(adults?|couple)$/.test(words[g.to - 1]!.w))
    if (!more || (all.grown && more.grown) || !(apart || ['and', 'plus', '&'].includes(between))) break
    all = { to: more.to, value: all.value + more.value, grown: all.grown || more.grown }
  }
  return all
}
export function peopleAt(words: readonly Word[], i: number, end: number): Hit<number> | null {
  const all = crowdAt(words, i, end)
  return all?.grown ? all : null
}
/** "2 children", "a baby": somebody comes with them, and nobody said how many people that are. */
export function childrenAt(words: readonly Word[], i: number, end: number): Hit<number> | null {
  const all = crowdAt(words, i, end)
  return all && !all.grown ? all : null
}
