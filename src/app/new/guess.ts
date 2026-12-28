// What the browser can tell about a hotel before anybody has said a word about it: where it probably is, and with which money people pay there.
import { isTimezone, zoneName } from '@/core/days'

const AT: Record<string, string> = {
  CAD: 'America/Toronto America/Montreal America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Moncton America/Whitehorse America/Yellowknife America/Iqaluit America/Goose_Bay America/Glace_Bay America/Thunder_Bay America/Dawson America/Swift_Current America/Atikokan',
  MXN: 'America/Mexico_City America/Cancun America/Monterrey America/Tijuana America/Merida America/Chihuahua America/Ciudad_Juarez America/Hermosillo America/Mazatlan America/Bahia_Banderas America/Matamoros America/Ojinaga',
  BRL: 'America/Sao_Paulo America/Bahia America/Fortaleza America/Recife America/Manaus America/Belem America/Cuiaba America/Campo_Grande America/Maceio America/Porto_Velho America/Rio_Branco America/Araguaina America/Boa_Vista America/Santarem America/Eirunepe America/Noronha',
  ARS: 'America/Buenos_Aires America/Argentina/',
  CLP: 'America/Santiago America/Punta_Arenas America/Coyhaique Pacific/Easter',
  COP: 'America/Bogota',
  GBP: 'Europe/London Europe/Belfast Europe/Guernsey Europe/Jersey Europe/Isle_of_Man',
  CHF: 'Europe/Zurich Europe/Vaduz',
  SEK: 'Europe/Stockholm',
  NOK: 'Europe/Oslo Arctic/Longyearbyen',
  DKK: 'Europe/Copenhagen Atlantic/Faroe',
  PLN: 'Europe/Warsaw',
  CZK: 'Europe/Prague',
  HUF: 'Europe/Budapest',
  RON: 'Europe/Bucharest',
  TRY: 'Europe/Istanbul Asia/Istanbul',
  EUR: 'Europe/Dublin Europe/Lisbon Europe/Madrid Europe/Paris Europe/Berlin Europe/Rome Europe/Vienna Europe/Brussels Europe/Amsterdam Europe/Luxembourg Europe/Athens Europe/Helsinki Europe/Mariehamn Europe/Tallinn Europe/Riga Europe/Vilnius Europe/Malta Europe/Bratislava Europe/Ljubljana Europe/Zagreb Europe/Sofia Europe/Monaco Europe/San_Marino Europe/Vatican Europe/Andorra Europe/Podgorica Europe/Busingen Asia/Nicosia Atlantic/Canary Atlantic/Madeira Atlantic/Azores Africa/Ceuta',
  ZAR: 'Africa/Johannesburg',
  KES: 'Africa/Nairobi',
  MAD: 'Africa/Casablanca',
  EGP: 'Africa/Cairo',
  INR: 'Asia/Kolkata Asia/Calcutta',
  LKR: 'Asia/Colombo',
  NPR: 'Asia/Kathmandu Asia/Katmandu',
  AED: 'Asia/Dubai',
  SAR: 'Asia/Riyadh',
  KWD: 'Asia/Kuwait',
  ILS: 'Asia/Jerusalem Asia/Tel_Aviv',
  JPY: 'Asia/Tokyo',
  CNY: 'Asia/Shanghai Asia/Urumqi Asia/Chongqing',
  KRW: 'Asia/Seoul',
  SGD: 'Asia/Singapore',
  HKD: 'Asia/Hong_Kong',
  THB: 'Asia/Bangkok',
  IDR: 'Asia/Jakarta Asia/Makassar Asia/Jayapura Asia/Pontianak',
  MYR: 'Asia/Kuala_Lumpur Asia/Kuching',
  PHP: 'Asia/Manila',
  VND: 'Asia/Ho_Chi_Minh Asia/Saigon',
  AUD: 'Australia/',
  NZD: 'Pacific/Auckland Pacific/Chatham',
}
/** Dollars wherever nothing better is known. Whoever is somewhere else changes it with one press, before the first price. */
export const currencyAt = (zone: string): string => Object.entries(AT).find(([, zones]) => zones.split(' ').some(z => (z.endsWith('/') ? zone.startsWith(z) : z === zone)))?.[0] ?? 'USD'

/** The time zone of this computer, or that of New York where the browser does not tell. */
export function zoneHere(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return isTimezone(zone) ? zoneName(zone) : 'America/New_York'
  } catch {
    return 'America/New_York'
  }
}
