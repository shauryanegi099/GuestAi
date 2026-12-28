// Small things every order needs: which guest, which room, does it work, and what to say when it is not clear.
import type { Day, Minutes } from '@/core/days'
import type { Step } from '@/core/jobs'
import { run, type Outcome } from '@/core/run'
import type { Booking, Id, Room, RoomType, Staff } from '@/core/types'
import { waysFor } from '@/core/ways'
import { count, list, lowerFirst, upperFirst } from '@/core/words'
import { buttonFor } from '../button'
import type { Choice, Reply, Row, Show } from '../types'
import type { Amount } from './amounts'
import type { Fit } from './grammar'
import { firstName, similar, slip, staffAt } from './names'
import { phrase } from './phrase'
import { hidesMore } from './slots'
import { Talk, type Colleague, type Kind, type Place, type Who } from './talk'

/** Thrown when there is something to say instead of a plan. It saves every order from asking the same questions again. */
export class Instead extends Error {
  constructor(readonly reply: Reply) {
    super(reply.say)
  }
}
export const say = (text: string, more: Partial<Reply> = {}): Reply => ({ say: text, ...more })
export const stop = (text: string, more: Partial<Reply> = {}): never => {
  throw new Instead(say(text, more))
}

let tries = 0
/**
 * Tries steps out on the hotel. Nothing is kept. Ids that are made on the way begin with "preview".
 * Every try has its own seed: with the same one twice, the second try would overwrite what the first one made.
 */
export const tryOut = (t: Pick<Talk, 'look' | 'by'>, steps: readonly Step[]): Outcome => run(t.look.h, steps, { now: t.look.now, by: t.by, seed: `preview${++tries}`, via: 'ai' })
/** Steps that use something made by the steps before them. Its id will be another one when they really run. */
export const usesPreview = (steps: readonly Step[]) => JSON.stringify(steps).includes('"preview')
export const works = (t: Pick<Talk, 'look' | 'by'>, steps: readonly Step[]) => tryOut(t, steps).ok
/** It is already as the person wants it. Without a step, but the other parts of the sentence can go on. */
export const already = (text: string, more: Partial<Reply> = {}): Reply => ({ say: text, ...more, steps: [] })
/** Why the hotel refuses these steps, or nothing. */
export const refusal = (t: Pick<Talk, 'look' | 'by'>, steps: readonly Step[]): string => {
  const r = tryOut(t, steps)
  return r.ok ? '' : r.error
}
/** Not longer than this, and no half word at the end. */
export const cut = (text: string, most: number) => {
  const words = text.replace(/\s+/g, ' ').trim()
  return [...words].length > most ? `${[...words].slice(0, most - 1).join('').replace(/\s+\S*$/, '')}…` : words
}
/** For an order that needs a text: the one behind the colon, as it was typed. Without one, the question says behind which words the answer belongs. */
export function withText(t: Talk, question: string, front: string, take: (typed: Talk) => Reply, more: Partial<Reply> = {}): Reply {
  if (!t.typed) return say(question, { ...more, text: front })
  t.typed.taken = true
  if (/^nothing\W*$/i.test(t.typed.text)) return say('All right. Nothing was changed.')
  const typed = new Talk(t.typed.text, t)
  t.guessed ||= hidesMore(typed)
  return take(typed)
}
const NOTHING = ['That would change nothing.', 'Nothing changed.']
/** A plan that was tried out. If the hotel says no, its own words are the answer, together with what would work instead. */
export function plan(t: Talk, steps: readonly Step[], more: Partial<Reply> = {}): Reply {
  const r = tryOut(t, steps)
  if (r.ok) return { say: '', ...more, steps: [...steps], ...((more.unsure || t.guessed) && { unsure: true }) }
  const { show, context } = more
  if (NOTHING.includes(r.error)) return already('That would change nothing.', { show, context })
  // When the same thing is wanted for several, everybody who is in the way is named.
  const alone = steps.length > 1 && steps.every(s => s.job === steps[0]!.job) ? steps.flatMap(s => refusal(t, [s]) || []) : []
  const choose = otherwise(t, steps, r.at)
  return say([...new Set(alone.length ? alone : [r.error])].slice(0, 3).join(' '), { show, context, ...(choose.length && { choose }) })
}
/** Words that only fit when something happens. A refusal keeps its own, and so does "it is like that already". */
export const adding = (r: Reply, words: string, more: Partial<Reply> = {}): Reply => (r.steps?.length ? { ...r, say: words, ...more } : r)
/** What would work instead of a step that was refused. The other steps of the plan stay as they are. */
function otherwise(t: Talk, steps: readonly Step[], at: number): Choice[] {
  const [before, after] = [steps.slice(0, at), steps.slice(at + 1)]
  const now = before.length ? tryOut(t, before) : null
  const choose = waysFor(now?.ok ? now.state : t.look.h, steps[at]!, { now: t.look.now, by: t.by, via: 'ai' }).flatMap((way): Choice[] => {
    const all = [...before, ...way.steps, ...after]
    const ask = phrase(t.look, all)
    return ask && (steps.length === 1 || works(t, all)) ? [{ text: way.text, ask }] : []
  })
  const others = steps.length > 1 ? steps.filter((s, i) => i !== at && works(t, [s])) : []
  const ask = others.length && works(t, others) ? phrase(t.look, others) : null
  if (!ask) return choose
  // The same thing for several: only the names differ.
  const names = steps.every(s => s.job === steps[at]!.job) ? others.flatMap(s => ('booking' in s.args && t.look.booking(s.args.booking) ? [t.look.person(t.look.booking(s.args.booking)!)] : [])) : []
  return [...choose, { text: `Only ${names.length && names.length < 4 ? list(names) : lowerFirst(buttonFor(t.look, others))}`, ask }]
}

// ---- which guest
/** "Elena", or whose booking it is: "Elena's". */
export const whose = (f: Fit) => f.get('GUEST') ?? f.the('OWNER')
const rank = (t: Talk, b: Booking) => (b.status === 'in' || (b.status === 'booked' && b.from <= t.look.today + 1) ? 0 : b.status === 'booked' ? 1 : b.status === 'out' ? 2 : 3)
/** "109, until Sat 26 Dec" */
export function about(t: Pick<Talk, 'look'>, b: Booking): string {
  const l = t.look
  const room = l.roomOf(b)?.number
  if (b.status === 'in') return `${room}, until ${l.day(b.to)}`
  if (b.status === 'booked') return `${room ?? 'No room yet'}, ${l.span(b.from, b.to)}`
  return b.status === 'out' ? `Left on ${l.day(b.to)}` : `${b.status === 'cancelled' ? 'Cancelled' : 'Did not come'}, ${l.span(b.from, b.to)}`
}
export const bookingRow = (t: Pick<Talk, 'look'>, b: Booking, sub = about(t, b)): Row => ({ text: t.look.name(b), sub, booking: b.id })
const instead = (who: Who, words: string) => `${who.lead ? `${who.lead} ` : ''}${words}${who.of ? "'s" : ''}`
function which(t: Talk, who: Who, bookings: readonly Booking[]): never {
  const near = [...bookings].sort((a, b) => rank(t, a) - rank(t, b) || Math.abs(a.from - t.look.today) - Math.abs(b.from - t.look.today))
  const same = bookings.every(b => b.guestId === near[0]!.guestId)
  const choose = near.slice(0, 4).map((b): Choice => ({ text: t.look.name(b), sub: about(t, b), ask: t.swap(who.from, who.to, instead(who, `booking ${b.ref}`)) }))
  return stop(same ? `Which booking of ${t.look.person(near[0]!)}?` : near.length > 4 ? 'Which guest do you mean? With the last name it is quicker.' : 'Which guest do you mean?', { choose })
}
/** Nobody here has that name. If it looks like a slip of the finger, the right one is offered. */
export function nobody(t: Talk, who: { said: string; from: number; to: number; of?: boolean }): never {
  if (t.by.role === 'cleaner') return stop('You see rooms and cleaning here. For everything else, ask the front desk.')
  const said = t.words.slice(who.from, who.to)
  const choose = similar(t.look, said.map(w => w.w)).slice(0, 3).map((name): Choice => ({ text: name, ask: t.swap(who.from, who.to, name + (said.at(-1)!.of ? "'s" : '')) }))
  const name = who.said.replace(/'s?$/, '')
  if (/^\D*\d+$/.test(name)) return stop(`There is no ${name.toLowerCase()} here.`)
  const colleague = staffAt(t.look, t.words, who.from, who.to).find(h => h.to === who.to)?.value[0]
  if (colleague) return stop(`${colleague.name} works here. I need a guest or a room for that.`, { lost: true })
  // "lol" alone may be anything.
  const words = t.words.length === 1 && !/\p{Lu}/u.test(name) ? `I cannot find "${name}" here.` : `I cannot find anybody called ${nameCase(name)}.`
  return choose.length ? stop(`${words} Do you mean ${list(choose.map(c => c.text)).replace(' and ', ' or ')}?`, { choose }) : stop(words, { lost: true })
}
/** "Check out", and nobody is open on the screen: probably one of these. */
export const orWho = (t: Talk, [who]: readonly Who[], likely: readonly Booking[]) => (who && who.from === who.to && !who.bookings.length && likely.length ? which(t, who, likely) : undefined)
/**
 * The booking that is meant. `fits` says for which bookings the order makes sense.
 * Somebody who is here now comes before somebody who comes later, but then the person has to look first.
 */
export function bookingOf(t: Talk, who: Who, fits: (b: Booking) => boolean = () => true): Booking {
  if (who.kind === 'nobody') return nobody(t, who)
  if (who.maybe) t.guessed = true
  if (!who.bookings.length) return stop(who.kind === 'room' ? `Nobody is staying in ${who.room!.number}.` : who.kind === 'pronoun' ? 'Who do you mean?' : `${who.said.replace(/'s?$/, '')} has no booking.`, who.kind === 'pronoun' ? { lost: true } : { ...(who.room && { show: { rooms: [who.room.id] } }) })
  // After a step of the same sentence, bookings are newer than when they were found.
  const all = who.bookings.map(b => t.look.booking(b.id) ?? b)
  const good = all.filter(fits)
  const from = good.length ? good : all
  const best = Math.min(...from.map(b => rank(t, b)))
  let top = from.filter(b => rank(t, b) === best)
  if (top.length > 1 && (who.inside || top.every(b => b.guestId === top[0]!.guestId))) {
    const inside = top.filter(b => b.status === 'in')
    if (inside.length === 1) top = inside
  }
  if (top.length > 1) return which(t, who, top)
  // "Leila" when another Leila comes next week, even with the same last name, or "109" for a guest who is not in it yet. One guest with two bookings is no riddle.
  if (from.some(b => b.id !== top[0]!.id && rank(t, b) < 2 && !(who.full && b.guestId === top[0]!.guestId))) t.guessed = true
  if (who.kind === 'room' && all.length > 1 && top[0]!.status !== 'in') t.guessed = true
  return top[0]!
}
export const isHere = (b: Booking) => b.status === 'in'
export const isLiveNow = (b: Booking) => b.status === 'in' || b.status === 'booked'

// ---- which amount, room, type, colleague
export const cents = (a: Amount) => (a.wrong ? stop(a.wrong) : a.cents)
export function roomIn(t: Talk, place: Place): Room {
  if (place.maybe) t.guessed = true
  if (place.room) return t.look.room(place.room.id) ?? place.room
  if (place.missing) {
    const number = place.said.replace(/^(room|no|nr|number|#)\s*/i, '')
    const near = t.look.rooms.filter(r => slip(r.number.toLowerCase(), number.toLowerCase())).slice(0, 4)
    return stop(`There is no room ${number} here.`, near.length ? { choose: near.map(r => ({ text: `Room ${r.number}`, sub: t.look.type(r.typeId).name, ask: t.swap(place.from, place.to, r.number) })) } : {})
  }
  if (place.of) {
    const b = bookingOf(t, place.of, isLiveNow)
    return t.look.roomOf(b) ?? stop(`${t.look.person(b)} has no room yet.`, { show: { booking: b.id } })
  }
  return stop('Which room do you mean?', { lost: true })
}
export const roomsIn = (t: Talk, places: readonly Place[]) => [...new Map(places.map(p => roomIn(t, p)).map(r => [r.id, r])).values()]
export function typeIn(t: Talk, kind: Kind): RoomType {
  if (kind.types.length === 1) return kind.types[0]!
  return stop('Which room type do you mean?', { choose: kind.types.slice(0, 4).map(x => ({ text: x.name, sub: `Sleeps ${x.sleeps}`, ask: t.swap(kind.from, kind.to, x.name) })) })
}
export function staffIn(t: Talk, c: Colleague): Staff {
  if (c.maybe) t.guessed = true
  if (c.staff.length === 1) return c.staff[0]!
  // Not those who are in the sentence already: "Amira takes the rooms of Joan" is not about Amira twice.
  const others = t.look.cleaners.filter(s => !t.words.some((w, i) => (i < c.from || i >= c.to) && w.w === firstName(s.name).toLowerCase()))
  if (!c.staff.length) return stop(`I cannot find a colleague called ${c.said}.`, { choose: others.slice(0, 4).map(s => ({ text: s.name, sub: 'Housekeeping', ask: t.swap(c.from, c.to, s.name) })) })
  return stop('Which colleague do you mean?', { choose: c.staff.slice(0, 4).map(s => ({ text: s.name, ask: t.swap(c.from, c.to, s.name) })) })
}

// ---- answers
/** The screen folds a long list. Nobody reads more lines than this. */
const LONGEST = 60
export const rows = <T>(all: readonly T[], one: (x: T) => Row): { rows?: Row[] } => (all.length ? { rows: all.slice(0, LONGEST).map(one) } : {})
/** Somebody asked for exactly this by its name, so the screen goes there at once and the words are not needed. */
export const open = (r: Reply): Reply => ({ ...r, go: true })
export const onlyDesk = (t: Talk) => (t.by.role === 'cleaner' ? stop('You see rooms and cleaning here. For everything else, ask the front desk.') : undefined)
/** "today", "tomorrow", "on Sat 26 Dec" */
export const onDay = (t: Pick<Talk, 'look'>, day: Day) => {
  const { today } = t.look
  return day === today ? 'today' : day === today + 1 ? 'tomorrow' : day === today - 1 ? 'yesterday' : `on ${t.look.day(day)}`
}

/** "in 20 minutes", "in 1 hour and 5 minutes" */
export function inTime(t: Pick<Talk, 'look'>, at: Minutes): string {
  const left = Math.max(1, at - t.look.time)
  const [hours, minutes] = [Math.floor(left / 60), left % 60]
  return `in ${[hours ? count(hours, 'hour') : '', minutes ? count(minutes, 'minute') : ''].filter(Boolean).join(' and ')}`
}

// ---- words
/** "sarah o'brien" becomes "Sarah O'Brien". Somebody who used capitals wrote it as it should be. */
export const nameCase = (name: string) => (/\p{Lu}/u.test(name) ? name : name.replace(/(^|[\s'-])(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase()))
/** As it is written down: with a capital letter, and "ac" and "tv" in capitals. */
export const noted = (text: string) => upperFirst(text.replace(/\b(ac|tv)\b/g, x => x.toUpperCase()))
export const first = (t: Pick<Talk, 'look'>, b: Booking) => firstName(t.look.name(b))
/** The first name is enough, unless somebody else is called the same. */
export function shortly(t: Pick<Talk, 'look'>, b: Booking): string {
  const name = t.look.person(b)
  return name === t.look.name(b) ? firstName(name) : name
}
/** What the next "her" means. */
export const now = (t: Talk, booking?: Booking | null, room?: Room | null) => ({ context: { ...t.context, ...(booking && { booking: booking.id, room: room?.id ?? t.look.roomOf(booking)?.id }), ...(room && { room: room.id }) } })
/** The screen shows this booking, and the next "her" means it. */
export const showing = (t: Talk, b: Booking, part?: Show['part']) => ({ show: { booking: b.id, ...(part && { part }) }, ...now(t, b) })
export const unique = <T extends { id: Id }>(list: readonly T[]) => [...new Map(list.map(x => [x.id, x])).values()]
