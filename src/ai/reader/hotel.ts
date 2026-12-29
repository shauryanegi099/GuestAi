// Orders about the hotel itself: times, what guests may be told, room types and rooms. And the few things that only a person may do.
import { JOBS, step, type ArgsOf } from '@/core/jobs'
import { FACTS } from '@/core/jobs/hotel'
import { placesOf } from '@/core/building'
import { isTimezone, sayTime, zoneName, type Minutes } from '@/core/days'
import { CURRENCIES, currencyNames, unitOf, type Cents } from '@/core/money'
import type { Room, RoomType } from '@/core/types'
import { list, lowerFirst, natural, people, plain, upperFirst } from '@/core/words'
import { roomsWith } from '../house'
import type { Reply } from '../types'
import { amountAt } from './amounts'
import { isFiller, type Fit } from './grammar'
import { already, nameCase, plan, roomIn, say, stop, typeIn, withText } from './help'
import { mayOrders } from './may'
import { order, type Rule } from './rule'
import { FACT_NAMES, saysNothing } from './slots'
import { Talk } from './talk'
import type { Clock } from './when'

const settings = { show: { screen: 'settings' as const } }
/** One place of the settings: a part, and a line that opens there. */
const inSettings = (part: string, at?: string) => ({ show: { screen: 'settings' as const, at: { ...(part !== 'hotel' && { part }), ...(at && { at }) } } })
/** Something for Claude, because it can be said in so many ways. Without Claude a manager does it in the settings. */
const inOtherWords = (t: Talk, what: string, where: string, place: Partial<Reply>): Reply => (t.by.role === 'manager' ? say(`You can ${what} in the settings. ${where}`, { ...place, lost: true }) : say(`Only a manager can ${what}.`))
/** Something that only a person may do, and only a manager. */
const byHand = (t: Talk, what: string, where = 'It takes a moment in the settings.', place: Partial<Reply> = settings): Reply => (t.by.role === 'manager' ? say(`Only a person can ${what}, so I leave that to you. ${where}`, place) : say(`Only a manager can ${what}.`))

// ---- what guests may be told
const TIME = /\d{1,2}(?:[:.]\d\d)?(?: ?[ap]\.?m)?/i
const half = (time: string) => /[ap]\.?m/i.exec(time)?.[0] ?? ''
const plainText = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}:]+/gu, ' ').trim()} `
/** What a sentence for guests speaks about: a price, a time, and its longer words. */
function topics(text: string, fact: string): string[] {
  const price = /\b(free|included|costs?|extra)\b|[$€£¥₹]/i.test(text)
  const words = plainText(text).split(' ').filter(w => w.length > 3 && !FACT_NAMES[fact]!.includes(w))
  return [...(price ? ['a price'] : /\b\d{1,2}([:.]\d\d)?( ?[ap]\.?m)?\b/i.test(text) ? ['a time'] : []), ...words]
}
/** Puts new times into the sentence that is there: "Breakfast is from 7 to 10 am in the restaurant" stays as it is but for the 10. */
function withNewTimes(old: string, said: string): string | null {
  let text = old
  const found = [...said.matchAll(new RegExp(`\\b(from|between|at|to|until|and|till) (${TIME.source})`, 'gi'))]
  if (!found.length) return null
  // "until 11 in the garden" says more than a time, and all of it counts.
  const rest = plainText(found.reduce((s, [all]) => s.replace(all, ' '), said)).split(' ').filter(w => w && !['is', 'are', 'the', 'now', 'starts', 'opens', 'closes', 'locks', 'begins', 'ends', 'am', 'pm'].includes(w))
  if (rest.some(w => !plainText(old).includes(` ${w} `))) return null
  for (const [, word, time] of found) {
    const w = word!.toLowerCase()
    const same = w === 'from' || w === 'between' ? 'from|between' : w === 'at' ? 'at' : 'to|until|till|and'
    const m = new RegExp(`\\b(${same}) (${TIME.source})`, 'i').exec(text)
    if (!m) return null
    text = `${text.slice(0, m.index)}${m[1]} ${time}${half(time!) ? '' : half(m[2]!) && ` ${half(m[2]!)}`}${text.slice(m.index + m[0].length)}`
  }
  return text
}
const TELLS = /\d|\b(no|free|included|allow|allowed|offer|called|named|leave|store|welcome|possible|available|password|code|name|behind|front|next to|garage|street|restaurant|lobby|desk|floor|open|closed|costs?|no longer|not|only|every|airport|station)\b/i
const FAULTS = /\b(broken|down|slow|loud|dirty|leaking|barking|out of order|not working|does not work|stuck|open|lost|great|good|bad|nice|late|early|ready|here|gone|too)\b/i
function tellGuests(t: Talk, fact: string, words: string): Reply | null {
  if (/\b(maybe|perhaps|i (think|guess|believe)|or something|not sure|if possible|if (she|he|they) agrees?)\b/i.test(words)) return null
  const old = t.look.hotel.facts[fact]?.trim() ?? ''
  const said = words.replace(/\s+now\b|\bnow\s+/i, m => (m.endsWith(' ') && m.startsWith(' ') ? ' ' : '')).trim()
  const start = fact === 'breakfast' && /^\d/.test(said) ? 'breakfast is from ' : ['breakfast', 'parking'].includes(fact) && /^(from|until|between|at|in|on|behind|next to|free)\b/i.test(said) ? `${fact} is ` : ''
  const fresh = (old && withNewTimes(old, said)) || `${start}${start ? said.charAt(0).toLowerCase() + said.slice(1) : said}`.replace(/^./u, x => x.toUpperCase())
  const text = /[.!?]$/.test(fresh) ? fresh : fresh + '.'
  if (old !== text && plainText(old).includes(plainText(text))) return already(`Guests are told that already: "${old}"`, inSettings('ai', fact))
  // Nothing of the old sentence is lost without being seen.
  const lost = old && text !== old && !withNewTimes(old, said) && !text.includes(old)
  const other = lost && !topics(text, fact).some(x => topics(old, fact).includes(x))
  return plan(t, [step('setHotel', { facts: { [fact]: text } })], {
    say: `Guests will read: "${text}"${lost ? ` Until now it was: "${old}"` : ''}`,
    ...(other && { choose: [{ text: 'Say both', sub: `${old} ${text}`, ask: `${FACT_NAMES[fact]}: ${old} ${text}` }] }),
    ...inSettings('ai', fact),
  })
}

// ---- times of the house
/** "3" is the afternoon for arriving, "11" the morning for leaving. */
const houseTime = (c: Clock): Minutes => (c.sure || c.at >= 8 * 60 ? c.at : c.at + 720) % 1440
/** The line of the settings where each of these stands. */
const LINE: Partial<Record<keyof ArgsOf<'setHotel'>, string>> = { name: 'name', checkInFrom: 'times', checkOutBy: 'times', cleanFrom: 'cleaning', cleanUntil: 'cleaning', serviceEvery: 'cleaning', secondLook: 'cleaning', currency: 'currency', timezone: 'zone' }
const setHotel = (t: Talk, change: ArgsOf<'setHotel'>) => plan(t, [step('setHotel', change)], inSettings('hotel', LINE[Object.keys(change)[0] as keyof ArgsOf<'setHotel'>]))

// ---- cleaning in general
const EVERY = 'every (day|other day|second day|third day|fourth day|fifth day|sixth day|seventh day|NUMBER days|week)'
const EACH: Record<string, number> = { other: 2, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, week: 7, weekly: 7 }
const everyDays = (f: Fit, t: Talk) => f.get('NUMBER') ?? Object.entries(EACH).find(([w]) => f.said(t, w))?.[1] ?? 1
const LASTING = '[(from on|in future|always|again)]'
const STAYS = '(rooms|occupied rooms|all rooms|every room|stays|stayovers|rooms of guests who stay)'
const ON_REQUEST = '(on request|(when|if) (somebody|someone|anybody|guest|guests|they) (ask|asks|want|wants) [(for it|it)])'
const LOOK = 'second (look|check|inspection)'
/** Cleaning begins in the morning, and "5" is the end of the afternoon. */
function cleaningHours(f: Fit, t: Talk): ArgsOf<'setHotel'> {
  const [a, b] = f.all('TIME')
  const until = (c: Clock, from: Minutes) => (c.sure || c.at > from ? c.at : c.at + 720)
  if (a && b) return { cleanFrom: a.at, cleanUntil: until(b, a.at) }
  return f.said(t, 'starts', 'start', 'begins', 'begin') ? { cleanFrom: a!.at } : { cleanUntil: until(a!, 12 * 60 - 1) }
}

// ---- types
const minutesIn = (f: Fit, t: Talk) => f.the('NUMBER') * (f.said(t, 'hour', 'hours') ? 60 : 1)
function changeType(t: Talk, f: Fit, change: Partial<Pick<RoomType, 'name' | 'beds' | 'sleeps' | 'price' | 'cleanMinutes'>>): Reply {
  const type = typeIn(t, f.the('TYPE')).id
  return plan(t, [step('setType', { type, ...change })], inSettings('rooms', type))
}
const BEDS = /\b(beds?|king|kings|queen|queens|double|doubles|single|singles|twin|twins|bunk|bunks|sofa|futons?|mattress|mattresses|cot|crib|tatami|hammocks?)\b/i
/** "Sea view suite, one king bed, sleeps 2, $180, 60 minutes" */
function newType(t: Talk, f: Fit): Reply {
  const c = f.where('TEXT')!
  // "Loft for 4 people at $220 with two double beds" has no commas, but it says as much.
  const words = t.raw(c.from, c.to).replace(/\s+(?=(?:for|up to)\s+\d{1,2}\s+(?:people|persons|guests)\b|(?:it\s+)?sleeps\s+\d|(?:at|for|costs?)\s+(?:[$€£¥₹]\s*\d|\d[\d.,]*\s*(?:[$€£¥₹]|dollars?|euros?|pounds?|(?:a|per|each)\s+night))|with\s+(?:an?|one|two|three|four|\d)\s+(?:\S+\s+){0,3}(?:beds?|bunks?|futons?|mattress(?:es)?)\b)/gi, ', ')
  const parts = words.split(/\s*[,;]+\s*|\s+and\s+(?=sleeps|\d|costs)/i).map(p => p.trim().replace(/^with\s+(?=an?\s|one\s|two\s|three\s|four\s|\d)/i, '')).filter(Boolean)
  const rest: string[] = []
  let sleeps: number | null = null
  let price: Cents | null = null
  let minutes: number | null = null
  for (const p of parts.slice(1)) {
    const n = /^(?:(?:it )?sleeps|for|up to)\s+(\d{1,2})(?:\s+(?:people|persons|guests))?$/i.exec(p) ?? /^(\d{1,2})\s+(?:people|persons|guests)$/i.exec(p)
    const m = /^(?:cleaning(?: takes)?\s+)?(\d{1,3})\s*(?:min|minutes)(?:\s+(?:to clean|of cleaning|cleaning))?$/i.exec(p)
    const talk = new Talk(p.replace(/^(?:costs?|price|at|for)\s+/i, '').replace(/\s+(?:a|per|each)\s+night$/i, ''), t)
    const money = talk.words.length ? moneyIn(talk) : null
    // Said twice: the second one would win without a word.
    if (n && sleeps === null) sleeps = Number(n[1])
    else if (m && minutes === null) minutes = Number(m[1])
    else if (money !== null && price === null) price = money
    else rest.push(p)
  }
  const name = (parts[0] ?? '').replace(/^(called|named)\s+/i, '')
  const missing = [!rest.length && 'which beds it has', sleeps === null && 'how many people it sleeps', price === null && 'what a night costs'].filter((x): x is string => !!x)
  // What is left must be the beds.
  const odd = rest.find(p => !BEDS.test(p) || /\b(if|maybe|perhaps|not|no|or|later|when|unless|except|instead)\b/i.test(p))
  if (odd) return say(`I understood the room type ${name}, but not "${odd}". So I did nothing.`, { lost: true })
  if (!name || missing.length) {
    const unit = unitOf(t.look.hotel.currency)
    const said = (beds: string, people = sleeps ?? 2, cost = price ?? 180 * unit) => `add room type ${name || 'Suite'}, ${lowerFirst(beds)}, sleeps ${people}, ${t.look.money(cost, true)}`
    // Only one thing is missing: a press can say it.
    const known = [...new Set(t.look.types.map(x => x.beds))].slice(0, 4)
    if (name && missing.length === 1 && !rest.length && known.length) return say(`Which beds does ${name} have?`, { choose: known.map(beds => ({ text: beds, ask: said(beds) })) })
    if (name && missing.length === 1 && sleeps === null) return say(`How many people does ${name} sleep?`, { choose: [1, 2, 3, 4].map(n => ({ text: people(n), ask: said(list(rest), n) })) })
    return say(`Tell me ${list(missing.length ? missing : ['its name'])} too, for example: ${said(list(rest) || 'one king bed')}.`)
  }
  return plan(t, [step('addType', { name: upperFirst(name), beds: upperFirst(list(rest)), sleeps: sleeps!, price: price!, cleanMinutes: minutes ?? 45 })], { say: [`Beds: ${lowerFirst(list(rest))}.`, minutes === null ? 'Cleaning is set to 45 minutes. You can change that later.' : ''].filter(Boolean).join(' '), ...inSettings('rooms') })
}
const moneyIn = (t: Talk): Cents | null => {
  const a = amountAt(t.words, 0, t.words.length, t.look.hotel.currency)
  return a && a.to === t.words.length && a.value.clear ? (a.value.wrong ? stop(a.value.wrong) : a.value.cents) : null
}

/** Two numbers that no room has yet, with a type of this hotel. */
function exampleRooms(t: Talk): string {
  const last = Math.max(100, ...t.look.rooms.map(r => Number(r.number.replace(/\D/g, '')) || 0))
  const type = t.look.types[0]
  return `${last + 1} and ${last + 2}${type ? ` as ${type.name}` : ''}`
}

// ---- rooms
/** The free place in the building that fits a new number best: next to the room with the closest number. */
function placeFor(t: Talk, number: string, floor: number | undefined, taken: ReadonlySet<string>) {
  const l = t.look
  const key = (p: { wing: string; floor: number; side: string; slot: number }) => `${p.wing}/${p.floor}/${p.side}/${p.slot}`
  const used = new Set([...l.rooms.map(key), ...taken])
  const free = placesOf(l.hotel.building).filter(p => !used.has(key(p)))
  const n = Number(number.replace(/\D/g, ''))
  const near = [...l.rooms].sort((a, b) => Math.abs(Number(a.number.replace(/\D/g, '')) - n) - Math.abs(Number(b.number.replace(/\D/g, '')) - n) || natural(a.number, b.number))[0]
  const level = floor ?? near?.floor
  const here = free.filter(p => p.floor === level)
  const place = here.find(p => near && p.wing === near.wing && p.side === near.side) ?? here.find(p => near && p.wing === near.wing) ?? here[0]
  return place ? { ...place, id: key(place) } : null
}
function addRooms(t: Talk, f: Fit): Reply {
  const numbers = f.the('NEWROOMS').map(n => written(t, n))
  const kind = f.get('TYPE')
  const floor = f.get('NUMBER')
  const l = t.look
  const c = f.where('NEWROOMS')!
  if (!kind) return say(`Which room type ${numbers.length === 1 ? 'is it' : 'are they'}?`, { choose: l.types.slice(0, 4).map(x => ({ text: x.name, sub: `Sleeps ${x.sleeps}`, ask: `add ${numbers.length === 1 ? 'room' : 'rooms'} ${t.raw(c.from, c.to).replace(/^rooms?\s+/i, '')} as ${x.name}${floor === undefined ? '' : ` on floor ${floor}`}` })) })
  const type = typeIn(t, kind)
  const taken = new Set<string>()
  const rooms = []
  for (const number of numbers) {
    const p = placeFor(t, number, floor, taken)
    if (!p) {
      // The building grows by as much as these rooms need. The plan says so, and always waits for a yes.
      const grown = floor === undefined && t.by.role === 'manager' ? roomsWith(t.look, numbers, type.id) : ''
      if (typeof grown !== 'string') return plan(t, [grown], { say: `There is no free place for ${number}, so the building gets larger.`, ...inSettings('rooms') })
      return say(`There is no free place for ${number}${floor === undefined ? '' : ` on floor ${floor}`} in the building. A manager can make the building larger in the settings.`, inSettings('rooms'))
    }
    taken.add(p.id)
    rooms.push({ number, type: type.id, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })
  }
  return plan(t, [step('addRooms', { rooms })], { say: `${numbers.length === 1 ? 'It is' : 'They are'}${t.look.types.length > 1 ? '' : ` ${type.name},`} on floor ${list([...new Set(rooms.map(r => String(r.floor)))])}, at the next free place.`, ...inSettings('rooms') })
}
/** "villa 4" becomes "Villa 4" where the other rooms are written like that. */
function written(t: Talk, number: string): string {
  const word = /^\p{L}+/u.exec(number)?.[0] ?? ''
  const like = word && t.look.rooms.map(r => r.number.slice(0, word.length)).find(x => x.toLowerCase() === word.toLowerCase())
  return like ? like + number.slice(word.length) : number
}
const saidRoom = (r: { said: string }) => /^(the )?room\b/i.test(r.said)

const managerRules: Rule[] = [
  order(`
    FACT (is|are|starts|opens|closes|locks|begins|ends|costs|cost) TEXT
    [remember|note|save|write down] [that] FACT (is|are|starts|opens|closes|locks|begins|ends|costs|cost) TEXT
    we [now] (have|offer|allow|serve) [no|free] FACT [TEXT]
    we [now] do not (have|offer|allow|serve) FACT [TEXT]
    no FACT [allowed]
    FACT (is|are) [not] (allowed|free|included|welcome|possible)
    FACT (can|may|must|should) TEXT
    (guests|you|people) (can|may) (leave|store|bring|use|keep) FACT TEXT
    FACT (from|until|between) TEXT
    FACT TEXT
  `, (f, t) => {
    const words = t.raw(f.from, f.to)
    const c = f.where('FACT')!
    const text = f.where('TEXT')
    // "The front door closes at"
    if (text && saysNothing(t, text, true)) return null
    if (text?.from === c.to && t.words.slice(f.from, c.from).every(x => isFiller(x.w))) {
      // "Parking: behind the house". One or two words alone say too little: "Wifi: Umi".
      return t.words[c.to - 1]!.after === ':' ? tellGuests(t, f.the('FACT'), text.to - text.from < 3 ? words : f.the('TEXT')) : null
    }
    // "The dog is in 109" and "the wifi is down" are no rules of the house.
    const rest = t.raw(c.to, f.to)
    const inRoom = t.words.slice(c.to, f.to).some((x, i, all) => !!t.look.roomNumbered(x.w) && ['in', 'of', 'for', 'room'].includes(all[i - 1]?.w ?? ''))
    if (!TELLS.test(words) || (FAULTS.test(rest) && !/\d/.test(rest)) || inRoom || /[?]$/.test(t.text)) return null
    return tellGuests(t, f.the('FACT'), words.replace(/^(remember|note|save|write down)\s+(that\s+)?/i, '').replace(/^(\S+) (from|until|between)\b/i, '$1 is $2'))
  }),
  order(`
    (change|set|update|correct) [(fact|info|information|answer|text)] [(about|for|of)] FACT [(info|information|answer|text|time|times|hours)] to TEXT
    tell guests [that] FACT (is|are|starts|opens|closes|locks|costs|cost) TEXT
  `, (f, t) => {
    const c = f.where('FACT')!
    const text = f.said(t, 'tell') ? t.raw(c.from, f.to) : f.the('TEXT')
    return t.words.slice(c.to, f.to).length < 1 ? null : tellGuests(t, f.the('FACT'), text)
  }),
  order(`
    (remove|delete|forget|clear) (fact|info|information|answer|text|everything) (about|for|on) FACT
  `, (f, t) => {
    if (!t.look.hotel.facts[f.the('FACT')]) return say('Guests are told nothing about that so far.', inSettings('ai', f.the('FACT')))
    return plan(t, [step('setHotel', { facts: { [f.the('FACT')]: '' } })], { say: `Guests are told nothing about it any more: "${FACTS[f.the('FACT')]}"`, ...inSettings('ai', f.the('FACT')) })
  }),

  order(`
    (check in|checking in) [time] (is|starts|begins|opens) [now] [(from|at)] TIME [now]
    (set|change|move|put) check in [time] to TIME
    guests can check in (from|at) TIME [now]
  `, (f, t) => setHotel(t, { checkInFrom: houseTime(f.the('TIME')) })),
  order(`
    (check out|checking out) [time] (is|ends|closes) [now] [(until|by|at|before)] TIME [now]
    (set|change|move|put) check out [time] to TIME
    guests (must|have to) (check out|leave) (by|before|until) TIME
  `, (f, t) => setHotel(t, { checkOutBy: houseTime(f.the('TIME')) })),
  order(`
    (cleaning|housekeeping|cleaners) (is|are|works|work|clean|goes on) (from|between) TIME (to|until|and) TIME ${LASTING}
    (cleaning|housekeeping|cleaners) (starts|start|begins|begin) [at] TIME ${LASTING}
    (cleaning|housekeeping|cleaners) (ends|end|stops|stop|finishes|finish) [(at|by)] TIME ${LASTING}
    (set|change) (cleaning hours|hours for cleaning|hours of cleaning|housekeeping hours) to [from] TIME (to|until|and) TIME
    (cleaning hours|hours for cleaning|hours of cleaning|housekeeping hours) are [from] TIME (to|until|and) TIME ${LASTING}
    [${STAYS} (are|can be|may be)] (cleaned|clean) [rooms] (from|between) TIME (to|until|and) TIME ${LASTING}
  `, (f, t) => setHotel(t, cleaningHours(f, t))),
  order(`
    [only] clean [only] [${STAYS}] [only] [during stay] ${EVERY} ${LASTING}
    ${STAYS} (are|get|should be|will be|have to be) [only] cleaned [only] ${EVERY} ${LASTING}
    (set|change) (cleaning|housekeeping|service) [(during|for|of) (stay|stays)] to ${EVERY}
    (cleaning|housekeeping|service) [during stay] [is] [only] ${EVERY} ${LASTING}
    (daily|weekly) (cleaning|housekeeping|service) ${LASTING}
  `, (f, t) => setHotel(t, { serviceEvery: everyDays(f, t) })),
  order(`
    [only] clean [only] [${STAYS}] [during stay] [only] ${ON_REQUEST} [only] ${LASTING}
    ${STAYS} (are|get|should be|will be) [only] cleaned [only] ${ON_REQUEST} ${LASTING}
    (set|change) (cleaning|housekeeping|service) [(during|for|of) (stay|stays)] to [only] ${ON_REQUEST}
    (cleaning|housekeeping|service) [during stay] [is] [only] ${ON_REQUEST} ${LASTING}
    (no|no more|stop) (cleaning|housekeeping|service) during (stay|stays) [anymore|any more]
    do not clean [${STAYS}] during (stay|stays) [anymore|any more]
  `, (_, t) => setHotel(t, { serviceEvery: 0 })),
  order(`
    (turn|switch) (on|off) ${LOOK} [(at|of|for) [clean] ${STAYS}]
    (turn|switch|set) ${LOOK} [(at|of|for) [clean] ${STAYS}] [to] (on|off)
    [clean] ${STAYS} (need|needs|must have|should have|have to have) ${LOOK} [before guest (gets|get) (it|them)] ${LASTING}
    [clean] ${STAYS} (do|does) not need ${LOOK} [(anymore|any more)]
    (no|no more) ${LOOK} [(at|of|for) [clean] ${STAYS}] [anymore|any more]
    ${LOOK} (on|off)
    (check|inspect|look at) (every|each|all) clean (room|rooms) (again|twice|once more) [before guest (gets|get) (it|them)] ${LASTING}
    (somebody|someone|(second|another) person|(another|a) colleague) (checks|inspects|looks at) (every|each|all) [clean] (room|rooms) [again] [before guest (gets|get|goes in|moves in|comes) [it|them]] ${LASTING}
  `, (f, t) => setHotel(t, { secondLook: !f.said(t, 'off', 'not', 'no') })),
  order(`
    (rename|call|name) [our|this] hotel [to] NAME
    (change|set) [our] (hotel name|name of hotel|name of our hotel) to NAME
    [our|this] hotel is (called|named) NAME [now]
  `, (f, t) => (/ to /i.test(f.the('NAME')) ? null : setHotel(t, { name: titleCase(f.the('NAME').replace(/\s+now$/i, '')) }))),
  order(`
    rename [our|this] hotel TEXT to NAME
    (change|set) hotel name from TEXT to NAME
  `, (f, t) => (plain(f.the('TEXT')) === plain(t.look.hotel.name) ? setHotel(t, { name: titleCase(f.the('NAME')) }) : null)),
  order(`
    (change|set|switch) [our] currency to TEXT
    we (use|take|work in) TEXT as currency
  `, (f, t) => {
    const said = plain(f.the('TEXT')).replace(/s$/, '')
    const c = CURRENCIES.find(c => c.code.toLowerCase() === said) ?? CURRENCIES.find(c => plain(c.name) === said) ?? CURRENCIES.find(c => plain(c.name).split(' ').at(-1) === said)
    return c ? setHotel(t, { currency: c.code }) : say('I do not know that currency. Choose it from the list in the settings.', inSettings('hotel', 'currency'))
  }),
  order(`
    (change|set) [our] (time zone|timezone) to TEXT
    we are in time zone TEXT
  `, (f, t) => {
    const zone = zoneFor(f.the('TEXT'))
    return zone ? setHotel(t, { timezone: zone }) : say('I do not know that time zone. Choose it from the list in the settings.', inSettings('hotel', 'zone'))
  }),

  // ---- the same without the new value: it is asked for
  order(`
    (rename|name) [our|this] hotel [to]
    (change|set) [our] (hotel name|name of hotel|name of our hotel) [to]
    give [our|this] hotel [another|new|different] name
  `, (_, t) => withText(t, 'What should the hotel be called?', 'rename the hotel:', typed => setHotel(t, { name: titleCase(typed.text) }), inSettings('hotel', 'name'))),
  order(`
    (change|set|switch) [our] currency
    we (need|want|have) (another|different|new) currency
  `, (_, t) => {
    const { currency } = t.look.hotel
    const other = currency === 'EUR' ? 'USD' : 'EUR'
    // Once there are bookings it has to stay, so nobody is asked for another one.
    const no = JOBS.setHotel.check(t.look, { currency: other }, t.by)
    return say(`Prices and bills are in ${currencyNames(currency)}. ${no || `Which currency should it be? You can choose it in the settings, or say for example: change the currency to ${currencyNames(other)}.`}`, inSettings('hotel', 'currency'))
  }),
  order('(change|set) [our] (time zone|timezone|time of hotel)', (_, t) => say(`The clock of the hotel is on ${zoneName(t.look.hotel.timezone)}. You can choose another one in the settings.`, inSettings('hotel', 'zone'))),
  order(`
    (add|create|make) [another|new|more|NUMBER] (room|rooms) [to hotel]
    we have [NUMBER] (new|more) rooms
  `, (_, t) => say(`Which numbers do they get? Say for example: add rooms ${exampleRooms(t)}. In the settings you can also press a free place in the building.`, inSettings('rooms'))),
  order(`
    (add|create|make) [another|new] (room type|type|type of room|kind of room|room category|category)
    we have [another|new] (room type|type of room|kind of room|room category)
  `, (_, t) => say(`Say its name, its beds, how many people it sleeps and what a night costs, for example: add room type Suite, one king bed, sleeps 2, ${t.look.money(180 * unitOf(t.look.hotel.currency), true)}.`, inSettings('rooms'))),

  // ---- room types
  order(`
    (add|create|make) [new] (room type|type|type of room|kind of room|room category|category) [called|named] TEXT
    new (room type|type of room|kind of room|room category) [called|named] TEXT
    we have [new] (room type|type of room|kind of room|room category) [called|named] TEXT
  `, (f, t) => newType(t, f)),
  order(`
    TYPE sleeps NUMBER [people] [now]
    (set|change) TYPE to sleep NUMBER [people]
    NUMBER people (fit|can sleep) in TYPE [now]
  `, (f, t) => changeType(t, f, { sleeps: f.the('NUMBER') })),
  order(`
    cleaning TYPE takes NUMBER (minutes|min|hour|hours) [now]
    TYPE (takes|needs) NUMBER (minutes|min|hour|hours) (to clean|of cleaning|for cleaning) [now]
    (set|change) cleaning [time] (of|for) TYPE to NUMBER (minutes|min|hour|hours)
  `, (f, t) => changeType(t, f, { cleanMinutes: minutesIn(f, t) })),
  order(`
    (set|change) (normal|base|usual|standard|basic|default) price (of|for) TYPE to AMOUNT
    (normal|base|usual|standard|basic|default) price (of|for) TYPE is [now] AMOUNT
    (set|change) TYPE (normal|base|usual|standard|basic|default) price to AMOUNT
    TYPE (normally|usually) (costs|cost) AMOUNT [now]
    TYPE (costs|cost) AMOUNT (normally|usually|by default)
  `, (f, t) => {
    const a = f.the('AMOUNT')
    return a.wrong ? stop(a.wrong) : { ...changeType(t, f, { price: a.cents }), say: 'Nights with their own price keep it.' }
  }),
  order(`
    rename [room type] TYPE to NAME
    (change|set) name of [room type] TYPE to NAME
    call [room type] TYPE NAME [from now on]
  `, (f, t) => changeType(t, f, { name: upperFirst(f.the('NAME')) })),
  order(`
    (change|set) beds (of|in|for) TYPE to TEXT
    TYPE has [now] TEXT (bed|beds)
  `, (f, t) => {
    const c = f.where('TEXT')!
    const beds = f.said(t, 'has') ? t.raw(c.from, f.to) : f.the('TEXT')
    return changeType(t, f, { beds: beds.charAt(0).toUpperCase() + beds.slice(1) })
  }),
  order(`
    (remove|delete|drop) [room] type TYPE
    (remove|delete|drop) TYPE (type|room type)
  `, (f, t) => plan(t, [step('dropType', { type: typeIn(t, f.the('TYPE')).id })], inSettings('rooms'))),

  // ---- rooms
  order(`
    (add|create) [new] NEWROOMS [(as|with)] [type] [TYPE] [on floor NUMBER]
    (add|create) [new] NEWROOMS on floor NUMBER [(as|with)] [type] [TYPE]
    (add|create) [new] TYPE NEWROOMS [on floor NUMBER]
    new NEWROOMS [(as|with)] [type] TYPE [on floor NUMBER]
  `, (f, t) => addRooms(t, f)),
  order(`
    (rename|renumber|change|number) ROOM (to|as) NEWROOMS
    ROOM is [now] (called|number) NEWROOMS
    change number of ROOM to NEWROOMS
    ROOM is now NEWROOMS
  `, (f, t) => (f.the('NEWROOMS').length > 1 ? null : plan(t, [step('setRoom', { room: roomIn(t, f.the('ROOM')).id, number: written(t, f.the('NEWROOMS')[0]!) })], inSettings('rooms')))),
  order(`
    ROOM is (now|really) TYPE [now]
    ROOM is TYPE now
    (change|make|turn|convert|set) ROOM [(to|into)] [type] TYPE
    (change|set) type of ROOM to TYPE
    ROOM (becomes|became) TYPE
  `, (f, t) => {
    const [room, type] = [roomIn(t, f.the('ROOM')), typeIn(t, f.the('TYPE'))]
    return room.typeId === type.id ? already(`The type of ${room.number} is ${type.name} already.`, inSettings('rooms')) : plan(t, [step('setRoom', { room: room.id, type: type.id })], inSettings('rooms'))
  }),
  order(`
    (remove|delete|drop) ROOM [from (hotel|list)] [(for good|for ever|forever)]
    ROOM (no longer exists|does not exist (anymore|any more))
  `, (f, t) => {
    const place = f.the('ROOM')
    if (!saidRoom(place) && !f.said(t, 'hotel', 'exists', 'exist')) return null
    const room: Room = roomIn(t, place)
    return plan(t, [step('dropRoom', { room: room.id })], { say: `If ${room.number} only needs a repair, close it instead.`, ...inSettings('rooms') })
  }),
]
/** What only a person may do, or what nobody has to do. */
const personRules: Rule[] = [
  order(`
    (change|set|reset|edit) my [own] (password|login|email|name)
    i (want|need) [another|new|different] password
    i (forgot|have forgotten|lost) my password
  `, (f, t) => {
    if (t.by.role === 'cleaner') return say(f.said(t, 'email', 'name') ? 'A manager can change that in the settings.' : 'Ask a manager for a new link. With it you choose a new password.')
    if (t.look.hotel.demo && !f.said(t, 'name')) return say('This is a demo hotel. Nobody signs in here, so it has no passwords.', inSettings('you'))
    return say('Only you can do that yourself. It is in the settings, under You.', inSettings('you', f.said(t, 'email') ? 'email' : f.said(t, 'name') ? 'name' : 'password'))
  }),
  order(`
    (add|create|invite|hire) [new] (colleague|cleaner|housekeeper|manager|receptionist|staff member|staff|employee|team member) [[called|named] NAME] [EMAIL] [PHONE]
    (hire|invite) NAME [as (cleaner|housekeeper|manager|receptionist|colleague|front desk)] [EMAIL] [PHONE]
    (add|put) NAME (to|in|on) (team|staff) [EMAIL] [PHONE]
    (add|invite) NAME as (cleaner|housekeeper|manager|receptionist|colleague|front desk) [EMAIL] [PHONE]
    [we have] new (colleague|cleaner|housekeeper|manager|receptionist) [called|named] [NAME] [EMAIL] [PHONE]
  `, (f, t) => {
    // "Invite Elena to dinner" is not about the team.
    if (/\b(to|for|the|a)\b/i.test(f.get('NAME') ?? '')) return null
    return inOtherWords(t, 'add a colleague', 'It takes a moment.', inSettings('people'))
  }),
  order(`
    (remove|delete|fire|dismiss) STAFF [from (team|staff)]
    STAFF (left team|left us|quit|does not work here (anymore|any more)|no longer works here|has left us|stopped working here)
    (make|promote) STAFF [to] (manager|cleaner|receptionist|front desk)
    STAFF is [now|new] (manager|cleaner|housekeeper|receptionist)
    (change|set|reset) CREW (email|name|role|job|password) [to TEXT]
    STAFF (forgot|has forgotten|lost|has lost|needs new) [(his|her|their)] (password|login)
    (reset|change) password (of|for) STAFF
    give STAFF [new] (password|login)
    (give|remove) TEXT (rights|access|permission|permissions) [to TEXT]
    give STAFF [more] (rights|access|permission|permissions)
    (make|give) [TEXT] (admin|administrator) [rights|access]
  `, (f, t) => inOtherWords(t, 'change who may do what', 'You find the whole team there.', inSettings('people', (f.get('STAFF') ?? f.get('CREW'))?.staff[0]?.id))),
  ...mayOrders,
  order(`
    (change|edit|redraw|draw|rebuild|extend) [our] building
    (make|build) [our] (building|hotel) (larger|bigger|longer|wider|higher|taller|smaller)
    (add|build|remove) [another|new|NUMBER|first|second|third|fourth|fifth|top|more] (floor|floors|wing|storey|building) [TEXT]
    we have [another|new|NUMBER|first|second|third|fourth|fifth|top|more] (floor|floors|wing|building)
    (change|edit) (shape|plan|drawing) of [our] (building|hotel)
  `, (_, t) => inOtherWords(t, 'change the building', 'You see every change before it happens.', inSettings('building'))),
  order(`
    (bring|move|import|transfer|copy|take|get|pull|migrate|switch) [all|all of] [my|our|the] [old|other|existing] (bookings|reservations|data|guests|everything) [over] from [my|our|the|a|an|another|other] [old|other|excel|csv] (cloudbeds|cloud beds|mews|opera|little hotelier|sirvoy|guesty|excel|program|system|software|file|spreadsheet|list) [to TEXT]
    (bring|move|import|transfer|copy|migrate) [all|all of] [my|our|the] [old|other|existing] (bookings|reservations|data) [over|here|to guest ai|into guest ai]
    [i want to|we want to|how do i|how do we|can i|can we] (move|switch|migrate|change|come) [over] from (cloudbeds|cloud beds|another program|our old program|my old program) [to TEXT]
    [i|we] (use|used|have used|come from|came from) (cloudbeds|cloud beds) [before|until now|so far]
  `, (_, t) => byHand(t, 'bring bookings over from another program', 'It is in the settings, and takes a few minutes.', inSettings('move'))),
  order(`
    (start|begin|open|close|end) [(new|next|this)] (day|hotel day)
    (run|do|start) (night audit|day end|end of day|audit)
    (night audit|end of day)
  `, (_, t) => say(`A new hotel day starts by itself at ${sayTime(t.look.hotel.dayStarts)}. Nothing has to be done.`)),
  order(`
    (delete|clear|erase|remove|empty|change) [whole|activity] (record|log|history|activity log|entries) [of TEXT]
  `, () => say('The record cannot be changed or deleted. Everybody can rely on it.', { show: { screen: 'record' } })),
]
/** Everybody else hears that at once, and not first what else would be missing. */
const forManager = (rules: readonly Rule[]) => rules.map((r): Rule => ({
  ...r,
  act: (f, t) => {
    const reply = r.act(f, t)
    return reply && t.by.role !== 'manager' ? say('Only a manager can do that.') : reply
  },
}))
/** "sea view and spa": Sea View and Spa. Whoever typed a capital letter wants it exactly like that. */
const titleCase = (text: string) => nameCase(text).replace(/ (And|Of|By|At|On|In|The|For|With|A|An)(?= )/g, x => (/\p{Lu}/u.test(text) ? x : x.toLowerCase()))

export const hotelRules: readonly Rule[] = [...forManager(managerRules), ...personRules]

/** "Rome", "Europe/Rome" */
function zoneFor(text: string): string | null {
  const said = text.trim().replace(/\s+/g, '_')
  if (/\//.test(said) && isTimezone(said)) return said
  const city = plain(text).replace(/\s+/g, '_')
  const all = (Intl as unknown as { supportedValuesOf?(key: 'timeZone'): string[] }).supportedValuesOf?.('timeZone') ?? []
  return all.find(z => plain(z.split('/').at(-1)!) === city) ?? null
}
