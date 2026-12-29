// Questions about what can still be sold: which rooms are free, for how many people, for how much, and when for the first time.
import { weekday, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import type { RoomType } from '@/core/types'
import { count, list, people, upperFirst } from '@/core/words'
import type { Draft, Reply } from '../types'
import { isNew, kinds } from './about-rooms'
import { EMPTY } from './booking'
import type { Fit } from './grammar'
import { onDay, onlyDesk, rows, say } from './help'
import { NIGHT, nights, type Period } from './period'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

const looked = ['Bookings', 'Closed rooms']
/** No type has so many beds. */
export const tooMany = (l: Look, guests: number) => say(`No room here sleeps ${guests}. The largest sleeps ${Math.max(0, ...l.types.filter(x => !isNew(l, [x])).map(x => x.sleeps))}.`)
/** Whoever cleans may know what is free, but not what it costs, and cannot book it. */
export const forDesk = (t: Talk) => t.by.role !== 'cleaner'

function free(t: Talk, f: Fit): Reply | null {
  const l = t.look
  // "How many rooms are left?" is about the own list for whoever cleans.
  if (!forDesk(t) && f.said(t, 'left', 'open') && !f.caught.length) return null
  const p = nights(t, f)
  if (p.from < l.today) return say('Past nights cannot be sold any more. Ask about a night from today on.')
  const guests = f.get('PEOPLE') ?? f.get('NUMBER') ?? null
  const all = kinds(t, f)
  const types = all.filter(x => x.sleeps >= (guests ?? 1))
  if (!types.length) return f.get('TYPE') ? say(`${all.map(x => `${x.name} sleeps ${x.sleeps}`).join('. ')}.`) : tooMany(l, guests!)
  const none = isNew(l, f.get('TYPE') ? types : [])
  if (none) return say(none, { ...offer(t, p, l.types.filter(x => x.sleeps >= (guests ?? 1)), guests)?.reply })
  // Many nights, or nights with gaps: nobody stays all of them, so each night counts by itself.
  if (p.days.length !== p.to - p.from || p.days.length > 14) return eachNight(t, p, types)
  const size = guests ? ` for ${people(guests)}` : ''
  const r = offer(t, p, types, guests)
  if (r) return { ...r.reply, say: `${f.said(t, 'how', 'which', 'what') ? '' : 'Yes. '}${count(r.total, 'room')}${size} ${r.total === 1 ? 'is' : 'are'} free ${p.words}${p.days.length > 1 ? ', the whole time' : ''}.` }
  const what = f.get('TYPE') ? `no ${list(types.map(x => x.name)).replace(' and ', ' or ')} room` : 'nothing'
  const other = offer(t, p, l.types.filter(x => !types.includes(x) && x.sleeps >= (guests ?? 1)), guests)
  const near = [1, -1, 2, -2, 3, -3, 4, 5, 6, 7].map(d => p.from + d).find(d => d >= l.today && types.some(x => l.canSell(x.id, d, d + p.days.length) > 0))
  const instead = other ? ` ${list(other.types.map(x => x.name))} would be.` : near === undefined ? '' : ` ${l.span(near, near + p.days.length)} would work.`
  const no = `${what}${size} is free ${p.days.length > 1 ? 'the whole time ' : ''}${p.words}.${instead}`
  return { ...(other?.reply ?? { looked, show: { from: p.from, to: p.to } }), say: f.said(t, 'how', 'which', 'what') ? upperFirst(no) : `No, ${no}` }
}
/** The types with a free room for all of these nights, each with its price, ready to be booked. null: there is none. */
function offer(t: Talk, p: Pick<Period, 'from' | 'to'>, types: readonly RoomType[], guests: number | null): { reply: Partial<Reply>; types: RoomType[]; total: number } | null {
  const l = t.look
  const n = p.to - p.from
  const each = types.map(x => ({ x, n: l.canSell(x.id, p.from, p.to) })).filter(e => e.n > 0)
  if (!each.length) return null
  /** Somebody may be standing at the desk and want a room at once. */
  const ready = (x: RoomType) => l.freeRooms(x.id, p.from, p.to).filter(r => l.stateOf(r) === 'available' && l.isReady(r)).length
  const words = ({ x, n: left }: (typeof each)[number]) => {
    const least = l.minStay(x.id, p.from)
    return [
      `${left} free`,
      p.from === l.today && ready(x) < left && `${ready(x) || 'none'} ready now`,
      forDesk(t) && `${l.costs(x.id, p.from, p.to, guests, true)}${n > 1 ? ` for ${count(n, 'night')}` : ' a night'}`,
      least > n && `at least ${least} nights`,
    ].filter(Boolean).join(', ')
  }
  const draft = (x: RoomType): Draft => ({ ...EMPTY, type: x.id, from: p.from, to: p.to, people: guests })
  const rooms = each.flatMap(e => l.freeRooms(e.x.id, p.from, p.to)).map(r => r.id).slice(0, 200)
  const reply = { ...rows(each, e => ({ text: e.x.name, sub: words(e), ...(forDesk(t) && { draft: draft(e.x) }) })), looked, show: { from: p.from, to: p.to, rooms } }
  return { reply, types: each.map(e => e.x), total: each.reduce((sum, e) => sum + e.n, 0) }
}
function eachNight(t: Talk, p: Period, types: readonly RoomType[]): Reply {
  const l = t.look
  const each = p.days.map(day => ({ day, n: types.reduce((n, x) => n + Math.max(0, l.left(x.id, day)), 0) }))
  const none = each.filter(e => !e.n)
  const few = [...each].sort((a, b) => a.n - b.n || a.day - b.day)
  const gone = none.length === each.length ? 'Every night is' : none.length === 1 ? 'One night is' : `${none.length} nights are`
  return say(none.length ? `${gone} sold out ${p.dates}.` : `Every night still has a free room ${p.dates}. The fewest are ${onDay(t, few[0]!.day)}, with ${few[0]!.n}.`, {
    ...rows(none.length ? none : few.slice(0, 4), e => ({ text: l.day(e.day), sub: e.n ? `${e.n} free` : 'Sold out' })),
    looked,
    show: { from: p.from, to: p.to },
  })
}

/** Nobody plans further ahead on the phone. */
const AHEAD = 180
/** "When is the next free weekend", "when do we have a king again": the first nights with a room left. */
function firstFree(t: Talk, f: Fit): Reply {
  const l = t.look
  const weekend = f.said(t, 'weekend')
  const n = weekend ? 2 : Math.min(f.get('LENGTH') ?? 1, 60)
  const guests = f.get('PEOPLE') ?? null
  const types = kinds(t, f).filter(x => x.sleeps >= (guests ?? 1))
  if (!types.length) return tooMany(l, guests!)
  const none = isNew(l, f.get('TYPE') ? types : [])
  if (none) return say(none)
  const isFree = (d: Day) => (!weekend || weekday(d) === 5) && types.some(x => l.canSell(x.id, d, d + n) > 0)
  // "A room for 3 nights next week" has to begin in that week.
  const within = f.get('LENGTH') !== undefined && (f.get('NIGHTS') || f.get('STAY')) ? nights(t, f) : null
  const from = (within?.days ?? Array.from({ length: AHEAD }, (_, i) => l.today + i)).find(d => d >= l.today && isFree(d))
  const name = f.get('TYPE') ? list(types.map(x => x.name)).replace(' and ', ' or ') : 'a room'
  if (from === undefined && within) return say(`${upperFirst(name)} is not free for ${count(n, 'night')} in a row ${within.words}.`, { looked, show: { from: within.from, to: within.to } })
  if (from === undefined) return say(`${upperFirst(name)} is not free${n > 1 ? ` for ${weekend ? 'a whole weekend' : count(n, 'night')}` : ''} in the next half year.`, { looked })
  const when = n > 1 ? `from ${l.span(from, from + n)}` : from === l.today ? 'tonight' : onDay(t, from)
  return say(weekend ? `The next free weekend${f.get('TYPE') ? ` for ${name}` : ''} is ${l.span(from, from + n)}.` : `${upperFirst(name)} is ${from === l.today ? '' : 'next '}free ${when}.`, offer(t, { from, to: from + n }, types, guests)!.reply)
}

/** More people than one room can hold, or several rooms at once. Each of them is a booking of its own. */
function group(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = nights(t, f)
  if (p.from < l.today) return say('Past nights cannot be sold any more. Ask about a night from today on.')
  // "3 kings for a wedding" counts rooms, and "a group of 10" counts people.
  const byRoom = f.said(t, 'rooms') || !!f.get('TYPE')
  const [guests, wanted] = [f.get('PEOPLE') ?? (byRoom ? undefined : f.get('NUMBER')), byRoom ? f.get('NUMBER') : undefined]
  const r = offer(t, p, kinds(t, f), null)
  const beds = (r?.types ?? []).flatMap(x => Array.from({ length: l.canSell(x.id, p.from, p.to) }, () => x.sleeps)).sort((a, b) => b - a)
  const all = beds.reduce((n, x) => n + x, 0)
  if (!r || (guests ?? 0) > all || (wanted ?? 0) > r.total) return say(r ? `No. Only ${count(r.total, 'room')} ${r.total === 1 ? 'is' : 'are'} free ${p.words}, for up to ${people(all)}.` : `No, nothing is free ${p.to - p.from > 1 ? 'the whole time ' : ''}${p.words}.`, r?.reply)
  // The largest rooms first: with fewer rooms than this it cannot work.
  let [left, rooms] = [guests ?? 0, 0]
  while (left > 0) left -= beds[rooms++]!
  const need = rooms > 1 ? `${people(guests!)} need at least ${rooms} rooms, and ${r.total} are free ${p.words}.` : `${count(r.total, 'room')} ${r.total === 1 ? 'is' : 'are'} free ${p.words}, for up to ${people(all)}.`
  return say(`Yes. ${need}${rooms === 1 ? '' : ' Make one booking for each room.'}`, r.reply)
}

// ---- the sentences
const FREE = '(free|available|vacant|empty|left|open)'
const THING = '(room|rooms|TYPE|anything|something|space|availability)'
const FOR = '[for (PEOPLE|NUMBER)]'
const GROUP = '(group|family|party|team|wedding|class|company)'

export const freeQuestions: Rule[] = [
  question(`
    can (we|you|hotel) (take|fit|host|accommodate|have|sleep|house) [${GROUP} of] (PEOPLE|NUMBER) [people|guests|persons] ${NIGHT}
    (do|have) (we|you) [still] [have|got] [enough] (room|rooms|space|beds) for ${GROUP} of (PEOPLE|NUMBER) [people|guests|persons] ${NIGHT}
    (is|are) there [still] [enough] (room|rooms|space|beds) for ${GROUP} of (PEOPLE|NUMBER) [people|guests|persons] ${NIGHT}
    ${GROUP} of (PEOPLE|NUMBER) [people|guests|persons] ${NIGHT}
    [block|hold|keep] NUMBER (rooms|TYPE) for ${GROUP} [of PEOPLE] ${NIGHT}
    (do|have) (we|you) [still] [have|got] NUMBER [free] (rooms|TYPE) [free|available|left] ${NIGHT}
    (is|are) there [still] NUMBER [free] (rooms|TYPE) [free|available|left] ${NIGHT}
  `, (f, t) => group(t, f)),
  // The nights have to begin somewhere in the time that is named.
  question(`
    [(is there|are there|do we have|have we|find|find me|show me|i need|we need|any)] [any|another] [free] (room|rooms|TYPE) [free] ${FOR} for LENGTH (NIGHTS|STAY) ${FOR}
  `, (f, t) => firstFree(t, f)),
  question(`
    (when|what day|which day) (is|are) [there] [the] (next|first) [free|available] (weekend|night|day) [free|available|with [a|any] [free|available] (room|rooms|TYPE)] [for TYPE] ${FOR}
    [what is] [the] (next|first) (free|available) (weekend|night|day) [for TYPE] ${FOR}
    [the] (next|first) weekend with [a|any] [free] (room|rooms|TYPE) [free|available] ${FOR}
    (when|from when|how soon) (do|will) we [next|again] have [a|any] [free] (room|rooms|TYPE) [free|available] [again|next] [for LENGTH] ${FOR}
    (when|from when|how soon) is [there] [the] [next] [a|any] [free] (room|TYPE) [next] [free|available] [again|next] [for LENGTH] ${FOR}
  `, (f, t) => (f.said(t, 'free', 'available', 'have', 'first', 'next') ? firstFree(t, f) : null)),
  question(`
    (what|what rooms|which rooms|which room|what else) (is|are) [still] ${FREE} ${FOR} ${NIGHT} ${FOR}
    (what|which) TYPE (is|are) [still] (free|available|left|open) ${NIGHT}
    (is|are) [there] [a|any|still] ${THING} [still] (free|available|left|open) ${NIGHT} ${FOR} ${NIGHT}
    (is|are) there [still] [a|any|enough] ${THING} ${FOR} ${NIGHT}
    (is|are) (DAY|STAY|NIGHTS) [still] (free|available|open)
    (do|have) (we|you) [still] [have|got] [a|any] ${THING} [free|available|left] ${FOR} ${NIGHT} ${FOR} [free|available|left]
    how many (rooms|TYPE) (are|is) [still] ${FREE} ${NIGHT}
    how many (rooms|TYPE) do we [still] have [free|available|left] NIGHTS
    how many (rooms|TYPE) can we [still] sell ${NIGHT}
    can we [still] sell [a|any] (room|rooms|TYPE) ${FOR} ${NIGHT}
    [any|show|show me|find|find me|list] [a|the] (free|available|vacant|empty) (rooms|room|TYPE) ${FOR} ${NIGHT} ${FOR}
    (any|anything) (rooms|room|TYPE|) [free|available|left] ${FOR} ${NIGHT} ${FOR} [free|available|left]
    (room|TYPE) [free|available] for (PEOPLE|NUMBER) ${NIGHT}
    (which|what) [free] (room|rooms|TYPE) [free|available] for (PEOPLE|NUMBER) ${NIGHT}
    availability [for TYPE] ${NIGHT}
    can (PEOPLE|NUMBER) [more] (stay|come|sleep here) ${NIGHT}
    (room|rooms|TYPE) [still] (free|available|left) ${NIGHT}
    (free|available|vacant) (NIGHTS|STAY)
    (NIGHTS|STAY) (free|available|vacant)
    [one] TYPE ${FOR} (STAY|NIGHTS|DAY) ${FOR}
    free
    [(do we have|have we got|are there|is there)] [any|a] (vacancy|vacancies) [for TYPE] ${NIGHT}
  `, (f, t) => {
    // "Free", while a room is open, is a question about that room.
    if (t.context.room && t.words.every(x => x.w === 'free')) return null
    const asked = f.caught.length > 0 || f.said(t, 'free', 'available', 'vacant', 'vacancy', 'vacancies', 'empty', 'left', 'open', 'sell', 'availability', 'space', 'still', 'stay', 'come', 'sleep')
    return asked ? free(t, f) : null
  }),
]
