// Money is always a whole number of the smallest unit. It becomes text only here.
export type Cents = number

export interface Currency {
  code: string
  name: string
  symbol: string
  digits: 0 | 2 | 3
}

const list: [string, string, string, (0 | 2 | 3)?][] = [
  ['USD', 'US dollar', '$'], ['EUR', 'Euro', '€'], ['GBP', 'British pound', '£'], ['INR', 'Indian rupee', '₹'], ['CAD', 'Canadian dollar', 'CA$'],
  ['AUD', 'Australian dollar', 'A$'], ['NZD', 'New Zealand dollar', 'NZ$'], ['JPY', 'Japanese yen', '¥', 0], ['CNY', 'Chinese yuan', 'CN¥'], ['KRW', 'South Korean won', '₩', 0],
  ['SGD', 'Singapore dollar', 'S$'], ['HKD', 'Hong Kong dollar', 'HK$'], ['THB', 'Thai baht', '฿'], ['IDR', 'Indonesian rupiah', 'Rp', 0], ['MYR', 'Malaysian ringgit', 'RM'],
  ['PHP', 'Philippine peso', '₱'], ['VND', 'Vietnamese dong', '₫', 0], ['LKR', 'Sri Lankan rupee', 'Rs'], ['NPR', 'Nepalese rupee', 'NRs'], ['AED', 'UAE dirham', 'AED'],
  ['SAR', 'Saudi riyal', 'SAR'], ['KWD', 'Kuwaiti dinar', 'KWD', 3], ['ILS', 'Israeli shekel', '₪'], ['TRY', 'Turkish lira', '₺'], ['CHF', 'Swiss franc', 'CHF'],
  ['SEK', 'Swedish krona', 'SEK'], ['NOK', 'Norwegian krone', 'NOK'], ['DKK', 'Danish krone', 'DKK'], ['PLN', 'Polish zloty', 'PLN'], ['CZK', 'Czech koruna', 'CZK'],
  ['HUF', 'Hungarian forint', 'HUF', 0], ['RON', 'Romanian leu', 'RON'], ['ZAR', 'South African rand', 'R'], ['KES', 'Kenyan shilling', 'KSh'], ['MAD', 'Moroccan dirham', 'MAD'],
  ['EGP', 'Egyptian pound', 'E£'], ['MXN', 'Mexican peso', 'MX$'], ['BRL', 'Brazilian real', 'R$'], ['ARS', 'Argentine peso', 'AR$'], ['CLP', 'Chilean peso', 'CL$', 0], ['COP', 'Colombian peso', 'CO$'],
]
export const CURRENCIES: readonly Currency[] = list.map(([code, name, symbol, digits = 2]) => ({ code, name, symbol, digits }))
const known = new Map(CURRENCIES.map(c => [c.code, c]))
export const currencyOf = (code: string): Currency => known.get(code) ?? { code, name: code, symbol: code, digits: 2 }
export const isCurrency = (code: string) => known.has(code)
/** How many smallest units make one: 100 for dollars, 1 for yen. */
export const unitOf = (code: string) => 10 ** currencyOf(code).digits

// Where a large bill has many zeros. The database holds up to 2,147,483,647 smallest units.
const SMALL = new Set(['INR', 'JPY', 'KRW', 'IDR', 'VND', 'LKR', 'NPR', 'CLP', 'COP', 'ARS', 'HUF', 'KES', 'PHP', 'EGP'])
/** The largest amount somebody can type at once. */
export const mostOf = (code: string): Cents => (SMALL.has(code) ? 2_000_000_000 : 1_000_000 * unitOf(code))

const MANY: Record<string, string> = { EUR: 'euros', SEK: 'Swedish kronor', NOK: 'Norwegian kroner', DKK: 'Danish kroner', RON: 'Romanian lei', BRL: 'Brazilian reais' }
/** "US dollars" */
export const currencyNames = (code: string) => MANY[code] ?? currencyOf(code).name.replace(/(dollar|pound|rupee|peso|dirham|riyal|dinar|shekel|franc|shilling)$/, '$1s')

// 1,23,456 in India, 123,456 elsewhere.
const group = (whole: string, code: string) => (code === 'INR' ? whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,') : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ','))

/** A price that was worked out: whole dollars, or tens of cents where a night costs very little. Never nothing. */
export function rounded(cents: number, code: string): Cents {
  const unit = unitOf(code)
  const small = cents < 50 * unit && unit >= 10 ? unit / 10 : unit
  return Math.max(unit, Math.round(cents / small) * small)
}

/** For a field that somebody can change: "98", "98.50", "1234.50". There is only one way to read it. */
export function amountText(cents: Cents, code: string): string {
  const { digits } = currencyOf(code)
  const unit = 10 ** digits
  return cents % unit ? (cents / unit).toFixed(digits) : String(cents / unit)
}
/** "$1,234.50". short leaves out ".00". */
export function money(cents: Cents, code: string, short = false): string {
  const { symbol, digits } = currencyOf(code)
  const unit = 10 ** digits
  const n = Math.abs(Math.round(cents))
  const rest = n % unit
  const text = group(String(Math.floor(n / unit)), code) + (digits && !(short && rest === 0) ? '.' + String(rest).padStart(digits, '0') : '')
  return `${cents < 0 ? '-' : ''}${symbol}${/[A-Za-z]$/.test(symbol) ? '\u00a0' : ''}${text}`
}
