// Where guests live: a state of the US ("US-ME") or a country ("CA"). Only that much is kept, never a street or a town.
import type { Look } from './look'
import type { Booking, Guest } from './types'

export type Region = 'New England' | 'Mid-Atlantic' | 'South' | 'Midwest' | 'West'
/** Name, column and row on a map where every state is a square of the same size, and the part of the country. */
export const STATES: Readonly<Record<string, readonly [name: string, x: number, y: number, part: Region]>> = {
  AK: ['Alaska', 0, 0, 'West'], ME: ['Maine', 10, 0, 'New England'],
  VT: ['Vermont', 9, 1, 'New England'], NH: ['New Hampshire', 10, 1, 'New England'],
  WA: ['Washington', 0, 2, 'West'], ID: ['Idaho', 1, 2, 'West'], MT: ['Montana', 2, 2, 'West'], ND: ['North Dakota', 3, 2, 'Midwest'], MN: ['Minnesota', 4, 2, 'Midwest'], IL: ['Illinois', 5, 2, 'Midwest'], WI: ['Wisconsin', 6, 2, 'Midwest'], MI: ['Michigan', 7, 2, 'Midwest'], NY: ['New York', 8, 2, 'Mid-Atlantic'], RI: ['Rhode Island', 9, 2, 'New England'], MA: ['Massachusetts', 10, 2, 'New England'],
  OR: ['Oregon', 0, 3, 'West'], NV: ['Nevada', 1, 3, 'West'], WY: ['Wyoming', 2, 3, 'West'], SD: ['South Dakota', 3, 3, 'Midwest'], IA: ['Iowa', 4, 3, 'Midwest'], IN: ['Indiana', 5, 3, 'Midwest'], OH: ['Ohio', 6, 3, 'Midwest'], PA: ['Pennsylvania', 7, 3, 'Mid-Atlantic'], NJ: ['New Jersey', 8, 3, 'Mid-Atlantic'], CT: ['Connecticut', 9, 3, 'New England'],
  CA: ['California', 0, 4, 'West'], UT: ['Utah', 1, 4, 'West'], CO: ['Colorado', 2, 4, 'West'], NE: ['Nebraska', 3, 4, 'Midwest'], MO: ['Missouri', 4, 4, 'Midwest'], KY: ['Kentucky', 5, 4, 'South'], WV: ['West Virginia', 6, 4, 'South'], VA: ['Virginia', 7, 4, 'South'], MD: ['Maryland', 8, 4, 'Mid-Atlantic'], DE: ['Delaware', 9, 4, 'Mid-Atlantic'],
  AZ: ['Arizona', 1, 5, 'West'], NM: ['New Mexico', 2, 5, 'West'], KS: ['Kansas', 3, 5, 'Midwest'], AR: ['Arkansas', 4, 5, 'South'], TN: ['Tennessee', 5, 5, 'South'], NC: ['North Carolina', 6, 5, 'South'], SC: ['South Carolina', 7, 5, 'South'], DC: ['Washington, D.C.', 8, 5, 'Mid-Atlantic'],
  OK: ['Oklahoma', 3, 6, 'South'], LA: ['Louisiana', 4, 6, 'South'], MS: ['Mississippi', 5, 6, 'South'], AL: ['Alabama', 6, 6, 'South'], GA: ['Georgia', 7, 6, 'South'],
  HI: ['Hawaii', 0, 7, 'West'], TX: ['Texas', 3, 7, 'South'], FL: ['Florida', 8, 7, 'South'],
}
const COUNTRIES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WS YE YT ZA ZM ZW'.split(' ')
const names = new Intl.DisplayNames(['en'], { type: 'region' })
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z]+/g, ' ').trim()
const ALSO: Record<string, string> = { usa: 'US', 'u s a': 'US', 'u s': 'US', america: 'US', 'united states of america': 'US', 'the united states': 'US', states: 'US', uk: 'GB', 'u k': 'GB', 'great britain': 'GB', britain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', holland: 'NL', 'the netherlands': 'NL', turkey: 'TR', 'czech republic': 'CZ', 'south korea': 'KR', korea: 'KR', 'new brunswick': 'CA', quebec: 'CA', ontario: 'CA', 'nova scotia': 'CA', 'prince edward island': 'CA' }
const byState = new Map<string, string>([...Object.entries(STATES).map(([code, [name]]) => [plain(name), code] as const), ['washington dc', 'DC'], ['washington d c', 'DC'], ['district of columbia', 'DC'], ['washington state', 'WA'], ['new york state', 'NY']])
const byCountry = new Map<string, string>([...COUNTRIES.map(code => [plain(names.of(code) ?? code), code] as const), ...Object.entries(ALSO)])

/** The words of a state or a country. A state goes first: Georgia is the one in the south. */
export const placeCalled = (words: string): string => {
  const w = plain(words)
  const state = byState.get(w)
  return state ? `US-${state}` : (byCountry.get(w) ?? '')
}
const code = (s: string) => s.trim().replace(/\./g, '').toUpperCase()
/** As other programs write it, in two fields: "ME" and "US", "Maine" and "United States", or only one of them. */
export function homeFrom(state: string, country: string): string {
  const c = country.trim() && (byCountry.get(plain(country)) ?? (COUNTRIES.includes(code(country)) ? code(country) : ''))
  if (c && c !== 'US') return c
  const s = state.trim() && (byState.get(plain(state)) ?? (code(state).replace(/^US-/, '') in STATES ? code(state).replace(/^US-/, '') : ''))
  if (s) return `US-${s}`
  return c || (state.trim() && !country.trim() ? (byCountry.get(plain(state)) ?? '') : '')
}
/** What somebody types: "Maine", "ME", "Portland, Maine", "Canada". Empty: nobody knows. */
export function readHome(text: string): { ok: true; value: string } | { ok: false; error: string } {
  const said = text.trim()
  if (!said) return { ok: true, value: '' }
  const whole = placeCalled(said)
  if (whole) return { ok: true, value: whole }
  const parts = said.split(',').map(p => p.trim()).filter(Boolean)
  const last = parts.at(-1) ?? ''
  // "Portland, Maine, USA": the state stands before the country.
  const value = (parts.length > 1 && placeCalled(last) === 'US' ? homeFrom(parts.at(-2)!, last) : '') || homeFrom(last, '') || (COUNTRIES.includes(code(last)) ? code(last) : '')
  return value ? { ok: true, value } : { ok: false, error: 'I do not know that place. Write a state of the US, such as Maine, or a country.' }
}
export const isHome = (home: string): boolean => (home.startsWith('US-') ? home.slice(3) in STATES : COUNTRIES.includes(home))
/** "US-ME" is Maine, "CA" is Canada. */
export const homeName = (home: string): string => (home.startsWith('US-') ? (STATES[home.slice(3)]?.[0] ?? home) : home ? (names.of(home) ?? home) : '')

export interface Homes {
  /** Bookings by where the guest lives, the most first. */
  places: { home: string; name: string; count: number }[]
  /** The same by part of the country. Other countries stand together. */
  parts: { name: string; count: number }[]
  known: number
  unknown: number
}
export function homesOf(l: Look, all: readonly Booking[]): Homes {
  const [places, parts] = [new Map<string, number>(), new Map<string, number>()]
  let known = 0
  for (const b of all) {
    const home = (l.guest(b) as Partial<Guest>).home
    if (!home) continue
    known++
    places.set(home, (places.get(home) ?? 0) + 1)
    const part = home === 'US' ? '' : home.startsWith('US-') ? (STATES[home.slice(3)]?.[3] ?? '') : 'Other countries'
    if (part) parts.set(part, (parts.get(part) ?? 0) + 1)
  }
  const most = <T extends { name: string; count: number }>(x: T[]) => x.sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1))
  return { places: most([...places].map(([home, count]) => ({ home, name: homeName(home), count }))), parts: most([...parts].map(([name, count]) => ({ name, count }))), known, unknown: all.length - known }
}
