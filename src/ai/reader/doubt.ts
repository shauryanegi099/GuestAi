// When a sentence was not understood, or only half of it. Nothing is ever done here: it says what was not clear, and offers the nearest sentence that is.
import { sentences } from '@/core/run'
import type { Booking } from '@/core/types'
import type { Choice, Context, Reply } from '../types'
import { begins, isFiller, possible, shape } from './grammar'
import { bookingOf, Instead, isHere, isLiveNow, say, tryOut } from './help'
import { guestsAt, slip, staffAt } from './names'
import { joints } from './read'
import { regret } from './record'
import type { Rule } from './rule'
import { catchers, isStrange, roomsNamed, takesBack } from './slots'
import type { Talk, Who } from './talk'
import { DATE_WORDS } from './when'
import { isNumber, VOCABULARY } from './words'

/** Two ways to read again: some of the words as a sentence of their own, and other words. null: that is not understood either. */
export interface Again {
  part(from: number, end: number): Reply | null
  /** open: what would be open on the screen for somebody who names nobody in these words. */
  text(words: string, open?: Context): Reply | null
  /** The orders in these words, the last one first, without what people say around them. */
  orders(words: string): readonly Order[]
}
export interface Order {
  words: string
  /** What it names. In "move Elena to 110" the number is a room and no amount. */
  slots: readonly string[]
}
interface Piece {
  from: number
  end: number
}
const words = (...lists: string[]) => new Set(lists.join(' ').split(' '))
const IF = words('if unless whenever provided otherwise case')
const HEDGES = words('maybe perhaps possible possibly apparently probably think guess says said say supposed seems almost nearly might according hopefully believe')
/** What stands next to these could be the opposite of the rest. */
const TURNS = words('not except but only without or either neither never no nobody instead rather excluding besides apart')
const LATER = words('later soon afterwards after before once when until at yet around noon midnight')
const NEW_MIND = /\b(no wait|wait no|actually|make (that|it)|i mean|i meant|scratch that|on second thought|sorry|or rather|correction|no no|forget it|never mind|just kidding|hold on|leave (her|him|them|it)(?= (in|on|where|there|alone|be|as)\b| *$))\b|(?<!\b(can|has to|have to|must|to)) (stop|wait)$/
/** "Move Elena to 110, no 112" */
const instead = (t: Talk) => t.words.some((x, i) => takesBack(t, i) && !!t.words[i + 1] && (/\d/.test(t.words[i + 1]!.w) || isStrange(t.words[i + 1]!.w)))
/** Something in these words could turn the rest around. */
export const wavers = (t: Talk): boolean => NEW_MIND.test(plainly(t)) || instead(t) || t.words.some(x => x.w !== 'but' && [TURNS, HEDGES, IF].some(list => list.has(x.w)))
const plainly = (t: Talk) => t.words.map(x => x.w).join(' ')
const DO_NOT = ['please do not', 'do not', 'never', 'no need to', 'you must not', 'you should not', 'we should not', 'we must not', 'stop'].map(x => x.split(' '))
const EVERYONE = /^(refund|cancel|delete|remove|charge|move|check|discount|close|swap|mark|set|clean|open|block|give|put)\b.*\b(everyone|everybody|everything|all|every (single )?(room|guest|booking|person))\b|^(all|every) (rooms?|guests?|bookings?)\b/
const ERRANDS = words('put bring leave prepare fix repair replace fetch carry deliver collect order buy call wake arrange organise organize set get take make send wash iron')
/** What people say about a guest. The second list can also begin a question. */
const ABOUT = words('says said complains complained needs likes liked wants prefers loves loved hates hated asked asks speaks cannot comes brings left forgot lost complained allergic vegan vegetarian pregnant')
const TELLS = new Set([...ABOUT, ...words('is has can does would will lands arrives leaves')])

const QUESTION = words('who what which whose where when why how is are was were has have did does do can could may will')

const lost = (text: string, choose: Choice[] = []): Reply => say(text, { lost: true, ...(choose.length && { choose }) })
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** A sentence that would work, as a button. If it does one thing, the button says what. */
function button(t: Talk, ask: string, r: Reply): Choice {
  const done = r.steps && tryOut(t, r.steps)
  const says = done?.ok ? sentences(done.done).map(s => s.split('\n')[0]!) : []
  return { text: says.length === 1 && says[0]!.length < 80 ? says[0]! : capital(ask), ask }
}

/** The pieces of the sentence that fit a rule by themselves, the longest first. */
function pieces(t: Talk, rules: readonly Rule[]): Piece[] {
  const n = t.words.length
  if (n > 40) return []
  const shapes = rules.flatMap(r => r.shapes).filter(possible(new Set(t.words.map(x => x.w))))
  const out: Piece[] = []
  let longest = 1
  for (let from = 0; from < n && n - from > longest; from++)
    for (const s of shapes) {
      const f = begins(t, s, from, n)
      if (!f || f.to - from <= longest) continue
      // Free words that stop somewhere in the middle prove nothing.
      const last = f.caught[f.caught.length - 1]
      if (last && ['TEXT', 'NAME'].includes(last.slot) && last.to === f.to) continue
      longest = f.to - from
      out.push({ from, end: f.to })
    }
  return out.reverse()
}

/** A guest and a colleague can have the same name. "Give 205 to Nora" then could be a new room for one, or work for the other. */
export function sameName(t: Talk, again: Again): Reply | null {
  const n = t.textFrom ?? t.words.length
  for (let i = 0; i < n; i++) {
    const [colleague] = staffAt(t.look, t.words, i, n)
    const [guest] = guestsAt(t.look, t.words, i, n)
    const s = colleague?.value.find(x => x.active)
    if (!s || !guest || colleague!.to !== guest.to || guest.of) continue
    const live = guest.value.flatMap(g => t.look.h.by('bookings', 'guest', g.id)).filter(isLiveNow)
    const read = (who: string) => {
      const ask = t.swap(i, guest.to, who)
      const r = again.text(ask)
      return r && !r.lost ? { ask, r, works: !!(r.steps ?? r.choose) } : null
    }
    const work = read(`cleaner ${s.name}`)
    const others = live.slice(0, 3).flatMap(b => read(`booking ${b.ref}`) ?? [])
    if (!work || !others.length) continue
    const can = [work, ...others].filter(x => x.works)
    if (can.length > 1 && work.works) return say(`Do you mean ${s.name} who works here, or the guest?`, { choose: can.map(x => button(t, x.ask, x.r)) })
    // Only the work for the colleague is possible. That does not prove that it was meant.
    if (work.works) return { ...work.r, ...(work.r.steps && { unsure: true }) }
  }
  return null
}

/** Half understood. The words that were not clear decide what to say, and whether the other half is worth offering. */
function half(t: Talk, rules: readonly Rule[], again: Again): Reply | null {
  // A piece can have the right shape and still make no sense.
  const [p, r] = pieces(t, rules).slice(0, 3).map(p => [p, again.part(p.from, p.end)] as const).find(([, r]) => r) ?? []
  if (!p || !r || r.lost) return null
  const n = t.words.length
  const rest = t.words.filter((x, i) => (i < p.from || i >= p.end) && !isFiller(x.w)).map(x => x.w)
  const order = !!r.steps || !!r.choose
  if (!rest.length || (!order && rest.length >= p.end - p.from)) return null
  const clear = t.raw(p.from, p.end)
  const unclear = [t.raw(0, p.from), t.raw(p.end, n)].filter(Boolean).join(' … ')
  const offer = [button(t, clear, r)]
  const has = (list: ReadonlySet<string>) => rest.some(w => list.has(w))
  // "118 is clean 205 is dirty" only lacks a comma.
  const both = !p.from && p.end < n ? `${clear}, and ${t.raw(p.end, n).replace(/^(and|then|but)\s+/i, '')}` : ''
  const joined = both ? again.text(both) : null
  if (joined?.steps) return lost(`Do you mean ${joined.steps.length > 1 ? 'both of these' : 'this'}?`, [button(t, both, joined)])
  if (!order) return lost(`I understood "${clear}", but not "${unclear}".`)
  if (has(TURNS)) return lost(`I understood "${clear}", but I am not sure about "${unclear}". So I did nothing.`)
  if (has(IF)) return lost('I do things right away and cannot wait for something to happen. Should I do it now?', offer)
  if (has(HEDGES)) return lost('That does not sound certain, so I did nothing. Should I do it?', offer)
  const amounts = rest.some(w => isNumber(w) || /[$€£¥₹%]/.test(w))
  const part = joints(t, 0, n).some(([stop, next]) => stop === p.end && next >= p.end)
  if (part && !amounts) return lost(`I understood "${clear}", but not "${unclear}". Should I do the first part?`, offer)
  const dated = r.steps?.some(s => ['setPrice', 'minStay', 'agree', 'block', 'openOn', 'changeDates', 'newBooking'].includes(s.job))
  if (!part && !dated && p.end < n && (has(LATER) || rest.every(w => DATE_WORDS.includes(w) || isNumber(w) || ['on', 'in', 'next', 'for', 'by'].includes(w)))) return lost('I do things right away and not later. Should I do it now?', offer)
  return lost(`I understood "${clear}", but not "${unclear}". So I did nothing.`)
}
/** Whether an answer has to do with somebody at all. Its context does not count: that is only what was open before. */
function isAbout(t: Talk, r: Reply, who: Who): boolean {
  const does = JSON.stringify([r.steps, r.show])
  const offers = (r.choose ?? []).map(c => c.ask).join('\n')
  return [who.room?.id, ...who.bookings.flatMap(b => [b.id, b.guestId, t.look.roomOf(b)?.id])].some(id => id && does.includes(`"${id}"`)) || who.bookings.some(b => new RegExp(`\\bbooking ${b.ref}\\b`).test(offers))
}
/** Somebody whose name stands beside the order and not in it, and the words of the order. */
interface Beside {
  who: Who
  rest: string
}
const byName = (t: Talk, i: number) => catchers.GUEST(t, i, t.words.length).filter(h => ['name', 'room', 'booking'].includes(h.value.kind))
/** "Elena, move to 110". "Samuel is done" says something about Samuel, and not about his room. */
function nameFirst(t: Talk): Beside | null {
  const [h] = byName(t, 0)
  return !h || TELLS.has(t.words[h.to]?.w ?? '') ? null : { who: h.value, rest: t.raw(h.to, t.words.length) }
}
/** "Move to 110, Elena". In "move to 110 and check out Nora" she belongs only to the last part. */
function nameLast(t: Talk, again: Again): Beside | null {
  const n = t.words.length
  for (let i = Math.max(1, n - 5); i < n; i++) {
    const h = byName(t, i).find(h => h.to === n)
    if (!h) continue
    const own = joints(t, 0, n).map(([, next]) => next < i && again.part(next, n))
    return own.some(r => r && !r.lost) ? null : { who: h.value, rest: t.raw(0, i) }
  }
  return null
}
/** "Elena, can she stay until Sunday" and "has she paid, Elena" ask "can Elena stay until Sunday" and "has Elena paid". */
export function askedAbout(t: Talk): string | null {
  const n = t.words.length
  const [h] = byName(t, 0)
  const comma = t.words.findLastIndex((x, i) => i < n - 1 && x.after === ',') + 1
  const places = [h && { who: t.raw(0, h.to), from: h.to, end: n }, comma && byName(t, comma).some(x => x.to === n) && { who: t.raw(comma, n), from: 0, end: comma }]
  for (const p of places)
    if (p && p.from + 2 < p.end && QUESTION.has(t.words[p.from]!.w) && ['she', 'he', 'they', 'it'].includes(t.words[p.from + 1]!.w))
      return `${t.raw(p.from, p.from + 1)} ${p.who} ${t.raw(p.from + 2, p.end)}`
  return null
}
const SAID = shape('[has|have] [just] (called|phoned|rang|wrote|emailed|texted|said|says|say|told (me|us)|mentioned|reported|reports|complains|complained|let (me|us) know) [and (said|says|told (me|us))] [that]')
/** "Hannah called, she arrives at 9 pm": what somebody heard from her. */
function heard(t: Talk): Beside | null {
  const [h] = catchers.GUEST(t, 0, t.words.length)
  const said = h && begins(t, SAID, h.to, t.words.length)
  return said ? { who: h.value, rest: t.raw(said.to, t.words.length) } : null
}
/** The order is read as if the person or the room beside it were open on the screen. */
export function beside(t: Talk, again: Again): Reply | null {
  for (const x of [heard(t), nameFirst(t), nameLast(t, again)]) {
    if (!x?.rest) continue
    const { who, rest } = x
    const some = who.bookings[0]
    if (!who.room && !some) continue
    const open = (b?: Booking): Context => (who.room ? { room: who.room.id } : { booking: b!.id })
    const r = again.text(rest, open(some))
    // "Check out Nora Elena": what was understood is not about her.
    if (!r || r.lost || !isAbout(t, r, who)) continue
    if (who.room || who.bookings.length < 2) return r
    // "Edith, bring back Ibarra" says the same without Edith, so nobody knows what she has to do with it.
    if (JSON.stringify(again.text(rest)) === JSON.stringify(r)) continue
    // Only now does it matter which of two guests with that name is meant.
    return again.text(rest, open(bookingOf(t, who, isLiveNow)))
  }
  return null
}
/** "Do not move Elena" is understood, and there is nothing to do. */
function refused(t: Talk, again: Again): Reply | null {
  const start = DO_NOT.find(x => x.every((w, i) => t.words[i]?.w === w))
  const rest = start && t.raw(start.length, t.words.length)
  const r = rest && (again.text(rest) ?? again.text(rest, t.context))
  // "Stop, wrong room" and "stop, 103" are about what was just done.
  const just = start?.[0] === 'stop' ? (r && r.undo ? r : t.words[0]!.after ? regret(t, 3) : null) : null
  return just ?? (r && !r.lost ? say('All right. Nothing was changed.') : null)
}
/** An order and a question in one breath. */
function mixed(t: Talk, again: Again): Reply | null {
  const n = t.words.length
  for (const [stop, next] of joints(t, 0, n).slice(0, 8)) {
    // A name alone would only be a question about that person.
    if (stop < 2 || n - next < 2) continue
    const [a, b] = [again.part(0, stop), again.part(next, n)]
    if (a && b && !a.lost && !b.lost) return lost('One after the other, please. I can do only one of these at a time.', [button(t, t.raw(0, stop), a), button(t, t.raw(next, n), b)])
  }
  return null
}
/** "chekc out nora": one word looks like another one that would make sense. */
export function misspelt(t: Talk, again: Again): Reply | null {
  const odd = t.words.map((x, i) => ({ w: x.w, i })).filter(x => x.w.length > 3 && isStrange(x.w) && /^\p{L}+$/u.test(x.w))
  if (odd.length > 4) return null
  for (const { w, i } of odd)
    for (const like of [...VOCABULARY, ...DATE_WORDS].filter(v => v.length > 2 && slip(v, w)).slice(0, 3)) {
      const text = t.swap(i, i + 1, like)
      const r = again.text(text)
      // "I cannot find that in the record" is no sign that the word was the right one.
      if (r && !r.lost && (r.rows || r.show?.screen !== 'record')) return lost(`Do you mean "${text}"?`, [{ text: capital(text), ask: text }])
    }
  return null
}
/** "118 is almost clean": what would be left without the doubt is offered. */
function uncertain(t: Talk, again: Again): Reply | null {
  const at = t.words.findIndex(x => HEDGES.has(x.w))
  const text = at < 0 ? '' : t.without(at, at + 1)
  const r = text ? again.text(text) : null
  return r?.steps ? lost('That does not sound certain, so I did nothing. Should I do it?', [button(t, text, r)]) : null
}
/** "118 is locked", said by somebody who cleans: the front desk can be told. */
function worthTelling(t: Talk): Reply | null {
  const rooms = roomsNamed(t, 0, t.words.length)
  if (rooms.length !== 1 || t.words.length < 2 || /\?\W*$/.test(t.text) || QUESTION.has(t.words[0]!.w)) return null
  const text = t.text.replace(/[.!\s]+$/, '')
  return lost('I cannot do that myself, but I can tell the front desk.', [{ text: 'Tell the front desk', sub: capital(text), ask: `report ${rooms[0]!.number}: ${text}` }])
}
/** "Elena is allergic to nuts", "put flowers in 109": nothing that can be done here, but worth writing down. */
export function worthANote(t: Talk): Reply | null {
  if (t.by.role === 'cleaner') return worthTelling(t)
  const n = t.words.length
  const errand = ERRANDS.has(t.words[0]!.w)
  const note = (b: Booking) => {
    const text = t.text.replace(/[.!\s]+$/, '')
    return lost(`I cannot do that myself, but I can keep it as a note for ${t.look.person(b)}.`, [{ text: 'Write the note', sub: capital(text), ask: `note for booking ${b.ref}: ${text}` }])
  }
  if (/\?\W*$/.test(t.text)) return null
  // "It is Elena's birthday"
  const start = ['it', 'today', 'tomorrow'].includes(t.words[0]!.w) && t.words[1]?.w === 'is' ? 2 : 0
  const tells = (i: number, more = 0) => i + more < n && TELLS.has(t.words[i]!.w)
  for (let i = start; i < Math.min(n, errand ? n : start + 1); i++)
    for (const h of [...catchers.GUEST(t, i, n), ...catchers.OWNER(t, i, n)]) {
      const { kind, of } = h.value
      // "Ben's taxi is at 6", "Ben's airport taxi is at 6"
      if (kind === 'nobody' || (!errand && !(of ? start > 0 || tells(h.to + 1) || tells(h.to + 2) : tells(h.to, 1)))) continue
      try {
        const b = bookingOf(t, h.value, kind === 'room' ? isHere : isLiveNow)
        return kind === 'room' && !isHere(b) ? null : note(b)
      } catch (e) {
        if (e instanceof Instead) return null
        throw e
      }
    }
  // "Wants towels", while Elena's booking is open
  const open = t.look.booking(t.context.booking)
  return open && isLiveNow(open) && n > 1 && ABOUT.has(t.words[0]!.w) ? note(open) : null
}

export function doubt(t: Talk, rules: readonly Rule[], again: Again): Reply {
  const text = plainly(t)
  const no = refused(t, again)
  if (no) return no
  if (NEW_MIND.test(text) || instead(t)) return lost('You changed your mind on the way, so I did nothing. Please say it once more, the way you want it now.')
  if (EVERYONE.test(text)) return lost('That is too much at once. Say who or which room you mean.')
  return mixed(t, again) ?? half(t, rules, again) ?? uncertain(t, again) ?? worthANote(t) ?? lost('I did not understand that. Try it in other words, for example like this.')
}
