// Rooms that somebody closes or opens, and what was seen in them.
import { step } from '@/core/jobs'
import { weekday, type Day } from '@/core/days'
import type { Notice, Room } from '@/core/types'
import { count } from '@/core/words'
import type { Choice, Reply } from '../types'
import { checkOut } from './arrivals'
import { about, cleaningRules, each, names, signRules, the } from './cleaning'
import { crewRules } from './crew'
import { goodDay, goodSpan } from './dates'
import { isFiller, type Fit } from './grammar'
import { adding, already, nameCase, noted, now, plan, roomIn, say, showing, stop, withText } from './help'
import { unquoted } from './letters'
import { guestsAt, threadsAt } from './names'
import { regret } from './record'
import { Chain, closeLonger, closeOne } from './repairs'
import { oneThing, order, wish, type Rule } from './rule'
import { beginsOrder, catchers, holdsOrder, isStrange, roomsNamed, saysNothing } from './slots'
import type { Place, Talk } from './talk'
import { DATE_WORDS, type Span } from './when'
import type { Word } from './words'

// ---- closing
/** Things and works that a room is closed or repaired for. */
const REPAIRS = new Set('ac air conditioner conditioning heating heater leak leaks leaking water pipe pipes shower toilet bath bathtub bathroom sink tap paint painting painter repair repairs repaired broken carpet floor flooring door lock key window windows light lights lamp bulb electric electricity electrician power tv television remote furniture chair table bed beds mattress fridge minibar kettle safe hairdryer mirror refit renovation renovate maintenance inspection deep smell smells smoke mould mold bugs bug pest pests damage damaged flood flooded flooding fire wall walls ceiling noise construction work works working fix fixing fixed plumber plumbing boiler internet wifi balcony roof tiles tiling glass curtain curtains storage store blocked drain wet stain odor odour kaputt'.split(' '))
/** Nobody can sleep in a room without these. */
const SERIOUS = new Set('ac air conditioner conditioning heating heater leak leaks leaking water pipe pipes shower toilet bath bathtub bathroom sink electric electricity power door lock window bed mattress smell smells smoke mould mold bugs bug pest pests flood flooded flooding fire ceiling noise plumbing boiler roof drain odor odour'.split(' '))
const TURNS = new Set('but only if unless except or instead maybe wait sorry actually later after before when once then until till from move give cancel'.split(' '))
/** "One more week", "3 days longer" */
const LONGER = '((one|another) (more|) (day|night|week)|NUMBER more (day|days|night|nights)|(LENGTH|day|night|week) (longer|more))'
const CLOSE = '(close|block|shut|shut down|close off|block off)'
const REASON = '[(for|because of|because|due to|as|since|reason) TEXT]'
const FAULT = '(broken|leaking|leaks|blocked|flooded|damaged|jammed|stuck|out of order|dead|down|off|not working|smells|smelly|wet|cold)'
const BAD = '(broken|blocked|damaged|leaking|flooded|jammed|stuck|dead)'
/** What nobody wants in a room. "Bed bugs in 118" needs no other word. */
const HARM = '((bed|water|gas|bad|) (bugs|bedbugs|leak|smell)|mould|mold|mice|mouse|rats|cockroach|cockroaches|ants)'
const FAILS = '((does not|do not|will not|can not|can not be) (work|close|closed|open|opened|lock|locked|shut|flush|drain|heat|cool|start|charge|turn on|turn off|turned on|turned off)|stopped working|stopped|is not working|leaks|smells|drips)'
const DONE = '(clean|cleaned|ready|done|finished)'
/** The reason in the person's own words, short enough for the job. null: there is more in these words than a reason. */
function because(t: Talk, f: Fit): string | null {
  const c = f.where('TEXT')
  if (!c) return f.said(t, 'flooded') ? 'Flooded' : 'Repair'
  // "Close 104 until Sunday because of the": the reason was never said.
  if (saysNothing(t, c)) {
    t.guessed = true
    return 'Repair'
  }
  if (holdsOrder(t, c)) return null
  const text = t.raw(c.from, c.to).replace(/^(because of|because|due to|for|as|since|reason:?)\s+/i, '')
  const words = t.words.slice(c.from, c.to)
  // "Block 105 for Dana Wirth" wants a booking, not a repair.
  const person = words.some((w, i) => !REPAIRS.has(w.w) && w.w.length > 2 && [...guestsAt(t.look, words, i, words.length), ...threadsAt(t.look, words, i, words.length)].some(h => h.to - i > 1 || /^\p{Lu}/u.test(w.raw)))
  const stranger = words.length > 1 && words.length < 4 && words.every(w => isStrange(w.w) && !REPAIRS.has(w.w))
  if (person || stranger || /^(\p{Lu}[\p{Ll}'-]+ ){1,2}\p{Lu}[\p{Ll}'-]+$/u.test(text)) {
    const name = nameCase(text)
    stop(`Closing a room is for repairs. To keep a room for ${name}, make a booking.`, { choose: [{ text: `Book for ${name}`, ask: `book a room for ${name}` }] })
  }
  // A reason that names no repair, or that could change the order, is shown first. So is one with a day in it.
  if (!words.some(w => REPAIRS.has(w.w)) || words.some(w => TURNS.has(w.w) || (DATE_WORDS.includes(w.w) && w.w !== 'new') || /[$€£¥₹%]/.test(w.w))) t.guessed = true
  // "Because the painter comes on Sunday": closed from now on, or only on Sunday?
  if (f.said(t, 'because', 'since', 'as') && (f.where('STAY')?.from ?? 0) > c.from) t.guessed = true
  return noted([...text].length <= 80 ? text : text.slice(0, 80).replace(/\s+\S*$/, ''))
}
/** "Close 104 for good", "close 104 for 3": no reason, and no end that is clear. */
function noEnd(t: Talk, f: Fit): boolean {
  const c = f.where('TEXT')
  const never = f.said(t, 'forever', 'permanently', 'indefinitely', 'good', 'ever', 'notice')
  if (!c || never) return never
  return /^(ever|good|now)$/i.test(f.the('TEXT')) || (saysNothing(t, c) && t.words.slice(c.from, c.to).some(x => /\d/.test(x.w) || DATE_WORDS.includes(x.w)))
}
/** Cleaners cannot close a room, but what they saw can reach the front desk. */
const onlyDesk = (t: Talk, room: Room, text: string): Reply => say('Only the front desk can close a room.', { choose: [{ text: 'Tell the front desk', ask: `tell the front desk about ${room.number}: ${text}` }], ...about(t, [room]) })
export function close(t: Talk, f: Fit, span: Span | null, unsure = false, rooms = the(f, t)): Reply | null {
  const l = t.look
  const why = because(t, f)
  if (why === null) return null
  if (t.by.role === 'cleaner') return onlyDesk(t, rooms[0]!, why)
  // "Close 118 for 2 days and 204 for 3 days"
  const c = f.where('TEXT')
  if (c && [c.from, c.from + 1].some(i => i < c.to && catchers.LENGTH(t, i, c.to).length)) return null
  if (noEnd(t, f)) return say('Until when? A closed room needs an end date.', { choose: ends(t, f), ...about(t, rooms) })
  const s = span && goodSpan(t, span)
  const from = s?.from ?? l.today
  // It is closed already, only not for as long, or for longer.
  const [only] = rooms.length === 1 ? rooms : []
  const shut = only && l.closure(only.id)
  if (only && shut && s?.to && s.to !== shut.to && from >= shut.from && from <= shut.to) return adding(closedUntil(t, rooms, s.to), `${only.number} is closed until ${l.day(shut.to)} so far.`, { unsure: true })
  // Without an end it is closed for one night, and the person can choose a longer time.
  const to = s?.to ?? from + 1
  const open = !s || (s.to === null && !f.said(t, 'on'))
  const chain = new Chain(t)
  const closing = new Set(rooms.map(r => r.id))
  for (const r of rooms) {
    const { error, stuck } = closeOne(chain, r, from, to, why, closing)
    if (!error) continue
    // Until that guest comes, the room could be closed.
    const sooner = stuck && stuck.from > from ? [{ text: `Close ${rooms.length > 1 ? 'them' : 'it'} until ${l.day(stuck.from)}`, ask: `close ${rooms.map(x => x.number).join(', ')} from ${l.day(from)} until ${l.day(stuck.from)} because ${why}` }] : []
    const other = rooms.length > 1 ? null : plan(t, [step('block', { room: r.id, from, to, why })])
    const choose = [...sooner, ...(other?.choose ?? [])].slice(0, 3)
    return say(stuck || !other?.say ? error : other.say, { ...(choose.length && { choose }), show: { rooms: [r.id], from, to }, ...now(t, null, r) })
  }
  const moved = chain.steps.some(x => x.job === 'moveGuest')
  // "Close 104 oct" may be half a date, and a whole month is a long time.
  const long = !!s?.calendar && to - from > 7
  const assumed = !s || (s.to === null && open && !dayOnly(t, f))
  return plan(t, chain.steps, {
    say: assumed ? `No end was given, so this is until ${l.day(to)}.` : '',
    ...((assumed || moved || long || unsure) && { unsure: true }),
    ...(assumed && { choose: ends(t, f).filter(c => c.sub !== l.day(to)) }),
    show: { rooms: rooms.map(r => r.id), from, to },
    ...now(t, null, rooms.length === 1 ? rooms[0] : null),
  })
}
/** "tomorrow" closes for that night. "from tomorrow" leaves the end open. */
const dayOnly = (t: Talk, f: Fit) => {
  const c = f.where('STAY')
  return !!c && !['from', 'starting', 'beginning'].includes(t.words[c.from]!.w) && !['from', 'starting', 'beginning'].includes(t.words[c.from - 1]?.w ?? '')
}
/** Ends to choose from, as sentences that say the same with an end. */
function ends(t: Talk, f: Fit): Choice[] {
  const { today } = t.look
  const c = f.where('ROOMS') ?? f.where('ROOM') ?? f.where('FLOOR')!
  const s = f.where('STAY')
  const text = f.where('TEXT')
  const why = text && !noEnd(t, f) && !saysNothing(t, text) ? ` for ${t.raw(text.from, text.to).replace(/^(because of|because|due to|for|as|since)\s+/i, '')}` : ''
  const start = s ? `from ${t.look.day(f.the('STAY').from)} ` : ''
  const from = f.get('STAY')?.from ?? today
  const monday = from + ((8 - weekday(from)) % 7 || 7)
  const days: [string, Day][] = [['Tomorrow', today + 1], ['Monday', monday], ['In a week', from + 7]]
  return days.filter(([, d], i) => d > from && days.findIndex(x => x[1] === d) === i).map(([text, d]) => ({ text, sub: t.look.day(d), ask: `close ${t.raw(c.from, c.to)} ${start}until ${t.look.day(d)}${why}` }))
}

// ---- opening
/** "Put it back", when no room was spoken of: that is about the last change. */
const meansNothing = (f: Fit) => f.the('ROOMS').every(p => !p.room && !p.of && !p.missing)
/** What was reported from these rooms and is still open. */
const reports = (t: Talk, rooms: readonly Room[], words: readonly string[] = []): Notice[] => {
  const all = rooms.flatMap(r => t.look.notices(r.id))
  const named = words.length ? all.filter(n => words.some(w => n.text.toLowerCase().includes(w))) : []
  return named.length ? named : all
}
const done = (n: Notice, is = true) => step('noticeDone', { notice: n.id, done: is })
/** A closed room opens. If it was never closed, but something in it was reported, that is done now. */
export function reopen(t: Talk, rooms: readonly Room[], clean = false): Reply {
  const closed = (r: Room) => !!t.look.closure(r.id)
  const open = rooms.filter(r => !closed(r))
  const seen = reports(t, rooms)
  if (open.length === rooms.length && seen.length) return plan(t, seen.map(n => done(n)), about(t, rooms))
  return each(t, rooms, r => !closed(r), so => `${names(so)} not closed.`, r => [step('unblock', { room: r.id, ...(clean && { clean }) }), ...reports(t, [r]).filter(n => n.kind === 'broken').map(n => done(n))])
}
/** Closed rooms open on this day. Whoever would come before it gets another room, and then somebody looks at it first. */
function closedUntil(t: Talk, rooms: readonly Room[], day: Day | ((r: Room) => Day)): Reply {
  const chain = new Chain(t)
  for (const r of rooms) {
    const to = typeof day === 'number' ? day : day(r)
    const { error } = to > (t.look.closure(r.id)?.to ?? to) ? closeLonger(chain, r, to) : { error: chain.add(step('openOn', { room: r.id, to })) }
    if (error) return { ...plan(t, [step('openOn', { room: r.id, to })], about(t, rooms)), say: error }
  }
  return plan(t, chain.steps, { ...(chain.steps.some(s => s.job === 'moveGuest') && { unsure: true }), ...about(t, rooms) })
}
/** "122 stays closed one more week", "open 122 a day earlier" */
function openLater(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const rooms = the(f, t)
  const open = rooms.filter(r => !l.closure(r.id))
  if (open.length) return already(`${names(open)} not closed.`, about(t, rooms))
  const days = (f.get('LENGTH') ?? f.get('NUMBER') ?? (f.said(t, 'week') ? 7 : 1)) * (f.said(t, 'earlier', 'sooner', 'early') ? -1 : 1)
  return closedUntil(t, rooms, r => Math.max(l.today, l.closure(r.id)!.to + days))
}
/** The day on which a closed room opens, sooner or later than planned. */
function openOn(t: Talk, f: Fit, day: Day): Reply | null {
  const l = t.look
  const rooms = the(f, t)
  if (day < l.today) return null
  if (day === l.today && !f.said(t, 'closed')) return reopen(t, rooms)
  // A room that is open can only be closed until then, and that is another order.
  if (f.said(t, 'closed') && rooms.some(r => !l.closure(r.id))) return null
  return closedUntil(t, rooms, day)
}

// ---- what somebody saw
const inThe = (t: Talk, f: Fit): Place | undefined => f.get('ROOM') ?? (f.get('OWNER') ? { room: null, said: '', from: 0, to: 0, of: f.the('OWNER') } : undefined)
const CLOSE_IT = /,?\s+(and |so )?(please )?(close|block|shut) it\b.*$/i
/** "Open 109", while it is not closed: they want to see it. */
function wantsToSee(t: Talk, f: Fit): boolean {
  const { from, to } = f.where('ROOMS')!
  const words = [...t.words.slice(f.from, from), ...t.words.slice(to, f.to)].filter(x => !isFiller(x.w))
  const [room, ...others] = the(f, t)
  return words.length === 1 && words[0]!.w === 'open' && !!room && !others.length && !t.look.closure(room.id)
}
/** "Take it back" is about what was just done. Without that, it can only be a closed room that comes back into use. */
const meansLast = (t: Talk, f: Fit) => f.said(t, 'back') && !f.said(t, 'service', 'use', 'sale', 'order') && f.the('ROOMS').every(p => p.said.toLowerCase() === 'it' && (!p.room || !t.look.closure(p.room.id) || !!regret(t, 10)?.undo))
/** What is wrong, without the room and the day: "The shower in 109 is leaking until Friday". */
function thingOf(t: Talk, f: Fit): string {
  const out = [f.where('ROOM') ?? f.where('OWNER'), f.where('STAY')].flatMap(x => (x ? [x] : []))
  const says = (i: number) => !out.some(x => x.from <= i && i < x.to) && !(['in', 'of', 'at', 'on', 'for', 'from'].includes(t.words[i]!.w) && out.some(x => x.from === i + 1 || (x.from === i + 2 && t.words[i + 1]!.w === 'the')))
  const parts: string[] = []
  for (let i = f.from; i < f.to; i++) {
    const from = i
    while (i < f.to && says(i)) i++
    if (i > from) parts.push(t.raw(from, i))
  }
  // "No, the shower is broken": the no belongs to something else.
  return parts.join(' ').replace(/^(no,|there is|has|is)\s+/i, '').replace(CLOSE_IT, '').slice(0, 80)
}
/** The room they are in or look at, for "the lamp is broken". */
function roomHere(t: Talk): Room {
  const l = t.look
  const b = l.booking(t.context.booking)
  t.guessed = true
  return l.room(t.context.room) ?? (b && l.roomOf(b)) ?? stop('Which room is it?', { lost: true })
}
/** "Has the lamp fallen" is a question, while "has no towels" says something about the room that is open. */
const isAsked = (t: Talk, f: Fit) => /^(has|have) (the|he|she|it|they|anybody|anyone|somebody|someone)\b/i.test(t.raw(f.from, f.to))
/** Something is broken. The front desk writes it down. If nobody can sleep like that, whoever lives there gets another room and this one closes. */
function fault(t: Talk, f: Fit): Reply | null {
  if (isAsked(t, f)) return null
  const c = f.where('TEXT')
  const words = c ? t.words.slice(c.from, c.to).map(w => w.w) : []
  // "109 has two guests" is not a fault.
  if (words.length === 1 && ['it', 'this', 'that', 'they', 'he', 'she', 'you', 'everything'].includes(words[0]!)) return null
  // "Block until Monday, the AC is broken", "Elena broken"
  if (c && (beginsOrder(t, c) || catchers.GUEST(t, c.from, c.to).some(h => h.value.kind === 'name'))) return null
  const known = !c || words.some(w => REPAIRS.has(w)) || f.said(t, 'broken', 'leaking', 'leaks', 'drips', 'flooded', 'damaged', 'smells', 'work', 'stopped')
  if (!known || words.some(w => /\d/.test(w) || ['not', 'and', 'but', 'if', 'who', 'what', 'is', 'why', 'when', 'how', 'where', 'was', 'maybe'].includes(w))) return null
  if (f.get('ROOMS')) return close(t, f, f.get('STAY') ?? null, true)
  const place = inThe(t, f)
  const room = place ? roomIn(t, place) : roomHere(t)
  const l = t.look
  const said = thingOf(t, f)
  const thing = said.replace(/^(a|an|the)\s+/i, '')
  const why = noted(thing)
  const tell = [step('notice', { room: room.id, kind: 'broken', text: noted(said) })]
  if (t.by.role === 'cleaner') return plan(t, tell, { unsure: true, ...about(t, [room]) })
  if (l.closure(room.id) && l.stateOf(room) === 'closed') return say(`${room.number} is already closed until ${l.day(l.closure(room.id)!.to)}.`, about(t, [room]))
  const s = f.get('STAY')
  const span = s && goodSpan(t, s)
  const from = span?.from ?? l.today
  const to = span?.to ?? from + 1
  const shut = `close ${room.number} until ${l.day(to)} because ${thing}`
  const serious = [...words, ...t.words.slice(f.from, f.to).map(w => w.w)].some(w => SERIOUS.has(w))
  if (!serious && !span) return plan(t, tell, { unsure: true, choose: [{ text: `Close ${room.number} until ${l.day(to)}`, ask: shut }], ...about(t, [room]) })
  const chain = new Chain(t)
  const { error } = closeOne(chain, room, from, to, why)
  const report: Choice = { text: 'Only write it down', ask: `report ${room.number}: ${noted(said)}` }
  if (error) return plan(t, tell, { say: error, unsure: true, ...about(t, [room]) })
  const until = !span?.to
  return plan(t, chain.steps, {
    say: until ? `No end was given, so ${room.number} closes until ${l.day(to)}.` : '',
    unsure: true,
    choose: [...(until ? [{ text: 'Close it for a week', sub: l.day(from + 7), ask: `close ${room.number} until ${l.day(from + 7)} because ${thing}` }] : []), report],
    show: { rooms: [room.id], from, to },
    ...now(t, l.guestIn(room.id), room),
  })
}
/** People and bookings are no things that lie around in a room. */
const NO_THING = /^to |^(no|some|any|many|more|a few|one|two|three|four|new|old|another)$|\b(guests?|people|persons?|somebody|someone|nobody|adults?|child(ren)?|kids?|bookings?|reservations?|names?|notes?|bills?|prices?|cleaners?|nights?|today|tomorrow|early|late|already|yet|not|and|if|who|what|why|when|how|maybe)\b|\d/i
/** "118, no breakfast" is about the guest. */
const FOR_GUEST = /^(breakfast|parking|pets?|dogs?|cats?|smoking|smokers?|refund|charge|discount)\b/i
/** "118 no longer exists", "118, no problem": nothing is missing there. "No, the other one" means that something else was wrong. */
const NOT_MISSING = /^(longer|problem|need|idea|way|thanks|worries|rush|hurry|reply|answer|shows?|wait|entry|access|good|mistake|the|this|that|these|those|other|wrong|right|first|second|last|next|i|we|you|it)\b|\bones?$/i
/** "There is a spider in 118", "119 has no towels" */
function sighting(t: Talk, f: Fit): Reply | null {
  if (isAsked(t, f)) return null
  const text = f.get('TEXT')
  if (text !== undefined && (NO_THING.test(text) || FOR_GUEST.test(text) || saysNothing(t, f.where('TEXT')))) return null
  if (f.said(t, 'no') && NOT_MISSING.test(text ?? '')) return null
  const room = roomIn(t, f.the('ROOM'))
  return plan(t, [step('notice', { room: room.id, kind: 'other', text: noted(thingOf(t, f)) })], { unsure: true, ...about(t, [room]) })
}
/** What is left of "the report 118 is done" is nothing to report. */
const NO_NEWS = /^(about|for|from)\b|^((is|are|was|has been) )?(done|dealt with|closed|solved|finished|repaired|fixed|is|are|was)$/i
/** What kind of news it is, by its words. */
function kindOf(words: readonly string[]): 'inside' | 'empty' | 'broken' | 'other' {
  const says = ` ${words.join(' ')} `
  if (/\b(somebody|someone|guest|people|person) (is|are) (still |already )*(in|inside|there)\b/.test(says)) return 'inside'
  if (/ (is|seems|looks) (already |now )*empty |(nobody|no one) (is )?(in|there|inside)/.test(says)) return 'empty'
  return words.some(w => REPAIRS.has(w)) ? 'broken' : 'other'
}
/** "118 is clean, but the lamp is broken" */
function cleanBut(t: Talk, f: Fit): Reply | null {
  const room = roomIn(t, f.the('ROOM'))
  const from = t.words.findIndex((x, i) => i >= f.from && x.w === 'but') + 1
  const kind = kindOf(t.words.slice(from, f.to).map(x => x.w))
  if (kind === 'inside' || kind === 'empty' || (kind === 'other' && (NO_THING.test(f.get('TEXT') ?? '') || saysNothing(t, f.where('TEXT'))))) return null
  const [sick = room, more] = roomsNamed(t, from, f.to)
  if (more) return null
  const isClean = room.clean === 'clean' || room.clean === 'checked'
  const text = noted(t.raw(from, f.to).replace(/^(there (is|are)|it has|it)\s+/i, ''))
  return plan(t, [...(isClean ? [] : [step('clean', { room: room.id, to: 'clean' })]), step('notice', { room: sick.id, kind, text })], { unsure: true, ...about(t, [room]) })
}
/** "Tell the front desk that the lamp in 118 is broken": one room, and what is the matter with it. */
function report(t: Talk, f: Fit): Reply | null {
  if (NO_NEWS.test(t.typed?.text ?? f.the('TEXT'))) return null
  const c = f.where('TEXT')!
  const place = f.get('ROOM')
  const rooms = place ? [roomIn(t, place)] : roomsNamed(t, c.from, c.to)
  if (rooms.length > 1) return stop('One room after the other, please.')
  const room = rooms[0] ?? roomHere(t)
  // "Report 110" does not say yet what is wrong. "Report not 110" means something else.
  const left = f.the('TEXT').replace(/\b(about|for|on|in|from|that|the|room|saying|it|is|are|has|there)\b/gi, '').replace(/[\s.,!]+/g, '')
  if (!left || left.toLowerCase() === room.number.replace(/\s+/g, '').toLowerCase()) return askMatter(t, room)
  if (saysNothing(t, c)) return null
  // "Report not 110: the tap drips"
  t.guessed ||= t.words.slice(c.from, c.to - 1).some(x => x.after === ':')
  return tellDesk(t, room, t.words.slice(c.from, c.to), f.the('TEXT'))
}
function tellDesk(t: Talk, room: Room, words: readonly Word[], said: string): Reply {
  const kind = kindOf(words.map(w => w.w))
  // "Report 110 is dirty": the room belongs to it.
  const text = /^(is|are|was|has)\b/i.test(said) ? `${room.number} ${said}` : noted(said)
  return plan(t, [step('notice', { room: room.id, kind, ...((kind === 'broken' || kind === 'other') && { text }) })], about(t, [room]))
}
const askMatter = (t: Talk, room: Room) => withText(t, `What is the matter with ${room.number}?`, `report ${room.number}:`, typed => tellDesk(t, room, typed.words, unquoted(typed.text)), about(t, [room]))
/** Somebody looked into the room. Whoever lived there has left, unless it was free anyway. */
function empty(t: Talk, f: Fit): Reply {
  const l = t.look
  const room = roomIn(t, f.the('ROOM'))
  const b = l.guestIn(room.id)
  const more = about(t, [room])
  if (!b) return already(`Nobody is staying in ${room.number}.`, more)
  const tell = step('notice', { room: room.id, kind: 'empty' })
  if (t.by.role === 'cleaner') return plan(t, [tell], more)
  if (b.to <= l.today) return checkOut(t, [{ kind: 'booking', said: room.number, from: 0, to: 0, bookings: [b], full: true }], { unsure: true })
  return say(`${l.person(b)} is still checked in there, until ${l.day(b.to)}.`, { choose: [{ text: `Check out ${l.person(b)}`, ask: `check out booking ${b.ref}` }], ...more })
}
/** Somebody is in a room. That is only news when nobody should be. */
function inside(t: Talk, f: Fit): Reply {
  const l = t.look
  const room = roomIn(t, f.the('ROOM'))
  const b = l.guestIn(room.id)
  const more = about(t, [room])
  if (b && t.by.role !== 'cleaner') return say(`${l.person(b)} is in ${room.number}, and ${b.to < l.today ? `should have left on ${l.day(b.to)}` : b.to === l.today ? 'leaves today' : `stays until ${l.day(b.to)}`}.`, showing(t, b))
  if (b && b.to > l.today) return say(`The guest in ${room.number} stays until ${l.day(b.to)}.`, more)
  return plan(t, [step('notice', { room: room.id, kind: 'inside' })], more)
}
/** "That is repaired": what was spoken of last, or the only thing that is open. */
function repaired(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const place = f.get('ROOM')
  const room = place ? roomIn(t, place) : l.room(t.context.room)
  const c = f.where('TEXT')
  const words = c ? t.words.slice(c.from, c.to).map(w => w.w).filter(w => REPAIRS.has(w) || w.length > 3) : []
  // "Let Elena know that the lamp is fixed" is another order.
  const only = !c || t.words.slice(c.from, c.to).every(w => REPAIRS.has(w.w) || ['the', 'a', 'and'].includes(w.w))
  if (room) {
    if (l.closure(room.id)) return reopen(t, [room])
    const seen = reports(t, [room], words)
    if (seen.length) return plan(t, seen.map(n => done(n)), about(t, [room]))
    return place || only ? already(`Nothing is open for ${room.number}.`, about(t, [room])) : null
  }
  const all = l.notices().filter(n => n.kind === 'broken' && (!words.length || words.some(w => n.text.toLowerCase().includes(w))))
  if (!all.length) {
    const closed = l.rooms.filter(r => l.closure(r.id)).slice(0, 4)
    return !only ? null : say('Nothing is reported as broken. Which room is it about?', { choose: closed.map(r => ({ text: `Open ${r.number} again`, sub: l.closure(r.id)!.reason, ask: `open ${r.number} again` })) })
  }
  if (all.length === 1) return plan(t, [done(all[0]!)], { unsure: true, show: { rooms: [all[0]!.roomId] } })
  return say('Which one?', { choose: all.slice(0, 4).map(n => ({ text: `${l.room(n.roomId)?.number}: ${n.text}`, ask: `the report about ${l.room(n.roomId)?.number} is done` })) })
}
/** The report about a room is dealt with, or open again. */
function dealt(t: Talk, f: Fit, is: boolean): Reply {
  const room = roomIn(t, f.the('ROOM'))
  const all = is ? t.look.notices(room.id) : t.look.h.all('notices').filter(n => n.roomId === room.id && n.done).sort((a, b) => b.at - a.at).slice(0, 1)
  return all.length ? plan(t, all.map(n => done(n, is)), about(t, [room])) : already(`There is no ${is ? 'open ' : ''}report about ${room.number}.`, about(t, [room]))
}
const FIXED = '(repaired|fixed|mended|solved|dealt with|sorted|sorted out|replaced|ok again|working again|fine again|in order again)'

const GONE = '[is|are|has|have] [already] (gone|left|checked out|departed|moved out)'
/** "The guest in 118 has left": the front desk checks somebody out, but whoever cleans only saw it and says so. */
export const seenRules: Rule[] = [
  wish(`(guest|guests|people) (in|of|from) ROOM ${GONE}`, (f, t) => (t.by.role === 'cleaner' ? empty(t, f) : null)),
  wish(`ROOM (guest|guests|people) ${GONE}`, (f, t) => empty(t, f)),
]
export const roomRules: Rule[] = [
  ...cleaningRules,
  ...crewRules,
  ...signRules,
  // ---- what somebody saw
  wish(`
    ROOM [is|seems|looks] [already|now] empty [now|already]
    ROOM is [already|now] (free|vacant) [now|already|again]
    ROOM (nobody|no one) [is] [(in|inside|there|here)] [anymore|any more]
    (nobody|no one) is in ROOM [anymore|any more]
    there is (nobody|no one) in ROOM [anymore|any more]
  `, (f, t) => (f.said(t, 'again') && t.look.closure(roomIn(t, f.the('ROOM')).id) ? null : empty(t, f))),
  wish(`
    (somebody|someone|guest|people) (is|are|still|is still|are still|is already|are already) (in|inside) ROOM
    (somebody|someone) (in|inside) ROOM
    ROOM (somebody|someone|guest|people) [is|are] [still|already] (in|inside|there|here)
    there (is|are) [still] (somebody|someone|people|guest) (in|inside) ROOM
    ROOM is [still] (occupied|not empty)
  `, (f, t) => inside(t, f)),
  order(`
    (report|reports) (about|for|from|on) ROOM (is|are) (done|dealt with|closed|solved|finished)
    (mark|set) (report|reports) (about|for|from|on) ROOM as (done|dealt with|closed|solved)
    (close|finish) (report|reports) (about|for|from|on) ROOM
    (i|we) [have] (fixed|repaired|dealt with|sorted out) (report|reports) (about|for|from|on) ROOM
  `, (f, t) => dealt(t, f, true)),
  order(`
    (open|reopen) report (about|for|from|on) ROOM [again]
    (mark|set) report (about|for|from|on) ROOM as open
    report (about|for|from|on) ROOM is (open again|not done|still open)
  `, (f, t) => dealt(t, f, false)),
  order(`
    (tell|inform|notify|let) (front desk|reception|desk|office) [know] [that|about] TEXT
    (tell|inform|notify|let) (front desk|reception|desk|office) [know] about ROOM TEXT
    [make|write|send] report [about|for] ROOM TEXT
    report [to (front desk|reception)] [that] TEXT
  `, (f, t) => report(t, f)),
  order('(make|write|send) report (about|for|on) ROOM', (f, t) => askMatter(t, roomIn(t, f.the('ROOM')))),
  // Somebody who cleans can only tell all of the front desk, whoever is meant there.
  order('(tell|inform|notify|let) STAFF [know] [that|about] TEXT', (f, t) => {
    const named = f.the('STAFF').staff
    return t.by.role === 'cleaner' && named.length && named.every(s => s.role !== 'cleaner') ? report(t, f) : null
  }),
  wish(`
    (that|this|it) (is|has been|was) ${FIXED}
    (that|this|it) works again
    TEXT (in|of|at) ROOM (is|are|has been|have been|was) ${FIXED}
    TEXT (in|of|at) ROOM (works|work) again
    (i|we) [have] (fixed|repaired|mended|replaced) TEXT (in|of|at) ROOM
    TEXT (is|are|has been|have been) ${FIXED} [(in|of|at) ROOM]
  `, (f, t) => repaired(t, f)),

  // Something is the matter, and nobody said what.
  order(`
    ROOM has [some] (problem|problems|fault|issue|issues|trouble)
    [there is] (something wrong|something broken|something is wrong|something is broken|something is not right|problem|problems|issue|trouble) (in|with) ROOM
  `, (f, t) => askMatter(t, roomIn(t, f.the('ROOM')))),
  // What it is like in there, without naming a thing.
  wish(`
    (it|something) (smells|stinks|leaks|drips) [(of|like) (smoke|gas|mould|mold|sewage|fish|paint)] in ROOM [again]
    it is [too|very|so|really|always] (cold|hot|warm|noisy|loud|smelly|wet|damp|dark) in ROOM [again]
    ROOM is [too|very|so|really|always] (cold|hot|warm|noisy|loud|smelly|wet|damp|dark) [again]
    (somebody|someone|guest|guests|they) [has|have] (smoked|smokes|smoke) in ROOM [again]
  `, (f, t) => fault(t, f)),

  // A fault, and what should happen, in one breath: "104 has a leak, close it until Sunday".
  oneThing(`
    ROOM has (no TEXT|TEXT) [and|so] ${CLOSE} it [on|for] STAY
    TEXT (in|of|at) ROOM (is|are) ${FAULT} [and|so] ${CLOSE} it [on|for] STAY
    TEXT (in|of|at) ROOM ${FAILS} [and|so] ${CLOSE} it [on|for] STAY
    ROOM (leaks|smells|is leaking|is flooded|is damaged) [and|so] ${CLOSE} it [on|for] STAY
  `, (f, t) => fault(t, f)),

  oneThing(`
    ROOM is [already|now] ${DONE} but TEXT (is|are) ${FAULT}
    ROOM is [already|now] ${DONE} but TEXT ${FAILS}
    ROOM is [already|now] ${DONE} but (there (is|are)|it has) (no TEXT|TEXT)
    ROOM is [already|now] ${DONE} but [it] (leaks|smells|is leaking|is flooded|is damaged)
    [i (am|have)] ${DONE} [with] ROOM but TEXT (is|are) ${FAULT}
    [i (am|have)] ${DONE} [with] ROOM but TEXT ${FAILS}
    [i (am|have)] ${DONE} [with] ROOM but (there (is|are)|it has) (no TEXT|TEXT)
  `, (f, t) => cleanBut(t, f)),

  // ---- another day for a closed room, before closing and opening
  order(`
    (open|reopen) ROOMS [again|already] (on|from|by|from on) DAY [already|again] [instead [of DAY]]
    (open|reopen) ROOMS [again|already] DAY [already|again]
    ROOMS (opens|open|reopens|can open|will open|is open|are open) [again|already] [on|from|by] DAY [already|again] [instead [of DAY]]
    ROOMS (stays|stay|remains|remain|is|are) closed until DAY [instead [of DAY]]
    (keep|leave) ROOMS closed until DAY [instead [of DAY]]
    (extend|prolong|shorten) (closure|closing|repair|repairs|work|works) (of|in|for|on) ROOMS (to|until) DAY
    (repair|repairs|work|works|refit|renovation) (in|of|on) ROOMS (takes|take|goes on|lasts|ends|end|is finished|is done) (until|on) DAY
    ROOMS (needs|need|has|have) to (stay|be) closed until DAY
    ROOMS can be (sold|used|booked|opened|open) [again] [already] (from|on) DAY [already]
    (repair|repairs|work|works|refit|renovation) (in|of|on) ROOMS (takes|take) (longer|more time) until DAY
  `, (f, t) => openOn(t, f, goodDay(f.the('DAY')))),
  // "Next week": on its first day, but that was not said.
  wish('(open|reopen) ROOMS [again|already] [in] STAY [already|again]', (f, t) => (f.the('STAY').named ? null : openOn(t, f, goodSpan(t, f.the('STAY')).from))),
  order(`
    (keep|leave) ROOMS closed [until] ${LONGER}
    ROOMS (stays|stay|remains|remain|is|are) closed ${LONGER}
    (open|reopen) ROOMS (LENGTH|day|one day|week) (earlier|sooner|early|later)
    (repair|repairs|work|works|refit|renovation) (in|of|on) ROOMS (takes|take) ${LONGER}
    (repair|repairs|work|works|refit|renovation) (in|of|on) ROOMS (is|are) (done|finished) (LENGTH|day|one day) (earlier|sooner|early|later)
  `, (f, t) => openLater(t, f)),
  // They know that it takes longer, but not until when.
  order(`
    (repair|repairs|work|works|refit|renovation) (in|of|on) ROOM (takes|take) (longer|more time)
    (keep|leave) ROOM closed [longer|for longer]
  `, (f, t) => {
    const r = roomIn(t, f.the('ROOM'))
    const shut = t.look.closure(r.id)
    if (!shut) return already(`${r.number} is not closed.`, about(t, [r]))
    return say(`Until when? ${r.number} is closed until ${t.look.day(shut.to)} now.`, { choose: [1, 3, 7].map(n => ({ text: t.look.day(shut.to + n), sub: n === 7 ? 'One more week' : `${count(n, 'more day', 'more days')}`, ask: `keep ${r.number} closed until ${t.look.day(shut.to + n)}` })), ...about(t, [r]) })
  }),

  // ---- closing and opening
  order(`
    ${CLOSE} ROOMS [on|for] STAY ${REASON}
    ${CLOSE} ROOMS [on] STAY TEXT
    ${CLOSE} ROOMS (for|because of|because|due to) TEXT [on|for] STAY
    ${CLOSE} ROOMS STAY for STAY
    (take|put) ROOMS out of (service|order) [on|for] STAY ${REASON}
    (take|put) ROOMS out of (service|order) [on|for] STAY TEXT
  `, (f, t) => close(t, f, f.the('STAY'))),
  // "Keep 214 closed 13 January": on that day, or until then?
  order(`(keep|leave) ROOMS closed [for] STAY ${REASON}`, (f, t) => close(t, f, f.the('STAY'), f.the('STAY').to === null)),
  order(`
    ${CLOSE} ROOMS
    ${CLOSE} ROOMS (forever|permanently|indefinitely|for good|for ever|until further notice)
    ${CLOSE} ROOMS (for|because of|because|due to|as|since|reason) TEXT
    (take|put) ROOMS out of (service|order) ${REASON}
  `, (f, t) => close(t, f, null)),
  // "Close 104, broken lamp": without the comma and a repair it could be anything.
  order(`${CLOSE} ROOMS TEXT`, (f, t) => {
    const c = f.where('TEXT')!
    return t.words[c.from - 1]!.after === ',' && t.words.slice(c.from, c.to).some(w => REPAIRS.has(w.w)) ? close(t, f, null) : null
  }),
  wish(`
    ROOMS (is|are) (closed|blocked|out of order|out of service|not usable|unusable|broken|flooded|damaged) [[on|for] STAY] ${REASON}
    ROOMS (has to|have to|must|should|needs to|need to) (be closed|close|stay closed) [[on|for] STAY] ${REASON}
    TEXT (in|of|at) ROOM (is|are) ${FAULT} [again|too] [[on|for] STAY]
    TEXT (in|of|at) ROOM ${FAILS} [again|too] [[on|for] STAY]
    TEXT (is|are) ${FAULT} (in|at) ROOM [again|too] [[on|for] STAY]
    TEXT ${FAULT} (in|at) ROOM [again|too] [[on|for] STAY]
    ${BAD} TEXT (in|at) ROOM [again|too] [[on|for] STAY]
    ROOM ${BAD} TEXT [again|too] [[on|for] STAY]
    OWNER TEXT (is|are) ${FAULT} [again]
    OWNER TEXT ${FAILS} [again]
    ROOM TEXT (is|are) ${FAULT} [again] [[on|for] STAY]
    ROOM TEXT ${FAULT} [again] [[on|for] STAY]
    ROOM TEXT ${FAILS} [again] [[on|for] STAY]
    ROOM (leaks|smells|is leaking|is flooded|is damaged) [again] [[on|for] STAY]
    ${HARM} (in|at) ROOM [again|too] [[on|for] STAY]
    ROOM [has] ${HARM} [again|too] [[on|for] STAY]
    ROOM has (no TEXT|TEXT) [[on|for] STAY]
    there is (no TEXT|TEXT) in ROOM [[on|for] STAY]
    (we|i) (have|need|had) to ${CLOSE} ROOMS [[on|for] STAY] ${REASON}
  `, (f, t) => fault(t, f)),
  // Everything else that somebody saw. The front desk decides what to do about it.
  wish(`
    ROOM (has no|is missing|lacks|needs|smells of|smells like) TEXT
    ROOM (no TEXT|TEXT [is|are] missing)
    no TEXT in ROOM
    TEXT [is|are] missing (in|from) ROOM
    TEXT [was|were] (left|left behind|forgotten|lying) in ROOM
    minibar [is] empty in ROOM
    ROOM minibar [is] empty
    there (is|are) (no TEXT|TEXT) in ROOM
    (somebody|someone|guest|guests|people|they|GUEST) (left|forgot|lost) TEXT [behind] in ROOM
    guest (in|of|from) ROOM (left|forgot|lost) TEXT [behind]
    [i|we] found TEXT in ROOM
    TEXT was found in ROOM
    (i|we) [have] [just] (broke|broken|damaged) TEXT in ROOM
  `, (f, t) => sighting(t, f)),
  wish(`
    TEXT (is|are) ${FAULT} [again|too] [[on|for] STAY]
    TEXT ${FAULT} [again|too] [[on|for] STAY]
    TEXT ${FAILS} [again|too] [[on|for] STAY]
    ${BAD} TEXT [again|too] [[on|for] STAY]
  `, (f, t) => fault(t, f)),
  // "We need 104 for a meeting" is no repair. The booking rules read it.
  wish('we (need|use) ROOMS for TEXT [on|for] STAY', (f, t) => (t.words.slice(f.where('TEXT')!.from, f.where('TEXT')!.to).some(w => REPAIRS.has(w.w)) ? close(t, f, f.the('STAY')) : null)),
  wish('ROOMS (is|are) (not|no longer) (broken|closed|blocked|out of order|out of service) [anymore|any more|any longer]', (f, t) => reopen(t, the(f, t))),
  // "122 is ready again" opens a closed room. For an open one it means clean.
  order('ROOMS (is|are) (ready|done|finished|free|available) again', (f, t) => (the(f, t).every(r => t.look.closure(r.id)) ? reopen(t, the(f, t)) : null)),
  // It is ready for a guest, so nobody has to clean it first.
  order(`
    (open|reopen|unblock) ROOMS [again] [and|as] (it|they|) [(is|are)] [already] (clean|ready|clean and ready|cleaned) [already]
    (open|reopen|unblock) ROOMS [again] without cleaning [it|them]
    ROOMS (is|are) (repaired|fixed|open again) and (clean|cleaned|ready)
  `, (f, t) => (meansNothing(f) ? null : reopen(t, the(f, t), true))),
  order(`
    (open|reopen|unblock|unlock|open up) ROOMS [again|up] [and (clean|have) (it|them) [cleaned]]
    (take|bring|put) ROOMS back [(into|in|to) (service|use|sale|order)]
    ROOMS (is|are) (open|fixed|repaired|back|back in service|back in use|usable|working|in order|ok|okay|fine) [again]
    (cancel|end|remove) (closure|closing|block) (of|for|on) ROOMS
    (repair|repairs|painting|work|refit) (in|of|on) ROOMS (is|are) (done|finished|over|complete)
    ROOMS can (be sold|be used|open|be opened|reopen) [again]
    ROOMS (works|work|is good) again
  `, (f, t) => (meansNothing(f) || meansLast(t, f) || wantsToSee(t, f) ? null : reopen(t, the(f, t)))),
  wish('(open|reopen|unblock) all [closed|blocked] rooms [again]', (_, t) => {
    const closed = t.look.rooms.filter(r => t.look.closure(r.id))
    return closed.length ? reopen(t, closed) : say('No room is closed.')
  }),
]
