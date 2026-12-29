// Small helpers for plain sentences.
/** "1 night", "3 nights" */
/** 1715 as "1,715" */
export const whole = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
export const count = (n: number, one: string, many = one + 's') => `${whole(n)} ${n === 1 ? one : many}`
export const people = (n: number) => count(n, 'person', 'people')
/** A share from 0 to 1 as "84%". "100%" only when it is all, and "0%" only when it is nothing. */
export const percent = (share: number) => `${share > 0 && share < 1 ? Math.min(99, Math.max(1, Math.round(share * 100))) : Math.round(share * 100)}%`
/** "a", "a and b", "a, b and c" */
export const list = (parts: readonly string[]) => (parts.length < 2 ? (parts[0] ?? '') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]!)
/** Only for our own words. What people typed stays as it is: nobody writes "tV" or "iT support". */
/** "an Apartment", "a Loft", "a Unit" */
export const an = (name: string) => `${/^(?:[aeio]|u(?!ni|s|ti))/i.test(name) ? 'an' : 'a'} ${name}`
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
export const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
/** Sorts "9" before "10", and names without caring about accents or capitals. */
export const natural = (a: string, b: string) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0)
// Letters that are not a plain letter with a mark on it. The last ones are written one way in Persian and another way in Arabic.
const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', ħ: 'h', ŧ: 't', ə: 'e', ς: 'σ', ي: 'ی', ى: 'ی', ك: 'ک', ة: 'ه' }
const OTHERS = new RegExp(`[${Object.keys(LETTERS).join('')}]`, 'g')
/** For finding people: "obrien" finds O’Brien, "soren" finds Søren. Marks that change the letter, as in Hindi or Thai, stay. */
export const searchKey = (s: string) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f\u05b0-\u05c7\u0640\u064b-\u0655\u0670\u200c\u200d]/g, '').toLowerCase().replace(OTHERS, c => LETTERS[c]!).replace(/['‘’ʻʼ`´.\u002d\u2010-\u2015]/g, '').replace(/\s+/g, ' ').trim()
/** A name without anything that people write differently: capitals, accents, spaces. */
export const nameKey = (name: string) => searchKey(name).replace(/ /g, '')
/** Two ways to write the same name. */
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
/** For comparing words: no accents, no capitals, no extra spaces. */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** "301 to 328", "118, 120 and 122", "101 to 110 and 201 to 210". Numbers that follow each other are one stretch from three on. */
export function numbersText(numbers: readonly string[], most = 4): string {
  const stretches: string[][] = []
  for (const n of [...numbers].sort(natural)) {
    const last = stretches.at(-1)
    const before = last?.at(-1)
    if (before && /^\d+$/.test(before) && /^\d+$/.test(n) && before.length === n.length && Number(n) === Number(before) + 1) last!.push(n)
    else stretches.push([n])
  }
  const parts = stretches.flatMap(x => (x.length > 2 ? [{ text: `${x[0]} to ${x.at(-1)}`, rooms: x.length }] : x.map(text => ({ text, rooms: 1 }))))
  if (parts.length <= most) return list(parts.map(p => p.text))
  return list([...parts.slice(0, most - 1).map(p => p.text), `${parts.slice(most - 1).reduce((n, p) => n + p.rooms, 0)} more`])
}
